import {giftPaidCents} from "./gift-card-cart.mjs";
const cents=value=>Number.isSafeInteger(value)&&value>=0;
const stripeId=(value,prefix)=>typeof value==="string"&&value.startsWith(prefix)&&/^[a-zA-Z0-9_]+$/.test(value);
const linkedId=value=>typeof value==="string"?value:value?.id;
const token=value=>typeof value==="string"&&/^[a-zA-Z0-9:_-]{1,120}$/.test(value);
const cleanCode=value=>typeof value==="string"&&/^MP-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/.test(value.trim().toUpperCase())?value.trim().toUpperCase():null;
const review=reason=>({status:"review",reason});

// Inputs must be a current Stripe charge and its entire refund list, fetched
// by the trusted server for this payment intent. Never accept client amounts.
export function allocateGiftRefunds(card,charge,refunds,{live}={}){
  // Refunds are limited to what was paid, which is less than the card value on a holiday card.
  const gift=card?giftPaidCents(card):undefined,booking=card?.booking_cents;
  if(typeof live!=="boolean"||!cents(gift)||gift===0||!cents(booking)
    || !stripeId(card.stripe_intent_id,"pi_") || !stripeId(charge?.id,"ch_")
    || charge.livemode!==live||charge.currency!=="usd"||charge.paid!==true||charge.captured!==true
    || !Number.isSafeInteger(gift+booking)||charge.amount_captured!==gift+booking
    || linkedId(charge.payment_intent)!==card.stripe_intent_id
    || !cents(charge.amount_refunded)||charge.amount_refunded>gift+booking||!Array.isArray(refunds))
    return review("refund_source_mismatch");
  if(charge.disputed!==false)return review("gift_charge_disputed");
  const seen=new Set(),success=[];
  let pending=false;
  for(const r of refunds){
    if(!stripeId(r?.id,"re_")||seen.has(r.id)||linkedId(r.charge)!==charge.id
      || linkedId(r.payment_intent)!==card.stripe_intent_id || r.currency!=="usd"
      || typeof r.amount!=="number"||!cents(r.amount)||r.amount===0)
      return review("refund_list_mismatch");
    seen.add(r.id);
    if(r.status==="succeeded")success.push(r);
    else if(r.status==="pending"||r.status==="requires_action")pending=true;
    else if(r.status!=="failed"&&r.status!=="canceled")return review("refund_status_unknown");
  }
  const total=success.reduce((sum,r)=>sum+r.amount,0);
  if(!Number.isSafeInteger(total)||total>gift+booking)return review("refund_total_mismatch");
  if(total!==charge.amount_refunded)return pending?{status:"pending"}:review("refund_total_mismatch");
  if(pending)return {status:"pending"};
  if(total===0)return {status:"allocated",giftCents:0,bookingCents:0};
  if(booking===0||total===gift+booking)return {status:"allocated",giftCents:Math.min(total,gift),bookingCents:total-Math.min(total,gift)};
  // Only explicit line allocation written by the refund integration is usable.
  // An unknown partial amount on a mixed cart could belong to either line.
  let giftCents=0,bookingCents=0;
  for(const r of success){
    if(r.metadata?.practice_line==="gift")giftCents+=r.amount;
    else if(r.metadata?.practice_line==="booking")bookingCents+=r.amount;
    else return review("mixed_refund_target_missing");
  }
  return giftCents<=gift&&bookingCents<=booking
    ?{status:"allocated",giftCents,bookingCents}:review("refund_allocation_exceeds_line");
}

