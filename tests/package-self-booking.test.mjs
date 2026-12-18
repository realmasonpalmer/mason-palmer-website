import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHmac,generateKeyPairSync} from "node:crypto";
import {selfPackageProof,readSelfPackageProof,claimRecovery,goodPackagePayment,legacyRecoveryId} from "../src/package-self-booking.mjs";
import {saveLegacyClient} from "../src/admin-legacy-credits.mjs";
import {createIntakeToken} from "../src/booking-intake.mjs";
import {ensureCommunicationSchema} from "../src/admin-communications.mjs";
import {saveBookingText,bookingSmsDefault} from "../src/appointment-confirmation-sms.mjs";
import {INVITE_PLANS} from "../src/invite-stripe.mjs";
import {monthAfter} from "../src/fixed-installments.mjs";
import {SHORT_CENTS,SHORT_PRICES,SHORT_TERMS,enableShortPackageLedger} from "../src/short-booking.mjs";
const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co";
const now=Date.parse("2026-12-09T20:00:00Z"),slot="2026-12-14T18:00:00.000Z";
const first="1".repeat(32),other="2".repeat(32);
const nonce="aa123456-1234-1234-1234-123456789012";
function fixture(monthly=false){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0014_fixed_installments.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0023_six_month_package_expiry.sql","0024_package_self_booking.sql"])sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 sql.prepare("INSERT INTO clients(id,name,email) VALUES('client-a','Fixture','fixture@example.invalid')").run();
 sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pkg-a','client-a','cs_fixture',?,6)").run(monthly?"6-3":"6-full");
 sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES(?,'client-a','pkg-a','2026-12-07T17:00:00.000Z','confirmed')").run(first);
 sql.prepare("INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES('pi_fixture',?,?,'usd','2026-12-07T16:00:00.000Z')").run(first,monthly?50000:135000);
 sql.prepare("INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES('first','pkg-a',?,-1)").run(first);
 if(monthly)sql.prepare("INSERT INTO practice_fixed_installments (checkout_session_id,stripe_payment_intent_id,booking_id,plan,stripe_price_id,stripe_customer_id,first_due_at,creating_since,schedule_id,state) VALUES('cs_fixture','pi_fixture',?,'6-3','price_fixture','cus_fixture',?,?, 'sub_sched_fixture','scheduled')").run(first,now/1000+800000,now/1000);
 const db={prepare(q){const bind=(...v)=>({first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>({meta:{changes:sql.prepare(q).run(...v).changes}})});return {bind,run:()=>bind().run()};},
  async batch(ops){sql.exec("BEGIN");try{const res=ops.map(q=>q.run());sql.exec("COMMIT");return res;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"}});
 const env={PRACTICE_DB:db,PRACTICE_INTAKE:"enabled",PRACTICE_INTAKE_SECRET:"a".repeat(64),PRACTICE_SELF_PACKAGE_BOOKING:"enabled",
 STRIPE_SECRET_KEY:"sk_live_fixture",RESEND_API_KEY:"re_fixture",
 GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"booking@example.invalid"})};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 return {db,sql,env};
}
const payment=amount=>({status:"succeeded",livemode:true,currency:"usd",amount_received:amount,customer:"cus_fixture",
 latest_charge:{paid:true,amount_refunded:0,refunded:false,disputed:false}});
function calendarMock(t,monthly=false,short=false){
 const events=new Map(),postPaths=[],messages=[];
 const func=async(url,opts={})=>{
  if(url.includes("oauth2.googleapis.com"))return Response.json({access_token:"mock"});
  if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[...events.values()]});
  if(url.includes("/freeBusy")){const cal=JSON.parse(opts.body).items[0].id;return Response.json({calendars:{[cal]:{busy:[...events.values()].map(e=>({start:e.start.dateTime,end:e.end.dateTime}))}}});}
  if(url.endsWith("/events")&&opts.method==="POST"){const e=JSON.parse(opts.body);postPaths.push("calendar");events.set(e.id,e);return Response.json(e);}
  if(url.includes("/events/")){const id=url.split("/events/")[1].split("?")[0];return events.has(id)?Response.json(events.get(id)):Response.json({}, {status:404});}
  if(url.includes("api.stripe.com")){
   assert.ok(!opts.method||opts.method==="GET","No Stripe writes allowed");
   if(url.includes("/payment_intents/pi_fixture"))return Response.json(payment(short?(monthly?35000:95000):(monthly?50000:135000)));
   if(url.includes("/subscription_schedules/sub_sched_fixture")){
    const start=Math.floor(now/1000)+800000;
    return Response.json({livemode:true,customer:"cus_fixture",status:"not_started",end_behavior:"cancel",metadata:{booking_checkout_session:"cs_fixture"},phases:[{start_date:start,end_date:monthAfter(start,2)}]});
   }
  }
  if(url==="https://api.resend.com/emails"){messages.push(JSON.parse(opts.body));return Response.json({id:"mail-fixture"});}
  throw Error("Unexpected mocked route: "+url);
 };
 t.mock.method(globalThis,"fetch",func);
 return {events,postPaths,messages};
}
function req(proof,body={},site=origin,path="/api/booking/package"){
 return new Request(origin+path,{method:"POST",headers:{Origin:site,"Content-Type":"application/json"},body:JSON.stringify({proof,...body})});
}
for(const monthly of [false,true])test("private "+(monthly?"current installment":"prepaid")+" booking spends a credit once, never charges and confirms once",async t=>{
 t.mock.timers.enable({apis:["Date"],now});const {sql,env}=fixture(monthly);const {postPaths,messages}=calendarMock(t,monthly);
 const proof=await selfPackageProof(env,first);
 const valid=await worker.fetch(req(proof,{action:"view"}),env);
 const view=await valid.json();
 assert.equal(view.remaining,5);assert.ok(view.slots.includes(slot));assert.equal(view.expires,"2027-06-07");
 assert.deepEqual(Object.keys(view).sort(),["expires","remaining","slots"]);
 const invalid=await selfPackageProof(env,other);
 assert.equal((await worker.fetch(req(invalid,{action:"view"}),env)).status,404);
 const cross=await worker.fetch(req(proof,{action:"view"},"https://other.invalid"),env);assert.equal(cross.status,404);
 const book=()=>worker.fetch(req(proof,{action:"book",slot,operation:nonce}),env);
 const a=await book();assert.equal(a.status,200,await a.clone().text());const out=await a.json();assert.equal(out.remaining,4);
 const b=await book();assert.equal(b.status,200,await b.clone().text());assert.equal((await b.json()).remaining,4);
 assert.equal(postPaths.length,1);assert.equal(messages.length,1);assert.deepEqual(messages[0].to,["fixture@example.invalid"]);
 assert.match(messages[0].text,/\/book\/package\/#/);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session_ledger").get().n,2);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_payments").get().n,1);
});
test("package tokens are purpose-scoped, signed and expire",async()=>{
 const {env}=fixture();const x=await selfPackageProof(env,first,now);
 assert.equal(await readSelfPackageProof(env,x,now),first);
 assert.equal(await readSelfPackageProof(env,x.replace(first,other),now),null);
 assert.equal(await readSelfPackageProof(env,x,now+15*86400000),null);
 const intake=await createIntakeToken(env,first,now,now);
 assert.equal(await readSelfPackageProof(env,intake,now),null);
});
test("billing requires settled charges and every installment already due",async()=>{
 const firstDue=Math.floor(now/1000)-3600, pkg={plan:"6-3",stripe_intent_id:"pi_fixture",schedule_id:"sub_sched_fixture"};
 const complete={...payment(50000)};
 const schedule={status:"active",livemode:true,customer:"cus_fixture",subscription:"sub_fixture",end_behavior:"cancel",
   metadata:{booking_checkout_session:"cs_fixture"},phases:[{start_date:firstDue,end_date:monthAfter(firstDue,2)}]};
 let invoice={id:"in_due",status:"open",livemode:true,amount_paid:0,parent:{subscription_details:{subscription:"sub_fixture"}},lines:{data:[{period:{start:firstDue}}]}};
 const follow=payment(50000);
 const transport=async p=>p.startsWith("payment_intents/pi_due")?follow:p.startsWith("payment_")?complete:p.startsWith("subscription_")?schedule:
   p.startsWith("invoice_payments")?{has_more:false,data:[{livemode:true,status:"paid",currency:"usd",amount_paid:50000,payment:{payment_intent:"pi_due"}}]}:{has_more:false,data:[invoice]};
 assert.equal(await goodPackagePayment(transport,pkg,now),false);
 invoice={...invoice,status:"paid",amount_paid:50000};
 assert.equal(await goodPackagePayment(transport,pkg,now),true);
 follow.latest_charge.refunded=true;assert.equal(await goodPackagePayment(transport,pkg,now),false);follow.latest_charge.refunded=false;
 complete.latest_charge.disputed=true;assert.equal(await goodPackagePayment(transport,pkg,now),false);
});
test("recovery is generic and throttled without returning another person's package",async t=>{
 t.mock.timers.enable({apis:["Date"],now});const {db,env}=fixture();const {messages}=calendarMock(t);
 const post=email=>worker.fetch(req(null,{email},origin,"/api/booking/package/recovery"),env,{waitUntil:p=>tasks.push(p)});
 const tasks=[];
 for(const email of ["fixture@example.invalid","absent@example.invalid","fixture@example.invalid"]){
  const res=await post(email);assert.deepEqual(await res.json(),{ok:true});
 }
 await Promise.all(tasks);assert.equal(messages.length,1);assert.equal(messages[0].to[0],"fixture@example.invalid");
 assert.ok(await claimRecovery(db,"fixture-independent",now,60000,1));assert.equal(await claimRecovery(db,"fixture-independent",now,60000,1),false);
 assert.ok(await claimRecovery(db,"fixture-independent",now+60000,60000,1));
});

for(const duration of [30,90])test(`private ${duration} minute booking: one invite, card online for upgrades, correct confirmation`,async t=>{
 const {createHash}=await import("node:crypto");
 const testKey="f3".repeat(32), testHash=createHash("sha256").update(testKey).digest("hex");
 const code=source.replace(/const compedInviteDigest="[0-9a-f]{64}";/,`const compedInviteDigest="${testHash}";`);
 const {default:runtime,BookingLock:InviteLock}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
 t.mock.timers.enable({apis:["Date"],now});
 const {sql,env}=fixture();
 Object.assign(env,{PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",STRIPE_BOOKING_MODE:"live",
   STRIPE_WEBHOOK_SECRET:"whsec_fixture",PRACTICE_INVITE_STRIPE:"enabled",PRACTICE_OWNER_CC_SINCE:"2026-12-08T20:00:00Z"});
 for(const f of ["0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"]){
  sql.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));
 }
 const lock=new InviteLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const {events,messages}=calendarMock(t), original=globalThis.fetch;
 let checkout=null, checkoutCount=0;
 t.mock.method(globalThis,"fetch",async(url,opts={})=>{
   if(url.includes("/v1/prices/")){
     const id=url.split("/").at(-1), o=Object.values(INVITE_PLANS).find(p=>p.price===id);
     return Response.json({id,livemode:true,currency:"usd",type:"one_time",active:true,unit_amount:o.cents});
   }
   if(url.endsWith("/v1/checkout/sessions")&&opts.method==="POST"){
     const raw=opts.body, config=INVITE_PLANS["invite-"+duration];
     assert.equal(raw.get("line_items[0][price]"),config.price);
     assert.doesNotMatch(raw.toString(),new RegExp(testKey));
     checkoutCount++;
     checkout={id:"cs_live_Upgrade"+checkoutCount, mode:"payment",livemode:true,currency:"usd",amount_total:config.cents,
       status:"open",payment_status:"unpaid",url:"https://checkout.stripe.com/c/pay/fixture",
       created:now/1000,payment_intent:"pi_upgrade"+checkoutCount,metadata:{}};
     for(const [k,v] of raw)if(k.startsWith("metadata["))checkout.metadata[k.slice(9,-1)]=v;
     return Response.json(checkout);
   }
   if(url.endsWith("/"+checkout?.id+"/expire")){
     checkout={...checkout,status:"expired"};return Response.json(checkout);
   }
   if(url.endsWith("/v1/checkout/sessions/"+checkout?.id))return Response.json(checkout);
   if(url.includes("/events/")&&["PATCH","DELETE"].includes(opts.method)){
     const id=url.split("/events/")[1], e=events.get(id);
     if(!e)return Response.json({}, {status:404});
     if(opts.method==="DELETE"){events.delete(id);return new Response(null,{status:204});}
     const next={...e,...JSON.parse(opts.body)};events.set(id,next);return Response.json(next);
   }
   return original(url,opts);
 });
 const send=(proof,body={},site=origin)=>runtime.fetch(req(proof,body,site,"/api/booking/invite"),env);
 const webhook=async obj=>{
   const ts=Date.now()/1000,body=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object:obj}});
   const sig=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(ts+"."+body).digest("hex");
   return runtime.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body,headers:{"stripe-signature":`t=${ts},v1=${sig}`}}),env);
 };
 assert.equal((await send("0".repeat(64),{action:"view"})).status,404);
 assert.equal((await send(testKey,{action:"view"},"https://outside.invalid")).status,404);
 const view=await send(testKey,{action:"view"});
 assert.equal(view.status,200,await view.clone().text());
 const {slots,offers}=await view.json();
 assert.ok(slots.includes(slot));
 assert.deepEqual(offers,[{minutes:30,cents:0},{minutes:90,cents:15000}]);
 assert.equal((await send(testKey,{action:"view",minutes:60})).status,400);
 const alt=await send(testKey,{action:"view",minutes:duration});
 assert.equal((await alt.json()).slots.includes("2026-12-15T01:00:00.000Z"),duration===30);
 const book={action:"book",minutes:duration,start:slot,name:"Fixture",email:"fixture@example.invalid",phone:"5035550123",cents:1};
 const results=await Promise.all([send(testKey,book),send(testKey,book)]);
 assert.deepEqual(results.map(r=>r.status),duration===30?[200,409]:[200,200]);
 if(duration===30){
   assert.equal(checkoutCount,0);
   assert.equal(sql.prepare("SELECT duration_minutes FROM practice_manual_visits").get().duration_minutes,30);
 }else{
   assert.equal(checkoutCount,1);
   assert.equal((await results[1].json()).pending,true);
   assert.equal(messages.length,0);
   assert.equal((await webhook(checkout)).status,200); // No payment, no fulfillment.
   assert.equal(messages.length,0);
   assert.equal((await send(testKey,{action:"cancel"})).status,200);
   assert.equal(events.size,0);
   assert.equal((await send(testKey,book)).status,200);
   checkout={...checkout,status:"complete",payment_status:"paid"};
   assert.equal((await webhook({...checkout,amount_total:1})).status,503);
   assert.equal(messages.length,0);
   const paid=await webhook(checkout);assert.equal(paid.status,200,await paid.text());
   assert.equal((await webhook(checkout)).status,200);
   const pay=sql.prepare("SELECT amount_cents FROM practice_payments WHERE stripe_intent_id=?").get(checkout.payment_intent);
   assert.equal(pay.amount_cents,INVITE_PLANS["invite-"+duration].cents);
 }
 assert.equal(events.size,1);
 const event=[...events.values()][0];
 assert.equal(event.status,"confirmed");
 assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),duration*60000);
 assert.equal(messages.length,1);
 assert.deepEqual(messages[0].cc,["hello@masonpalmer.co"]);
 assert.match(messages[0].text,new RegExp(duration+"-minute"));
 assert.equal((await send(testKey,{action:"view"})).status,409);
});

