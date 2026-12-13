import {ownerForm,signAdminForm} from "./admin-action-forms.mjs";
import {dialPhone,ensureCommunicationSchema,loadContact,sendPracticeSms} from "./admin-communications.mjs";
import {bookingTextReady,publicIntakeUrl,readBookingText,renderBookingText} from "./appointment-confirmation-sms.mjs";
import {hasBookingEmailIntake} from "./admin-templates.mjs";

export const resendConfirmationScope="resend-confirmation";
const id=/^[A-Za-z0-9_-]{1,128}$/;
const requestId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const emailOk=value=>typeof value==="string"&&value.length<=254&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value);
const dateOk=value=>typeof value==="string"&&Number.isFinite(Date.parse(value));
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const write=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const exists=async(db,table)=>Boolean(await first(db,"SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name=?",table));
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const resendSchema=`CREATE TABLE IF NOT EXISTS practice_confirmation_resends (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id), booking_kind TEXT NOT NULL,
 visit_id TEXT NOT NULL, starts_at TEXT NOT NULL, created_ms INTEGER NOT NULL,
 email_state TEXT NOT NULL DEFAULT 'pending', sms_state TEXT NOT NULL DEFAULT 'pending'
)`;
const resendIndex="CREATE INDEX IF NOT EXISTS practice_confirmation_resends_visit ON practice_confirmation_resends(booking_kind,visit_id,created_ms DESC)";

const disabledResend=reason=>'<div class="confirmation-resend-disabled"><button type="button" disabled>Resend confirmation</button><small>'+esc(reason)+'</small></div>';
export async function confirmationResendForm(req,client,row,currentPhone,now=Date.now()){
 if(row.cancelled_at)return disabledResend("Canceled appointment");
 if(row.calendar_status!=="confirmed")return disabledResend("Appointment not confirmed");
 if(!emailOk(client.email))return disabledResend("No valid email on file");
 if(!id.test(client.id||"")||!id.test(row.id||"")||!dateOk(row.starts_at))return disabledResend("Appointment details unavailable");
 const proof=await signAdminForm(req,{action:resendConfirmationScope,operation:crypto.randomUUID(),clientId:client.id,
   visitId:row.id,kind:row.manual?"manual":"paid",expectedStart:row.starts_at,revision:(row.manual?row.last_change_id:row.updated_at)||"",recipient:client.email,
   phone:currentPhone?.phone||null,phoneRevision:currentPhone?.phoneRevision||0},now);
 return ownerForm(resendConfirmationScope,proof,'<button type="submit">Resend confirmation</button><small role="status" aria-live="polite"></small>')
   .replace("<form ","<form data-confirmation-resend ");
}

async function exactAppointment(db,a){
 const manual=a.kind==="manual";
 // Only a confirmed appointment for the signed client can provide the time, recipient or consent target.
 const current=manual?await first(db,`SELECT v.id,v.client_id,v.starts_at,v.last_change_id AS revision,v.duration_minutes,
   v.phone_e164,v.package_id,v.created_at,c.name,c.email FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
   WHERE v.id=? AND v.client_id=? AND v.state='confirmed' AND v.cancelled_at IS NULL`,a.visitId,a.clientId)
 :await first(db,`SELECT b.id,b.client_id,b.starts_at,b.updated_at AS revision,b.created_at,p.plan,c.name,c.email
   FROM practice_bookings b JOIN clients c ON c.id=b.client_id JOIN purchases p ON p.id=b.purchase_id
   JOIN practice_payments q ON q.booking_id=b.id
   WHERE b.id=? AND b.client_id=? AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL`,a.visitId,a.clientId);
 if(!current||current.email!==a.recipient||current.starts_at!==a.expectedStart||(current.revision||"")!==a.revision)return null;
 const table=manual?"practice_manual_schedule_actions":"practice_schedule_actions";
 if(await exists(db,table)&&await first(db,manual
  ?"SELECT 1 AS pending FROM practice_manual_schedule_actions WHERE visit_id=? AND state='pending' LIMIT 1"
  :"SELECT 1 AS pending FROM practice_schedule_actions WHERE booking_id=? AND status='pending' LIMIT 1",a.visitId))return null;
 return current;
}
async function smsConsentState(db,a,visit){
 const phone=a.phone;
 if(!phone||dialPhone(phone)!==phone)return "no_number";
 if(await first(db,"SELECT 1 AS blocked FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NOT NULL",phone))return "opted_out";
 // No booking is permitted to imply consent, and a different number cannot inherit any historical opt-in.
 const table=a.kind==="manual"?"practice_promo_sms_consent":"practice_booking_sms_consent";
 if(await exists(db,table)){
  const consent=a.kind==="manual"
   ?await first(db,"SELECT 1 AS opted_in FROM practice_promo_sms_consent WHERE visit_id=? AND phone_e164=? AND disclosure_version='booking-sms-v2' AND consented_at>0",a.visitId,phone)
   :await first(db,"SELECT 1 AS opted_in FROM practice_booking_sms_consent WHERE booking_id=? AND phone_e164=? AND disclosure_version IN ('booking-sms-v1','booking-sms-v2')",a.visitId,phone);
  if(consent&&(a.kind!=="manual"||visit.phone_e164===phone))return "ready";
 }
 const explicit=await first(db,"SELECT 1 AS opted_in FROM practice_contact_sms_consent WHERE phone=? AND consented_at>0 AND revoked_at IS NULL AND length(trim(evidence))>=12",phone);
 return explicit?"ready":"no_consent";
}
const channelId=async nonce=>{
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("manual-resend-sms:"+nonce))),b=>b.toString(16).padStart(2,"0")).join("");
 return hash.slice(0,8)+"-"+hash.slice(8,12)+"-4"+hash.slice(13,16)+"-8"+hash.slice(17,20)+"-"+hash.slice(20,32);
};
const recent=(db,a,from)=>first(db,`SELECT id,email_state,sms_state FROM practice_confirmation_resends
 WHERE booking_kind=? AND visit_id=? AND client_id=? AND created_ms>? ORDER BY created_ms DESC LIMIT 1`,a.kind,a.visitId,a.clientId,from);
