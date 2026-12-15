import {saveFeedbackSmsConsent} from "../src/visit-feedback-sms-consent.mjs";
import assert from "node:assert/strict";
import {generateKeyPairSync,createPublicKey,sign} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {promoReminderConsentVersion,readReminder,saveReminder} from "../src/appointment-reminders.mjs";

import {bookingSmsDefault,saveBookingText,sendManualBookingText} from "../src/appointment-confirmation-sms.mjs";

const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co",issuer="https://fixture.cloudflareaccess.com",aud="fixture";
const M=60000,H=60*M,now=Date.parse("2026-12-13T22:00:00Z");
const when=ms=>new Date(ms).toISOString();
function fixture(t){
 t.mock.timers.enable({apis:["Date"],now:now-10*M});
 const sql=new DatabaseSync(":memory:");
 for(const file of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql","0030_contact_activity.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 sql.exec("CREATE TABLE practice_promo_sms_consent (visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id),phone_e164 TEXT NOT NULL,consented_at INTEGER NOT NULL,disclosure_version TEXT NOT NULL)");
 const db={prepare(q){
  const p=sql.prepare(q),bind=(...v)=>({first:async()=>p.get(...v)??null,all:async()=>({results:p.all(...v)}),run:async()=>p.columns().length?{results:p.all(...v)}:{meta:p.run(...v)}});
  return {...bind(),bind};
 },batch:async ops=>Promise.all(ops.map(q=>q.run()))};
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,PRACTICE_ADMIN_ACTIONS:"enabled",
  PRACTICE_APPOINTMENT_REMINDERS:"enabled",PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_COMMUNICATIONS:"enabled",
  RESEND_API_KEY:"re_fixture",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"1".repeat(32),
  TWILIO_MESSAGING_SERVICE_SID:"MG"+"1".repeat(32),TWILIO_AUTH_TOKEN:"fixture"};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 env.GOOGLE_SERVICE_ACCOUNT_JSON=JSON.stringify({client_email:"fixture@example.invalid",private_key:privateKey.export({type:"pkcs8",format:"pem"})});
 const calendar=new Map(),calendarReads=[];
 const jwk={...createPublicKey(privateKey).export({format:"jwk"}),kid:"fixture"};
 const claim=[{alg:"RS256",kid:"fixture"},{iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:Math.floor(now/1000)+10000}].map(x=>Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
 const token=claim+"."+sign("RSA-SHA256",Buffer.from(claim),privateKey).toString("base64url");
 const email=[],sms=[];
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
  if(url==="https://api.resend.com/emails"){email.push(JSON.parse(init.body));return Response.json({id:"mail-"+email.length});}
  if(url.startsWith("https://api.twilio.com/")){sms.push(init.body);return Response.json({sid:"SM"+"1".repeat(32)});}
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"fixture-calendar"});
  if(url.startsWith("https://www.googleapis.com/calendar/v3/")&&init.method==="GET"){
   assert.equal(init.headers.Authorization,"Bearer fixture-calendar");
   const id=decodeURIComponent(new URL(url).pathname.split("/").at(-1));calendarReads.push(id);
   const response=calendar.get(id);
   if(response)return response();
   const event=sql.prepare("SELECT starts_at FROM practice_manual_visits WHERE id=? UNION ALL SELECT starts_at FROM practice_bookings WHERE id=?").get(id,id);
   return event?Response.json({id,status:"confirmed",start:{dateTime:event.starts_at}}):new Response(null,{status:404});
  }
  assert.fail("No other external calls: "+url);
 });
 const tick=async(time=Date.now())=>{
  const tasks=[];await worker.scheduled({scheduledTime:time},env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);
 };
 const manual=(slug,start,phone,version,state="confirmed",canceled=null)=>{
  sql.prepare("INSERT INTO clients(id,name,email) VALUES(?,?,?)").run(slug,"Fixture "+slug,slug+"@example.invalid");
  sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at,duration_minutes,phone_e164,cancelled_at) VALUES(?,?,?,?,?,30,?,?)").run(slug,slug,when(start),state,when(now-7*H),phone,canceled);
  if(version)sql.prepare("INSERT INTO practice_promo_sms_consent VALUES(?,?,?,?)").run(slug,phone,now-7*H,version);
 };
 const paid=(slug,start,phone,version,plan="single")=>{
  sql.prepare("INSERT INTO clients(id,name,email) VALUES(?,?,?)").run(slug,"Fixture "+slug,slug+"@example.invalid");
  sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES(?,?,?,?,1)").run(slug,slug,"cs-"+slug,plan);
  sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES(?,?,?,?,'confirmed')").run(slug,slug,slug,when(start));
  sql.prepare("INSERT INTO practice_payments VALUES(?,?,25000,'usd',?)").run("pi-"+slug,slug,when(now-7*H));
  if(version)sql.prepare("INSERT INTO practice_booking_sms_consent VALUES(?,?,?,?)").run(slug,phone,version,when(now-7*H));
 };
 return {db,env,sql,token,email,sms,tick,manual,paid,calendar,calendarReads};
}

