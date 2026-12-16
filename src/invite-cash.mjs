import {shortPackageId} from "./short-booking.mjs";
const cashOffers=Object.freeze({60:7500,90:15000});
export const inviteCashCents=minutes=>typeof minutes==="number"&&Object.hasOwn(cashOffers,minutes)?cashOffers[minutes]:null;
export const encodeInviteCash=minutes=>inviteCashCents(minutes)===null?null:`${minutes}:${inviteCashCents(minutes)}`;
export function readInviteCash(row){
  const match=/^(60|90):([1-9][0-9]{0,7})$/.exec(row?.invite_cash_terms||"");
  return match?{minutes:Number(match[1]),cents:Number(match[2])}:null;
}
export const manualVisitMinutes=row=>shortPackageId(row?.package_id)?60:(readInviteCash(row)?.minutes??row?.appointment_duration_override??row?.duration_minutes??90);
export const inviteCashDue=cents=>`$${(cents/100).toFixed(cents%100?2:0)} cash due at your visit`;
export const inviteCashLabel=row=>{
  const terms=readInviteCash(row);
  return terms?`${terms.minutes} minutes · ${inviteCashDue(terms.cents)}`:null;
};

// Additive and backward-compatible. Only the valid private invite, inside the
// booking lock, initializes this nullable field. Normal booking never needs it.
export async function prepareInviteCashLedger(db){
  const ready=async()=>((await db.prepare("PRAGMA table_info(practice_manual_visits)").bind().all()).results||[]).some(c=>c.name==="invite_cash_terms");
  if(await ready())return true;
  await db.prepare(`ALTER TABLE practice_manual_visits ADD COLUMN invite_cash_terms TEXT
   CHECK(invite_cash_terms IS NULL OR (duration_minutes=90 AND package_id IS NULL AND invite_cash_terms IN ('60:7500','90:15000')))`).bind().run();
  return await ready();
}
