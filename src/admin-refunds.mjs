import {giftPaidCents} from "./gift-card-cart.mjs";
import {allocateGiftRefunds} from "./gift-card-ledger.mjs";
// Input actor must be the authenticated owner, never a body field. Routes must enforce same-origin POST.
const intentId = /^pi_[A-Za-z0-9]+$/;
const chargeId = /^ch_[A-Za-z0-9]+$/;
const refundId = /^re_[A-Za-z0-9]+$/;
const actionId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const statusList = new Set(["pending", "requires_action", "succeeded", "failed", "canceled"]);
const releasesFunds = new Set(["failed", "canceled"]);
const TTL = 15 * 60 * 1000;
const RETRY_WINDOW = 23 * 60 * 60 * 1000;

export class AdminRefundError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const fail = (code, status) => { throw new AdminRefundError(code, status); };
const validCents = n => Number.isSafeInteger(n) && n > 0;
const query = (db, sql, ...args) => db.prepare(sql).bind(...args);
const refId = x => typeof x === "string" ? x : x?.id;
const summary = (row, remainingCents) => ({
  operationId: row.id, bookingId: row.booking_id, amountCents: row.amount_cents,
  currency: row.currency, status: row.stripe_status || (row.attempted_ms == null ? "prepared" : "unresolved"),
  ...(row.stripe_refund_id ? {stripeRefundId: row.stripe_refund_id} : {}),
  ...(remainingCents == null ? {} : {remainingCents}),
});

