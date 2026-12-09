import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {codeMatches, reserveOffer, bindOffer, clearOffer, validPaidOffer, pricedBooking, OFFER_ID} from "../src/first-visit-offer.mjs";
import {verifiedGift} from "../src/gift-card-cart.mjs";
const id="cs_live_TestCheckout",email="sample@example.invalid";
const fixture=()=>{
  const db=new DatabaseSync(":memory:");
  for(const filename of ["0001_practice","0004_single_booking_admin","0005_admin_refunds","0006_admin_scheduling","0015_admin_quick_booking","0016_admin_manual_changes","0029_first_visit_offer"]){
    // The production view can refer to tables from other migrations; the offer does not use that view.
    db.exec(readFileSync(new URL("../migrations/"+filename+".sql",import.meta.url),"utf8"));
  }
  const d1={prepare:sql=>({bind:(...args)=>({
    first:async()=>db.prepare(sql).get(...args),
    run:async()=>({meta:db.prepare(sql).run(...args)}),
  })})};
  return {db,d1};
};
test("configured code normalizes case; missing and invalid codes fail closed",()=>{
  const env={PRACTICE_FIRST_VISIT_CODE:"TESTOFFER"};
  assert.equal(codeMatches(env," testoffer "),true);
  assert.equal(codeMatches(env,"testoffeR1"),false);
  assert.equal(codeMatches(env,"testoffex"),false);
  assert.equal(codeMatches({},""),false);
});
test("offer is reserved once, bound to its exact checkout, and reusable only after Stripe expiry",async()=>{
  const {d1}=fixture(), now=Date.now();
  const events=await Promise.all(["eventA","eventB"].map(event=>reserveOffer(d1,email,event,now,()=>assert.fail())));
  assert.deepEqual(events,[true,false]);
  await bindOffer(d1,"eventA",id);
  const m={event:"eventA",booking_offer:OFFER_ID,email};
  assert.equal(await validPaidOffer(d1,{id,metadata:m}),true);
  assert.equal(await validPaidOffer(d1,{id,metadata:{...m,email:"wrong@example.invalid"}}),false);
  assert.equal(await reserveOffer(d1,email,"eventB",now+9e6,async()=>({id,status:"complete",payment_status:"paid"})),false);
  assert.equal(await reserveOffer(d1,email,"eventB",now+9e6,async()=>({id,status:"open",payment_status:"unpaid"})),false);
  assert.equal(await reserveOffer(d1,email,"eventB",now+9e6,async()=>({id,status:"expired",payment_status:"unpaid"})),true);
  await clearOffer(d1,"eventA",id);
  assert.equal(await reserveOffer(d1,email,"eventC",now+9e6,()=>assert.fail()),false);
});
test("prior paid purchases and confirmed manual appointments are ineligible",async()=>{
  const {db,d1}=fixture();
  db.exec(`INSERT INTO clients(id,email,name) VALUES ('paid','PAID@example.invalid','Paid'),('manual','manual@example.invalid','Manual');
  INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('purchase','paid','cs_live_Prior','single',1);
  INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at) VALUES ('visit','manual','2026-01-10','confirmed','2026-01-09');`);
  for(const x of ["paid","manual"])assert.equal(await reserveOffer(d1,x+"@example.invalid",x,Date.now(),()=>assert.fail()),false);
});
test("only the single visit is discounted; any mixed gift keeps its full face value",()=>{
  const m={plan:"single",booking_offer:OFFER_ID,gift_sku:"250"};
  const s={id,metadata:m,livemode:true,status:"complete",payment_status:"paid",mode:"payment",currency:"usd",amount_total:45000};
  assert.equal(pricedBooking(s,25000),20000);
  assert.equal(pricedBooking({...s,metadata:{...m,booking_offer:"friends-family-v1"}},25000),19900);
  assert.equal(verifiedGift(s,{live:true,serviceCents:pricedBooking(s,25000)}).cents,25000);
  assert.ok(Number.isNaN(pricedBooking({...s,metadata:{...m,plan:"6-full"}},135000)));
  assert.equal(pricedBooking({metadata:{plan:"single"}},25000),25000);
});
