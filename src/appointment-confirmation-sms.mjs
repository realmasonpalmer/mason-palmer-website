import {dialPhone, loadContact, smsReady, sendPracticeSms} from "./admin-communications.mjs";
import {bookingEmailIntakeUrl,hasBookingEmailIntake} from "./admin-templates.mjs";

export const publicIntakeUrl=bookingEmailIntakeUrl;
const intakeLine="Intake: "+publicIntakeUrl;
export const bookingSmsDefault="Mason Palmer: You're booked for {{appointment_date}} at {{location}}.\n"+intakeLine;
export const bookingSmsFields=Object.freeze(["appointment_date","location"]);
const suffix="\nReply STOP to opt out.";
const sample={appointment_date:"Tue, Jan 5 at 10:00 AM PT",location:"Your appointment address"};
const token=/\{\{([a-z_]+)\}\}/g;
const maxBody=360, maxText=480;
const read=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const write=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const schema=`CREATE TABLE IF NOT EXISTS practice_booking_sms_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, enabled_at INTEGER
)`;
export const bookingTextReady=e=>Boolean(e.PRACTICE_DB&&e.PRACTICE_SMS_OPT_IN==="enabled"&&smsReady(e));

export function bookingTextWithIntake(body){
 if(typeof body!=="string")return "";
 const copy=body.replace(/\r\n?/g,"\n").trim();
 return copy&&!hasBookingEmailIntake(copy)?copy+"\n"+intakeLine:copy;
}
export function renderBookingText(body,values=sample){
 if(typeof body!=="string")return null;
 const copy=bookingTextWithIntake(body);
 if(copy.length>maxBody||!copy.includes("{{appointment_date}}")||/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(copy))return null;
 const rendered=copy.replace(token,(whole,key)=>bookingSmsFields.includes(key)&&typeof values[key]==="string"&&values[key].trim()?values[key]:whole);
 const complete=/\bReply STOP to opt out\.?(?=\s|$)/i.test(rendered)?rendered:rendered+suffix;
 if(/[{}]/.test(rendered)||complete.length>maxText)return null;
 return complete;
}
export async function readBookingText(db,{raw=false}={}){
 const table=await read(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name='practice_booking_sms_settings'");
 const row=table?await read(db,"SELECT body,enabled_at FROM practice_booking_sms_settings WHERE id=1"):null;
 const stored=row?.body??bookingSmsDefault;
 return {body:raw?stored:bookingTextWithIntake(stored),enabledAt:row?.enabled_at??null};
}
export async function saveBookingText(env,{body,enabled},now=Date.now()){
 if(typeof enabled!=="boolean"||!renderBookingText(body)||enabled&&!bookingTextReady(env))return false;
 const db=env.PRACTICE_DB;
 await write(db,schema);
 await write(db,`INSERT INTO practice_booking_sms_settings (id,body,enabled_at) VALUES (1,?,?)
 ON CONFLICT(id) DO UPDATE SET body=excluded.body,enabled_at=CASE WHEN excluded.enabled_at IS NULL THEN NULL
 ELSE COALESCE(practice_booking_sms_settings.enabled_at,excluded.enabled_at) END`,bookingTextWithIntake(body),enabled?now:null);
 return true;
}
// An owner-requested rollout is applied once, using the actual activation
// time. Future owner settings edits take precedence, including switching it off.
export async function enableBookingTextRollout(env,now=Date.now()){
 if(env.PRACTICE_BOOKING_SMS_ROLLOUT!=="2026-12-13"||!bookingTextReady(env))return false;
 const db=env.PRACTICE_DB,key=env.PRACTICE_BOOKING_SMS_ROLLOUT;
 const has=await read(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name='practice_booking_sms_rollouts'");
 if(has&&await read(db,"SELECT id FROM practice_booking_sms_rollouts WHERE id=?",key))return false;
 await db.batch([
  db.prepare(schema).bind(),
  db.prepare("CREATE TABLE IF NOT EXISTS practice_booking_sms_rollouts (id TEXT PRIMARY KEY)").bind(),
  db.prepare(`INSERT INTO practice_booking_sms_settings (id,body,enabled_at)
    SELECT 1,?,? WHERE NOT EXISTS(SELECT 1 FROM practice_booking_sms_rollouts WHERE id=?)
    ON CONFLICT(id) DO UPDATE SET enabled_at=COALESCE(practice_booking_sms_settings.enabled_at,excluded.enabled_at)`)
   .bind(bookingSmsDefault,now,key),
  db.prepare("INSERT INTO practice_booking_sms_rollouts(id) VALUES (?) ON CONFLICT(id) DO NOTHING").bind(key),
 ]);
 return true;
}
const when=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
async function receiptId(bookingId){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("booking-confirmation-sms:"+bookingId))),b=>b.toString(16).padStart(2,"0")).join("");
 return hash.slice(0,8)+"-"+hash.slice(8,12)+"-4"+hash.slice(13,16)+"-8"+hash.slice(17,20)+"-"+hash.slice(20,32);
}
// Only verified paid webhooks or a newly confirmed, explicitly opted-in promo
// may enter this path. The ledger claim prevents duplicate sends.
export async function sendBookingText(env,{bookingId,sessionId,createdAt,start,location,origin},now=Date.now(),transport=sendPracticeSms){
 return dispatchBookingText(env,{bookingId,sessionId,createdAt,start,location,origin},now,transport);
}
export async function sendPromoBookingText(env,{bookingId,createdAt,start,location,origin,phone,disclosureVersion="booking-sms-v2"},now=Date.now(),transport=sendPracticeSms){
 if(!["booking-sms-v2","promo-reminders-v1"].includes(disclosureVersion)||!bookingTextReady(env)||!phone||dialPhone(phone)!==phone||!Number.isSafeInteger(createdAt)||createdAt>now)return "skipped";
 const db=env.PRACTICE_DB;
 const settings=await readBookingText(db);
 if(!Number.isSafeInteger(settings.enabledAt)||createdAt<settings.enabledAt)return "skipped";
 await write(db,`CREATE TABLE IF NOT EXISTS practice_promo_sms_consent (
   visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id), phone_e164 TEXT NOT NULL,
   consented_at INTEGER NOT NULL, disclosure_version TEXT NOT NULL)`);
 await write(db,`INSERT INTO practice_promo_sms_consent(visit_id,phone_e164,consented_at,disclosure_version)
   SELECT v.id,?,?,? FROM practice_manual_visits v
   WHERE v.id=? AND v.phone_e164=? AND v.starts_at=? AND v.state='confirmed' AND v.cancelled_at IS NULL
   ON CONFLICT(visit_id) DO NOTHING`,phone,createdAt,disclosureVersion,bookingId,phone,start);
 return dispatchBookingText(env,{bookingId,createdAt,start,location,origin,manual:true},now,transport);
}
// These records must explicitly cover appointment confirmations, not just general texting or reminders.
const confirmationConsentFilter=`phone=? AND consented_at>0 AND revoked_at IS NULL
 AND ((lower(evidence) LIKE 'appointment confirmation opt-in:%' AND length(trim(substr(evidence,length('appointment confirmation opt-in:')+1)))>=12)
   OR (lower(evidence) LIKE 'appointment messaging opt-in:%' AND length(trim(substr(evidence,length('appointment messaging opt-in:')+1)))>=12))`;
