export const referralCode = x => typeof x==="string"&&/^[0-9a-f]{32}$/.test(x) ? x : null;
const cleanName=x=>typeof x==="string"&&!/[\u0000-\u001f\u007f]/u.test(x)?x.trim().replace(/\s+/g," "):"";
export function parseReferrer(body) {
  if(!body||body.website) return null;
  const name=cleanName(body.name);
  const email=typeof body.email==="string"?body.email.toLowerCase().trim():"";
  return name.length>=2&&name.length<=80&&email.length<=120&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)?{name,email}:null;
}
const changed=x=>Number(x?.meta?.changes||0)===1;
export async function registerReferrer(db,data,code=crypto.randomUUID().replaceAll("-","")){
  if(!referralCode(code))return null;
  const r=await db.prepare("INSERT INTO practice_referrers(code,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(code,data.email,data.name).run();
  return changed(r)?code:null;
}
export async function validReferralFor(db,code,email){
  if(!referralCode(code)||!db)return null;
  const match=await db.prepare("SELECT code FROM practice_referrers WHERE code=? AND email<>? COLLATE NOCASE").bind(code,email).first();
  return match?.code||null;
}
// Only called after a verified paid/confirmed booking has been persisted.
export async function recordReferral(db,code,bookingId){
  if(!referralCode(code)||!db)return false;
  const r=await db.prepare(`INSERT INTO practice_referral_attributions(booking_id,referrer_code,client_id)
    SELECT b.id,r.code,b.client_id FROM practice_bookings b JOIN clients c ON c.id=b.client_id
    JOIN practice_referrers r ON r.code=? AND c.email<>r.email COLLATE NOCASE
    JOIN practice_payments p ON p.booking_id=b.id
    WHERE b.id=? AND b.cancelled_at IS NULL AND b.calendar_status='confirmed' AND p.currency='usd'
      AND NOT EXISTS(SELECT 1 FROM practice_bookings prior JOIN practice_payments pp ON pp.booking_id=prior.id
        WHERE prior.client_id=b.client_id AND (pp.paid_at<p.paid_at OR (pp.paid_at=p.paid_at AND prior.id<b.id)))
    ON CONFLICT DO NOTHING`).bind(code,bookingId).run();
  return changed(r);
}
const canAttend=`b.calendar_status='confirmed' AND b.cancelled_at IS NULL
  AND julianday(b.starts_at,'+90 minutes')<=julianday(?)
  AND NOT EXISTS(SELECT 1 FROM practice_admin_refunds rr WHERE rr.booking_id=b.id AND
    (rr.stripe_status IN('pending','requires_action','succeeded') OR (rr.attempted_ms IS NOT NULL AND rr.stripe_refund_id IS NULL)))`;
export async function visitForOwner(db,id,now=new Date().toISOString()){
  if(!referralCode(id))return null;
  return await db.prepare(`SELECT b.id,b.starts_at,c.name,c.email,p.stripe_intent_id,p.amount_cents
    FROM practice_bookings b JOIN clients c ON c.id=b.client_id JOIN practice_payments p ON p.booking_id=b.id
    WHERE b.id=? AND p.currency='usd' AND ${canAttend}`).bind(id,now).first();
}
export function fullyPaidUnrefunded(intent, expected){
  const charge=intent?.latest_charge;
  return intent?.livemode===true&&intent?.status==="succeeded"&&intent?.amount_received===expected
    &&intent?.currency==="usd"&&charge?.paid===true&&charge?.refunded===false&&charge?.amount_refunded===0
    &&charge?.disputed===false;
}
export async function awardReferral(db,id,now=new Date().toISOString()){
  const r=await db.prepare(`UPDATE practice_referral_attributions SET earned_at=? WHERE booking_id=? AND earned_at IS NULL
    AND EXISTS(SELECT 1 FROM practice_bookings b JOIN practice_payments p ON p.booking_id=b.id WHERE b.id=? AND ${canAttend}
      AND NOT EXISTS(SELECT 1 FROM practice_bookings prior JOIN practice_payments pp ON pp.booking_id=prior.id
        WHERE prior.client_id=b.client_id AND (pp.paid_at<p.paid_at OR (pp.paid_at=p.paid_at AND prior.id<b.id))))`).bind(now,id,id,now).run();
  return changed(r);
}
const earnedCount=`(SELECT COUNT(*) FROM practice_referral_attributions a
  WHERE a.referrer_code=r.code AND a.earned_at IS NOT NULL AND NOT EXISTS
  (SELECT 1 FROM practice_admin_refunds rr WHERE rr.booking_id=a.booking_id AND
  (rr.stripe_status IN('pending','requires_action','succeeded') OR (rr.attempted_ms IS NOT NULL AND rr.stripe_refund_id IS NULL))))`;
const spent=`(SELECT COALESCE(SUM(units),0) FROM practice_referral_redemptions d WHERE d.referrer_code=r.code)`;
export async function useReferralReward(db,id,code,kind,units,note){
  if(!referralCode(id)||!referralCode(code)||!["credit","upgrade"].includes(kind)||!Number.isInteger(units)||units<1||units>5||(kind==="upgrade"&&units!==1)||note.length<2||note.length>120)return false;
  const r=await db.prepare(`INSERT INTO practice_referral_redemptions(id,referrer_code,kind,units,note)
    SELECT ?,r.code,?,?,? FROM practice_referrers r WHERE r.code=? AND ${earnedCount}-${spent}>=? ON CONFLICT DO NOTHING`).bind(id,kind,units,note,code,units).run();
  return changed(r);
}
export async function referralDashboard(db,now=new Date().toISOString()){
  const [people,visits,recent]=await Promise.all([
    db.prepare(`SELECT r.*,MAX(0,${earnedCount}-${spent}) available,${spent} used FROM practice_referrers r ORDER BY r.created_at DESC LIMIT 150`).bind().all(),
    db.prepare(`SELECT a.booking_id,a.earned_at,r.name referrer,r.email referrer_email,c.name client,b.starts_at,b.cancelled_at
      FROM practice_referral_attributions a JOIN practice_referrers r ON r.code=a.referrer_code
      JOIN clients c ON c.id=a.client_id JOIN practice_bookings b ON b.id=a.booking_id ORDER BY a.recorded_at DESC LIMIT 150`).bind().all(),
    db.prepare(`SELECT b.id,c.name,c.email,b.starts_at,i.state FROM practice_bookings b JOIN clients c ON c.id=b.client_id
      JOIN practice_payments p ON p.booking_id=b.id LEFT JOIN practice_referral_invites i ON i.booking_id=b.id
      WHERE ${canAttend} AND julianday(b.starts_at)>=julianday(?,'-30 days') ORDER BY b.starts_at DESC LIMIT 50`).bind(now,now).all(),
  ]);
  return {people:people.results||[],visits:visits.results||[],recent:recent.results||[]};
}
// Reserve one explicit owner send. An uncertain provider response is surfaced without retrying.
export async function claimReferralInvite(db,id){
  return changed(await db.prepare("INSERT INTO practice_referral_invites(booking_id) VALUES(?) ON CONFLICT DO NOTHING").bind(id).run());
}
export async function finishReferralInvite(db,id,state,receipt=null){
  await db.prepare("UPDATE practice_referral_invites SET state=?,provider_message_id=? WHERE booking_id=? AND state='pending'").bind(state,receipt,id).run();
}
