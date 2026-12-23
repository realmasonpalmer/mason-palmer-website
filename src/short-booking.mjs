import {MASSAGE_CATALOG} from "./massage-catalog.mjs";
const [single,six]=MASSAGE_CATALOG.services.massage_60.offers;
export const SHORT_PRICES=Object.freeze({
  "short-single":"price_1UkrhS1iTSsvutijXaw15oQM",
  "short-6-full":"price_1Ukrhk1iTSsvutijtGn6tHCr",
  "short-6-3":"price_1UkriM1iTSsvutijNubs2oor",
});
export const SHORT_CENTS=Object.freeze({"short-single":single.upfrontCents,"short-6-full":six.upfrontCents,"short-6-3":six.installments.amountCents});
export const shortPlan=id=>Object.hasOwn(SHORT_PRICES,id||"");
export const singlePlan=id=>id==="single"||id==="short-single";
export const serviceMinutes=id=>shortPlan(id)||id==="invite-60"||id==="legacy-60"||/^topup60-/.test(id||"")?60:90;
export const shortPackageId=id=>typeof id==="string"&&/^(?:short-6-(?:full|3)|topup60|legacy-60):/.test(id);
export const SHORT_TERMS="fixed-short-monthly-v1";
const newView=`CREATE VIEW practice_self_book_packages AS
SELECT p.id,p.client_id,p.plan,p.sessions,b.starts_at AS first_visit,
 date(b.starts_at,'start of month','+6 months', printf('+%d days', min(
  CAST(strftime('%d',b.starts_at) AS INTEGER),
  CAST(strftime('%d',date(b.starts_at,'start of month','+7 months','-1 day')) AS INTEGER)
 )-1)) AS expires_on,
 p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining, b.id AS booking_id, pay.stripe_intent_id, f.schedule_id
FROM purchases p JOIN practice_bookings b ON b.purchase_id=p.id AND b.client_id=p.client_id
 JOIN practice_payments pay ON pay.booking_id=b.id
 LEFT JOIN practice_fixed_installments f ON f.booking_id=b.id AND f.plan=(CASE WHEN p.plan='short-6-3' THEN '6-3' ELSE p.plan END) AND f.stripe_payment_intent_id=pay.stripe_intent_id AND f.state='scheduled'
WHERE (p.plan IN ('3-full','6-full','12-full','short-6-full') OR (p.plan IN ('6-2','6-3','12-2','12-3','short-6-3') AND f.schedule_id IS NOT NULL)) AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL
 AND EXISTS (SELECT 1 FROM session_ledger l WHERE l.purchase_id=p.id AND l.event_id=b.id AND l.delta=-1)
 AND NOT EXISTS (
   SELECT 1 FROM practice_admin_refunds r WHERE r.stripe_intent_id=pay.stripe_intent_id
    AND (r.stripe_status IN ('succeeded','pending','requires_action') OR (r.attempted_ms IS NOT NULL AND r.stripe_status IS NULL))
 )`;
export async function enableShortPackageLedger(db){
  const read=()=>db.prepare("SELECT sql FROM sqlite_schema WHERE type='view' AND name='practice_self_book_packages'").bind().first();
  const current=(await read())?.sql;
  if(current?.includes("'short-6-3'"))return true;
  // Do not replace an unknown or missing schema. The existing tables and trigger stay intact.
  if(!current?.includes("practice_fixed_installments")||!current.includes("practice_admin_refunds")||
    !current.includes("practice_bookings")||!current.includes("session_ledger"))return false;
  await db.batch([db.prepare("DROP VIEW IF EXISTS practice_self_book_packages"),db.prepare(newView)]);
  return Boolean((await read())?.sql?.includes("'short-6-3'"));
}
