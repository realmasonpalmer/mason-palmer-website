import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {GIFT_FLOW,giftSku,giftLineItem,verifiedGift,issuePaidGift} from "../src/gift-card-cart.mjs";
import {assertPaidInstallment,fixedScheduleParams,NEW_TERMS} from "../src/fixed-installments.mjs";
const session=(serviceCents=0)=>({id:"cs_test_gift",metadata:{flow:serviceCents?"booking":GIFT_FLOW,gift_sku:"500",installment_terms:NEW_TERMS,installment_price:"price_6sample"},
  payment_intent:"pi_gift",customer:"cus_test",customer_details:{email:"gift@example.invalid"},mode:"payment",currency:"usd",
  livemode:false,status:"complete",payment_status:"paid",amount_total:50000+serviceCents});
test("gift checkout uses three fixed products and a distinct line item",()=>{
  for(const sku of ["250","500","750"]){
    const gift=giftSku(sku), fields=giftLineItem(gift,1);
    assert.equal(fields["line_items[1][price_data][unit_amount]"],String(Number(sku)*100));
    assert.equal(fields["line_items[1][quantity]"],"1");
    assert.equal(fields["metadata[gift_sku]"],sku);
    assert.equal(Object.keys(fields).some(x=>x.startsWith("line_items[0]")),false);
  }
  for(const sku of ["",500,"0","0500","$500","constructor","__proto__"])assert.equal(giftSku(sku),null);
});
test("only expected paid checkout totals and modes can issue a gift",()=>{
  const standalone=session(),mixed=session(25000);
  assert.equal(verifiedGift(standalone,{live:false}).sku,"500");
  assert.equal(verifiedGift(mixed,{live:false,serviceCents:25000}).sku,"500");
  for(const s of [{...standalone,payment_status:"unpaid"},{...standalone,amount_total:49999},
    {...standalone,currency:"eur"},{...standalone,metadata:{gift_sku:"500"}},mixed])
    assert.equal(verifiedGift(s,{live:false}),null);
  assert.equal(verifiedGift(standalone,{live:true}),null);
});
test("the gift is not included in later installments",()=>{
  const s=session(50000),payment={id:"pi_gift",payment_method:"pm_example",livemode:false,status:"succeeded",currency:"usd",amount_received:100000,customer:"cus_test",setup_future_usage:"off_session",created:1797000000};
  assert.throws(()=>assertPaidInstallment(s,payment,{plan:"6-3",priceId:"price_6sample",live:false,terms:NEW_TERMS}),/invalid_first_installment/);
  assert.doesNotThrow(()=>assertPaidInstallment(s,payment,{plan:"6-3",priceId:"price_6sample",live:false,terms:NEW_TERMS,extraCents:50000}));
  const params=fixedScheduleParams({plan:"6-3",priceId:"price_6sample",customer:"cus_test",paymentMethod:"pm_example",start:1799000000,sessionId:s.id,terms:NEW_TERMS});
  assert.equal(params["phases[0][items][0][price]"],"price_6sample");
  assert.equal(params["phases[0][duration][interval_count]"],"2");
  assert.equal(Object.keys(params).some(x=>x.includes("[items][1]")),false);
});
test("one Stripe payment issues one durable code and the same email on retry",async()=>{
 const sql=new DatabaseSync(":memory:");
 sql.exec(readFileSync(new URL("../migrations/0025_gift_card_ledger.sql",import.meta.url),"utf8"));
 const db={prepare(q){return {bind(...x){return {run:()=>sql.prepare(q).run(...x),first:()=>sql.prepare(q).get(...x)}}}}};
 const s=session(),g=verifiedGift(s,{live:false}),attempts=[];
 await assert.rejects(issuePaidGift(db,s,g,async(key,message)=>{attempts.push([key,message]);throw Error("mock timeout");}));
 await issuePaidGift(db,s,g,async(key,message)=>{attempts.push([key,message]);return "email_test";});
 await issuePaidGift(db,s,g,async()=>assert.fail("email already accepted"));
 assert.deepEqual(attempts[0],attempts[1]);
 const rows=sql.prepare("SELECT * FROM practice_gift_cards").all();
 assert.equal(rows.length,1);assert.equal(rows[0].remaining_cents,50000);
 assert.match(rows[0].code,/^MP-(?:[0-9A-F]{8}-){3}[0-9A-F]{8}$/);
 assert.equal(attempts[0][1].to,"gift@example.invalid");
});