export function createAdminRefundStripe(secret, live, fetchImpl = (...args) => fetch(...args)) {
  if (typeof live !== "boolean" || typeof secret !== "string"
      || !(live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(secret)) fail("refund_stripe_mode_not_configured", 503);
  return async (path, {method = "GET", body, idempotencyKey} = {}) => {
    let response;
    try {
      response = await fetchImpl("https://api.stripe.com/v1/" + path, {
        method, signal: AbortSignal.timeout(7000), redirect: "error", body,
        headers: {Authorization: "Bearer " + secret, ...(body ? {"Content-Type": "application/x-www-form-urlencoded"} : {}),
          ...(idempotencyKey ? {"Idempotency-Key": idempotencyKey} : {})},
      });
    } catch (error) {
      if (error?.name === "TimeoutError") fail("refund_stripe_timeout", 502);
      if (error instanceof TypeError && /illegal invocation/i.test(error.message || "")) fail("refund_stripe_runtime_binding", 502);
      fail("refund_stripe_unavailable", 502);
    }
    if (!response.ok) fail("refund_stripe_request_failed", 502);
    try { return await response.json(); } catch { fail("refund_stripe_response_invalid", 502); }
  };
}

function checkContext({db, stripe, actor, live}) {
  if (!db || typeof stripe !== "function" || typeof live !== "boolean") fail("refund_not_configured", 503);
  if (typeof actor !== "string" || !actor.length || actor.length > 254) fail("refund_actor_invalid", 403);
}
async function payment(db, bookingId) {
  if (typeof bookingId !== "string" || !bookingId.length || bookingId.length > 255) fail("refund_booking_invalid", 400);
  const row = await query(db, `SELECT stripe_intent_id, booking_id, amount_cents, currency
    FROM practice_payments WHERE booking_id=?`, bookingId).first();
  if (!row) fail("refund_payment_not_found", 404);
  if (!intentId.test(row.stripe_intent_id) || !validCents(row.amount_cents) || !/^[a-z]{3}$/.test(row.currency)) fail("refund_payment_invalid");
  return row;
}

function validateRefund(r, row, live) {
  if (!refundId.test(r?.id) || refId(r.charge) !== row.stripe_charge_id ||
      (r.payment_intent != null && refId(r.payment_intent) !== row.stripe_intent_id) ||
      (r.livemode != null && r.livemode !== live) || r.currency !== row.currency ||
      !validCents(r.amount) || !statusList.has(r.status)) fail("refund_stripe_response_mismatch", 502);
  return r;
}

async function stripeState(stripe, row, live, db) {
  const pi = await stripe("payment_intents/" + row.stripe_intent_id);
  const mixed=pi?.metadata?.practice_mixed_gift==="yes";
  const gift=mixed?await query(db,"SELECT * FROM practice_gift_cards WHERE stripe_intent_id=?",row.stripe_intent_id).first():null;
  if(mixed&&(!gift||gift.booking_cents<=0||giftPaidCents(gift)+gift.booking_cents!==row.amount_cents))fail("mixed_gift_refund_needs_allocation");
  const charge = refId(pi?.latest_charge);
  if (pi?.id !== row.stripe_intent_id || pi.livemode !== live || pi.status !== "succeeded" ||
      pi.currency !== row.currency || pi.amount_received !== row.amount_cents || !chargeId.test(charge) ||
      (row.stripe_charge_id && row.stripe_charge_id !== charge)) fail("refund_payment_mismatch");
  const c = await stripe("charges/" + charge);
  if (c?.id !== charge || c.livemode !== live || refId(c.payment_intent) !== row.stripe_intent_id ||
      c.currency !== row.currency || c.amount_captured !== row.amount_cents || !c.paid || !c.captured ||
      !Number.isSafeInteger(c.amount_refunded) || c.amount_refunded < 0 || c.amount_refunded > row.amount_cents) fail("refund_charge_mismatch");
  if (c.disputed) fail("refund_charge_disputed");
  const seen = new Set(), refunds = [];
  let cursor, total = 0;
  for (let i = 0; i < 20; i++) {
    const params = new URLSearchParams({charge, limit:"100", ...(cursor ? {starting_after:cursor} : {})});
    const page = await stripe("refunds?" + params);
    if (!Array.isArray(page?.data) || typeof page.has_more !== "boolean") fail("refund_stripe_response_invalid", 502);
    for (const r of page.data) {
      validateRefund(r, {...row, stripe_charge_id:charge}, live);
      if (seen.has(r.id)) fail("refund_stripe_response_invalid", 502);
      seen.add(r.id);
      refunds.push(r);
      if (!releasesFunds.has(r.status)) total += r.amount;
    }
    if (!page.has_more) {
      const fullRemaining=Math.max(0,row.amount_cents-(c.refunded?row.amount_cents:Math.max(total,c.amount_refunded)));
      if(!gift)return {charge,refunds,remaining:fullRemaining};
      const allocation=allocateGiftRefunds(gift,c,refunds,{live});
      if(allocation.status==="review")fail("mixed_gift_refund_needs_allocation");
      return {charge,refunds,mixed:true,remaining:allocation.status==="pending"?0:Math.max(0,Math.min(fullRemaining,gift.booking_cents-allocation.bookingCents))};
    }
    cursor = page.data.at(-1)?.id;
    if (!cursor) fail("refund_stripe_response_invalid", 502);
  }
  fail("refund_stripe_history_incomplete", 502);
}

export async function prepareAdminRefund({db, stripe, live, bookingId, amountCents, actor, now = Date.now()}) {
  checkContext({db, stripe, live, actor});
  const row = await payment(db, bookingId);
  const unresolved = await query(db, `SELECT id FROM practice_admin_refunds
    WHERE stripe_intent_id=? AND attempted_ms IS NOT NULL AND stripe_refund_id IS NULL`, row.stripe_intent_id).first();
  if (unresolved) fail("refund_previous_attempt_unresolved");
  const {charge, remaining} = await stripeState(stripe, row, live, db);
  // null or omitted means full remaining. The resulting exact cents are frozen for confirmation.
  const amount = amountCents ?? remaining;
  if (!remaining) fail("refund_no_balance_remaining");
  if (!validCents(amount)) fail("refund_invalid_amount", 400);
  if (amount > remaining) fail("refund_amount_exceeds_remaining");
  const id = crypto.randomUUID();
  await query(db, `INSERT INTO practice_admin_refunds
    (id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,updated_ms)
    VALUES (?,?,?,?,?,?,?,?,?,?)`, id,row.stripe_intent_id,charge,bookingId,actor,amount,row.currency,+live,now,now).run();
  return summary({...row,id,amount_cents:amount}, remaining);
}

export async function confirmAdminRefund({db, stripe, live, operationId, actor, now = Date.now()}) {
  checkContext({db, stripe, live, actor});
  if (typeof operationId !== "string" || !actionId.test(operationId)) fail("refund_operation_invalid", 400);
  const op = await query(db, "SELECT * FROM practice_admin_refunds WHERE id=?", operationId).first();
  if (!op || op.requested_by !== actor || op.livemode !== +live) fail("refund_operation_not_found", 404);
  if (op.attempted_ms == null && now - op.created_ms >= TTL) fail("refund_confirmation_expired");
  const p = await payment(db, op.booking_id);
  if (p.stripe_intent_id !== op.stripe_intent_id || p.currency !== op.currency) fail("refund_payment_mismatch");
  // Never POST again for a known Stripe refund, even if failed or canceled.
  const state = await stripeState(stripe, {...p,stripe_charge_id:op.stripe_charge_id}, live, db);
  let result = state.refunds.find(r => r.id === op.stripe_refund_id || r.metadata?.practice_admin_refund === op.id);
  if (!result && op.stripe_refund_id) fail("refund_stripe_history_mismatch", 502);
  if (!result) {
    if (op.attempted_ms != null && now - op.attempted_ms >= RETRY_WINDOW) fail("refund_attempt_requires_reconciliation");
    if (op.amount_cents > state.remaining) fail("refund_amount_exceeds_remaining");
    if (op.attempted_ms == null) {
      // Claim atomically. The partial unique index is a second guard against outstanding attempts.
      const claim = await query(db, `UPDATE practice_admin_refunds SET attempted_ms=?,updated_ms=?
        WHERE id=? AND attempted_ms IS NULL AND NOT EXISTS(SELECT 1 FROM practice_admin_refunds
        WHERE stripe_intent_id=? AND attempted_ms IS NOT NULL AND stripe_refund_id IS NULL)`,
        now,now,op.id,op.stripe_intent_id).run();
      if (claim.meta?.changes !== 1) fail("refund_attempt_in_progress");
    }
    const body = new URLSearchParams({charge: op.stripe_charge_id, amount: String(op.amount_cents),
      "metadata[practice_admin_refund]": op.id,...(state.mixed?{"metadata[practice_line]":"booking"}:{})});
    result = await stripe("refunds", {method:"POST", body, idempotencyKey:"practice-admin-refund:" + op.id});
  }
  validateRefund(result, op, live);
  if (result.amount !== op.amount_cents || result.metadata?.practice_admin_refund !== op.id || (state.mixed&&result.metadata?.practice_line!=="booking") ||
      (op.stripe_refund_id && op.stripe_refund_id !== result.id)) fail("refund_stripe_response_mismatch", 502);
  // A stale Pending response must not overwrite a final state written by a concurrent confirmation.
  await query(db, `UPDATE practice_admin_refunds SET stripe_refund_id=?,stripe_status=?,updated_ms=?
    WHERE id=? AND (stripe_refund_id IS NULL OR stripe_refund_id=?)
    AND (stripe_status IS NULL OR stripe_status IN ('pending','requires_action') OR stripe_status=?)`,
    result.id,result.status,now,op.id,result.id,result.status).run();
  return summary(await query(db, "SELECT * FROM practice_admin_refunds WHERE id=?", op.id).first());
}
