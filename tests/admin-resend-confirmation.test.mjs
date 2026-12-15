import assert from "node:assert/strict";
import {generateKeyPairSync,createPublicKey,createHash,sign} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {clientPhoneTable} from "../src/admin-client-phone.mjs";
import {ensureCommunicationSchema} from "../src/admin-communications.mjs";
import {saveEmailTemplate} from "../src/admin-templates.mjs";
import {saveBookingText} from "../src/appointment-confirmation-sms.mjs";

const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co",issuer="https://fixture.cloudflareaccess.com",aud="fixture";
const paths={profile:origin+"/admin/clients/client-a?tab=appointments",submit:origin+"/admin/actions/resend-confirmation"};
const now=Date.parse("2026-12-13T20:30:00.000Z"),starts="2026-12-15T19:00:00.000Z",id=createHash("sha256").update("promo-visit-v1:client@example.invalid").digest("hex").slice(0,32);
async function setup(t){
 t.mock.timers.enable({apis:["Date"],now});
 const sql=new DatabaseSync(":memory:");
 for(const file of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql","0028_manual_visit_intake.sql","0030_contact_activity.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 sql.exec("INSERT INTO clients(id,name,email) VALUES('client-a','Demo Client','client@example.invalid'),('other','Other Client','other@example.invalid')");
 sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at,duration_minutes,phone_e164,mail_state,mail_attempted_at) VALUES(?,'client-a',?,'confirmed',?,30,'+15035550111','pending',?)").run(id,starts,new Date(now).toISOString(),now-10*60000);
 sql.exec("CREATE TABLE practice_promo_sms_consent (visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id),phone_e164 TEXT NOT NULL,consented_at INTEGER NOT NULL,disclosure_version TEXT NOT NULL)");
 sql.prepare("INSERT INTO practice_promo_sms_consent VALUES(?,'+15035550111',?,'booking-sms-v2')").run(id,now-60000);
 const db={prepare(q){
  const p=sql.prepare(q),bind=(...v)=>({first:async()=>p.get(...v)??null,all:async()=>({results:p.all(...v)}),run:async()=>p.columns().length?{results:p.all(...v)}:{meta:p.run(...v)}});
  return {...bind(),bind};
 },batch:async ops=>Promise.all(ops.map(q=>q.run()))};
 await ensureCommunicationSchema(db);
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const jwk={...createPublicKey(privateKey).export({format:"jwk"}),kid:"fixture"};
 const claim=[{alg:"RS256",kid:"fixture"},{iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:now/1000+600}].map(x=>Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
 const signer=claim+"."+sign("RSA-SHA256",Buffer.from(claim),privateKey).toString("base64url");
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,PRACTICE_ADMIN_ACTIONS:"enabled",
  PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_COMMUNICATIONS:"enabled",
  RESEND_API_KEY:"re_fixture",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"1".repeat(32),
  TWILIO_MESSAGING_SERVICE_SID:"MG"+"1".repeat(32),TWILIO_AUTH_TOKEN:"fixture",PRACTICE_MASSAGE_PROMO:"enabled"};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const emails=[],texts=[];
 const fetcher=async(url,init)=>{
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
  if(url==="https://api.resend.com/emails"){emails.push(JSON.parse(init.body));return Response.json({id:"mail-"+emails.length});}
  if(url.startsWith("https://api.twilio.com/")){texts.push(init.body);return Response.json({sid:"SM"+"1".repeat(32)});}
  assert.fail("No Calendar, Stripe, or other external calls: "+url);
 };
 t.mock.method(globalThis,"fetch",fetcher);
 const get=async()=>{
  const page=await worker.fetch(new Request(paths.profile,{headers:{"Cf-Access-Jwt-Assertion":signer}}),env);
  assert.equal(page.status,200);return page.text();
 };
 const proof=async()=>{const html=await get();return html.match(/data-confirmation-resend[^>]*><input type="hidden" name="proof" value="([^"]+)"/)?.[1];};
 const post=(proof,headers={})=>worker.fetch(new Request(paths.submit,{method:"POST",
  headers:{"Cf-Access-Jwt-Assertion":signer,Origin:origin,Accept:"application/json",...headers},body:new URLSearchParams({proof,visitId:"other",recipient:"ignored@example.invalid"})}),env);
 return {env,sql,emails,texts,get,proof,post};
}

