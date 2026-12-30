import {chosenPlan} from "./lead-clicks.mjs";
const ID=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const labels=Object.freeze({
 'booking-direct':['Book Now · direct','browse'],
 'booking-header':['Book Now · header','browse'],
 'booking-hero':['Book Now · hero','browse'],
 'booking-final':['Book Now · footer','browse'],
 'pricing-single':['Book a single session for $250','single'],
 'pricing-3':['Book Now · 3 sessions','3-full'],
 'pricing-6':['Book Now · 6 sessions','6-choice'],
 'pricing-12':['Book Now · 12 sessions','12-choice'],
 'discovery-call':['Free discovery call','discovery-call'],
 'course-waitlist':['Course waitlist page','course-waitlist'],
 'gift-250':['Request a $250 gift card','gift-250'],
 'gift-500':['Request a $500 gift card','gift-500'],
 'gift-750':['Request a $750 gift card','gift-750'],
});
export const leadGateEnabled=env=>env.PRACTICE_BOOKING_LEAD_GATE==="enabled"&&env.PRACTICE_CHECKOUT_LEADS==="enabled"&&Boolean(env.PRACTICE_DB);
export const entryOption=key=>typeof key==="string"&&Object.hasOwn(labels,key)?labels[key]:null;
const trim=(v,max)=>typeof v==="string"&&v.length<=max?v.trim().replace(/\s+/g," "):"";
export function parseBookingNames(input){
 const first=trim(input?.first,39),last=trim(input?.last,39);
 const valid=s=>/\p{L}/u.test(s)&&/^[\p{L}\p{M} .’'\-]+$/u.test(s);
 return valid(first)&&valid(last)?{first,last,name:first+" "+last}:null;
}
export function parseBookingLead(input,phoneParser){
 if(!input||!ID.test(input.id||"")||!entryOption(input.source))return null;
 const names=parseBookingNames(input),email=trim(input.email,120).toLowerCase(),phone=phoneParser(input.phone);
 if(!names||!phone||!/^([^\s@<>,;]+)@([^\s@<>,;]+)\.([^\s@<>,;]+)$/.test(email))return null;
 const {first,last}=names;
 return {id:input.id.toLowerCase(),source:input.source,first,last,email,phone,plan:(!input.source.startsWith("gift-")&&chosenPlan(input.option))||entryOption(input.source)[1]};
}
export function bookingLeadInsertStatement(db,l){
 return db.prepare(`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta,entry_plan,first_name,last_name,facebook_url,instagram_url)
 VALUES(?,?,'',?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).bind(l.id,l.plan,(l.first+" "+l.last).trim(),l.email,l.phone,l.source,l.plan,l.first,l.last,l.facebook_url||"",l.instagram_url||"");
}
export async function insertBookingLead(db,l){
 await bookingLeadInsertStatement(db,l).run();
 const match=await db.prepare(`SELECT 1 ok FROM practice_checkout_leads
 WHERE id=? AND entry_cta=? AND first_name=? AND last_name=? AND email=? AND phone=? AND created_at>=datetime('now','-1 day')`)
 .bind(l.id,l.source,l.first,l.last,l.email,l.phone).first();
 return Boolean(match?.ok);
}
export async function chooseBookingLead(db,id,m){
 if(!ID.test(id||""))return false;
 const result=await db.prepare(`UPDATE practice_checkout_leads SET plan=?,starts_at=? WHERE id=? AND entry_cta IS NOT NULL
 AND entry_cta NOT LIKE 'gift-%' AND email=? AND phone=? AND name=? AND created_at>=datetime('now','-1 day')
 AND NOT EXISTS(SELECT 1 FROM purchases WHERE stripe_session_id=practice_checkout_leads.stripe_session_id)`)
 .bind(m.plan,m.start,id.toLowerCase(),m.email.toLowerCase(),m.phone,m.name).run();
 return result?.meta?.changes===1;
}
// Package buyers pay before choosing a time, so only the contact step is matched.
export async function choosePackageLead(db,id,email,plan){
 if(!ID.test(id||""))return false;
 const result=await db.prepare(`UPDATE practice_checkout_leads SET plan=?,starts_at='' WHERE id=? AND entry_cta IS NOT NULL
 AND entry_cta NOT LIKE 'gift-%' AND email=? AND created_at>=datetime('now','-1 day')
 AND NOT EXISTS(SELECT 1 FROM purchases WHERE stripe_session_id=practice_checkout_leads.stripe_session_id)`)
 .bind(plan,id.toLowerCase(),email).run();
 return result?.meta?.changes===1;
}
export async function linkBookingLead(db,id,session){
 await db.prepare(`UPDATE practice_checkout_leads SET stripe_session_id=? WHERE id=?
 AND NOT EXISTS(SELECT 1 FROM purchases WHERE stripe_session_id=practice_checkout_leads.stripe_session_id)`).bind(session,id.toLowerCase()).run();
}
