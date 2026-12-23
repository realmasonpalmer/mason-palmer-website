import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {DatabaseSync} from "node:sqlite";
import {readPracticeEvents,leadCardsFromBoard} from "../src/practice-events.mjs";
import {leadPriorityApi,leadPriorityPath,leadPriorityScript} from "../src/admin-lead-priority.mjs";
import {taskAttr} from "../src/next-task.mjs";

const now=Date.UTC(2026,11,19,20),ago=hours=>new Date(now-hours*3600000).toISOString(),sqlite=iso=>iso.slice(0,19).replace("T"," ");
function fixture(){
 const db=new DatabaseSync(":memory:");
 const wrap=(q,args=[])=>({bind:(...a)=>wrap(q,a),all:async()=>({results:db.prepare(q).all(...args)}),run:async()=>db.prepare(q).run(...args)});
 return {db,d1:{prepare:wrap,batch:async xs=>Promise.all(xs.map(x=>x.all()))}};
}
function practice(){
 const f=fixture();
 f.db.exec(`CREATE TABLE clients(id,name,email);CREATE TABLE purchases(id,client_id,plan,sessions);
 CREATE TABLE practice_bookings(id,client_id,purchase_id,starts_at,calendar_status,created_at,cancelled_at);
 CREATE TABLE practice_payments(stripe_intent_id,booking_id,amount_cents);
 CREATE TABLE practice_manual_visits(id,client_id,starts_at,package_id,state,booked_at,duration_minutes,cancelled_at);
 CREATE TABLE practice_appointment_checkouts(visit_id,client_id,starts_at,amount_cents,paid_at,status);
 CREATE TABLE practice_credit_topups(purchase_id,client_id,amount_cents,paid_at,state);
 CREATE TABLE practice_gift_cards(stripe_session_id,value_cents,purchaser_email,paid_at,code)`);
 f.add=(table,...values)=>f.db.prepare("INSERT INTO "+table+" VALUES("+values.map(()=>"?").join(",")+")").run(...values);
 f.add("clients","c1","Jordan Sample","private@example.invalid");
 return f;
}
test("bookings, free visits, packages, payments and gift cards each become one notification, newest first",async()=>{
 const {d1,add}=practice(),start="2027-01-05T17:00:00Z";
 add("purchases","u1","c1","single",1);add("practice_bookings","b1","c1","u1",start,"confirmed",sqlite(ago(1)),null);add("practice_payments","pi1","b1",25000);
 add("purchases","u2","c1","6-full",6);add("practice_bookings","b2","c1","u2",start,"confirmed",sqlite(ago(2)),null);add("practice_payments","pi2","b2",135000);
 add("practice_manual_visits","v1","c1",start,null,"confirmed",ago(3),30,null);
 add("practice_manual_visits","v2","c1",start,null,"pending",null,60,null);
 add("practice_appointment_checkouts","v3","c1",start,15050,ago(4),"paid");
 add("practice_appointment_checkouts","v4","c1",start,15000,null,"open");
 add("purchases","u3","c1","short-6-full",6);add("practice_credit_topups","u3","c1",95000,ago(5),"active");
 add("practice_gift_cards","g1",25000,"stranger@example.invalid",sqlite(ago(6)),"SECRETCODE");
 add("practice_bookings","old","c1","u1",start,"confirmed",sqlite(ago(24*31)),null);
 const events=await readPracticeEvents(d1,now);
 assert.deepEqual(events.map(e=>e.name+" "+e.text),["Jordan Sample booked a 90-minute massage","Jordan Sample bought 6 massage credits","Jordan Sample booked a free 30-minute massage","Jordan Sample paid $150.50","Jordan Sample bought 6 60-minute massage credits","Someone bought a $250 gift card"]);
 assert.equal(events[0].detail,"Tue, Jan 5, 9:00 AM · $250 paid");assert.equal(events[0].at,now-3600000);
 assert.equal(events[0].href,"/admin/clients/c1?tab=appointments");assert.equal(events[5].href,"/admin/payments");
 assert.doesNotMatch(JSON.stringify(events),/SECRETCODE|example\.invalid|pi1/);
});
test("a missing table is skipped rather than breaking the bell",async()=>{
 assert.deepEqual(await readPracticeEvents(fixture().d1,now),[]);
});
test("opening the bell is remembered once for every device, and never moves backwards",async()=>{
 const {d1}=practice(),url="https://example.org"+leadPriorityPath;
 const post=(body,origin="https://example.org")=>leadPriorityApi(new Request(url,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)}),d1);
 const seen=async()=>(await (await leadPriorityApi(new Request(url),d1)).json());
 assert.equal((await seen()).seenAt,0);
 assert.equal((await post({seen:5000},"https://evil.example")).status,403);
 assert.equal((await post({seen:Date.now()+60000})).status,400);
 assert.equal((await post({seen:5000})).status,200);assert.equal((await post({seen:4000})).status,200);
 const data=await seen();assert.equal(data.seenAt,5000);assert.deepEqual(data.archives,[]);
});
test("lead cards are read back from the board without contact details",()=>{
 const html='<article class="pipe-card" data-lead-card'+taskAttr({kind:"b2c",id:"a",name:'O"Neil & <Co>',stage:"contacted",email:"private@example.invalid",phone:"(503) 555-0100",priorityStageAt:"2026-12-01"})+'>';
 const [card]=leadCardsFromBoard(html+html);
 assert.equal(leadCardsFromBoard(html+html).length,1);assert.equal(card.name,'O"Neil & <Co>');assert.equal(card.email,true);
 assert.doesNotMatch(JSON.stringify(card),/private@|555/);
});
test("bell inlines safely on pages with no board",()=>{
 assert.doesNotMatch(leadPriorityScript,/<\/script/i);
 vm.runInNewContext(leadPriorityScript,{document:{querySelectorAll:()=>[],querySelector:()=>null,getElementById:()=>null}});
});

test("notification duration follows the same effective length as the calendar, including legacy credits",async()=>{
 const {db,d1,add}=practice(),start="2027-01-18T19:00:00Z";
 add("practice_manual_visits","legacy","c1",start,"legacy-60:fixture","confirmed",ago(1),90,null);
 add("practice_manual_visits","topup","c1",start,"topup60:fixture","confirmed",ago(2),90,null);
 add("practice_manual_visits","long","c1",start,"legacy-90:fixture","confirmed",ago(3),90,null);
 assert.deepEqual((await readPracticeEvents(d1,now)).map(x=>x.text),["booked a 60-minute massage","booked a 60-minute massage","booked a 90-minute massage"]);
 db.exec("ALTER TABLE practice_manual_visits ADD COLUMN appointment_duration_override INTEGER; ALTER TABLE practice_manual_visits ADD COLUMN invite_cash_terms TEXT");
 db.prepare("INSERT INTO practice_manual_visits VALUES(?,?,?,?,?,?,?,?,?,?)").run("override","c1",start,null,"confirmed",ago(4),90,null,60,null);
 db.prepare("INSERT INTO practice_manual_visits VALUES(?,?,?,?,?,?,?,?,?,?)").run("cash","c1",start,null,"confirmed",ago(5),90,null,null,"60:7500");
 assert.deepEqual((await readPracticeEvents(d1,now)).map(x=>x.text),["booked a 60-minute massage","booked a 60-minute massage","booked a 90-minute massage","booked a 60-minute massage","booked a 60-minute massage"]);
});
