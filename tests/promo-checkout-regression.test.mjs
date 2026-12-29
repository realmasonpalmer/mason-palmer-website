import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHmac,generateKeyPairSync} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {ensureCommunicationSchema} from "../src/admin-communications.mjs";
import {bookingSmsDefault,saveBookingText} from "../src/appointment-confirmation-sms.mjs";

test("isolated 60-minute promo checkout creates the hold that the paid webhook confirms and notifies once",async t=>{
 t.mock.timers.enable({apis:["Date"],now:Date.parse("2027-01-04T19:00:00Z")});
 const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8"))
   .replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
 const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const sql=new DatabaseSync(":memory:");
 t.after(()=>sql.close());
 for(const file of ["0001_practice.sql","0004_single_booking_admin.sql","0006_admin_scheduling.sql","0007_confirmation_copy.sql","0009_booking_sms_consent.sql","0048_booking_sms_consent_phone_check.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])
   sql.exec(await readFile(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const db={
   prepare:statement=>{const bind=(...params)=>({
    first:async()=>sql.prepare(statement).get(...params)||null,
    all:async()=>({results:sql.prepare(statement).all(...params)}),
    run:async()=>({meta:{changes:sql.prepare(statement).run(...params).changes}}),
   });return {...bind(),bind};},
   batch:async queries=>{
    sql.exec("BEGIN");
    try{const out=[];for(const q of queries)out.push(await q.run());sql.exec("COMMIT");return out;}
    catch(e){sql.exec("ROLLBACK");throw e;}
   },
 };
 await ensureCommunicationSchema(db);
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
 const env={STRIPE_SECRET_KEY:"rk_live_fake",STRIPE_BOOKING_MODE:"live",STRIPE_WEBHOOK_SECRET:"whsec_mock_not_a_provider_secret",RESEND_API_KEY:"re_fake",
   GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"calendar@example.invalid"}),
   PRACTICE_EMBEDDED_BOOKING:"enabled",PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_MASSAGE_PROMO:"enabled",PRACTICE_INVITE_STRIPE:"enabled",STRIPE_PUBLISHABLE_KEY:"pk_live_fixture"+"a".repeat(40),
   PRACTICE_DB:db,PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),
   TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"fake",PRACTICE_OWNER_CC_SINCE:"2020-01-01T00:00:00Z"};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 const now=Math.floor(Date.now()/1000), start="2027-01-11T18:00:00.000Z", id="cs_live_embeddedfixture";
 const consented=(now-5)*1000, phone="+15035550123", to="customer@example.invalid";
 assert.equal(await saveBookingText(env,{body:bookingSmsDefault,enabled:true},consented-1000),true);
 let record, session, requestedCount=0, holdCount=0;
 const email=[], sms=[]; let busy=[], rejectStripe=false, priceActive=true, deleted=0;
 t.mock.method(globalThis,"fetch",async(url,input={})=>{
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"fake"});
  if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[]});
  if(url.endsWith("/freeBusy")){
   const calendar=JSON.parse(input.body).items[0].id;
   return Response.json({calendars:{[calendar]:{busy}}});
  }
  if(url.includes("/prices/"))return Response.json({id:url.split("/").at(-1),active:priceActive,livemode:true,currency:"usd",unit_amount:url.endsWith("Wvdq")?7500:15000,type:"one_time"});
  if(url.endsWith("/events")&&input.method==="POST"){holdCount++;record=JSON.parse(input.body);return Response.json(record);}
  if(url.endsWith("/checkout/sessions")&&input.method==="POST"){
   assert.equal(input.body.get("payment_intent_data[setup_future_usage]"),"off_session");
   assert.match(input.body.get("custom_text[submit][message]"),/securely save your card/);
   requestedCount++;
   if(rejectStripe)return Response.json({error:{code:"invalid_request"}},{status:400});
   assert.equal(input.headers["Stripe-Version"],"2025-02-24.acacia");
   assert.equal(input.body.get("ui_mode"),"embedded");
   assert.match(input.body.get("return_url"),/^https:\/\/masonpalmer\.co\/book\/\?session_id=/);
   assert.equal(input.body.has("success_url"),false);
   assert.equal(input.body.get("customer_email"),to);
   const metadata=Object.fromEntries([...input.body].filter(([key])=>key.startsWith("metadata[")).map(([key,value])=>[key.slice(9,-1),value]));
   session={id,livemode:true,ui_mode:"embedded",mode:"payment",status:"open",payment_status:"unpaid",amount_total:7500,currency:"usd",
      created:now,metadata,client_secret:id+"_secret_fixture"};
   return Response.json(session);
  }
  if(url.endsWith("/checkout/sessions/"+id+"/expire")){session={...session,status:"expired"};return Response.json(session);}
  if(url.endsWith("/checkout/sessions/"+id))return Response.json(session);
  if(record?.id&&url.endsWith("/events/"+record.id)){
   if(input.method==="DELETE"){deleted++;record=null;return new Response(null,{status:204});}
   if(input.method==="PATCH")record={...record,...JSON.parse(input.body)};
   return Response.json(record);
  }
  if(url==="https://api.resend.com/emails"){email.push(JSON.parse(input.body));return Response.json({id:"resend-mock-id"});}
  if(url.startsWith("https://api.twilio.com/")){sms.push(Object.fromEntries(input.body));return Response.json({sid:"SM"+"d".repeat(32)});}
  throw Error("Unexpected fetch: "+url);
 });
 const origin="https://masonpalmer.co";
 const access="f".repeat(64);
 const details={first:"Sample",last:"Customer",email:to,phone,start,action:"book",minutes:60,access,smsOptIn:true,embedded:true};
 const post=(data)=>worker.fetch(new Request(origin+"/api/booking/promo",{method:"POST",headers:{"Content-Type":"application/json","Origin":origin},body:JSON.stringify(data)}),env);
 const view=async minutes=>(await post({action:"view",minutes})).json();
 const baseline=await view(60);
 assert.equal(baseline.offers.find(x=>x.minutes===60).cents,7500);
 assert(baseline.slots.includes(start));
 assert.equal((await view(30)).offers.find(x=>x.minutes===30).cents,0);
 assert.equal((await view(90)).offers.find(x=>x.minutes===90).cents,15000);
 for(const [field,value] of [["first",""],["last",""],["email","bad"],["phone",""],["minutes",45],["access",null]]) {
   assert.equal((await post({...details,[field]:value})).status,400,field);
 }
 assert.equal((await post({...details,start:"2027-01-04T20:00:00.000Z"})).status,409,"minimum notice");
 busy=[{start:"2027-01-11T19:00:00Z",end:"2027-01-11T19:30:00Z"}];
 assert(!(await view(60)).slots.includes(start));
 assert((await view(30)).slots.includes(start));
 assert.equal((await post(details)).status,409,"a slot became busy");
 busy=[];
 priceActive=false;
 assert.equal((await post(details)).status,400);
 priceActive=true;
 rejectStripe=true;
 assert.equal((await post(details)).status,503);
 assert.equal(deleted,1,"Stripe request rejection releases the hold");
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_invite_checkout").get().n,0);
 rejectStripe=false;
 const initial=await post(details); assert.equal(initial.status,200);
 const resumed=await (await post({action:"view",access})).json();
 assert.equal(resumed.checkout.clientSecret,session.client_secret);
 assert.equal((await post({...details,access:"e".repeat(64)})).status,409,"separate tab cannot access another checkout");
 const repeated=await (await post(details)).json();
 assert.equal(repeated.checkout.clientSecret,resumed.checkout.clientSecret);
 assert.equal(requestedCount,2,"repeat creates no additional Stripe session");
 const canceled=await (await post({action:"cancel",access})).json();
 assert(canceled.offers.find(x=>x.minutes===60));
 assert.equal(deleted,2,"cancellation releases the hold");
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_invite_checkout").get().n,0);
 assert.equal(email.length,0); assert.equal(sms.length,0);
 requestedCount=0; holdCount=0;
 const checkout=await worker.fetch(new Request(origin+"/api/booking/promo",{method:"POST",
  headers:{"Content-Type":"application/json","Origin":origin},
  body:JSON.stringify({first:"Sample",last:"Customer",email:to,phone,start,action:"book",minutes:60,access:"f".repeat(64),smsOptIn:true,embedded:true})}),env);
 const body=await checkout.json();
 assert.equal(checkout.status,200,JSON.stringify(body));
 assert.equal(holdCount,1);
 assert.equal(Date.parse(record.end.dateTime)-Date.parse(record.start.dateTime),3600000);
 assert.equal(requestedCount,1);
 assert.equal(record.status,"tentative");
 assert.equal(record.extendedProperties.private.stripe,id);
 assert.equal(body.checkout.clientSecret,session.client_secret);
 const returnUrl=origin+"/api/booking/confirm?session_id="+id+"&intake_handoff=thank-you-v2";
 const waiting=await worker.fetch(new Request(returnUrl),env);
 assert.deepEqual(await waiting.json(),{status:"pending"});
 assert.equal(waiting.headers.get("Set-Cookie"),null);
 assert.equal(record.status,"tentative");
 const event=record.id;
 const payment={...session,status:"complete",payment_status:"paid",payment_intent:"pi_fixture"};
 const message=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object:payment}});
 const mac=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(now+"."+message).digest("hex");
 // A consent write failure must not lose the paid booking. Stripe retries only the consent.
 const deliver=()=>worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body:message,headers:{"stripe-signature":"t="+now+",v1="+mac}}),env);
 sql.exec("CREATE TRIGGER fail_consent BEFORE INSERT ON practice_booking_sms_consent BEGIN SELECT RAISE(ABORT,'LIKE or GLOB pattern too complex'); END");
 assert.equal((await deliver()).status,503);
 assert.equal(sql.prepare("SELECT calendar_status FROM practice_bookings WHERE id=?").get(event)?.calendar_status,"confirmed");
 session=payment;
 const seen=await (await worker.fetch(new Request(origin+"/api/booking/confirm?session_id="+id),env)).json();
 assert.equal(seen.status,"confirmed","the customer sees a confirmed booking");
 assert.equal(sms.length,0,"no text without saved consent");
 sql.exec("DROP TRIGGER fail_consent");
 for(let attempt=0;attempt<2;attempt++){
  const r=await worker.fetch(new Request("https://masonpalmer.co/api/stripe/webhook",{method:"POST",body:message,headers:{"stripe-signature":"t="+now+",v1="+mac}}),env);
  assert.equal(r.status,200);
 }
 session=payment;
 assert.equal((await post(details)).status,409,"a paid promo cannot be redeemed twice");
 const legacy=await worker.fetch(new Request(origin+"/api/booking/confirm?session_id="+id+"&intake_handoff=1"),env);
 const oldPayload=await legacy.json();
 assert.equal(oldPayload.status,"confirmed");
 assert.equal(oldPayload.start,start);
 assert.equal(typeof oldPayload.name,"string");
 assert.equal(oldPayload.next,undefined);
 assert.equal(legacy.headers.get("Set-Cookie"),null);
 const confirmed=await worker.fetch(new Request(returnUrl),env);
 assert.deepEqual(await confirmed.json(),{status:"confirmed",next:"/book/thank-you"});
 const cookie=confirmed.headers.get("Set-Cookie");
 assert.match(cookie,/; Path=\/book\/thank-you; Secure; HttpOnly; SameSite=Lax$/);
 assert.ok(!cookie.includes(id)&&!cookie.includes(event)&&!cookie.includes(to));
 const page=await worker.fetch(new Request(origin+"/book/thank-you",{headers:{Cookie:cookie.split(";")[0]}}),env);
 assert.equal(page.status,200);
 const expected=await page.text();
 assert.match(expected,/Thank you\. You’re booked\.<\/h1>/);
 assert.match(expected,/<a class="cta" href="\/intake">Complete intake form/);
 assert.doesNotMatch(expected,/Submit intake form|<form/);
 assert.ok(!expected.includes(id)&&!expected.includes(event)&&!expected.includes(to));
 const blank=await worker.fetch(new Request(origin+"/intake?paid=1&session_id="+id,{headers:{Cookie:cookie.split(";")[0]}}),env);
 assert.doesNotMatch(await blank.clone().text(),/Thank you\. You’re booked/);
 assert.match(await blank.text(),/Submit intake form/);
 const direct=await worker.fetch(new Request(origin+"/book/thank-you?paid=1&session_id="+id),env);
 assert.equal(direct.status,303);
 assert.equal(direct.headers.get("Location"),"/book/");
 const scrub=await worker.fetch(new Request(origin+"/book/thank-you?session_id="+id,{headers:{Cookie:cookie.split(";")[0]}}),env);
 assert.equal(scrub.headers.get("Location"),"/book/thank-you");
 assert.equal(scrub.headers.get("Referrer-Policy"),"no-referrer");
 assert.equal(record.status,"confirmed");
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_bookings WHERE id=?").get(event).n,1);
 assert.equal(email.length,1);
 assert.deepEqual(email[0].to,[to]);
 for (const body of [email[0].text,email[0].html]) {
   assert.match(body,/second floor of the Waterborne Apartments/i);
   assert.match(body,/street parking is usually available nearby on SE Miller Street/i);
 }
 assert.match(email[0].text,/https:\/\/masonpalmer\.co\/intake/);
 assert.equal(sms.length,1);
 assert.equal(sms[0].To,phone);
 assert.match(sms[0].Body,/https:\/\/masonpalmer\.co\/intake/);
 assert.equal(sql.prepare("SELECT status FROM practice_communications WHERE channel='sms'").get().status,"accepted");
});