for(const monthly of [false,true])test("60-minute package keeps its duration after redeeming a credit ("+(monthly?"installments":"prepaid")+")",async t=>{
 t.mock.timers.enable({apis:["Date"],now});
 const {sql,env}=fixture(monthly);
 // Make the paid fixture a real short-package ID without touching any real client.
 sql.exec("PRAGMA defer_foreign_keys=ON; BEGIN");
 const plan=monthly?"short-6-3":"short-6-full", id=plan+":cs_fixture";
 sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES(?,'client-a','cs_short',?,6)").run(id,plan);
 sql.prepare("UPDATE practice_bookings SET purchase_id=?").run(id);
 sql.prepare("UPDATE session_ledger SET purchase_id=?").run(id);
 sql.exec("COMMIT");
 assert.equal(await enableShortPackageLedger(env.PRACTICE_DB),true);
 assert.equal(await enableShortPackageLedger(env.PRACTICE_DB),true);
 const {events,messages}=calendarMock(t,monthly,true), proof=await selfPackageProof(env,first);
 const available=await worker.fetch(req(proof,{action:"view"}),env);
 assert.equal(available.status,200,await available.clone().text());
 assert.equal((await available.json()).durationMinutes,60);
 const booked=await worker.fetch(req(proof,{action:"book",slot,operation:nonce}),env);
 assert.equal(booked.status,200,await booked.clone().text());
 assert.equal((await booked.json()).remaining,4);
 const event=[...events.values()][0];
 assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),3600000);
 assert.match(messages[0].text,/You're booked for an in-person 60-minute massage with Mason\./);
});
test("all three public 60-minute Stripe prices are verified and each checkout holds one hour",async t=>{
 t.mock.timers.enable({apis:["Date"],now});
 const {env}=fixture();
 Object.assign(env,{PRACTICE_SHORT_BOOKING:"enabled",STRIPE_BOOKING_MODE:"live",STRIPE_WEBHOOK_SECRET:"whsec_fixture"});
 const events=new Map(), checkouts=[];
 const stripeFixture=(id,price)=>({id:price,product:"prod_fixture",livemode:true,currency:"usd",unit_amount:SHORT_CENTS[id],active:true,
   type:id==="short-6-3"?"recurring":"one_time",recurring:id==="short-6-3"?{interval:"month",interval_count:1}:null});
 t.mock.method(globalThis,"fetch",async (url,opts={})=>{
   if(url.includes("oauth2.googleapis.com"))return Response.json({access_token:"mock"});
   if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[...events.values()]});
   if(url.includes("/freeBusy")){const cal=JSON.parse(opts.body).items[0].id;return Response.json({calendars:{[cal]:{busy:[]}}});}
   if(url.endsWith("/events")&&opts.method==="POST"){const e=JSON.parse(opts.body);events.set(e.id,e);return Response.json(e);}
   if(url.includes("/events/")&&opts.method==="PATCH"){const eid=url.split("/events/")[1];return Response.json({...events.get(eid),...JSON.parse(opts.body)});}
   if(url.includes("/v1/prices/")){const entry=Object.entries(SHORT_PRICES).find(([,p])=>url.endsWith(p));return entry?Response.json(stripeFixture(...entry)):Response.json({}, {status:404});}
   if(url.endsWith("/v1/checkout/sessions")&&opts.method==="POST"){checkouts.push(Object.fromEntries(opts.body));return Response.json({id:"cs_live_mock"+checkouts.length,url:"https://checkout.stripe.com/c/pay/cs_live_mock"+checkouts.length});}
   throw Error("Unexpected mock route "+url);
 });
 const av=await worker.fetch(new Request(origin+"/api/booking/availability?minutes=60"),env);
 assert.equal(av.status,200,await av.clone().text());
 const data=await av.json();assert.equal(data.durationMinutes,60);assert.equal(data.shortAvailable,true);
 assert.deepEqual(data.plans.filter(p=>p.id.startsWith("short-")).map(p=>p.available),[true,true,true]);
 const ids=Object.keys(SHORT_PRICES);
 for(let i=0;i<ids.length;i++){
   const plan=ids[i],start=data.slots[i];
   const request=new Request(origin+"/api/booking/checkout",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({plan,start,first:"Fixture",last:"Name",email:"fixture@example.invalid",phone:"5035550123",pricingVersion:data.pricingVersion,installmentTerms:SHORT_TERMS})});
   const result=await worker.fetch(request,env);
   assert.equal(result.status,200,await result.clone().text());
   const params=checkouts[i], event=events.get(params["metadata[event]"]);
   assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),3600000);
   if(plan==="short-6-3"){
     assert.equal(params["line_items[0][price_data][unit_amount]"],"35000");
     assert.equal(params["metadata[installment_price]"],SHORT_PRICES[plan]);
     assert.match(params["custom_text[submit][message]"],/3 monthly payments of \$350\.00/);
   }else assert.equal(params["line_items[0][price]"],SHORT_PRICES[plan]);
 }
 env.PRACTICE_SHORT_BOOKING="disabled";
 const disabled=await (await worker.fetch(new Request(origin+"/api/booking/availability?minutes=60"),env)).json();
 assert.equal(disabled.shortAvailable,false);
 assert.equal(disabled.durationMinutes,90);
 assert.equal(disabled.plans.some(p=>p.id.startsWith("short-")),false);
 const rejected=await worker.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",
   headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({plan:"short-single",start:data.slots[0],
    name:"Fixture Name",email:"fixture@example.invalid",phone:"5035550123"})}),env);
 assert.equal(rejected.status,400);
 assert.equal(checkouts.length,3);
});