test("24h and 1h due windows cover confirmed paid and manual appointments, with exact opt-in, no repeats, no old promo consent",async t=>{
 const {sql,email,sms,tick,manual,paid}=fixture(t);
 const future=now+24*H;
 // On the first deployment tick already-due work must be ignored.
 manual("historical",now-10*M+24*H-30_000,"+15035550120",promoReminderConsentVersion);
 await tick();
 assert.equal(email.length,0);assert.equal(sms.length,0);
 manual("new-promo",future-30_000,"+15035550121",promoReminderConsentVersion);
 manual("old-promo",future-60_000,"+15035550122","booking-sms-v2");
 manual("stop",future-90_000,"+15035550123",promoReminderConsentVersion);
 sql.exec("INSERT INTO practice_contact_sms_consent VALUES('+15035550123','Twilio opt-out',0,1)");
 manual("cancelled",future-120_000,"+15035550124",promoReminderConsentVersion,"released",when(now));
 manual("pending",future-130_000,"+15035550125",promoReminderConsentVersion,"pending");
 manual("package-like",now+H-60_000,null,null);
 paid("paid",now+H-30_000,"+15035550126","booking-sms-v2");
 paid("legacy-upgrade",now+H-120_000,"+15035550127","booking-sms-v2","invite-90");
 paid("promo-upgrade",now+H-180_000,"+15035550128",promoReminderConsentVersion,"invite-60");
 paid("moving",now+H-210_000,"+15035550129","booking-sms-v2");
 sql.prepare("INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,target_start,status) VALUES('move','moving','reschedule',?,?,'pending')").run(when(now+H-210_000),when(now+3*H));
 const before=sql.prepare("SELECT * FROM practice_manual_visits").all();
 t.mock.timers.tick(10*M);await tick();await tick();
 const recipients=email.map(x=>x.to[0]).sort();
 assert.deepEqual(recipients,["legacy-upgrade","new-promo","old-promo","package-like","paid","promo-upgrade","stop"].map(x=>x+"@example.invalid"));
 assert.deepEqual(sms.map(x=>x.get("To")).sort(),["+15035550121","+15035550126","+15035550128"]);
 assert.match(email.find(x=>x.to[0]==="new-promo@example.invalid").text,/introductory 30-minute massage/);
 assert.match(email.find(x=>x.to[0]==="promo-upgrade@example.invalid").text,/in-person 60-minute massage/);
 assert.ok(sms.every(x=>x.get("Body").endsWith("Reply STOP to opt out.")));
 assert.ok(email.every(x=>!x.attachments&& !x.cc));
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_appointment_reminder_receipts").get().n,10);
 assert.deepEqual(sql.prepare("SELECT * FROM practice_manual_visits").all(),before);
});

test("past schedule ticks never catch up; rescheduled confirmed visits are only reminded for the new time",async t=>{
 const {sql,email,tick,manual}=fixture(t);
 await tick();
 manual("move",now+H-7*M,null,null);
 manual("late",now+H-30_000,null,null);
 sql.prepare("UPDATE practice_manual_visits SET starts_at=? WHERE id='move'").run(when(now+H+9*M));
 t.mock.timers.tick(12*M);
 await tick(now-10*M);assert.equal(email.length,0,"delayed ticks do not catch up");
 await tick();assert.deepEqual(email.map(x=>x.to[0]),["late@example.invalid"]);
 t.mock.timers.tick(10*M);await tick();assert.deepEqual(email.map(x=>x.to[0]),["late@example.invalid","move@example.invalid"]);
});