test("staff client appointment row resends the exact complimentary visit once on both permitted channels",async t=>{
 const {env,sql,emails,texts,get,proof,post}=await setup(t);
 const html=await get();assert.match(html,/Complimentary 30-minute massage/);assert.match(html,/>Resend confirmation<\/button>/);
 assert.doesNotMatch(html,/name="kind" value="(?:reschedule|cancel|refund)"/);
 const token=await proof();assert.ok(token);
 assert.equal((await post(token,{Origin:"https://outside.invalid"})).status,403);
 assert.equal((await post(token.slice(0,token.lastIndexOf(".")+1)+(token[token.lastIndexOf(".")+1]==="x"?"y":"x")+token.slice(token.lastIndexOf(".")+2))).status,400);
 const before=sql.prepare("SELECT * FROM practice_manual_visits").get();
 sql.prepare("INSERT INTO practice_manual_confirmation_copy VALUES(?,?)").run(id,JSON.stringify({to:"client@example.invalid",subject:"Old pending copy",text:"fixture",html:"<p>fixture</p>",ics:"DTSTART:20261215T190000Z"}));
 const outcomes=await Promise.all([post(token),post(token)]);
 for(const r of outcomes)assert.equal(r.status,200);
 assert.match((await outcomes[0].json()).message,/Email sent.*Twilio accepted the text.*Delivery isn’t confirmed/);
 assert.match((await outcomes[1].json()).message,/No duplicate sent/);
 const reload=await proof();assert.notEqual(reload,token);
 assert.match((await (await post(reload)).json()).message,/No duplicate sent/);
 const jobs=[];await worker.scheduled(null,env,{waitUntil:p=>jobs.push(p)});await Promise.all(jobs);
 assert.equal(emails.length,1);assert.equal(texts.length,1);
 assert.deepEqual(emails[0].to,["client@example.invalid"]);assert.deepEqual(emails[0].cc,["hello@masonpalmer.co"]);
 assert.match(emails[0].text,/introductory 30-minute massage/);
 assert.match(emails[0].text,/See you soon,\nMason/);
 assert.doesNotMatch(emails[0].text,/Cancellation and refund policy|Refer a friend/);
 assert.match(emails[0].text,/11:00 AM/);assert.match(emails[0].text,/https:\/\/masonpalmer.co\/intake/);
 assert.equal(texts[0].get("To"),"+15035550111");assert.match(texts[0].get("Body"),/https:\/\/masonpalmer.co\/intake.*Reply STOP/s);
 sql.exec("UPDATE practice_communications SET status='delivered' WHERE channel='sms'");
 assert.match((await (await post(token)).json()).message,/No duplicate sent.*Text delivered/);
 sql.exec("UPDATE practice_communications SET status='undelivered' WHERE channel='sms'");
 assert.match((await (await post(token)).json()).message,/No duplicate sent.*Twilio marked the text undelivered/);
 assert.equal(texts.length,1);
 assert.deepEqual(sql.prepare("SELECT * FROM practice_manual_visits").get(),before);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_payments").get().n,0);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_communications WHERE status IN ('accepted','undelivered')").get().n,2);
});

test("a changed phone invalidates an open row; the fresh row never inherits opt-in for a replacement number",async t=>{
 const {sql,emails,texts,proof,post}=await setup(t);
 const old=await proof();
 sql.exec(clientPhoneTable);
 sql.exec("INSERT INTO practice_client_phones VALUES('client-a','+15035550144',1)");
 assert.equal((await post(old)).status,409);
 assert.equal(emails.length,0);
 const result=await (await post(await proof())).json();
 assert.match(result.message,/Email sent.*This number has no recorded opt-in/);
 assert.equal(emails.length,1);assert.equal(texts.length,0);
 t.mock.timers.tick(61_000);
 sql.exec("INSERT INTO practice_contact_sms_consent VALUES('+15035550144','Documented agreement from client',1,NULL)");
 const explicit=await (await post(await proof())).json();
 assert.match(explicit.message,/Email sent.*Twilio accepted the text.*Delivery isn’t confirmed/);
 assert.equal(texts[0].get("To"),"+15035550144");
});

test("STOP blocks even documented consent; an appointment or email change invalidates the signed row",async t=>{
 const {sql,emails,texts,get,proof,post}=await setup(t);
 const first=await proof();
 sql.exec("UPDATE clients SET email='different@example.invalid' WHERE id='client-a'");
 assert.equal((await post(first)).status,409);
 const current=await proof();
 sql.exec("UPDATE practice_manual_visits SET starts_at='2026-12-15T21:00:00.000Z',last_change_id='calendar-change'");
 assert.equal((await post(current)).status,409);
 sql.exec("INSERT INTO practice_contact_sms_consent VALUES('+15035550111','Twilio opt-out',0,1)");
 const valid=await (await post(await proof())).json();
 assert.match(valid.message,/Email sent.*This number opted out/);
 assert.equal(emails.length,1);assert.equal(texts.length,0);
 sql.exec("UPDATE practice_manual_visits SET state='released',cancelled_at='2026-12-13T20:00:00.000Z'");
 assert.equal(await proof(),undefined);
 assert.match(await get(),/disabled>Resend confirmation<\/button><small>Canceled appointment<\/small>/);
});