const prior=(db,a)=>first(db,"SELECT id,email_state,sms_state FROM practice_confirmation_resends WHERE id=? AND client_id=? AND booking_kind=? AND visit_id=?",a.operation,a.clientId,a.kind,a.visitId);
async function result(db,r,replay=false){
 let sms=r?.sms_state??"pending";
 if(r?.id&&["accepted","review","pending"].includes(sms)){
  const carrier=await first(db,"SELECT status FROM practice_communications WHERE id=? AND channel='sms'",await channelId(r.id)).catch(()=>null);
  if(["sent","delivered","undelivered","failed"].includes(carrier?.status))sms=carrier.status;
 }
 return {status:200,email:r?.email_state??"pending",sms,replay};
}
export async function resendAppointmentConfirmation(env,a,{compose,sendMail,origin,location,when,now=Date.now(),transport=sendPracticeSms}){
 if(!id.test(a?.clientId||"")||!id.test(a.visitId||"")||!requestId.test(a.operation||"")||!["paid","manual"].includes(a.kind)||
   typeof a.revision!=="string"||a.revision.length>128||!emailOk(a.recipient)||
   !(a.phone===null||typeof a.phone==="string"&&dialPhone(a.phone)===a.phone)||!Number.isSafeInteger(a.phoneRevision)||a.phoneRevision<0)return {status:400,error:"This confirmation request is invalid. Reopen Appointments and try again."};
 const db=env.PRACTICE_DB;
 if(!db)return {status:503,error:"Confirmation sending is temporarily unavailable."};
 if(await exists(db,"practice_confirmation_resends")){
  const existing=await prior(db,a);if(existing)return result(db,existing,true);
 }
 if(!dateOk(a.expectedStart))return {status:409,error:"Only confirmed appointments can be resent."};
 const visit=await exactAppointment(db,a);
 const current=visit?await loadContact(db,"client",a.clientId):null;
 if(!visit||(current?.phone||null)!==a.phone||(current?.phoneRevision||0)!==a.phoneRevision)
  return {status:409,error:"The appointment or contact details changed. Reopen Appointments before sending a confirmation."};
 await ensureCommunicationSchema(db);
 if(!await exists(db,"practice_confirmation_resends")){
  await write(db,resendSchema);await write(db,resendIndex);
 }
 const from=now-60_000;
 const claim=await write(db,`INSERT INTO practice_confirmation_resends(id,client_id,booking_kind,visit_id,starts_at,created_ms)
 SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM practice_confirmation_resends
  WHERE booking_kind=? AND visit_id=? AND client_id=? AND created_ms>?) ON CONFLICT(id) DO NOTHING`,
 a.operation,a.clientId,a.kind,a.visitId,a.expectedStart,now,a.kind,a.visitId,a.clientId,from);
 if(claim.meta?.changes!==1)return result(db,await prior(db,a)||await recent(db,a,from),true);
 async function dispatch(channel,destination,message,provider,id){
  if(!destination||!message||!provider)return "skipped";
  await write(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at)
   VALUES (?,'client',?,?,?,?,?,'dispatching',?)`,id,a.clientId,channel,destination,message.subject,message.text,now);
  try{
   const returned=await provider();
   if(typeof returned!=="string"||!returned)throw Error("no provider receipt");
   await write(db,`UPDATE practice_communications SET provider_id=COALESCE(provider_id,?),
    status=CASE WHEN status='dispatching' THEN 'accepted' ELSE status END WHERE id=?`,returned,id);
   return "accepted";
  }catch{
   await write(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",id);
   return "review";
  }
 }
 // Isolate channel failures so the other channel can still be attempted exactly once.
 let email="review",sms="review";
 try{
  const message=await compose(visit,a.kind);
  email=await dispatch("email",visit.email,message,sendMail?()=>sendMail(env,"owner-confirmation/"+a.operation,message):null,a.operation);
 }catch{}
 await write(db,"UPDATE practice_confirmation_resends SET email_state=? WHERE id=?",email,a.operation);
 try{
  const phone=a.phone;
  sms=await smsConsentState(db,a,visit);
  if(sms==="ready"&&env.PRACTICE_SMS_OPT_IN!=="enabled")sms="booking_sms_off";
  if(sms==="ready"&&!bookingTextReady(env))sms="twilio_not_ready";
  if(sms==="ready"){
   sms="review";
   const template=(await readBookingText(db)).body;
   const copy=renderBookingText(template,{appointment_date:when(visit.starts_at),location});
   if(copy){
    const suffix="\nReply STOP to opt out.";
    const original=copy.slice(0,-suffix.length);
    const withIntake=hasBookingEmailIntake(original)?original:original+"\nIntake: "+publicIntakeUrl;
    const body=/\bReply STOP to opt out\.?(?=\s|$)/i.test(original)?withIntake:withIntake+suffix;
    const id=await channelId(a.operation);
    sms=await dispatch("sms",phone,{subject:"Booking confirmation",text:body},async()=>{
      const latest=await loadContact(db,"client",a.clientId);
      if(latest?.phone!==phone||(latest?.phoneRevision||0)!==a.phoneRevision||await smsConsentState(db,a,visit)!=="ready")throw Error("destination changed");
      return transport(env,{destination:phone,body,origin,id});
    },id);
   }else sms="invalid_copy";
  }
 }catch{}
 await write(db,"UPDATE practice_confirmation_resends SET sms_state=? WHERE id=?",sms,a.operation);
 return result(db,{id:a.operation,email_state:email,sms_state:sms});
}

export function confirmationResendStatus({email,sms,replay}){
 const a={accepted:"Email sent.",review:"Email could not be verified. Check Activity.",skipped:"Email wasn’t sent.",pending:"Email is pending."}[email];
 const b={
  accepted:"Twilio accepted the text. Delivery isn’t confirmed yet.",
  sent:"Twilio sent the text. Delivery isn’t confirmed yet.",
  delivered:"Text delivered.",
  undelivered:"Twilio marked the text undelivered. Check Text history.",
  failed:"Twilio marked the text failed. Check Text history.",
  review:"Text delivery couldn’t be verified. Check Text history before retrying.",
  no_number:"Text wasn’t sent. No usable US or Canadian phone is on file.",
  no_consent:"Text wasn’t sent. This number has no recorded opt-in.",
  opted_out:"Text wasn’t sent. This number opted out.",
  booking_sms_off:"Text wasn’t sent. Booking text opt-in is off in settings.",
  twilio_not_ready:"Text wasn’t sent. The Twilio texting connection isn’t ready.",
  invalid_copy:"Text wasn’t sent. Check the saved Booking text template.",
  skipped:"Text wasn’t sent. Check the number, opt-in, and texting connection.",
  pending:"Text is pending.",
 }[sms]||"Text status is unavailable. Check Text history.";
 return (replay?"No duplicate sent. ":"")+a+" "+b;
}

export const confirmationResendCss=`form[data-confirmation-resend]{display:block}.booking-records form[data-confirmation-resend] button{white-space:nowrap}.booking-records .confirmation-resend-disabled button{white-space:nowrap}.booking-records .confirmation-resend-disabled small,.booking-records form[data-confirmation-resend] small:not(:empty){display:block;margin-top:.3rem;line-height:1.25;color:#655d51}`;
export const confirmationResendScript=`
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches?.("[data-confirmation-resend]"))return;
 event.preventDefault();const b=form.querySelector("button"),note=form.querySelector("small");
 if(b.disabled)return;b.disabled=true;note.textContent="Sending confirmation…";
 try{
   const r=await fetch(form.action,{method:"POST",body:new URLSearchParams(new FormData(form)),headers:{Accept:"application/json"},redirect:"error"});
   const d=await r.json().catch(()=>null);note.textContent=d?.message||d?.error||"Confirmation could not be verified. Check Activity before trying again.";
 }catch{note.textContent="Confirmation could not be verified. Check Activity before trying again.";}
 finally{b.disabled=false;}
});
`;