test("Stripe installment events notify the owner once for a matching paid website invoice",async t=>{
 t.mock.timers.enable({apis:["Date"],now});
 const {env,sql}=fixture(true);
 env.STRIPE_WEBHOOK_SECRET="whsec_fixture";env.PRACTICE_OWNER_CC_SINCE="2026-12-08T20:00:00Z";
 sql.exec("PRAGMA defer_foreign_keys=ON; BEGIN; UPDATE purchases SET stripe_session_id='cs_live_fixture'; UPDATE practice_fixed_installments SET checkout_session_id='cs_live_fixture'; COMMIT;");
 const {messages}=calendarMock(t);
 const body={id:"in_fixture",livemode:true,status:"paid",currency:"usd",amount_paid:50000,customer:"cus_fixture",
  parent:{subscription_details:{metadata:{booking_checkout_session:"cs_live_fixture",booking_installment_plan:"6-3"}}}};
 const post=async invoice=>{
  const timestamp=now/1000,raw=JSON.stringify({livemode:true,created:timestamp,type:"invoice.payment_succeeded",data:{object:invoice}});
  const signature=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(timestamp+"."+raw).digest("hex");
  return worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body:raw,headers:{"stripe-signature":"t="+timestamp+",v1="+signature}}),env);
 };
 assert.equal((await post({...body,customer:"cus_wrong"})).status,200);
 assert.equal(messages.length,0);
 const delivered=await post(body);assert.equal(delivered.status,200,await delivered.text());
 assert.equal((await post(body)).status,200);
 assert.equal(messages.length,1);assert.deepEqual(messages[0].to,["hello@masonpalmer.co"]);
 assert.match(messages[0].subject,/\$500\.00/);
});