test("private editors expose both reminders and save editable timing and templates without sending",async t=>{
 const {db,env,token,email,sms}=fixture(t);
 const path=origin+"/admin/automations/confirmations";
 assert.equal((await worker.fetch(new Request(path+"?reminder=24h"),env)).status,403);
 const get=()=>worker.fetch(new Request(path+"?reminder=24h",{headers:{"Cf-Access-Jwt-Assertion":token}}),env);
 const page=await get();assert.equal(page.status,200);
 const body=await page.text();
 assert.match(body,/24-hour reminder/);assert.match(body,/1-hour reminder/);
 assert.match(body,/name="minutes"[^>]+value="1440"/);
 assert.match(body,/Preview both channels/);
 const proof=body.match(/appointment-reminder-save" method="post"><input type="hidden" name="proof" value="([^"]+)"/)?.[1];
 assert.ok(proof);
 const save=new Request(origin+"/admin/actions/appointment-reminder-save",{method:"POST",
  headers:{Origin:origin,"Cf-Access-Jwt-Assertion":token},body:new URLSearchParams({proof,minutes:"1200",subject:"My reminder {{appointment_date}}",
   email_body:"Appointment on {{appointment_date}} at {{location}}.",sms_body:"Reminder: {{appointment_date}}",send_email:"yes"})});
 const result=await worker.fetch(save,env);assert.equal(result.status,303,await result.clone().text());
 const updated=await readReminder(db,"24h");
 assert.equal(updated.minutes,1200);assert.equal(updated.sms_body,"Reminder: {{appointment_date}}");assert.equal(updated.send_sms,0);
 assert.equal((await readReminder(db,"1h")).minutes,60);
 assert.match(await saveReminder(db,"24h",{minutes:"60",subject:updated.email_subject,email:updated.email_body,sms:updated.sms_body,sendEmail:true}),/different lead time/);
 assert.equal(email.length,0);assert.equal(sms.length,0);
 assert.equal((await worker.fetch(new Request(origin+"/api/send-appointment-reminders",{method:"POST"}),env)).status,404);
 assert.match(readFileSync(new URL("../public/promo.html",import.meta.url),"utf8"),/data-consent-version="promo-reminders-v1"[^>]*> Text me booking confirmations and appointment reminders/);
});

test("existing email-only reminders also send one text when eligible, independently of email success",async t=>{
 const {sql,email,sms,tick,manual}=fixture(t);
 await tick();
 sql.exec("UPDATE practice_appointment_reminders SET send_sms=0 WHERE send_email=1");
 manual("one-hour",now+H-30_000,"+15035550131",promoReminderConsentVersion);
 manual("day-before",now+24*H-30_000,"+15035550132",promoReminderConsentVersion);
 manual("no-opt-in",now+H-60_000,"+15035550133",null);
 manual("opted-out",now+H-90_000,"+15035550134",promoReminderConsentVersion);
 sql.exec("INSERT INTO practice_contact_sms_consent VALUES('+15035550134','Twilio opt-out',0,1)");
 const fetchFixture=globalThis.fetch;
 t.mock.method(globalThis,"fetch",async(url,init)=>url==="https://api.resend.com/emails"&&
  JSON.parse(init.body).to[0]==="one-hour@example.invalid"?new Response(null,{status:500}):fetchFixture(url,init));
 t.mock.timers.tick(10*M);
 await tick();await tick();
 assert.deepEqual(sms.map(x=>x.get("To")).sort(),["+15035550131","+15035550132"]);
 assert.deepEqual(email.map(x=>x.to[0]).sort(),["day-before","no-opt-in","opted-out"].map(x=>x+"@example.invalid"));
});

test("manual booking texts require scoped consent for the exact number and send only once",async t=>{
 const {sql,env,manual}=fixture(t);
 assert.ok(await saveBookingText(env,{body:bookingSmsDefault,enabled:true},now-8*H));
 for(const [i,name,evidence] of [
  [41,"yes","Appointment messaging opt-in: confirmed in person on Monday"],
  [42,"reminder-only","Appointment reminder opt-in: confirmed in person on Monday"],
  [43,"stopped","Appointment confirmation opt-in: confirmed in person on Monday"],
  [44,"generic","General consent: confirmed in person on Monday"],
 ]){
  const phone="+150355501"+i;
  manual(name,now+H+i*M,phone,null);
  sql.prepare("UPDATE practice_manual_visits SET mail_attempted_at=? WHERE id=?").run(now-10*M,name);
  sql.prepare("INSERT INTO practice_contact_sms_consent VALUES(?,?,?,?)").run(phone,evidence,now-2*H,name==="stopped"?now-60_000:null);
 }
 const calls=[],transport=async(_env,msg)=>{calls.push(msg);return "SM"+"1".repeat(32);};
 const send=name=>sendManualBookingText(env,{visit:sql.prepare("SELECT * FROM practice_manual_visits WHERE id=?").get(name),location:"Fixture address",origin},now,transport);
 assert.equal(await send("yes"),"accepted");
 for(const name of ["yes","reminder-only","stopped","generic"])assert.equal(await send(name),"skipped");
 assert.deepEqual(calls.map(x=>x.destination),["+15035550141"]);
 assert.match(calls[0].body,/masonpalmer.co\/intake/);
});


test("Calendar deletions, canceled events, changed times and lookup failures suppress both reminder channels",async t=>{
 const {sql,email,sms,tick,manual,paid,calendar,calendarReads}=fixture(t);
 await tick();
 const deletedAt=now+24*H-30_000,canceledAt=now+H-30_000;
 manual("calendar-deleted",deletedAt,"+15035550151",promoReminderConsentVersion);
 paid("calendar-canceled",canceledAt,"+15035550152","booking-sms-v2");
 manual("calendar-moved",now+H-60_000,"+15035550153",promoReminderConsentVersion);
 paid("calendar-outage",now+24*H-60_000,"+15035550154","booking-sms-v2");
 paid("calendar-confirmed",now+H-90_000,"+15035550155","booking-sms-v2");
 calendar.set("calendar-deleted",()=>new Response(null,{status:410}));
 calendar.set("calendar-canceled",()=>Response.json({id:"calendar-canceled",status:"cancelled",start:{dateTime:when(canceledAt)}}));
 calendar.set("calendar-moved",()=>Response.json({id:"calendar-moved",status:"confirmed",start:{dateTime:when(now+3*H)}}));
 calendar.set("calendar-outage",()=>new Response(null,{status:503}));
 t.mock.timers.tick(10*M);
 await tick();
 assert.deepEqual(email.map(m=>m.to[0]),["calendar-confirmed@example.invalid"]);
 assert.deepEqual(sms.map(m=>m.get("To")),["+15035550155"]);
 assert.equal(calendarReads.length,5,"email and SMS share one fresh lookup");
 assert.deepEqual(sql.prepare("SELECT DISTINCT visit_id FROM practice_appointment_reminder_receipts").all().map(r=>r.visit_id),["calendar-confirmed"]);
 assert.equal(sql.prepare("SELECT cancelled_at FROM practice_manual_visits WHERE id='calendar-deleted'").get().cancelled_at,null,"no appointment or billing mutation");
});

test("post-visit cron sends at most once per channel and respects STOP, reminder-only consent and calendar no-shows",async t=>{
 const {db,sql,env,email,sms,tick,manual,calendar}=fixture(t);
 const at=Date.now(), start=at-150*M;
 env.PRACTICE_VISIT_FEEDBACK="enabled";
 env.PRACTICE_VISIT_FEEDBACK_SINCE=when(at-5*H);
 env.PRACTICE_APPOINTMENT_REMINDERS="disabled";
 for(const [i,id] of ["eligible","stopped","reminders-only","no-show","deleted","moved","pre-rollout"].entries()){
  const phone="+150355501"+(60+i);
  const starts=id==="pre-rollout"?at-6*H:start-i*M;
  manual(id,starts,phone,promoReminderConsentVersion);
  if(id!=="reminders-only")sql.prepare("INSERT INTO practice_contact_sms_consent VALUES(?,?,?,?)")
    .run(phone,"Appointment messaging opt-in: post-visit feedback SMS agreed in person",at-7*H,null);
  if(id!=="reminders-only")await saveFeedbackSmsConsent(db,{id,phone,phoneRevision:0},"Fixture client agreed in person",at-6*H);
  if(id==="stopped")sql.prepare("UPDATE practice_contact_sms_consent SET revoked_at=? WHERE phone=?").run(at-10*M,phone);
  calendar.set(id,()=>id==="deleted"?new Response(null,{status:404}):Response.json({id,status:"confirmed",
   start:{dateTime:when(starts+(id==="moved"?30*M:0))},end:{dateTime:when(starts+30*M)},
   summary:id==="no-show"?"[NO SHOW] Test appointment":"Test appointment"}));
 }
 await tick();await tick();
 assert.deepEqual(email.map(x=>x.to[0]).sort(),["eligible","reminders-only","stopped"].map(x=>x+"@example.invalid"));
 assert.deepEqual(sms.map(x=>x.get("To")),["+15035550160"]);
 assert.ok([...email.map(x=>x.text),...sms.map(x=>x.get("Body"))].every(x=>x.includes("https://masonpalmer.co/feedback")));
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_visit_feedback_claims").get().n,4);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_communications WHERE status='accepted'").get().n,4);
});
