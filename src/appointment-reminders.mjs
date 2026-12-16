import {ownerForm,signAdminForm} from "./admin-action-forms.mjs";
import {dialPhone,ensureCommunicationSchema,loadContact,sendPracticeSms} from "./admin-communications.mjs";
import {bookingTextReady} from "./appointment-confirmation-sms.mjs";

export const reminderScope="appointment-reminder-save";
export const remindersInternalOrigin="https://booking-lock.invalid";
export const remindersInternalPath="/send-appointment-reminders";
export const remindersInternalUrl=remindersInternalOrigin+remindersInternalPath;
export const promoReminderConsentVersion="promo-reminders-v1";
const MINUTE=60000, INTERVAL=5*MINUTE;
const defaultSubject="Massage reminder: {{appointment_date}}";
const defaultEmail="Hi {{first_name}},\n\nA reminder of your {{appointment}} with Mason.\n\nWhen: {{appointment_date}}\nWhere: {{location}}\n\nIf you need to reach me, reply to this email.\n\nMason";
const defaultText="Mason Palmer: A reminder of your {{appointment}} on {{appointment_date}} at {{location}}.";
const stop="\nReply STOP to opt out.";
export const reminderOptions=Object.freeze({"24h":{label:"24-hour reminder",minutes:1440},"1h":{label:"1-hour reminder",minutes:60}});
const fields=["first_name","appointment","appointment_date","location"];
const sample={first_name:"Alex",appointment:"in-person 90-minute massage",appointment_date:"Tuesday, Jan 5 at 10:00 AM Pacific",location:"Your appointment address"};
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const exists=async(db,table)=>Boolean(await first(db,"SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name=?",table));
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const run=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
export const remindersEnabled=e=>e.PRACTICE_APPOINTMENT_REMINDERS==="enabled"&&Boolean(e.PRACTICE_DB);
const scopeTable="practice_appointment_reminders";
const attemptsTable="practice_appointment_reminder_receipts";
const schema=[
 `CREATE TABLE IF NOT EXISTS ${scopeTable} (
 id TEXT PRIMARY KEY, minutes INTEGER NOT NULL, email_subject TEXT NOT NULL, email_body TEXT NOT NULL, sms_body TEXT NOT NULL,
 send_email INTEGER NOT NULL, send_sms INTEGER NOT NULL, active_since INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS ${attemptsTable} (
 id TEXT PRIMARY KEY, reminder_id TEXT NOT NULL, kind TEXT NOT NULL, visit_id TEXT NOT NULL, starts_at TEXT NOT NULL,
 channel TEXT NOT NULL, created_ms INTEGER NOT NULL, UNIQUE(reminder_id,kind,visit_id,starts_at,channel))`
];
const defaultSetting=id=>({id,minutes:reminderOptions[id].minutes,email_subject:defaultSubject,email_body:defaultEmail,
 sms_body:defaultText,send_email:1,send_sms:1,active_since:null});
