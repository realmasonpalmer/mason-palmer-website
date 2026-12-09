import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {allocateGiftRefunds,reconcileGiftRefunds,reserveGiftRedemption,finishGiftRedemption} from "../src/gift-card-ledger.mjs";

const code="MP-12345678-12345678-12345678-12345678";
const live=false;
const card={value_cents:50000,booking_cents:25000,stripe_intent_id:"pi_giftfixture"};
const charge=(refunded=0,cardFixture=card)=>({id:"ch_fixture",livemode:live,currency:"usd",paid:true,captured:true,
  disputed:false,payment_intent:cardFixture.stripe_intent_id,amount_captured:cardFixture.value_cents+cardFixture.booking_cents,
  amount_refunded:refunded});
const refund=(amount,line,status="succeeded",id="re_fixture")=>({id,charge:"ch_fixture",payment_intent:card.stripe_intent_id,
  currency:"usd",amount,status,metadata:{practice_line:line}});
const dbFixture=()=>{
  const sql=new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("../migrations/0025_gift_card_ledger.sql",import.meta.url),"utf8"));
  sql.prepare(`INSERT INTO practice_gift_cards(stripe_session_id,stripe_intent_id,gift_sku,value_cents,remaining_cents,booking_cents,code,purchaser_email)
    VALUES('cs_test_gift','pi_giftfixture','500',50000,50000,25000,?,'fixture@example.invalid')`).run(code);
  const db={prepare(query){return{bind(...binds){return{run:async()=>sql.prepare(query).run(...binds),first:async()=>sql.prepare(query).get(...binds)}}}}};
  return {db,sql,current:()=>sql.prepare("SELECT * FROM practice_gift_cards").get()};
};
const reserve=(db,id,booking,amount)=>reserveGiftRedemption(db,{code,operationId:id,bookingRef:booking,amountCents:amount});
const finish=(db,id,booking,outcome)=>finishGiftRedemption(db,{operationId:id,bookingRef:booking,outcome});

test("classifies verified checkout refund lines, never guessing a mixed partial allocation",()=>{
  assert.deepEqual(allocateGiftRefunds(card,charge(20000),[refund(20000,"booking")],{live}),
    {status:"allocated",giftCents:0,bookingCents:20000});
  assert.deepEqual(allocateGiftRefunds(card,charge(40000),[refund(20000,"booking"),refund(20000,"gift","succeeded","re_two")],{live}),
    {status:"allocated",giftCents:20000,bookingCents:20000});
  assert.equal(allocateGiftRefunds(card,charge(20000),[refund(20000)],{live}).status,"review");
  assert.equal(allocateGiftRefunds(card,charge(30000),[refund(30000,"booking")],{live}).status,"review");
  assert.deepEqual(allocateGiftRefunds(card,charge(75000),[refund(75000)],{live}),
    {status:"allocated",giftCents:50000,bookingCents:25000});
  const giftOnly={...card,booking_cents:0};
  assert.deepEqual(allocateGiftRefunds(giftOnly,charge(2000,giftOnly),[refund(2000)],{live}),
    {status:"allocated",giftCents:2000,bookingCents:0});
  assert.equal(allocateGiftRefunds(card,charge(20000),[refund(10000,"gift")],{live}).status,"review");
  assert.equal(allocateGiftRefunds(card,{...charge(),disputed:true},[],{live}).status,"review");
  assert.equal(allocateGiftRefunds(card,charge(20000),[refund(20000,"gift","pending")],{live}).status,"pending");
  assert.equal(allocateGiftRefunds(card,charge(20000),[refund(20000,"gift")],{live:true}).status,"review");
});

test("reserve is atomic, idempotent and unique per booking; release restores once",async()=>{
  const {db,current}=dbFixture();
  const requests=await Promise.all([reserve(db,"one","visit1",25000),reserve(db,"two","visit2",25000),reserve(db,"three","visit3",25000)]);
  assert.deepEqual(requests.map(x=>x.status),["reserved","reserved","unavailable"]);
  assert.equal(current().remaining_cents,0);
  assert.equal((await reserve(db,"one","visit1",25000)).status,"reserved");
  assert.equal((await reserve(db,"one","different",25000)).status,"unavailable");
  assert.equal((await reserve(db,"other","visit1",25000)).status,"unavailable");
  assert.equal((await finish(db,"one","visit1","released")).status,"released");
  assert.equal((await finish(db,"one","visit1","released")).status,"released");
  assert.equal(current().remaining_cents,25000);
  assert.equal((await finish(db,"two","visit2","redeemed")).status,"redeemed");
  assert.equal((await finish(db,"two","visit2","released")).status,"redeemed");
  assert.equal(current().remaining_cents,25000);
});

test("a gift refund affects only gift balance and cannot overspend an existing reservation",async()=>{
  const {db,current}=dbFixture();
  assert.equal((await reserve(db,"one","visit1",50000)).status,"reserved");
  assert.equal((await reconcileGiftRefunds(db,charge(10000),[refund(10000,"booking")],{live})).status,"allocated");
  assert.equal(current().booking_refunded_cents,10000);
  assert.equal(current().gift_refunded_cents,0);
  assert.equal((await reconcileGiftRefunds(db,charge(35000),[refund(10000,"booking"),refund(25000,"gift","succeeded","re_two")],{live})).status,"allocated");
  assert.equal(current().remaining_cents,0);
  assert.equal((await finish(db,"one","visit1","redeemed")).status,"reserved");
  assert.equal((await finish(db,"one","visit1","released")).status,"released");
  assert.equal(current().remaining_cents,25000);
  assert.equal((await reconcileGiftRefunds(db,charge(10000),[refund(10000,"booking")],{live})).status,"stale");
  assert.equal(current().remaining_cents,25000);
});

test("pending, disputed, ambiguous and full refunds block availability safely",async()=>{
  const {db,current}=dbFixture();
  assert.equal((await reconcileGiftRefunds(db,charge(),[refund(10000,"gift","pending")],{live})).status,"pending");
  assert.equal((await reserve(db,"one","visit1",10000)).status,"unavailable");
  assert.equal((await reconcileGiftRefunds(db,charge(),[refund(10000,"gift","failed")],{live})).status,"allocated");
  assert.equal((await reserve(db,"one","visit1",10000)).status,"reserved");
  assert.equal((await reconcileGiftRefunds(db,charge(10000),[refund(10000)],{live})).status,"review");
  assert.equal(current().refund_review,1);
  assert.equal((await finish(db,"one","visit1","redeemed")).status,"reserved");
  assert.equal((await reconcileGiftRefunds(db,charge(75000),[refund(75000)],{live})).status,"allocated");
  assert.ok(current().revoked_at);
  assert.equal((await finish(db,"one","visit1","released")).status,"released");
  assert.equal(current().remaining_cents,0);
});
