import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {GIFT_FLOW,HOLIDAY_OFFER,HOLIDAY_ENDS_AT,giftSku,giftOffer,giftPrices,giftLineItem,verifiedGift,issuePaidGift} from "../src/gift-card-cart.mjs";
import {reconcileGiftRefunds,reserveGiftRedemption,finishGiftRedemption} from "../src/gift-card-ledger.mjs";
import {readDashboardGifts} from "../src/admin-dashboard-data.mjs";
const session=(sku,amount_total,extra={},offer=HOLIDAY_OFFER)=>({id:"cs_test_gift",metadata:{flow:GIFT_FLOW,gift_sku:sku,...(offer?{gift_offer:offer}:{})},payment_intent:"pi_gift",
 customer_details:{email:"gift@example.invalid"},mode:"payment",currency:"usd",livemode:false,status:"complete",payment_status:"paid",amount_total,...extra});
async function bought(sku,paid,serviceCents=0){
 const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../migrations/0025_gift_card_ledger.sql",import.meta.url),"utf8"));
 const wrap=(q,a=[])=>({bind:(...b)=>wrap(q,b),run:async()=>sql.prepare(q).run(...a),first:async()=>sql.prepare(q).get(...a),all:async()=>({results:sql.prepare(q).all(...a)})}),db={prepare:q=>wrap(q)};
 const s=session(sku,paid+serviceCents);await issuePaidGift(db,s,verifiedGift(s,{live:false,serviceCents}),async()=>"email");
 const card=()=>sql.prepare("SELECT * FROM practice_gift_cards").get();
 const refund=amount=>reconcileGiftRefunds(db,{id:"ch_x",livemode:false,currency:"usd",paid:true,captured:true,disputed:false,payment_intent:"pi_gift",amount_captured:paid+serviceCents,amount_refunded:amount},
  [{id:"re_x",charge:"ch_x",payment_intent:"pi_gift",currency:"usd",amount,status:"succeeded",metadata:{practice_line:"gift"}}],{live:false});
 const use=async n=>{const id={operationId:"op"+n,bookingRef:"visit"+n};
  const r=await reserveGiftRedemption(db,{...id,code:card().code,amountCents:25000});return r.status==="reserved"?(await finishGiftRedemption(db,{...id,outcome:"redeemed"})).status:r.status;};
 return {db,card,refund,use};
}
test("holiday price is $100 off every session and ends after Christmas Eve, Pacific time",()=>{
 assert.deepEqual(giftPrices(giftOffer(HOLIDAY_ENDS_AT-1)),{250:15000,500:30000,750:45000});
 assert.deepEqual(giftPrices(giftOffer(HOLIDAY_ENDS_AT)),{250:25000,500:50000,750:75000});
 assert.equal(giftLineItem(giftSku("750"),0,HOLIDAY_OFFER)["line_items[0][price_data][unit_amount]"],"45000");
});
test("the page and the checkout cutoff both say Christmas Eve",()=>{
 const day=ms=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",dateStyle:"long"}).format(ms);
 assert.equal(day(HOLIDAY_ENDS_AT-1),"December 24, 2026");assert.equal(day(HOLIDAY_ENDS_AT),"December 25, 2026");
 const html=readFileSync(new URL("../public/book/gift/index.html",import.meta.url),"utf8");
 assert.match(html,/Through Christmas Eve\./);assert.doesNotMatch(html,/January 31/);
});
test("a discounted total only counts with the offer our checkout attached",()=>{
 assert.equal(verifiedGift(session("500",30000),{live:false}).paidCents,30000);
 assert.equal(verifiedGift(session("500",50000,{},null),{live:false}).paidCents,50000);
 for(const s of [session("500",30000,{},null),session("500",50000),session("500",30000,{},"made-up"),session("750",30000)])assert.equal(verifiedGift(s,{live:false}),null);
});
test("every card redeems for its full number of sessions",async()=>{
 for(const [sku,paid,sessions] of [["250",15000,1],["500",30000,2],["750",45000,3]]){
  const {use,card}=await bought(sku,paid);
  for(let n=0;n<sessions;n++)assert.equal(await use(n),"redeemed");
  assert.equal(await use(9),"unavailable");assert.equal(card().remaining_cents,0);
 }
});
test("refunding the full price paid cancels the card, and refunds cannot exceed it",async()=>{
 const full=await bought("500",30000);assert.equal((await full.refund(30000)).status,"allocated");
 assert.equal(full.card().remaining_cents,0);assert.ok(full.card().revoked_at);assert.equal(await full.use(1),"unavailable");
 const one=await bought("500",30000);await one.refund(15000);
 assert.equal(one.card().revoked_at,null);assert.equal(await one.use(1),"redeemed");assert.equal(await one.use(2),"unavailable");
 assert.equal((await (await bought("500",30000)).refund(50000)).status,"review");
});
test("a holiday card added to a booking splits correctly, and cash reports count what was paid",async()=>{
 const {card,db,refund}=await bought("250",15000,25000);
 assert.deepEqual([card().value_cents,card().booking_cents,card().discount_cents],[25000,25000,10000]);
 assert.deepEqual(await readDashboardGifts(db),[{stripe_intent_id:"pi_gift",value_cents:15000}]);
 assert.equal((await refund(15000)).giftCents,15000);assert.equal(card().remaining_cents,0);
});
test("page prices and circled savings match the server",()=>{
 const html=readFileSync(new URL("../public/book/gift/index.html",import.meta.url),"utf8"),prices=giftPrices(HOLIDAY_OFFER);
 for(const [sku,cents] of Object.entries(prices)){
  const card=html.split('data-gift="'+sku+'"')[1].split("</li>")[0];
  assert.ok(card.includes("data-price>$"+cents/100+"<"));assert.match(card,new RegExp('class="deal-ring"[^]*</svg>Save \\$'+(Number(sku)-cents/100)+"<"));
 }
});
