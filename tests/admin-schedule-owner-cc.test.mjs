import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {confirmQuickBooking,changeManualVisit} from "../src/admin-quick-booking.mjs";

const start="2026-12-14T18:00:00.000Z",second="2026-12-15T18:00:00.000Z",base=Date.parse("2026-12-09T20:00:00Z");
const ninety=90*60000,buffer=30*60000;
const id="f".repeat(32),other="e".repeat(32);
const clients=[["alpha","Jordan Sample","jordan@example.test"],["bravo","Sam Example","sam@example.test"]];
const input={operationId:id,clientId:"alpha",slot:start,reviewedName:"Jordan Sample",reviewedEmail:"jordan@example.test",selectedPackage:"p3",creditsBefore:2};
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0023_six_month_package_expiry.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 const ins=sql.prepare("INSERT INTO clients(id,name,email) VALUES(?,?,?)");for(const c of clients)ins.run(...c);
 sql.exec("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('p3','alpha','cs_fixture','3-full',3); INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES ('first','alpha','p3','2026-12-07T17:00:00.000Z','confirmed'); INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES ('pi_fixture','first',72000,'usd','2026-12-07T15:00:00.000Z'); INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES ('first-credit','p3','first',-1);");
 const db={prepare(q){return {bind(...v){return {first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>sql.prepare(q).run(...v)}}}},
 batch(q){sql.exec("BEGIN");try{const out=q.map(x=>x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const map=new Map(),calendar=[],mail=[];
 const opts={db,env:{PRACTICE_DB:db}, length:ninety,buffer,now:base,
  busyTimes:async()=>[],slotOk:(v,busy)=>!busy.length&&v>base,
  gcal:async(_env,where,method="GET",item)=>{calendar.push({method,where});if(method==="POST"){const written={...item,etag:'"orig"'};map.set(item.id,written);return written}
    const key=where.slice(1),found=map.get(key);
    if(method==="PATCH"){const written={...found,...item,etag:'"moved"'};map.set(key,written);return written}
    if(method==="DELETE"){map.delete(key);return {}}
    return found??null},
  sendMail:async(...args)=>{mail.push(args);return "receipt"},
  eventFactory:visit=>({id:visit.id,status:"confirmed",start:{dateTime:visit.starts_at},end:{dateTime:new Date(Date.parse(visit.starts_at)+ninety).toISOString()},extendedProperties:{private:{manualBooking:visit.id}}}),
  emailFactory:visit=>({to:visit.email,text:"Fictional confirmation"})};
 return {sql,db,opts,map,calendar,mail};
}

import {dispatchActionEmail} from "../src/admin-action-emails.mjs";
const changeId="c".repeat(32),cancelId="d".repeat(32),contact={reviewedName:"Jordan Sample",reviewedEmail:"jordan@example.test"};
const move={...contact,operationId:changeId,visitId:id,kind:"move",expectedStart:start,targetStart:second};
const cancel={...contact,operationId:cancelId,visitId:id,kind:"cancel",expectedStart:start};
test("manual move and cancel include owner CC and preserve idempotency",async()=>{
 for(const action of [move,cancel]){
  const {opts,sql,mail}=fixture();
  await confirmQuickBooking(opts,input);
  const a=await changeManualVisit({...opts,ownerCopies:true},action);
  assert.equal(a.action.state,"applied");assert.equal(a.action.mail_state,"accepted");
  assert.equal(mail.at(-1)[2].ccOwner,true);
  await changeManualVisit({...opts,ownerCopies:true},action);
  assert.equal(mail.length,2);
 }
});
test("manual pending retry started before rollout keeps old payload",async()=>{
 const {opts,mail}=fixture();await confirmQuickBooking(opts,input);
 const fail={...opts,sendMail:async(...args)=>{mail.push(args);throw Error("unknown delivery")}};
 assert.equal((await changeManualVisit(fail,move)).action.mail_state,"pending");
 const old=mail.at(-1);
 assert.equal((await changeManualVisit({...opts,ownerCopies:true},move)).action.mail_state,"accepted");
 assert.deepEqual(mail.at(-1),old);
});
function paidFixture(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0008_admin_action_emails.sql"])sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 const bid="b".repeat(32);
 sql.exec("INSERT INTO clients(id,email,name) VALUES('al','customer@example.invalid','Alex');INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pu','al','cs_fixture','single',1);INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('"+bid+"','al','pu','"+second+"','confirmed');INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,target_start,status,notice_subject,notice_body) VALUES('"+changeId+"','"+bid+"','reschedule','"+start+"','"+second+"','completed','Appointment rescheduled','Test updated time')");
 const st=(q,args=[])=>({bind:(...v)=>st(q,v),first:async()=>sql.prepare(q).get(...args),run:async()=>({meta:sql.prepare(q).run(...args)})});
 const db={prepare:q=>st(q),batch:async list=>{sql.exec("BEGIN");try{const out=[];for(const x of list)out.push(await x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 return {sql,db,bid};
}
const live={PRACTICE_ACTION_EMAILS:"live",STRIPE_SECRET_KEY:"sk_live_mock",RESEND_API_KEY:"re_mock"},sandbox={...live,PRACTICE_ACTION_EMAILS:"sandbox",STRIPE_SECRET_KEY:"sk_test_mock",PRACTICE_ACTION_EMAIL_TEST_RECIPIENT:"owner@example.invalid"};
test("live paid reschedule and cancellation get CC; retries keep exactly same payload; sandbox does not CC",async()=>{
 const {db,sql,bid}=paidFixture(),mail=[];
 const sendMail=async(...args)=>{mail.push(args);if(mail.length===1)throw Error("unknown delivery");return "receipt"};
 assert.equal(await dispatchActionEmail({db,env:live,sendMail,now:0},"reschedule",changeId),"failed");
 assert.equal(mail[0][1].ccOwner,true);
 assert.equal(await dispatchActionEmail({db,env:live,sendMail,now:15000},"reschedule",changeId,{retry:true}),"accepted");
 assert.deepEqual(mail[0],mail[1]);await dispatchActionEmail({db,env:live,sendMail,now:30000},"reschedule",changeId);assert.equal(mail.length,2);
 sql.exec("UPDATE practice_bookings SET cancelled_at='2026-12-08';INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,status,notice_subject,notice_body) VALUES('"+cancelId+"','"+bid+"','cancel','"+second+"','completed','Appointment canceled','Test canceled')");
 assert.equal(await dispatchActionEmail({db,env:live,sendMail,now:45000},"cancel",cancelId),"accepted");
 assert.equal(mail.at(-1)[1].ccOwner,true);
 const fresh=paidFixture();await dispatchActionEmail({db:fresh.db,env:sandbox,sendMail,now:0},"reschedule",changeId);
 assert.equal(mail.at(-1)[1].ccOwner,undefined);assert.equal(mail.at(-1)[1].to,"owner@example.invalid");
});
test("existing paid queue retries without adding a new CC field",async()=>{
 const {db,sql}=paidFixture();sql.exec("INSERT INTO practice_action_emails(kind,operation_id,recipient,subject,body,delivery_mode,created_ms,status,attempted_ms) VALUES('reschedule','"+changeId+"','customer@example.invalid','Existing','Body','live',0,'failed',0)");
 const mail=[];assert.equal(await dispatchActionEmail({db,env:live,sendMail:async(...args)=>{mail.push(args);return "receipt"},now:15000},"reschedule",changeId,{retry:true}),"accepted");assert.equal(mail[0][1].ccOwner,undefined);
});