const known=id=>Object.hasOwn(reminderOptions,id);
export const reminderHref=id=>"/admin/automations/confirmations?template=booking_confirmation&reminder="+encodeURIComponent(id);
const initialized=async(db,now)=>{
 if(!await exists(db,scopeTable)||!await exists(db,attemptsTable))
  await db.batch(schema.map(x=>db.prepare(x).bind()));
 for(const id of Object.keys(reminderOptions)){
  const s=defaultSetting(id);
  await run(db,`INSERT INTO ${scopeTable}(id,minutes,email_subject,email_body,sms_body,send_email,send_sms,active_since)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,id,s.minutes,s.email_subject,s.email_body,s.sms_body,s.send_email,s.send_sms,now);
 }
};
export async function readReminder(db,id){
 if(!known(id))return null;
 return await exists(db,scopeTable)?await first(db,`SELECT * FROM ${scopeTable} WHERE id=?`,id)||defaultSetting(id):defaultSetting(id);
}
function parseField(text,max,requiredDate=false,single=false){
 if(typeof text!=="string")return null;
 const val=text.replace(/\r\n?/g,"\n").trim(), matches=[...val.matchAll(/{{([a-z_]+)}}/g)];
 if(!val||val.length>max||/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(val)||single&&val.includes("\n")||
   matches.some(m=>!fields.includes(m[1]))||/[{}]/.test(val.replace(/{{([a-z_]+)}}/g,""))||requiredDate&&!matches.some(m=>m[1]==="appointment_date"))return null;
 return val;
}
function render(val,data){
 return String(val??"").replace(/{{([a-z_]+)}}/g,(_,k)=>String(data[k]||"").replace(/[\u0000-\u001f\u007f-\u009f]/g," ").trim().slice(0,200));
}
function actionsFor(setting,values){
 const subject=render(setting.email_subject,values),text=render(setting.email_body,values);
 const sms=render(setting.sms_body,values);
 return {subject,text,html:"<p>"+esc(text).replaceAll("\n\n","</p><p>").replaceAll("\n","<br>")+"</p>",
  sms:sms+( /\bReply STOP to opt out\b/i.test(sms)?"":stop)};
}
export async function saveReminder(db,id,input,now=Date.now()){
 if(!known(id)||!/^\d{1,5}$/.test(input.minutes||""))return "Choose a lead time from 15 to 10,080 minutes.";
 const minutes=Number(input.minutes),subject=parseField(input.subject,160,false,true),email=parseField(input.email,3000,true),sms=parseField(input.sms,300,true);
 if(minutes<15||minutes>10080)return "Choose a lead time from 15 minutes to 7 days.";
 if(!subject||!email||!sms||actionsFor({email_subject:subject,email_body:email,sms_body:sms},sample).sms.length>480)return "Check the wording. Include {{appointment_date}} and use only the listed fields.";
 const other=await readReminder(db,id==="24h"?"1h":"24h");
 if((input.sendEmail||input.sendSms)&&(other.send_email||other.send_sms)&&other.minutes===minutes)return "Choose a different lead time from the other reminder.";
 await initialized(db,now);
 await run(db,`UPDATE ${scopeTable} SET minutes=?,email_subject=?,email_body=?,sms_body=?,send_email=?,send_sms=?,active_since=? WHERE id=?`,
  minutes,subject,email,sms,Number(input.sendEmail),Number(input.sendSms),now,id);
 return null;
}
export function reminderNavigation(current=""){
 return '<nav class="confirmation-channel" aria-label="Booking reminders">'+Object.entries(reminderOptions).map(([id,{label}])=>
  '<a href="'+esc(reminderHref(id))+'"'+(id===current?' aria-current="page"':'')+'>'+label+'</a>').join("")+'</nav>';
}
export async function renderReminderEditor(req,setting,{canEdit,smsReady,enabled,saved=false,error=""}){
 const option=reminderOptions[setting.id],preview=actionsFor(setting,sample);
 const proof=canEdit?await signAdminForm(req,{action:reminderScope,reminder:setting.id}):null;
 const body=`<p class="confirmation-ready">${enabled?(setting.active_since===null?"Ready to start. No missed reminders will be sent.":"Automatic · Confirmed appointments only"):"Automatic sending is unavailable."} ${smsReady?"Email reminders also send a text when the client has opted in for appointment reminders.":"Texting isn’t connected."}</p>
 ${saved?'<p role="status">Reminder saved.</p>':""}${error?'<p role="alert">'+esc(error)+'</p>':""}
 <label>Minutes before the appointment <input type="number" name="minutes" min="15" max="10080" required value="${esc(setting.minutes)}"></label>
 <details class="confirmation-help"><summary>Message fields</summary><p>${fields.map(k=>'<code>{{'+k+'}}</code>').join(" · ")}. The appointment time is required.</p></details>
 <h3>Email</h3><label><input type="checkbox" name="send_email" value="yes"${setting.send_email?" checked":""}> Send email</label>
 <label>Subject <input type="text" name="subject" required maxlength="160" value="${esc(setting.email_subject)}"></label>
 <label class="confirmation-message">Email message <textarea name="email_body" required maxlength="3000" rows="5">${esc(setting.email_body)}</textarea></label>
 <h3>Text</h3><label><input type="checkbox" name="send_sms" value="yes"${setting.send_sms?" checked":""}> Send text even when email is off</label>
 <label class="confirmation-message">Text message <textarea name="sms_body" required maxlength="300" rows="3">${esc(setting.sms_body)}</textarea></label>
 <details class="confirmation-help"><summary>Preview both channels</summary><p class="muted">Sample appointment. No message will be sent.</p>
 <strong id="reminder-preview-subject">${esc(preview.subject)}</strong><pre class="confirmation-text-example" id="reminder-preview-email">${esc(preview.text)}</pre>
 <pre class="confirmation-text-example" id="reminder-preview-text">${esc(preview.sms)}</pre></details>
 ${canEdit?'<button class="confirmation-primary">Save reminder</button>':""}`;
 return `<section class="confirmation-editor"><h2>${option.label}</h2>${canEdit?ownerForm(reminderScope,proof,body):"<fieldset disabled>"+body+"</fieldset>"}</section>`;
}
export const reminderPreviewScript=`(()=>{
 const form=document.querySelector("form[action$='/appointment-reminder-save']");if(!form)return;
 const vals=${JSON.stringify(sample)};
 const out=document.getElementById("reminder-preview-text");
 function paint(){
 const fill=val=>val.replace(/{{([a-z_]+)}}/g,(all,key)=>vals[key]||all);
 document.getElementById("reminder-preview-subject").textContent=fill(form.elements.subject.value);
 document.getElementById("reminder-preview-email").textContent=fill(form.elements.email_body.value);
 const sms=fill(form.elements.sms_body.value);out.textContent=sms+(/\\bReply STOP to opt out\\b/i.test(sms)?"":"\\nReply STOP to opt out.");
 }form.addEventListener("input",paint);paint();
})();`;

export async function appointmentMessageCandidates(db,from,to){
 const rows=[];
 if(await exists(db,"practice_bookings")){
  const pending=await exists(db,"practice_schedule_actions");
  rows.push(...await all(db,`SELECT 'paid' AS kind,b.id,b.client_id,b.starts_at,p.plan,c.name,c.email,NULL AS phone_e164,NULL AS duration_minutes,NULL AS package_id,NULL AS invite_cash_terms
  FROM practice_bookings b JOIN clients c ON c.id=b.client_id JOIN purchases p ON p.id=b.purchase_id JOIN practice_payments q ON q.booking_id=b.id
  WHERE b.calendar_status='confirmed' AND b.cancelled_at IS NULL AND datetime(b.starts_at) BETWEEN datetime(?) AND datetime(?)
  ${pending?"AND NOT EXISTS(SELECT 1 FROM practice_schedule_actions a WHERE a.booking_id=b.id AND a.status='pending')":""}
  ORDER BY b.starts_at LIMIT 12`,from,to));
 }
 if(await exists(db,"practice_manual_visits")){
  const pending=await exists(db,"practice_manual_schedule_actions");
  const pendingType=await exists(db,"practice_appointment_type_edits");
  rows.push(...await all(db,`SELECT 'manual' AS kind,v.*,NULL AS plan,c.name,c.email
  FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
  WHERE v.state='confirmed' AND v.cancelled_at IS NULL AND datetime(v.starts_at) BETWEEN datetime(?) AND datetime(?)
  ${pending?"AND NOT EXISTS(SELECT 1 FROM practice_manual_schedule_actions a WHERE a.visit_id=v.id AND a.state='pending')":""}
  ${pendingType?"AND NOT EXISTS(SELECT 1 FROM practice_appointment_type_edits t WHERE t.visit_id=v.id)":""}
  ORDER BY v.starts_at LIMIT 12`,from,to));
 }
 return rows;
}
async function reminderPhone(db,visit){
 const phone=(await loadContact(db,"client",visit.client_id))?.phone;
 if(!phone||dialPhone(phone)!==phone||await first(db,"SELECT 1 AS opted_out FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NOT NULL",phone))return null;
 const manual=visit.kind==="manual",table=manual?"practice_promo_sms_consent":"practice_booking_sms_consent";
 if(await exists(db,table)){
  // Cached promo pages and legacy records granted booking-confirmation texts only.
  if(manual&&visit.phone_e164===phone&&await first(db,`SELECT 1 AS valid FROM ${table} WHERE visit_id=? AND phone_e164=? AND disclosure_version=? AND consented_at>0`,visit.id,phone,promoReminderConsentVersion))return phone;
  if(!manual&&await first(db,`SELECT 1 AS valid FROM ${table} WHERE booking_id=? AND phone_e164=? AND disclosure_version=?`,visit.id,phone,visit.plan.startsWith("invite-")?promoReminderConsentVersion:"booking-sms-v2"))return phone;
 }
 // Only an explicit, independently recorded reminder-specific consent field qualifies.
 return (await first(db,`SELECT 1 AS valid FROM practice_contact_sms_consent WHERE phone=? AND consented_at>0 AND revoked_at IS NULL
  AND ((lower(evidence) LIKE 'appointment reminder opt-in:%' AND length(trim(substr(evidence,length('appointment reminder opt-in:')+1)))>=12)
   OR (lower(evidence) LIKE 'appointment messaging opt-in:%' AND length(trim(substr(evidence,length('appointment messaging opt-in:')+1)))>=12))`,phone))?phone:null;
}
const emailOk=x=>typeof x==="string"&&x.length<=254&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(x);
async function sendOne(env,setting,visit,channel,transport,values,clock,verify){
 const db=env.PRACTICE_DB, destination=channel==="email"?(emailOk(visit.email)?visit.email:null):bookingTextReady(env)?await reminderPhone(db,visit):null;
 if(!destination||!transport||Date.parse(visit.starts_at)<=clock())return;
 const msg=actionsFor(setting,values);
 if(channel==="email"?msg.subject.length>250:msg.sms.length>480)return;
 if(!await verify()||Date.parse(visit.starts_at)<=clock())return;
 const id=crypto.randomUUID(),now=clock();
 const claim=await run(db,`INSERT INTO ${attemptsTable}(id,reminder_id,kind,visit_id,starts_at,channel,created_ms)
  VALUES (?,?,?,?,?,?,?) ON CONFLICT(reminder_id,kind,visit_id,starts_at,channel) DO NOTHING`,id,setting.id,visit.kind,visit.id,visit.starts_at,channel,now);
 if(claim.meta?.changes!==1)return;
 const subject=channel==="email"?msg.subject:reminderOptions[setting.id].label;
 await run(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at)
  VALUES (?,'client',?,?,?,?,?,'dispatching',?)`,id,visit.client_id,channel,destination,subject,channel==="email"?msg.text:msg.sms,now);
 try{
  const provider=await transport(destination,msg,id);
  if(!provider)throw Error("no receipt");
  await run(db,`UPDATE practice_communications SET provider_id=COALESCE(provider_id,?),
   status=CASE WHEN status='dispatching' THEN 'accepted' ELSE status END WHERE id=?`,provider,id);
 }catch{await run(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",id);}
}
export async function runAppointmentReminders(env,scheduledAt,{describe,when,location,origin,sendMail,verifyCalendar,transport=sendPracticeSms,clock=Date.now}){
 const now=clock();
 if(!remindersEnabled(env)||typeof verifyCalendar!=="function"||!Number.isSafeInteger(scheduledAt)||scheduledAt>now||now-scheduledAt>INTERVAL)return;
 const db=env.PRACTICE_DB;
 await initialized(db,now);
 await ensureCommunicationSchema(db);
 const settings=await all(db,`SELECT * FROM ${scopeTable} WHERE send_email=1 OR send_sms=1 ORDER BY minutes DESC`);
 const tasks=[];
 for(const setting of settings){
  if(!known(setting.id))continue;
  const max=scheduledAt+setting.minutes*MINUTE,min=max-INTERVAL;
  const rows=await appointmentMessageCandidates(db,new Date(min).toISOString(),new Date(max).toISOString());
  for(const visit of rows){
   const start=Date.parse(visit.starts_at),due=start-setting.minutes*MINUTE;
   if(!Number.isFinite(start)||start<=now||due<=scheduledAt-INTERVAL||due>scheduledAt||due<setting.active_since)continue;
   const values={first_name:String(visit.name||"").trim().split(/\s+/)[0]||"there",appointment:describe(visit),appointment_date:when(visit.starts_at),location};
   let verification;
   const verify=()=>verification??=Promise.resolve().then(()=>verifyCalendar(visit)).catch(()=>false);
   if(setting.send_email&&sendMail)tasks.push(()=>sendOne(env,setting,visit,"email",async(to,message,id)=>sendMail(env,"appointment-reminder/"+id,{to,subject:message.subject,text:message.text,html:message.html}),values,clock,verify));
   if((setting.send_sms||setting.send_email)&&bookingTextReady(env)&&await reminderPhone(db,visit))tasks.push(()=>sendOne(env,setting,visit,"sms",async(destination,message,id)=>{
     if(await reminderPhone(db,visit)!==destination)throw Error("destination changed");
     return transport(env,{destination,body:message.sms,origin,id});
    },values,clock,verify));
  }
 }
 // Normal capacity is one visit per time. Batch channels together and keep the calendar lock bounded.
 for(let i=0;i<Math.min(tasks.length,12);i+=6)
  await Promise.allSettled(tasks.slice(i,Math.min(i+6,12)).map(task=>task()));
}