export async function reconcileGiftRefunds(db,charge,refunds,{live}={}){
  const intent=linkedId(charge?.payment_intent);
  if(!stripeId(intent,"pi_"))return {status:"unknown"};
  const card=await db.prepare("SELECT * FROM practice_gift_cards WHERE stripe_intent_id=?").bind(intent).first();
  if(!card)return {status:"unknown"};
  const a=allocateGiftRefunds(card,charge,refunds,{live});
  if(a.status==="review"){
    await db.prepare("UPDATE practice_gift_cards SET refund_review=1 WHERE stripe_intent_id=?").bind(intent).run();
    return a;
  }
  if(a.status==="pending"){
    await db.prepare("UPDATE practice_gift_cards SET refund_hold=1 WHERE stripe_intent_id=?").bind(intent).run();
    return a;
  }
  const full=a.giftCents===giftPaidCents(card)?1:0;
  // Never let reordered or stale provider reads restore previously refunded value.
  const result=await db.prepare(`UPDATE practice_gift_cards SET gift_refunded_cents=?, booking_refunded_cents=?,
    refund_hold=0, remaining_cents=CASE WHEN ?=1 THEN 0 ELSE MAX(0,value_cents-?-(
      SELECT COALESCE(SUM(amount_cents),0) FROM practice_gift_redemptions
      WHERE stripe_session_id=practice_gift_cards.stripe_session_id AND state IN ('reserved','redeemed')
    )) END,
    revoked_at=CASE WHEN ?=1 THEN COALESCE(revoked_at,CURRENT_TIMESTAMP) ELSE revoked_at END
    WHERE stripe_intent_id=? AND gift_refunded_cents<=? AND booking_refunded_cents<=?`)
    .bind(a.giftCents,a.bookingCents,full,a.giftCents,full,intent,a.giftCents,a.bookingCents).run();
  return Number(result.meta?.changes??result.changes)===1?a:{status:"stale"};
}

// Reserve once per operation and booking, using one SQL statement. Code and
// purchase data stay private; responses expose only the state of this operation.
export async function reserveGiftRedemption(db,{code,operationId,bookingRef,amountCents}={}){
  const giftCode=cleanCode(code);
  if(!giftCode||!token(operationId)||!token(bookingRef)||!cents(amountCents)||amountCents===0)
    return {status:"unavailable"};
  await db.prepare(`INSERT OR IGNORE INTO practice_gift_redemptions
    (operation_id,stripe_session_id,booking_ref,amount_cents)
    SELECT ?,stripe_session_id,?,? FROM practice_gift_cards
    WHERE code=? AND revoked_at IS NULL AND refund_review=0 AND refund_hold=0
      AND remaining_cents>=? AND NOT EXISTS(
        SELECT 1 FROM practice_gift_redemptions WHERE operation_id=? OR booking_ref=?
      )`).bind(operationId,bookingRef,amountCents,giftCode,amountCents,operationId,bookingRef).run();
  const r=await db.prepare(`SELECT r.state FROM practice_gift_redemptions r JOIN practice_gift_cards c
    USING (stripe_session_id) WHERE r.operation_id=? AND r.booking_ref=? AND r.amount_cents=? AND c.code=?`)
    .bind(operationId,bookingRef,amountCents,giftCode).first();
  return {status:r?.state??"unavailable"};
}

// Only invoke from trusted booking reconciliation. A failed finalization after
// a provider timeout must remain reserved until the booking is reconciled.
export async function finishGiftRedemption(db,{operationId,bookingRef,outcome}={}){
  if(!token(operationId)||!token(bookingRef)||!["redeemed","released"].includes(outcome))return {status:"unavailable"};
  await db.prepare(`UPDATE practice_gift_redemptions SET state=?,updated_at=CURRENT_TIMESTAMP
    WHERE operation_id=? AND booking_ref=? AND state='reserved' AND (?='released' OR EXISTS(
      SELECT 1 FROM practice_gift_cards c WHERE c.stripe_session_id=practice_gift_redemptions.stripe_session_id
        AND c.revoked_at IS NULL AND c.refund_review=0 AND c.refund_hold=0
        AND c.value_cents-c.gift_refunded_cents>=(
          SELECT COALESCE(SUM(amount_cents),0) FROM practice_gift_redemptions all_holds
          WHERE all_holds.stripe_session_id=c.stripe_session_id AND all_holds.state IN ('reserved','redeemed')
        )
    ))`).bind(outcome,operationId,bookingRef,outcome).run();
  const r=await db.prepare("SELECT state FROM practice_gift_redemptions WHERE operation_id=? AND booking_ref=?")
    .bind(operationId,bookingRef).first();
  return {status:r?.state??"unavailable"};
}