export async function sendManualBookingText(env,{visit,location,origin},now=Date.now(),transport=sendPracticeSms){
 if(!bookingTextReady(env)||visit?.state!=="confirmed"||visit.cancelled_at||!visit.mail_attempted_at)return "skipped";
 const db=env.PRACTICE_DB,contact=await loadContact(db,"client",visit.client_id),phone=contact?.phone;
 if(!phone||(visit.phone_e164&&visit.phone_e164!==phone))return "skipped";
 const consent=await read(db,`SELECT 1 AS valid FROM practice_contact_sms_consent WHERE ${confirmationConsentFilter} AND consented_at<=?`,phone,visit.mail_attempted_at).catch(()=>null);
 if(!consent)return "skipped";
 return dispatchBookingText(env,{bookingId:visit.id,createdAt:Date.parse(visit.created_at),start:visit.starts_at,location,origin,manual:true,explicitPhone:phone},now,transport);
}
async function dispatchBookingText(env,{bookingId,sessionId,createdAt,start,location,origin,manual=false,explicitPhone=null},now,transport){
 if(!bookingTextReady(env)||!Number.isSafeInteger(createdAt)||createdAt>now||!Number.isFinite(Date.parse(start))||Date.parse(start)<=now)return "skipped";
 const db=env.PRACTICE_DB, settings=await readBookingText(db,{raw:true});
 if(!Number.isSafeInteger(settings.enabledAt)||createdAt<settings.enabledAt)return "skipped";
 const body=renderBookingText(settings.body,{appointment_date:when.format(new Date(start)),location});
 if(!body)return "skipped";
 const outbound=body;
 const row=explicitPhone?await read(db,`SELECT v.client_id,? AS phone_e164 FROM practice_manual_visits v
 WHERE v.id=? AND v.state='confirmed' AND v.cancelled_at IS NULL AND v.starts_at=?
 AND (v.phone_e164 IS NULL OR v.phone_e164=?)`,explicitPhone,bookingId,start,explicitPhone):manual?await read(db,`SELECT v.client_id,s.phone_e164 FROM practice_manual_visits v
 JOIN practice_promo_sms_consent s ON s.visit_id=v.id AND s.phone_e164=v.phone_e164
 WHERE v.id=? AND v.state='confirmed' AND v.cancelled_at IS NULL AND v.starts_at=?
 AND s.disclosure_version IN ('booking-sms-v2','promo-reminders-v1')`,bookingId,start):await read(db,`SELECT b.client_id,s.phone_e164 FROM practice_bookings b
 JOIN purchases p ON p.id=b.purchase_id JOIN practice_payments q ON q.booking_id=b.id
 JOIN practice_booking_sms_consent s ON s.booking_id=b.id
 WHERE b.id=? AND p.stripe_session_id=? AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL
 AND b.starts_at=? AND s.disclosure_version IN ('booking-sms-v1','booking-sms-v2','promo-reminders-v1')`,bookingId,sessionId,start);
 if(!row?.client_id||dialPhone(row.phone_e164)!==row.phone_e164||!row.phone_e164)return "skipped";
 const id=await receiptId(bookingId), phone=row.phone_e164;
 const claim=await write(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at)
 SELECT ?,'client',?,'sms',?,'Booking confirmation',?,'dispatching',?
 WHERE EXISTS(SELECT 1 FROM practice_booking_sms_settings WHERE id=1 AND enabled_at=? AND body=?)
 AND EXISTS(${manual?`SELECT 1 FROM practice_manual_visits WHERE id=? AND client_id=? AND starts_at=? AND state='confirmed' AND cancelled_at IS NULL`:
  `SELECT 1 FROM practice_bookings WHERE id=? AND client_id=? AND starts_at=? AND calendar_status='confirmed' AND cancelled_at IS NULL`})
 AND EXISTS(${explicitPhone?`SELECT 1 FROM practice_contact_sms_consent WHERE ${confirmationConsentFilter} AND consented_at<=(SELECT mail_attempted_at FROM practice_manual_visits WHERE id=?)`:manual?`SELECT 1 FROM practice_promo_sms_consent WHERE visit_id=? AND phone_e164=?`:
  `SELECT 1 FROM practice_booking_sms_consent WHERE booking_id=? AND phone_e164=?`})
 AND NOT EXISTS(SELECT 1 FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NOT NULL)
 ON CONFLICT(id) DO NOTHING`,id,row.client_id,phone,outbound,now,settings.enabledAt,settings.body,bookingId,row.client_id,start,...(explicitPhone?[phone,bookingId]:[bookingId,phone]),phone);
 if(claim.meta?.changes!==1)return "skipped";
 try{
  if(explicitPhone){
   const latest=await loadContact(db,"client",row.client_id);
   if(latest?.phone!==phone||!await read(db,`SELECT 1 AS valid FROM practice_contact_sms_consent WHERE ${confirmationConsentFilter}`,phone))throw Error("destination changed");
  }
  const provider=await transport(env,{destination:phone,body:outbound,origin,id});
  await write(db,`UPDATE practice_communications SET provider_id=COALESCE(provider_id,?),
   status=CASE WHEN status='dispatching' THEN 'accepted' ELSE status END WHERE id=?`,provider,id);
  return "accepted";
 }catch{
  await write(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",id);
  return "review";
 }
}
