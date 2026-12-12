import {dialPhone, smsReady, sendPracticeSms} from "./admin-communications.mjs";

export const bookingSmsDefault="Mason Palmer: You're booked for {{appointment_date}} at {{location}}.";
export const bookingSmsFields=Object.freeze(["appointment_date","location"]);
const suffix="\nReply STOP to opt out.";
const sample={appointment_date:"Tue, Jan 5 at 10:00 AM PT",location:"Your appointment address"};
const token=/\{\{([a-z_]+)\}\}/g;
const maxBody=300, maxText=480;
const read=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const write=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const schema=`CREATE TABLE IF NOT EXISTS practice_booking_sms_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, enabled_at INTEGER
)`;
export const bookingTextReady=e=>Boolean(e.PRACTICE_DB&&e.PRACTICE_SMS_OPT_IN==="enabled"&&smsReady(e));

export function renderBookingText(body,values=sample){
 if(typeof body!=="string")return null;
 const copy=body.trim();
 if(copy.length>maxBody||!copy.includes("{{appointment_date}}")||/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(copy))return null;
 const rendered=copy.replace(token,(whole,key)=>bookingSmsFields.includes(key)&&typeof values[key]==="string"&&values[key].trim()?values[key]:whole);
 if(/[{}]/.test(rendered)||rendered.length+suffix.length>maxText)return null;
 return rendered+suffix;
}
export async function readBookingText(db){
 const table=await read(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name='practice_booking_sms_settings'");
 const row=table?await read(db,"SELECT body,enabled_at FROM practice_booking_sms_settings WHERE id=1"):null;
 return {body:row?.body??bookingSmsDefault,enabledAt:row?.enabled_at??null};
}
export async function saveBookingText(env,{body,enabled},now=Date.now()){
 if(typeof enabled!=="boolean"||!renderBookingText(body)||enabled&&!bookingTextReady(env))return false;
 const db=env.PRACTICE_DB;
 await write(db,schema);
 await write(db,`INSERT INTO practice_booking_sms_settings (id,body,enabled_at) VALUES (1,?,?)
 ON CONFLICT(id) DO UPDATE SET body=excluded.body,enabled_at=CASE WHEN excluded.enabled_at IS NULL THEN NULL
 ELSE COALESCE(practice_booking_sms_settings.enabled_at,excluded.enabled_at) END`,body.trim(),enabled?now:null);
 return true;
}
const when=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
async function receiptId(bookingId){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("booking-confirmation-sms:"+bookingId))),b=>b.toString(16).padStart(2,"0")).join("");
 return hash.slice(0,8)+"-"+hash.slice(8,12)+"-4"+hash.slice(13,16)+"-8"+hash.slice(17,20)+"-"+hash.slice(20,32);
}
// Only call from the verified, paid booking webhook path. Atomic claim uses
// the exact consented number, and an uncertain Twilio outcome is not retried.
export async function sendBookingText(env,{bookingId,sessionId,createdAt,start,location,origin,intakeUrl},now=Date.now(),transport=sendPracticeSms){
 if(!bookingTextReady(env)||!Number.isSafeInteger(createdAt)||createdAt>now||!Number.isFinite(Date.parse(start))||Date.parse(start)<=now)return "skipped";
 const db=env.PRACTICE_DB, settings=await readBookingText(db);
 if(!Number.isSafeInteger(settings.enabledAt)||createdAt<settings.enabledAt)return "skipped";
 const body=renderBookingText(settings.body,{appointment_date:when.format(new Date(start)),location});
 if(!body)return "skipped";
 // The private link is sent to the opted-in number, not retained in the text log.
 const appendix=intakeUrl&&origin==="https://masonpalmer.co"&&/^https:\/\/masonpalmer\.co\/book\/intake\/#v1\.[0-9a-f]{32}\.\d{10}\.[0-9a-f]{64}$/.test(intakeUrl);
 const outbound=appendix?body.slice(0,-suffix.length)+"\nFill out your intake: "+intakeUrl+suffix:body;
 const row=await read(db,`SELECT b.client_id,s.phone_e164 FROM practice_bookings b
 JOIN purchases p ON p.id=b.purchase_id JOIN practice_payments q ON q.booking_id=b.id
 JOIN practice_booking_sms_consent s ON s.booking_id=b.id
 WHERE b.id=? AND p.stripe_session_id=? AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL
 AND b.starts_at=? AND s.disclosure_version IN ('booking-sms-v1','booking-sms-v2')`,bookingId,sessionId,start);
 if(!row?.client_id||dialPhone(row.phone_e164)!==row.phone_e164||!row.phone_e164)return "skipped";
 const id=await receiptId(bookingId), phone=row.phone_e164;
 const claim=await write(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at)
 SELECT ?,'client',?,'sms',?,'Booking confirmation',?,'dispatching',?
 WHERE EXISTS(SELECT 1 FROM practice_booking_sms_settings WHERE id=1 AND enabled_at=? AND body=?)
 AND EXISTS(SELECT 1 FROM practice_bookings WHERE id=? AND client_id=? AND starts_at=? AND calendar_status='confirmed' AND cancelled_at IS NULL)
 AND EXISTS(SELECT 1 FROM practice_booking_sms_consent WHERE booking_id=? AND phone_e164=?)
 AND NOT EXISTS(SELECT 1 FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NOT NULL)
 ON CONFLICT(id) DO NOTHING`,id,row.client_id,phone,body,now,settings.enabledAt,settings.body,bookingId,row.client_id,start,bookingId,phone,phone);
 if(claim.meta?.changes!==1)return "skipped";
 try{
  const provider=await transport(env,{destination:phone,body:outbound,origin,id});
  await write(db,`UPDATE practice_communications SET provider_id=COALESCE(provider_id,?),
   status=CASE WHEN status='dispatching' THEN 'accepted' ELSE status END WHERE id=?`,provider,id);
  return "accepted";
 }catch{
  await write(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",id);
  return "review";
 }
}
