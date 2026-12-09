export const OFFER_ID="friends-family-v1", DISCOUNT_CENTS=5100;
const cleanCode=s=>typeof s==="string"&&s.length<=64?s.trim().toUpperCase():"";
export const offerEnabled=env=>Boolean(env.PRACTICE_DB&&cleanCode(env.PRACTICE_FIRST_VISIT_CODE));
export function codeMatches(env,value){
  const code=cleanCode(env.PRACTICE_FIRST_VISIT_CODE), input=cleanCode(value);
  if(!code||code.length!==input.length)return false;
  let mismatch=0;
  for(let i=0;i<code.length;i++)mismatch|=code.charCodeAt(i)^input.charCodeAt(i);
  return mismatch===0;
}
export async function reserveOffer(db, email, event, now, readStripe){
  const existing=await db.prepare("SELECT event_id,stripe_session_id,created_ms FROM practice_first_visit_offer WHERE email=?").bind(email).first();
  if(existing){
    if(existing.stripe_session_id){
      // A paid session consumes the offer even if confirmation has not finished.
      // Never infer expiry from the local clock when a checkout URL was issued.
      const s=await readStripe(existing.stripe_session_id);
      if(s.id!==existing.stripe_session_id||s.status!=="expired"||s.payment_status!=="unpaid")return false;
    }else if(existing.created_ms>now-120000)return false;
    await db.prepare("DELETE FROM practice_first_visit_offer WHERE email=? AND event_id=? AND stripe_session_id IS ?")
      .bind(email,existing.event_id,existing.stripe_session_id).run();
  }
  const result=await db.prepare(`INSERT INTO practice_first_visit_offer(email,event_id,created_ms)
    SELECT ?,?,? WHERE NOT EXISTS (
      SELECT 1 FROM clients c WHERE lower(c.email)=? AND (
        EXISTS(SELECT 1 FROM purchases p WHERE p.client_id=c.id)
        OR EXISTS(SELECT 1 FROM practice_manual_visits v WHERE v.client_id=c.id AND v.state='confirmed' AND v.cancelled_at IS NULL)
      )
    ) ON CONFLICT(email) DO NOTHING`).bind(email,event,now,email).run();
  return result.meta.changes===1;
}
export async function bindOffer(db,event,session){
  if(!/^cs_live_[a-zA-Z0-9]+$/.test(session))throw Error("offer_checkout_missing");
  const result=await db.prepare("UPDATE practice_first_visit_offer SET stripe_session_id=? WHERE event_id=? AND stripe_session_id IS NULL").bind(session,event).run();
  if(result.meta.changes!==1)throw Error("offer_checkout_missing");
}
export async function clearOffer(db,event,session=null){
  await db.prepare("DELETE FROM practice_first_visit_offer WHERE event_id=? AND stripe_session_id IS ?").bind(event,session).run();
}
export function pricedBooking(session, regularCents) {
  const m=session?.metadata;
  if(!m?.booking_offer)return regularCents;
  if(m.booking_offer!==OFFER_ID||m.plan!=="single"||regularCents!==25000)return NaN;
  return regularCents-DISCOUNT_CENTS;
}
export async function validPaidOffer(db,session){
  const m=session.metadata;
  if(!m.booking_offer)return true;
  const r=await db.prepare("SELECT 1 AS valid FROM practice_first_visit_offer WHERE event_id=? AND stripe_session_id=? AND email=?")
    .bind(m.event,session.id,String(m.email||"").trim().toLowerCase()).first();
  return r?.valid===1;
}
