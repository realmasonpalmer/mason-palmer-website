import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {ensureCommunicationSchema} from "../src/admin-communications.mjs";
import {enableBookingTextRollout,bookingTextWithIntake,bookingSmsDefault,readBookingText,renderBookingText,saveBookingText,sendBookingText} from "../src/appointment-confirmation-sms.mjs";

const now=Date.parse("2027-01-05T12:00:00Z");
const start="2027-01-05T18:00:00.000Z";
const phone="+15035550123";
async function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const name of ["0001_practice.sql","0004_single_booking_admin.sql","0009_booking_sms_consent.sql","0006_admin_scheduling.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+name,import.meta.url),"utf8"));
 const db={prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args),all:async()=>({results:sql.prepare(query).all(...args)}),run:async()=>({meta:sql.prepare(query).run(...args)})};}};},batch:queries=>Promise.all(queries.map(q=>q.run?.()??q.bind().run()))};
 await ensureCommunicationSchema(db);
 sql.prepare("INSERT INTO clients(id,email,name) VALUES('client','test@example.invalid','Test')").run();
 sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('purchase','client','stripe','single',1)").run();
 sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('booking','client','purchase',?,'confirmed')").run(start);
 sql.prepare("INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES('pi','booking',25000,'usd',?)").run(new Date(now-2000).toISOString());
 const env={PRACTICE_DB:db,PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"test-only"};
 const input={bookingId:"booking",sessionId:"stripe",createdAt:now-1000,start,location:"Example Street",origin:"https://masonpalmer.co"};
 const optIn=()=>sql.prepare("INSERT INTO practice_booking_sms_consent VALUES ('booking',?,'booking-sms-v2',?)").run(phone,new Date(now-1000).toISOString());
 return {sql,env,input,optIn};
}
test("sample and customer text retain the appointment time and STOP footer",()=>{
 assert.match(renderBookingText(bookingSmsDefault),/Jan 5.*PM|Jan 5.*AM/);
 assert.match(renderBookingText(bookingSmsDefault),/Reply STOP to opt out\.$/);
 for(const bad of ["no appointment field","{{appointment_date}} {{not_allowed}}","{{appointment_date}} {not_allowed}","{{appointment_date}}\x00","{{appointment_date}}"+"a".repeat(360)])assert.equal(renderBookingText(bad),null);
});
test("sends at most once for new verified, confirmed and explicitly opted-in checkout",async()=>{
 const {sql,env,input,optIn}=await fixture(), attempted=[];
 const send=async(_,args)=>{attempted.push(args);return "SM"+"1".repeat(32);};
 assert.deepEqual(await readBookingText(env.PRACTICE_DB),{body:bookingSmsDefault,enabledAt:null});
 assert.equal(await sendBookingText(env,input,now,send),"skipped");
 assert.equal(await saveBookingText(env,{body:bookingSmsDefault,enabled:true},now-1500),true);
 assert.equal(await sendBookingText(env,input,now,send),"skipped");
 optIn();
 assert.equal(await sendBookingText(env,{...input,createdAt:now-2000},now,send),"skipped");
 assert.equal(await sendBookingText(env,{...input,sessionId:"other"},now,send),"skipped");
 assert.equal(await sendBookingText(env,{...input,start:"2027-01-05T19:00:00.000Z"},now,send),"skipped");
 sql.prepare("INSERT INTO practice_contact_sms_consent VALUES (?,'STOP',0,?)").run(phone,now);
 assert.equal(await sendBookingText(env,input,now,send),"skipped");
 sql.exec("DELETE FROM practice_contact_sms_consent");
 const results=await Promise.all([sendBookingText(env,input,now,send),sendBookingText(env,input,now,send)]);
 assert.deepEqual(results.sort(),["accepted","skipped"]);
 assert.equal(attempted.length,1);
 assert.equal(attempted[0].destination,phone);
 assert.match(attempted[0].body,/10:00 AM PST.*Example Street\.\nIntake: https:\/\/masonpalmer\.co\/intake\nReply STOP/);
 assert.match(attempted[0].id,/^[\da-f-]{36}$/);
 assert.equal(sql.prepare("SELECT status FROM practice_communications").get().status,"accepted");
 sql.close();
});
test("an uncertain send is visible for review and never retried automatically",async()=>{
 const {sql,env,input,optIn}=await fixture();
 assert.equal(await saveBookingText({...env,PRACTICE_TWILIO_SMS:"off"},{body:bookingSmsDefault,enabled:true}),false);
 await saveBookingText(env,{body:bookingSmsDefault,enabled:true},now-1500);optIn();
 const send=async()=>{throw Error("timeout");};
 assert.equal(await sendBookingText(env,input,now,send),"review");
 assert.equal(await sendBookingText(env,input,now,send),"skipped");
 assert.equal(sql.prepare("SELECT status FROM practice_communications").get().status,"review");
 sql.close();
});

test("booking texts activate once without replacing copy or undoing a subsequent owner choice",async()=>{
 const {env,sql}=await fixture();
 env.PRACTICE_BOOKING_SMS_ROLLOUT="2026-12-13";
 const body="Appointment time: {{appointment_date}}";
 await saveBookingText(env,{body,enabled:false},now-10);
 assert.equal(await enableBookingTextRollout(env,now),true);
 assert.deepEqual(await readBookingText(env.PRACTICE_DB),{body:bookingTextWithIntake(body),enabledAt:now});
 await saveBookingText(env,{body,enabled:false},now+1000);
 assert.equal(await enableBookingTextRollout(env,now+2000),false);
 assert.deepEqual(await readBookingText(env.PRACTICE_DB),{body:bookingTextWithIntake(body),enabledAt:null});
 sql.close();
});

test("booking text preserves editable intake wording and sends old stored rows without duplicates",async()=>{
 const {sql,env,input,optIn}=await fixture();optIn();
 const db=env.PRACTICE_DB;
 await saveBookingText(env,{body:bookingSmsDefault,enabled:true},now-1500);
 const legacy="Time: {{appointment_date}}.";
 sql.prepare("UPDATE practice_booking_sms_settings SET body=? WHERE id=1").run(legacy);
 assert.match((await readBookingText(db)).body,/Intake: https:\/\/masonpalmer\.co\/intake/);
 assert.equal((await readBookingText(db,{raw:true})).body,legacy);
 const attempts=[];
 assert.equal(await sendBookingText(env,input,now,async(_,args)=>{attempts.push(args);return "SM"+"9".repeat(32);}),"accepted");
 assert.equal(attempts[0].body.split("https://masonpalmer.co/intake").length,2);
 const revised="Time: {{appointment_date}}.\nBefore you come, please fill this out: https://masonpalmer.co/intake";
 assert.equal(await saveBookingText(env,{body:revised,enabled:true},now),true);
 assert.equal((await readBookingText(db)).body,revised);
 assert.match(renderBookingText(revised),/Before you come, please fill this out: https:\/\/masonpalmer\.co\/intake\nReply STOP/);
 assert.equal(renderBookingText(revised+"\nReply STOP to opt out.").split("Reply STOP").length,2);
 sql.close();
});