test("shareable promo serves multiple guests, deduplicates emails, and isolates paid checkouts",async t=>{
 t.mock.timers.enable({apis:["Date"],now});
 const {env,sql,db}=fixture();
 Object.assign(env,{PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",STRIPE_BOOKING_MODE:"live",
   STRIPE_WEBHOOK_SECRET:"whsec_fixture",PRACTICE_INVITE_STRIPE:"enabled",PRACTICE_MASSAGE_PROMO:"enabled",PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",
   TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"test-only"});
 for(const f of ["0009_booking_sms_consent.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));
 const {events,messages}=calendarMock(t), original=globalThis.fetch;
 const sessions=new Map(), texts=[];
 await ensureCommunicationSchema(db);
 await saveBookingText(env,{body:bookingSmsDefault,enabled:true},now-1000);
 t.mock.method(globalThis,"fetch",async(url,opts={})=>{
   if(url.startsWith("https://api.twilio.com/")){texts.push(opts.body);return Response.json({sid:"SM"+"1".repeat(32)});}
   if(url.includes("/v1/prices/")){
     const id=url.split("/").at(-1), o=Object.values(INVITE_PLANS).find(p=>p.price===id);
     return Response.json({id,livemode:true,currency:"usd",type:"one_time",active:true,unit_amount:o.cents});
   }
   if(url.endsWith("/v1/checkout/sessions")&&opts.method==="POST"){
     const raw=opts.body, config=Object.values(INVITE_PLANS).find(p=>p.price===raw.get("line_items[0][price]"));
     assert.equal(raw.get("cancel_url"),origin+"/promo?returned=1");
     const id="cs_live_Promo"+(sessions.size+1);
     const session={id,mode:"payment",livemode:true,currency:"usd",amount_total:config.cents,status:"open",payment_status:"unpaid",
       url:"https://checkout.stripe.com/c/pay/"+id,created:now/1000,payment_intent:"pi_Promo"+(sessions.size+1),metadata:{}};
     for(const [k,v] of raw)if(k.startsWith("metadata["))session.metadata[k.slice(9,-1)]=v;
     sessions.set(id,session);return Response.json(session);
   }
   const sid=url.match(/checkout\/sessions\/(cs_live_Promo\d+)(\/expire)?$/);
   if(sid){const s=sessions.get(sid[1]);if(sid[2])s.status="expired";return Response.json(s);}
   if(url.includes("/events/")&&["PATCH","DELETE"].includes(opts.method)){
     const id=url.split("/events/")[1],event=events.get(id);
     if(!event)return Response.json({}, {status:404});
     if(opts.method==="DELETE"){events.delete(id);return new Response(null,{status:204});}
     const next={...event,...JSON.parse(opts.body)};events.set(id,next);return Response.json(next);
   }
   return original(url,opts);
 });
 const guest=(i)=>String(i).repeat(64);
 const send=(action,access,body={},site=origin)=>worker.fetch(req(null,{action,access,...body},site,"/api/booking/promo"),env);
 const payload=(email,minutes,start)=>({email,minutes,start,first:"Promo",last:"Guest",phone:"5035550123"});
 const parsed=async r=>{const d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;};
 assert.equal((await send("view",guest(1),{},"https://other.invalid")).status,404);
 const available=await parsed(await send("view",guest(1)));
 assert.ok(available.slots.includes(slot));assert.equal(available.offers.length,3);assert.equal(available.smsOptInEnabled,true);
 for(const invalid of [{phone:""},{email:""},{first:" "},{last:""},{first:null,last:null,name:"Legacy Name"}]){
   assert.equal((await send("book",guest(1),{...payload("bad@example.invalid",30,slot),...invalid})).status,400);
   const checkout=await worker.fetch(req(null,{...payload("bad@example.invalid",30,slot),plan:"single",...invalid},origin,"/api/booking/checkout"),env);
   assert.equal(checkout.status,400);
 }
 assert.equal(events.size,0);
 const [free1,free2]=await Promise.all([
   send("book",guest(1),{...payload("first@example.invalid",30,slot),smsOptIn:true}),
   send("book",guest(2),payload("second@example.invalid",30,"2026-12-14T19:00:00.000Z"))
 ]);
 assert.equal((await parsed(free1)).minutes,30);
 assert.equal((await parsed(free2)).minutes,30);
 assert.equal((await send("book",guest(3),payload("FIRST@example.invalid",60,"2026-12-15T18:00:00.000Z"))).status,409);
 assert.equal(messages.length,2);
 assert.equal(texts.length,1);assert.equal(texts[0].get("To"),"+15035550123");
 assert.match(texts[0].get("Body"),/https:\/\/masonpalmer\.co\/intake/);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_promo_sms_consent").get().n,1);
 const pay1=await parsed(await send("book",guest(4),payload("paid1@example.invalid",60,"2026-12-15T18:00:00.000Z")));
 const pay2=await parsed(await send("book",guest(5),{...payload("paid2@example.invalid",90,"2026-12-15T20:00:00.000Z"),smsOptIn:true}));
 assert.notEqual(pay1.url,pay2.url);
 assert.equal((await parsed(await send("view",guest(4)))).url,pay1.url);
 assert.equal((await parsed(await send("cancel",guest(6)))).url,undefined);
 assert.equal((await send("book",guest(6),payload("paid2@example.invalid",90,"2026-12-16T20:00:00.000Z"))).status,409);
 assert.equal(messages.length,2,"Unpaid stays a calendar hold only");
 await parsed(await send("cancel",guest(4)));
 assert.equal((await parsed(await send("view",guest(5)))).url,pay2.url);
 const s=sessions.get("cs_live_Promo2");
 s.status="complete";s.payment_status="paid";
 const ts=Date.now()/1000,body=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object:s}});
 const sig=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(ts+"."+body).digest("hex");
 const webhook=()=>worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body,headers:{"stripe-signature":"t="+ts+",v1="+sig}}),env);
 await parsed(await webhook());await parsed(await webhook());
 assert.equal(texts.length,2,"one free and one paid text; no duplicate on webhook replay");
 assert.match(texts[1].get("Body"),/https:\/\/masonpalmer\.co\/intake/);
 assert.equal(sql.prepare("SELECT amount_cents FROM practice_payments WHERE stripe_intent_id=?").get(s.payment_intent).amount_cents,15000);
 assert.equal(events.get(s.metadata.event).status,"confirmed");
 assert.equal((await parsed(await send("view",guest(5)))).resetAccess,true);
 assert.equal((await send("book",guest(6),payload("paid2@example.invalid",30,"2026-12-16T20:00:00.000Z"))).status,409);
});

