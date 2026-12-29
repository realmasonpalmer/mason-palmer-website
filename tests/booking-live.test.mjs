import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFile} from "node:fs/promises";
const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const moduleURL="data:text/javascript;base64,"+Buffer.from(source+"\nexport {checkoutConfig, validStripePrice, installmentStop, confirm, launchCheck, slotOk, adminFlexibleSlot};").toString("base64");
const {BookingLock,checkoutConfig,validStripePrice,installmentStop,confirm,launchCheck,slotOk,adminFlexibleSlot}=await import(moduleURL);
globalThis.crypto ??= webcrypto;
const origin = "https://masonpalmer.co";
const ids = {single:"price_1UkEOK1iTSsvutijxtyYEIht"};
const config = { STRIPE_BOOKING_MODE:"live", STRIPE_SECRET_KEY:"rk_live_FAKE", STRIPE_WEBHOOK_SECRET:"whsec_FAKE", RESEND_API_KEY:"re_FAKE", BOOKING_LOCK:{}, GOOGLE_SERVICE_ACCOUNT_JSON:"test" };
const single = {active:true, livemode:true, currency:"usd", unit_amount:25000, type:"one_time", recurring:null};
test("production opens only the single session and fails closed without exact live settings",()=>{
  assert.deepEqual(checkoutConfig(config),{live:true,priceIds:ids});
  for (const patch of [{BOOKING_LOCK:null},{STRIPE_SECRET_KEY:"sk_test_FAKE"},{STRIPE_BOOKING_MODE:null},{STRIPE_WEBHOOK_SECRET:null},{RESEND_API_KEY:null},{GOOGLE_SERVICE_ACCOUNT_JSON:null},{GOOGLE_CALENDAR_ID:"sandbox@example.invalid"}]) assert.equal(checkoutConfig({...config,...patch}),null);
});
test("Stripe cannot be sent a wrong amount, mode, currency or interval",()=>{
  assert.equal(validStripePrice(single,"single",checkoutConfig(config)),true);
  for (const patch of [{unit_amount:24999},{livemode:false},{active:false},{currency:"eur"}]) assert.equal(validStripePrice({...single,...patch},"single",checkoutConfig(config)),false);
  const monthly={...single,unit_amount:123000,type:"recurring",recurring:{interval:"month",interval_count:1}};
  assert.equal(validStripePrice(monthly,"12-2",checkoutConfig(config)),true);
  assert.equal(validStripePrice({...monthly,recurring:{interval:"year",interval_count:1}},"12-2",checkoutConfig(config)),false);
});
test("installments stop before the extra charge even for month-end anchors",()=>{
  const t=Date.parse("2027-01-31T16:00:00Z")/1000;
  assert.equal(new Date(installmentStop(t,2)*1000).toISOString(),"2027-03-31T15:00:00.000Z");
  assert.equal(new Date(installmentStop(t,3)*1000).toISOString(),"2027-04-30T15:00:00.000Z");
});
test("a date past 30 days checks out once and an overlapping or out-of-range hold is rejected",async ()=>{
  const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
  const private_key = "-----BEGIN PRIVATE KEY-----\n"+Buffer.from(await crypto.subtle.exportKey("pkcs8",pair.privateKey)).toString("base64")+"\n-----END PRIVATE KEY-----";
  const env={...config,GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key,client_email:"sample@example.invalid"})};
  const holds=[];
  let stripeSessions=0; const sentMail=[];
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async (url,init={})=>{
    if(url.includes("oauth2.googleapis.com")) return Response.json({access_token:"FAKE"});
    if(url.includes("gmail.googleapis.com")) { sentMail.push(JSON.parse(init.body).raw); return Response.json({id:"m1"}); }
    if(url.endsWith("/freeBusy")) {
      const {items}=JSON.parse(init.body);
      return Response.json({calendars:{[items[0].id]:{busy:holds.map(x=>({start:x.start.dateTime,end:x.end.dateTime}))}}});
    }
    if(url.includes("/events") && init.method==="POST") { const ev=JSON.parse(init.body);holds.push(ev);return Response.json(ev); }
    if(url.includes("/events/") && init.method==="PATCH") return Response.json({id:holds[0]?.id});
    if(url.endsWith("/prices/"+ids.single)) return Response.json(single);
    if(url.endsWith("/checkout/sessions")) {
      stripeSessions++;
      assert.equal(init.body.get("line_items[0][price]"),ids.single);
      assert.equal(init.body.get("payment_method_types[0]"),"card");
      assert.equal(init.body.has("metadata[note]"),false);
      assert.equal(init.body.get("payment_intent_data[setup_future_usage]"),"off_session");
      assert.match(init.body.get("custom_text[submit][message]"),/Your time is held for about 30 minutes\. Stripe will securely save your card\. It is only charged for future visits or plans you approve\.$/);
      assert.ok(+init.body.get("expires_at")>Date.now()/1000+1800);
      return Response.json({id:"cs_fake",url:"https://example.invalid"});
    }
    throw new Error("Unexpected mock route");
  };
  const now=Date.now();
  const la=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",hour:"numeric",hourCycle:"h23"});
  const start=Array.from({length:8*24},(_,i)=>new Date(Math.floor(now/3600000)*3600000+45*24*3600000+i*3600000)).find(t=>{const p=Object.fromEntries(la.formatToParts(t).map(x=>[x.type,x.value]));return ["Mon","Tue","Wed"].includes(p.weekday)&&p.hour==="10";});
  const req=(ms,plan="single",phone="(503) 555-0123")=>new Request(origin+"/api/booking/checkout",{method:"POST",body:JSON.stringify({plan,first:"Sample",last:"Client",email:"sample@example.invalid",phone,note:"Private calendar note",start:new Date(+start+ms).toISOString()})});
  try {
    const lock=new BookingLock(null,env);
    assert.equal((await lock.fetch(req(0,"6-full"))).status,400);
    assert.equal((await lock.fetch(req(0,"single",""))).status,400);
    assert.equal((await lock.fetch(req(56*86400000))).status,409);
    assert.equal(stripeSessions,0);
    const resp=await Promise.all([lock.fetch(req(0)),lock.fetch(req(0))]);
    assert.deepEqual(resp.map(r=>r.status),[200,409]);
    assert.equal(stripeSessions,1);
    assert.equal(holds.length,1);
    assert.doesNotMatch(holds[0].description||"",/Private calendar note/);
  } finally {globalThis.fetch=originalFetch;}
});
test("rejects invalid webhook signatures and ignores signed unrelated payments",async ()=>{
  const {default:worker}=await import(moduleURL);
  const {createHmac}=await import("node:crypto");
  const payload=JSON.stringify({type:"checkout.session.completed",data:{object:{status:"complete",payment_status:"paid",metadata:{flow:"unrelated"}}}});
  const now=Math.floor(Date.now()/1000);
  const signed=(part)=>new Request(origin+"/api/stripe/webhook",{method:"POST",body:payload,headers:{"stripe-signature":`t=${now},v1=${part}`}});
  const mac=createHmac("sha256",config.STRIPE_WEBHOOK_SECRET).update(now+"."+payload).digest("hex");
  const lock=new BookingLock(null,config);
  const env={...config,BOOKING_LOCK:{idFromName:()=>1,get:()=>lock}};
  assert.equal((await worker.fetch(signed("0".repeat(64)),env)).status,400);
  const result=await worker.fetch(signed(mac),env);
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{received:true});
});

