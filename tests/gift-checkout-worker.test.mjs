import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co";
test("standalone checkout becomes one delivered gift only after a verified paid webhook",async t=>{
 const sql=new DatabaseSync(":memory:");
 sql.exec(await readFile(new URL("../migrations/0025_gift_card_ledger.sql",import.meta.url),"utf8"));
 const db={prepare(q){const x=sql.prepare(q);return {first:async()=>x.get(),bind(...a){return {first:async()=>x.get(...a),run:async()=>({meta:{changes:x.run(...a).changes}})};}}}};
 const env={PRACTICE_DB:db,STRIPE_SECRET_KEY:"rk_live_SYNTHETIC",STRIPE_WEBHOOK_SECRET:"whsec_SYNTHETIC",RESEND_API_KEY:"re_SYNTHETIC",PRACTICE_GIFT_PURCHASE:"enabled",PRACTICE_OWNER_CC_SINCE:"2025-01-01T00:00:00Z"};
 env.BOOKING_LOCK={idFromName:x=>x,get:()=>new BookingLock(null,env)};
 const calls=[],emails=[];
 t.mock.method(globalThis,"fetch",async(url,options)=>{
  if(url==="https://api.stripe.com/v1/checkout/sessions"){
   calls.push(Object.fromEntries(options.body));
   return Response.json({id:"cs_live_SYNTHETIC",url:"https://checkout.stripe.com/mock"});
  }
  if(url==="https://api.resend.com/emails"){
   emails.push(JSON.parse(options.body));return Response.json({id:"synthetic-email"});
  }
  throw Error("Unexpected provider call");
 });
 const purchase=new Request(origin+"/api/gift-card",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({sku:"500",attempt:"11111111-1111-1111-1111-111111111111"})});
 assert.equal((await worker.fetch(purchase,env)).status,200);
 assert.equal(calls[0]["line_items[0][price_data][unit_amount]"],"50000");
 assert.equal(calls[0]["metadata[gift_sku]"],"500");assert.equal(emails.length,0);
 const send=async paid=>{
  const raw=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object:{
    ...{id:"cs_live_SYNTHETIC",payment_intent:"pi_SYNTHETIC",currency:"usd",mode:"payment",status:"complete",livemode:true,amount_total:50000,created:Math.floor(Date.now()/1000)},
    payment_status:paid?"paid":"unpaid",metadata:{gift_sku:"500",flow:"masonpalmer-co-gift-card-v1"},customer_details:{email:"test@example.invalid"}
  }}});
  const time=Math.floor(Date.now()/1000);
  const sig=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(time+"."+raw).digest("hex");
  return worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",headers:{"Stripe-Signature":`t=${time},v1=${sig}`},body:raw}),env);
 };
 assert.equal((await send(false)).status,200);assert.equal(emails.length,0);
 assert.equal((await send(true)).status,200);assert.equal((await send(true)).status,200);
 assert.equal(emails.length,1);assert.match(emails[0].html,/MP-/);assert.deepEqual(emails[0].cc,["hello@masonpalmer.co"]);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_gift_cards").get().n,1);
});