test("legacy landing page redirects to the canonical promo and preserves a Stripe return",async()=>{
 const r=await worker.fetch(new Request(origin+"/book/promo/?returned=1"),{});
 assert.equal(r.status,302);assert.equal(r.headers.get("Location"),origin+"/promo?returned=1");
});

for(const removed of [false,true])test(removed?"a deleted promo never retries its pending confirmation":"free promo confirmation recovers one provider failure without booking twice",async t=>{
 t.mock.timers.enable({apis:["Date"],now});
 const {env,sql}=fixture();
 Object.assign(env,{PRACTICE_QUICK_BOOKING:"enabled", PRACTICE_QUICK_CHANGES:"enabled",
   PRACTICE_MASSAGE_PROMO:"enabled",PRACTICE_OWNER_CC_SINCE:"2026-12-08T20:00:00Z"});
 for(const file of ["0026_comped_admin_visits.sql","0027_admin_visit_phone.sql","0028_manual_visit_intake.sql"])
   sql.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const {events,postPaths}=calendarMock(t),original=globalThis.fetch,mail=[];
 t.mock.method(globalThis,"fetch",async (url,opts)=>{
    if(url==="https://api.resend.com/emails"){
      mail.push({payload:JSON.parse(opts.body),key:opts.headers["Idempotency-Key"]});
      return mail.length===1?new Response("temporarily unavailable",{status:503}):Response.json({id:"mail-recovered"});
    }
    return original(url,opts);
 });
 const request=()=>req(null,{action:"book",access:"1".repeat(64),minutes:30,start:slot,first:"Fixture",last:"Client",
    email:"promo@example.invalid",phone:"5035550123"},origin,"/api/booking/promo");
 const first=await worker.fetch(request(),env);
 assert.equal(first.status,200,await first.clone().text());
 assert.equal((await first.json()).emailAccepted,false);
 assert.equal(sql.prepare("SELECT mail_state FROM practice_manual_visits").get().mail_state,"pending");
 assert.equal((await worker.fetch(request(),env)).status,409);
 assert.equal(events.size,1);assert.equal(postPaths.length,1);assert.equal(mail.length,1);
 assert.deepEqual(mail[0].payload.cc,["hello@masonpalmer.co"]);
 assert.match(mail[0].payload.text,/https:\/\/masonpalmer.co\/intake/);
 assert.match(mail[0].payload.html,/href="https:\/\/masonpalmer.co\/intake"/);
 assert.match(mail[0].payload.text,/You're booked for an introductory 30-minute massage with Mason\./);
 assert.equal((await worker.fetch(new Request(origin+"/api/booking/retry-promo-email",{method:"POST"}),env)).status,404);
 const wake=async()=>{
   const tasks=[];await worker.scheduled(null,env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);
 };
 await wake();assert.equal(mail.length,1);
 if(removed)events.clear();
 t.mock.timers.tick(5*60000);await wake();await wake();
 if(removed){
   assert.equal(mail.length,1);
   assert.equal(sql.prepare("SELECT attempts FROM practice_promo_mail_retries").get().attempts,0);
   assert.equal(sql.prepare("SELECT mail_state FROM practice_manual_visits").get().mail_state,"pending");
   assert.equal(postPaths.length,1);
   return;
 }
 assert.equal(mail.length,2);assert.deepEqual(mail[0],mail[1]);
 assert.equal(sql.prepare("SELECT mail_state FROM practice_manual_visits").get().mail_state,"accepted");
 assert.equal(events.size,1);assert.equal(postPaths.length,1);
});

test("imported credits recover privately and self-book exactly once without Stripe",async t=>{
 t.mock.timers.enable({apis:["Date"],now});const {sql,env,db}=fixture();const {postPaths,messages}=calendarMock(t);
 const original=globalThis.fetch;let stripeCalls=0;
 t.mock.method(globalThis,"fetch",async(url,opts={})=>{if(url.includes("api.stripe.com"))stripeCalls++;return original(url,opts);});
 const id="73ce1d54-f73e-4895-9dbd-20cbea2f0763",email="legacy@example.invalid",pkg="legacy-90:"+id;
 await saveLegacyClient(db,{id,first:"Legacy",last:"Client",email,phone:"+15035550123",credits:2});
 const recoveryTasks=[],recover=mail=>worker.fetch(req(null,{email:mail},origin,"/api/booking/package/recovery"),env,{waitUntil:p=>recoveryTasks.push(p)});
 for(const mail of [email,"unknown@example.invalid",email])assert.deepEqual(await (await recover(mail)).json(),{ok:true});
 await Promise.all(recoveryTasks);assert.equal(messages.length,1);assert.deepEqual(messages[0].to,[email]);
 const proof=messages[0].text.match(/\/book\/package\/#([^\s]+)/)[1];
 assert.equal(await readSelfPackageProof(env,proof,now),legacyRecoveryId(pkg));
 const view=await (await worker.fetch(req(proof,{action:"view"}),env)).json();
 assert.equal(view.remaining,2);assert.equal(view.expires,null);assert.ok(view.slots.includes(slot));
 const attempt=()=>worker.fetch(req(proof,{action:"book",slot,operation:nonce}),env);
 const a=await attempt();assert.equal(a.status,200,await a.clone().text());assert.equal((await a.json()).remaining,1);
 const b=await attempt();assert.equal(b.status,200);assert.equal((await b.json()).remaining,1);
 assert.equal(postPaths.length,1);assert.equal(stripeCalls,0);assert.equal(messages.length,2);
 assert.equal(sql.prepare("SELECT count(*) n FROM session_ledger WHERE purchase_id=?").get(pkg).n,1);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_payments").get().n,1,"No fabricated payment");
 const no=await selfPackageProof(env,"l"+"0".repeat(32));
 assert.equal((await worker.fetch(req(no,{action:"view"}),env)).status,404);
});

test("client portal verifies once, remembers a device, restricts packages, decrements credit, signs out",async t=>{
 t.mock.timers.enable({apis:["Date"],now});const {sql,env,db}=fixture();const {postPaths,messages}=calendarMock(t);
 const id="73ce1d54-f73e-4895-9dbd-20cbea2f0763",email="portal@example.invalid",pkg="legacy-90:"+id;
 await saveLegacyClient(db,{id,first:"Portal",last:"Client",email,phone:"+15035550123",credits:2});
 let cookie="",tasks=[];
 const p=(data,site=origin,withCookie=true)=>worker.fetch(new Request(origin+"/api/client-portal",{method:"POST",headers:{Origin:site,"Content-Type":"application/json",...(withCookie&&cookie?{Cookie:cookie}:{})},body:JSON.stringify(data)}),env,{waitUntil:x=>tasks.push(x)});
 assert.equal((await p({action:"account"})).status,401);
 assert.equal((await p({action:"request",email},"https://other.invalid")).status,400);
 for(const e of [email,"unknown@example.invalid"])assert.deepEqual(await (await p({action:"request",email:e})).json(),{ok:true});
 await Promise.all(tasks);assert.equal(messages.length,1);assert.equal(messages[0].to[0],email);
 const token=messages[0].text.match(/#login=([a-f0-9]{64})/)[1];
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_client_portal_links WHERE token_hash=?").get(token).n,0);
 const verified=await p({action:"verify",token});
 assert.equal(verified.status,200,await verified.clone().text());
 const set=verified.headers.get("Set-Cookie");assert.match(set,/HttpOnly/);assert.match(set,/Secure/);assert.match(set,/SameSite=Lax/);assert.match(set,/Max-Age=2592000/);
 cookie=set.split(";")[0];assert.equal((await p({action:"verify",token})).status,401);
 const account=await (await p({action:"account"})).json();assert.equal(account.firstName,"Portal");
 assert.deepEqual(account.packages,[{id:legacyRecoveryId(pkg),remaining:2,minutes:90,expires:null}]);
 assert.equal((await p({action:"view",packageId:first})).status,404);
 assert.equal((await p({action:"view",packageId:legacyRecoveryId(pkg)},origin,false)).status,401);
 const view=await (await p({action:"view",packageId:legacyRecoveryId(pkg)})).json();assert.ok(view.slots.includes(slot));
 const book=()=>p({action:"book",packageId:legacyRecoveryId(pkg),slot,operation:nonce});
 const result=await book();assert.equal(result.status,200,await result.clone().text());assert.equal((await result.json()).remaining,1);
 assert.equal((await (await book()).json()).remaining,1);assert.equal(postPaths.length,1);
 assert.equal((await (await p({action:"account"})).json()).packages[0].remaining,1);
 assert.equal(sql.prepare("SELECT count(*) n FROM session_ledger WHERE purchase_id=?").get(pkg).n,1);
 assert.equal((await p({action:"logout"})).status,200);assert.equal((await p({action:"account"})).status,401);
});
test("portal sign-in expires and does not disclose account existence",async t=>{
 t.mock.timers.enable({apis:["Date"],now});const {env}=fixture();const {messages}=calendarMock(t);const tasks=[];
 const p=data=>worker.fetch(req(null,data,origin,"/api/client-portal"),env,{waitUntil:x=>tasks.push(x)});
 assert.deepEqual(await (await p({action:"request",email:"fixture@example.invalid"})).json(),{ok:true});
 await Promise.all(tasks);const token=messages[0].text.match(/#login=([a-f0-9]{64})/)[1];
 t.mock.timers.tick(16*60000);assert.equal((await p({action:"verify",token})).status,401);
});
