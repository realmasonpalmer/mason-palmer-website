import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {prepareAdminRefund, confirmAdminRefund, createAdminRefundStripe} from "../src/admin-refunds.mjs";

function harness() {
  const raw = new DatabaseSync(":memory:");
  for (const f of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql"])
    raw.exec(readFileSync(new URL("../migrations/" + f, import.meta.url), "utf8"));
  raw.exec(`INSERT INTO clients(id,email,name) VALUES ('c','example@example.com','Sample');
    INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('p','c','cs_test_a','single',1);
    INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status)
      VALUES ('b','c','p','2026-12-10T18:00:00Z','confirmed');
    INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at)
      VALUES ('pi_x','b',25000,'usd','2026-12-10T17:00:00Z');`);
  const db = {prepare(sql) {return {bind(...args) {return {
    first: async () => raw.prepare(sql).get(...args),
    run: async () => ({meta: {changes: raw.prepare(sql).run(...args).changes}}),
  };}};}};
  const pi = {id:"pi_x", livemode:false, status:"succeeded", latest_charge:"ch_x", currency:"usd", amount_received:25000};
  const charge = {id:"ch_x", livemode:false, payment_intent:"pi_x", currency:"usd", amount_captured:25000,
    captured:true, paid:true, amount_refunded:0, disputed:false, refunded:false};
  const refund = {id:"re_external", charge:"ch_x", payment_intent:"pi_x",currency:"usd", amount:5000,status:"pending"};
  const refunds = [], posts = [];
  const inputs = {db, live:false, actor:"owner@example.com",bookingId:"b",now:1};
  const stripe = async (path, options) => {
    if (path === "payment_intents/pi_x") return pi;
    if (path === "charges/ch_x") return charge;
    if (path.startsWith("refunds?")) return {data:[...refunds],has_more:false};
    assert.equal(path,"refunds");
    assert.equal(options.method,"POST");
    assert.equal(options.body.get("charge"),"ch_x");
    const op = options.body.get("metadata[practice_admin_refund]");
    assert.equal(options.idempotencyKey,"practice-admin-refund:" + op);
    posts.push(options);
    const result = {...refund,id:"re_" + posts.length,amount:+options.body.get("amount"),metadata:{practice_admin_refund:op}};
    refunds.push(result);
    return result;
  };
  return {raw,pi,charge,refund,refunds,posts,stripe,inputs};
}
test("pending offsets remaining, full means full remaining, and confirming twice has one POST", async () => {
  const h=harness(), req={...h.inputs,stripe:h.stripe};
  h.refunds.push(h.refund);
  const draft=await prepareAdminRefund(req);
  assert.equal(draft.amountCents,20000);
  assert.equal(draft.remainingCents,20000);
  assert.equal(draft.status,"prepared");
  assert.equal(h.posts.length,0);
  const result=await confirmAdminRefund({...req,...draft});
  assert.equal(result.status,"pending");
  assert.equal(result.stripeRefundId,"re_1");
  h.refunds[1].status="succeeded";
  assert.equal((await confirmAdminRefund({...req,...draft})).status,"succeeded");
  assert.equal(h.posts.length,1);
  assert.equal(h.raw.prepare("SELECT calendar_status FROM practice_bookings").get().calendar_status,"confirmed");
});
test("partial rejects over-refund, failed/canceled refunds release funds, charge snapshots are respected", async () => {
  const h=harness(), req={...h.inputs,stripe:h.stripe};
  h.refunds.push({...h.refund,status:"failed"});
  h.charge.amount_refunded=15000;
  await assert.rejects(prepareAdminRefund({...req,amountCents:10001}),/refund_amount_exceeds_remaining/);
  const draft=await prepareAdminRefund({...req,amountCents:2500});
  assert.equal(draft.remainingCents,10000);
  assert.equal(draft.amountCents,2500);
  h.charge.amount_refunded=24000;
  await assert.rejects(confirmAdminRefund({...req,...draft}),/refund_amount_exceeds_remaining/);
  assert.equal(h.posts.length,0);
});
test("validates owner/mode/expiry and never posts without confirmation", async () => {
  const h=harness(), req={...h.inputs,stripe:h.stripe};
  await assert.rejects(prepareAdminRefund({...req,live:true}),/refund_payment_mismatch/);
  const draft=await prepareAdminRefund(req);
  await assert.rejects(confirmAdminRefund({...req,...draft,actor:"someone@example.com"}),/refund_operation_not_found/);
  await assert.rejects(confirmAdminRefund({...req,...draft,now:910001}),/refund_confirmation_expired/);
  assert.equal(h.posts.length,0);
});
test("lost response is reconciled from Stripe with no second POST", async () => {
  const h=harness(), req={...h.inputs,stripe:h.stripe};
  const draft=await prepareAdminRefund(req);
  const stripe=async (path,opts) => {
    const result=await h.stripe(path,opts);
    if (opts?.method==="POST") throw new Error("network");
    return result;
  };
  await assert.rejects(confirmAdminRefund({...req,...draft,stripe}),/network/);
  await assert.rejects(prepareAdminRefund(req),/refund_previous_attempt_unresolved/);
  assert.equal((await confirmAdminRefund({...req,...draft,now:45*3600000})).stripeRefundId,"re_1");
  assert.equal(h.posts.length,1);
});
test("unresolved action is not replayed past provider window", async () => {
  const h=harness(), req={...h.inputs,stripe:h.stripe};
  const draft=await prepareAdminRefund(req);
  const stripe=async (path,opts) => {
    if (opts?.method==="POST") throw new Error("network");
    return h.stripe(path,opts);
  };
  await assert.rejects(confirmAdminRefund({...req,...draft,stripe}),/network/);
  await assert.rejects(confirmAdminRefund({...req,...draft,now:25*3600000}),/refund_attempt_requires_reconciliation/);
  assert.equal(h.posts.length,0);
});
test("Stripe transport rejects live keys against sandbox without network", () => {
  assert.throws(() => createAdminRefundStripe("sk_live_fake",false),/refund_stripe_mode_not_configured/);
  assert.throws(() => createAdminRefundStripe("sk_test_fake",true),/refund_stripe_mode_not_configured/);
});
test("a mixed purchase refund is capped at the appointment line and is tagged",async()=>{
 const h=harness();
 h.raw.exec(readFileSync(new URL("../migrations/0025_gift_card_ledger.sql",import.meta.url),"utf8"));
 h.raw.exec(`UPDATE practice_payments SET amount_cents=75000 WHERE stripe_intent_id='pi_x';
   INSERT INTO practice_gift_cards(stripe_session_id,stripe_intent_id,gift_sku,value_cents,remaining_cents,booking_cents,code,purchaser_email)
   VALUES('cs_test_a','pi_x','500',50000,50000,25000,'synthetic-code','example@example.invalid');`);
 h.pi.amount_received=75000;h.pi.metadata={practice_mixed_gift:"yes"};h.charge.amount_captured=75000;
 const stripe=async(path,options)=>{
    const result=await h.stripe(path,options);
    if(path==="refunds")result.metadata.practice_line=options.body.get("metadata[practice_line]");
    return result;
 };
 const req={...h.inputs,stripe};
 await assert.rejects(prepareAdminRefund({...req,amountCents:25001}),/refund_amount_exceeds_remaining/);
 const op=await prepareAdminRefund(req);assert.equal(op.amountCents,25000);
 await confirmAdminRefund({...req,...op});
 assert.equal(h.posts.length,1);
 assert.equal(h.posts[0].body.get("metadata[practice_line]"),"booking");
});
