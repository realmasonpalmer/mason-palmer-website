import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFile} from "node:fs/promises";
const source=await readFile(new URL("../worker.js",import.meta.url),"utf8");
const moduleURL="data:text/javascript;base64,"+Buffer.from(source+"\nexport {checkoutConfig, validStripePrice, installmentStop};").toString("base64");
const {BookingLock,checkoutConfig,validStripePrice,installmentStop}=await import(moduleURL);
globalThis.crypto ??= webcrypto;
const ids = Object.fromEntries(["single","6-full","6-2","6-3","12-full","12-2","12-3"].map((k,i)=>[k,"price_FAKE"+i]));
const config = { STRIPE_BOOKING_MODE:"live", STRIPE_SECRET_KEY:"rk_live_FAKE", STRIPE_WEBHOOK_SECRET:"whsec_FAKE", STRIPE_LIVE_PRICE_IDS:JSON.stringify(ids), BOOKING_LOCK:{} };
const single = {active:true, livemode:true, currency:"usd", unit_amount:25000, type:"one_time", recurring:null};
test("production requires all seven unique live references, webhook, lock and an explicitly live key",()=>{
  assert.deepEqual(checkoutConfig(config),{live:true,priceIds:ids});
  for (const patch of [{BOOKING_LOCK:null},{STRIPE_SECRET_KEY:"sk_test_FAKE"},{STRIPE_BOOKING_MODE:null},{STRIPE_WEBHOOK_SECRET:null},{STRIPE_LIVE_PRICE_IDS:"{}"},{STRIPE_LIVE_PRICE_IDS:JSON.stringify({...ids,"6-2":ids.single})}]) assert.equal(checkoutConfig({...config,...patch}),null);
  assert.equal(checkoutConfig({...config,STRIPE_BOOKING_MODE:"sandbox",STRIPE_SECRET_KEY:"sk_test_FAKE"}).live,false);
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
test("checkout retains the first overlapping Calendar hold and rejects the other",async ()=>{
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
      assert.ok(+init.body.get("expires_at")>Date.now()/1000+1800);
      return Response.json({id:"cs_fake",url:"https://example.invalid"});
    }
    throw new Error("Unexpected mock route");
  };
  const now=Date.now();
  const la=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",hour:"numeric",hourCycle:"h23"});
  const start=Array.from({length:8*24},(_,i)=>new Date(Math.floor(now/3600000)*3600000+48*3600000+i*3600000)).find(t=>{const p=Object.fromEntries(la.formatToParts(t).map(x=>[x.type,x.value]));return ["Mon","Tue","Wed"].includes(p.weekday)&&p.hour==="11";});
  const req=(ms)=>new Request("https://example.invalid/api/booking/checkout",{method:"POST",body:JSON.stringify({plan:"single",name:"Sample",email:"sample@example.invalid",start:new Date(+start+ms).toISOString()})});
  try {
    const lock=new BookingLock(null,env);
    const resp=await Promise.all([lock.fetch(req(0)),lock.fetch(req(0))]);
    assert.deepEqual(resp.map(r=>r.status),[200,409]);
    assert.equal(stripeSessions,1);
    assert.equal(holds.length,1);
  } finally {globalThis.fetch=originalFetch;}
});
test("rejects invalid webhook signatures and ignores signed unrelated payments",async ()=>{
  const {default:worker}=await import(moduleURL);
  const {createHmac}=await import("node:crypto");
  const payload=JSON.stringify({type:"checkout.session.completed",data:{object:{status:"complete",payment_status:"paid",metadata:{flow:"unrelated"}}}});
  const now=Math.floor(Date.now()/1000);
  const signed=(part)=>new Request("https://example.invalid/api/stripe/webhook",{method:"POST",body:payload,headers:{"stripe-signature":`t=${now},v1=${part}`}});
  const mac=createHmac("sha256",config.STRIPE_WEBHOOK_SECRET).update(now+"."+payload).digest("hex");
  assert.equal((await worker.fetch(signed("0".repeat(64)),config)).status,400);
  const result=await worker.fetch(signed(mac),config);
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{received:true});
});
