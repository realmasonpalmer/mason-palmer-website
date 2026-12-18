import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHmac,generateKeyPairSync} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {ensureCommunicationSchema} from "../src/admin-communications.mjs";
import {bookingSmsDefault,saveBookingText} from "../src/appointment-confirmation-sms.mjs";

test("isolated checkout creates the hold that the paid webhook confirms and notifies once",async t=>{
 t.mock.timers.enable({apis:["Date"],now:Date.parse("2027-01-04T19:00:00Z")});
 const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8"))
   .replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
 const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const sql=new DatabaseSync(":memory:");
 t.after(()=>sql.close());
 for(const file of ["0001_practice.sql","0004_single_booking_admin.sql","0006_admin_scheduling.sql","0007_confirmation_copy.sql","0009_booking_sms_consent.sql"])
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
   PRACTICE_EMBEDDED_BOOKING:"enabled",STRIPE_PUBLISHABLE_KEY:"pk_live_fixture"+"a".repeat(40),
   PRACTICE_DB:db,PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),
   TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"fake",PRACTICE_OWNER_CC_SINCE:"2020-01-01T00:00:00Z"};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 const now=Math.floor(Date.now()/1000), start="2027-01-11T18:00:00.000Z", id="cs_live_embeddedfixture";
 const consented=(now-5)*1000, phone="+15035550123", to="customer@example.invalid";
 assert.equal(await saveBookingText(env,{body:bookingSmsDefault,enabled:true},consented-1000),true);
 let record, session, requestedCount=0, holdCount=0;
 const email=[], sms=[];
 t.mock.method(globalThis,"fetch",async(url,input={})=>{
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"fake"});
  if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[]});
  if(url.endsWith("/freeBusy")){
   const calendar=JSON.parse(input.body).items[0].id;
   return Response.json({calendars:{[calendar]:{busy:[]}}});
  }
  if(url.includes("/prices/"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time"});
  if(url.endsWith("/events")&&input.method==="POST"){holdCount++;record=JSON.parse(input.body);return Response.json(record);}
  if(url.endsWith("/checkout/sessions")&&input.method==="POST"){
   requestedCount++;
   assert.equal(input.headers["Stripe-Version"],"2025-02-24.acacia");
   assert.equal(input.body.get("ui_mode"),"embedded");
   assert.match(input.body.get("return_url"),/^https:\/\/masonpalmer\.co\/book\/\?session_id=/);
   assert.equal(input.body.has("success_url"),false);
   assert.equal(input.body.get("customer_email"),to);
   const metadata=Object.fromEntries([...input.body].filter(([key])=>key.startsWith("metadata[")).map(([key,value])=>[key.slice(9,-1),value]));
   session={id,livemode:true,ui_mode:"embedded",mode:"payment",status:"open",payment_status:"unpaid",amount_total:25000,currency:"usd",
      created:now,metadata,client_secret:id+"_secret_fixture"};
   return Response.json(session);
  }
  if(url.endsWith("/checkout/sessions/"+id))return Response.json(session);
  if(record?.id&&url.endsWith("/events/"+record.id)){
   if(input.method==="PATCH")record={...record,...JSON.parse(input.body)};
   return Response.json(record);
  }
  if(url==="https://api.resend.com/emails"){email.push(JSON.parse(input.body));return Response.json({id:"resend-mock-id"});}
  if(url.startsWith("https://api.twilio.com/")){sms.push(Object.fromEntries(input.body));return Response.json({sid:"SM"+"d".repeat(32)});}
  throw Error("Unexpected fetch: "+url);
 });
 const origin="https://masonpalmer.co";
 const checkout=await worker.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",
  headers:{"Content-Type":"application/json","Origin":origin},
  body:JSON.stringify({first:"Sample",last:"Customer",email:to,phone,start,plan:"single",smsOptIn:true,embedded:true})}),env);
 const body=await checkout.json();
 assert.equal(checkout.status,200,JSON.stringify(body));
 assert.equal(holdCount,1);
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
 for(let attempt=0;attempt<2;attempt++){
  const r=await worker.fetch(new Request("https://masonpalmer.co/api/stripe/webhook",{method:"POST",body:message,headers:{"stripe-signature":"t="+now+",v1="+mac}}),env);
  assert.equal(r.status,200);
 }
 session=payment;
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
 assert.match(email[0].text,/https:\/\/masonpalmer\.co\/intake/);
 assert.equal(sms.length,1);
 assert.equal(sms[0].To,phone);
 assert.match(sms[0].Body,/https:\/\/masonpalmer\.co\/intake/);
 assert.equal(sql.prepare("SELECT status FROM practice_communications WHERE channel='sms'").get().status,"accepted");
});
