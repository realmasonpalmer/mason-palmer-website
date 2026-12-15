import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHmac,generateKeyPairSync} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {ensureCommunicationSchema} from "../src/admin-communications.mjs";
import {bookingSmsDefault,saveBookingText} from "../src/appointment-confirmation-sms.mjs";

test("a replayed paid booking webhook claims one client email and one opted-in SMS",async t=>{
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
   PRACTICE_DB:db,PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),
   TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"fake",PRACTICE_OWNER_CC_SINCE:"2020-01-01T00:00:00Z"};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 const now=Math.floor(Date.now()/1000), start=new Date(Date.now()+7*86400000).toISOString(), id="cs_live_embeddedfixture", event="c".repeat(32);
 const consented=(now-5)*1000, phone="+15035550123", to="customer@example.invalid";
 assert.equal(await saveBookingText(env,{body:bookingSmsDefault,enabled:true},consented-1000),true);
 let record={id:event,status:"tentative",start:{dateTime:start},extendedProperties:{private:{booking:"hold",stripe:id,smsPhone:phone,smsVersion:"booking-sms-v2",smsAt:new Date(consented).toISOString()}}};
 const email=[], sms=[];
 t.mock.method(globalThis,"fetch",async(url,input={})=>{
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"fake"});
  if(url.endsWith("/events/"+event)){
   if(input.method==="PATCH")record={...record,...JSON.parse(input.body)};
   return Response.json(record);
  }
  if(url==="https://api.resend.com/emails"){email.push(JSON.parse(input.body));return Response.json({id:"resend-mock-id"});}
  if(url.startsWith("https://api.twilio.com/")){sms.push(Object.fromEntries(input.body));return Response.json({sid:"SM"+"d".repeat(32)});}
  throw Error("Unexpected fetch: "+url);
 });
 const payment={id,livemode:true,ui_mode:"embedded",mode:"payment",status:"complete",payment_status:"paid",amount_total:25000,currency:"usd",
   created:now,payment_intent:"pi_fixture",metadata:{flow:"masonpalmer-co-massage-v1",plan:"single",event,start,name:"Sample Customer",email:to}};
 const message=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object:payment}});
 const mac=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(now+"."+message).digest("hex");
 for(let attempt=0;attempt<2;attempt++){
  const r=await worker.fetch(new Request("https://masonpalmer.co/api/stripe/webhook",{method:"POST",body:message,headers:{"stripe-signature":"t="+now+",v1="+mac}}),env);
  assert.equal(r.status,200);
 }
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