test("paid booking resends to its own client and documented booking number with real duration",async t=>{
 const {sql,emails,texts,proof,post}=await setup(t);
 sql.exec(`INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p1','client-a','cs1','single',1);
   INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('paid-fixture','client-a','p1','2026-12-15T21:00:00.000Z','confirmed');
   INSERT INTO practice_payments VALUES('pi-fixture','paid-fixture',25000,'usd','2026-12-13T20:00:00Z');
   INSERT INTO practice_booking_sms_consent VALUES('paid-fixture','+15035550111','booking-sms-v2','2026-12-13T20:00:00.000Z');`);
 const prior=sql.prepare("SELECT * FROM practice_bookings").get(),r=await post(await proof());
 assert.equal(r.status,200);assert.match((await r.json()).message,/Email sent.*Twilio accepted the text.*Delivery isn’t confirmed/);
 assert.equal(emails.length,1);assert.equal(texts.length,1);
 assert.match(emails[0].text,/in-person 90-minute massage/);
 assert.match(emails[0].text,/1:00 PM/);
 assert.deepEqual(sql.prepare("SELECT * FROM practice_bookings").get(),prior);
});


test("past confirmed appointments resend the exact saved Booking templates without making a new booking",async t=>{
 const {env,sql,emails,texts,get,proof,post}=await setup(t);
 sql.exec("UPDATE practice_manual_visits SET starts_at='2026-12-09T19:00:00.000Z'");
 await saveEmailTemplate(env.PRACTICE_DB,"booking_confirmation",{
  subject:"My booking note: {{appointment_date}}",
  body:"Hello {{first_name}},\n\nThis is my saved booking note.\nSession: {{appointment}}\nDate: {{appointment_date}}\nLocation: {{location}}",
 });
 assert.equal(await saveBookingText(env,{body:"My saved text: {{appointment_date}} at {{location}}.\nIntake form: https://masonpalmer.co/intake",enabled:true}),true);
 assert.match(await get(),/December 9.*Resend confirmation/s);
 const original=sql.prepare("SELECT * FROM practice_manual_visits").get(),token=await proof();
 assert.ok(token);
 const r=await post(token);assert.equal(r.status,200);assert.match((await r.json()).message,/Email sent.*Twilio accepted the text.*Delivery isn’t confirmed/);
 assert.equal(emails.length,1);assert.equal(texts.length,1);
 const mail=emails[0],sms=texts[0].get("Body");
 assert.equal(mail.subject,"My booking note: Wednesday, December 9 at 11:00 AM Pacific");
 assert.match(mail.text,/introductory 30-minute massage/);
 assert.match(mail.text,/December 9 at 11:00 AM Pacific/);
 assert.match(sms,/^My saved text: Wednesday, December 9 at 11:00 AM Pacific at /);
 assert.match(sms,/Reply STOP to opt out\.$/);
 assert.match(mail.html,/href="https:\/\/masonpalmer.co\/intake"/);
 assert.match(sms,/https:\/\/masonpalmer.co\/intake/);
 assert.match(mail.text,/This is my saved booking note\./);
 assert.doesNotMatch(mail.text,/Cancellation and refund policy|Refer a friend|See you soon/i);
 assert.equal((mail.text.match(/masonpalmer\.co\/intake/g)||[]).length,1);
 assert.equal((sms.match(/masonpalmer\.co\/intake/g)||[]).length,1);
 assert.equal(mail.attachments,undefined);
 assert.deepEqual(mail.cc,["hello@masonpalmer.co"]);
 assert.deepEqual(sql.prepare("SELECT * FROM practice_manual_visits").get(),original);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_payments").get().n,0);
 assert.match((await (await post(token)).json()).message,/No duplicate sent/);
 sql.exec("UPDATE practice_manual_visits SET state='pending'");
 assert.equal(await proof(),undefined);
 assert.match(await get(),/disabled>Resend confirmation<\/button><small>Appointment not confirmed<\/small>/);
});


test("email still sends when no phone is on file, booking SMS is off or Twilio is disabled",async t=>{
 const {env,sql,emails,texts,proof,post}=await setup(t);
 sql.exec("UPDATE practice_manual_visits SET phone_e164=NULL");
 const missing=await (await post(await proof())).json();
 assert.match(missing.message,/Email sent.*No usable US or Canadian phone is on file/);
 t.mock.timers.tick(61_000);
 sql.exec("UPDATE practice_manual_visits SET phone_e164='+15035550111'");
 env.PRACTICE_SMS_OPT_IN="disabled";
 const off=await (await post(await proof())).json();
 assert.match(off.message,/Email sent.*Booking text opt-in is off in settings/);
 t.mock.timers.tick(61_000);
 env.PRACTICE_SMS_OPT_IN="enabled";env.PRACTICE_TWILIO_SMS="disabled";
 const provider=await (await post(await proof())).json();
 assert.match(provider.message,/Email sent.*The Twilio texting connection isn’t ready/);
 assert.equal(emails.length,3);
 assert.equal(texts.length,0);
});