test("paid confirmation persists each Resend success and retries only the remaining message",async t=>{
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey }=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
  const env={...config,GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"calendar@example.invalid"})};
  const id="cs_live_mock", event="a".repeat(32);
  const session={id,livemode:true,mode:"payment",status:"complete",payment_status:"paid",amount_total:25000,currency:"usd",created:1796760000,
    metadata:{flow:"masonpalmer-co-massage-v1",plan:"single",event,start:"2026-12-29T17:00:00Z",name:"Example Client",email:"client@example.invalid",note:"PRIVATE DO NOT SEND"}};
  let rec={id:event,status:"tentative",extendedProperties:{private:{booking:"hold",stripe:id}},description:"Private note retained"};
  const sends=[];
  t.mock.method(console,"error",()=>{});
  t.mock.method(globalThis,"fetch",async (url,init={})=>{
    if(url.includes("oauth2.googleapis.com")) return Response.json({access_token:"FAKE"});
    if(url.endsWith("/events/"+event)){if(init.method==="PATCH")rec={...rec,...JSON.parse(init.body)};return Response.json(rec);}
    if(url==="https://api.resend.com/emails"){
      const body=JSON.parse(init.body); sends.push(body);
      assert.match(init.headers["Idempotency-Key"],/^live-booking\/[a-f]{32}\/(client|owner)Sent$/);
      if(sends.length===2) return new Response("temporary",{status:503});
      return Response.json({id:"sent"});
    }
    assert.fail("Unexpected mock route");
  });
  assert.deepEqual(await confirm(env,{...session,livemode:false}),{status:"not_found"});
  await assert.rejects(confirm(env,{...session,amount_total:100}),/paid_session_mismatch/);
  assert.equal((await confirm(env,session,{notifyClient:false})).status,"confirmed");
  assert.equal(sends.length,0);
  await assert.rejects(confirm(env,session),/booking_confirmation_email_pending/);
  assert.equal(sends.length,2);
  assert.equal(sends[0].from,"Mason Palmer <hello@bookings.masonpalmer.co>");
  assert.equal(sends[0].reply_to,"hello@masonpalmer.co");
  assert.deepEqual(sends[0].to,["client@example.invalid"]);
 for (const body of [sends[0].text,sends[0].html]) {
   assert.match(body,/second floor of the Waterborne Apartments/i);
   assert.match(body,/street parking is usually available nearby on SE Miller Street/i);
 }
  assert.equal(sends[0].attachments[0].filename,"invite.ics");
  assert.deepEqual(sends[1].to,["hello@masonpalmer.co"]);
  assert.doesNotMatch(JSON.stringify(sends),/PRIVATE DO NOT SEND/);
  assert.equal((await confirm(env,session)).status,"confirmed");
  assert.equal((await confirm(env,session)).status,"confirmed");
  assert.equal(sends.length,3);
  assert.equal(rec.description,"Private note retained");
});
test("launch check responds as not found without authorization or when bookings are open",async()=>{
  const path = new URL(origin+"/api/booking/launch-check");
  const req = new Request(path, {method:"POST"});
  assert.equal((await launchCheck(req,config,path)).status,404);
  assert.equal((await launchCheck(req,{...config,STRIPE_BOOKING_MODE:"off",BOOKING_PREFLIGHT_SHA256:"b".repeat(64)},path)).status,404);
});

test("Pacific booking hours shift to 10–6, including after daylight saving",()=>{
  for(const [date,shift] of [["2027-01-11",8],["2027-07-12",7]]){
    const midnight=Date.parse(date+"T00:00:00Z")+shift*3600000;
    const now=midnight-86400000;
    const t=h=>midnight+h*3600000;
    assert.deepEqual(Array.from({length:10},(_,i)=>i+8).filter(h=>slotOk(t(h),[],now)),[10,12,14,16]);
    assert.equal(slotOk(t(10)+86400000*3,[],now),false);
    assert.equal(slotOk(t(16),[[t(17),t(17.5)]],now),false);
    assert.equal(adminFlexibleSlot(t(9.5),[],now,30*60000),false);
    assert.equal(adminFlexibleSlot(t(17),[],now,30*60000),true);
    assert.equal(adminFlexibleSlot(t(17.5),[],now,30*60000),false);
    assert.equal(adminFlexibleSlot(t(16.5),[],now),false);
  }
});
