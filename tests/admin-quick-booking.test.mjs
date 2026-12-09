import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {quickRange,quickBookingCalendar,rankQuickClients,findQuickClients,quickPackages,confirmQuickBooking,quickBookingEnabled} from "../src/admin-quick-booking.mjs";

const start="2026-12-14T17:00:00.000Z",second="2026-12-15T17:00:00.000Z",base=Date.parse("2026-12-09T20:00:00Z");
const ninety=90*60000,buffer=30*60000;
const id="f".repeat(32),other="e".repeat(32);
const clients=[["alpha","Jordan Sample","jordan@example.test"],["bravo","Sam Example","sam@example.test"]];
const input={operationId:id,clientId:"alpha",slot:start,reviewedName:"Jordan Sample",reviewedEmail:"jordan@example.test",selectedPackage:"p3",creditsBefore:2};
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql"])sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 const ins=sql.prepare("INSERT INTO clients(id,name,email) VALUES(?,?,?)");for(const c of clients)ins.run(...c);
 sql.exec("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('p3','alpha','cs_fixture','3-full',3); INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES ('first','alpha','p3','2026-12-07T17:00:00.000Z','confirmed'); INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES ('pi_fixture','first',72000,'usd','2026-12-07T15:00:00.000Z'); INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES ('first-credit','p3','first',-1);");
 const db={prepare(q){return {bind(...v){return {first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>sql.prepare(q).run(...v)}}}},
 batch(q){sql.exec("BEGIN");try{const out=q.map(x=>x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const map=new Map(),calendar=[],mail=[];
 const opts={db,env:{PRACTICE_DB:db}, length:ninety,buffer,now:base,
  busyTimes:async()=>[],slotOk:(v,busy)=>!busy.length&&v>base,
  gcal:async(_env,where,method="GET",item)=>{calendar.push({method,where});if(method==="POST"){map.set(item.id,item);return item}return map.get(where.slice(1))??null},
  sendMail:async(...args)=>{mail.push(args);return "receipt"},
  eventFactory:visit=>({id:visit.id,status:"confirmed",start:{dateTime:visit.starts_at},end:{dateTime:new Date(Date.parse(visit.starts_at)+ninety).toISOString()},extendedProperties:{private:{manualBooking:visit.id}}}),
  emailFactory:visit=>({to:visit.email,text:"Fictional confirmation"})};
 return {sql,db,opts,map,calendar,mail};
}
test("calendar starts on the current Pacific day and shows only supplied open hours",()=>{
 const range=quickRange(base,undefined,undefined); assert.equal(range.first,"2026-12-09");assert.equal(range.days.length,7);
 const h=quickBookingCalendar(range,[start],'<"');
 assert.match(h,/Mon, Dec 14/);assert.match(h,/9:00 AM/);assert.match(h,/No card charge/);assert.match(h,/&lt;&quot;/);
 assert.equal(quickRange(base,"stale","day").days.length,1);
});
test("client lookup tolerates reversed names, accents, and one-character errors",async()=>{
 const {db}=fixture();
 const rows=clients.map(([id,name,email])=>({id,name,email}));
 assert.equal(rankQuickClients(rows,"SAMPLE Jordn")[0].id,"alpha");
 assert.equal(rankQuickClients([{id:"x",name:"Álvaro Ruiz",email:"other@example.test"}],"ruiz alvaro")[0].id,"x");
 assert.equal((await findQuickClients(db,"Jordn"))[0].id,"alpha");
 assert.equal(quickBookingEnabled({PRACTICE_DB:db}),false);
});
test("reserves one credit, records one Calendar appointment and sends one confirmation across replays",async()=>{
 const {sql,db,opts,calendar,mail}=fixture();
 assert.equal((await quickPackages(db,"alpha",start))[0].remaining,2);
 assert.equal((await confirmQuickBooking(opts,input)).state,"confirmed");
 assert.equal((await confirmQuickBooking(opts,input)).mail_state,"accepted");
 assert.equal((await quickPackages(db,"alpha",second))[0].remaining,1);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_payments").get().n,1);
 assert.equal(calendar.filter(x=>x.method==="POST").length,1);
 assert.equal(mail.length,1);assert.equal(mail[0][2].to,"jordan@example.test");
 await assert.rejects(confirmQuickBooking(opts,{...input,operationId:other,slot:second}),/package_changed/);
});
test("new or existing clients can book without a credit and no purchase is fabricated",async()=>{
 const {sql,opts}=fixture();
 const visit=await confirmQuickBooking(opts,{operationId:other,slot:start,name:"New Test",email:"new@example.test",reviewedName:"New Test",reviewedEmail:"new@example.test"});
 assert.equal(visit.mail_state,"accepted");assert.equal(visit.package_id,null);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM purchases").get().n,1);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM clients").get().n,3);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM session_ledger").get().n,1);
});
test("conflicts and ambiguous transport failures do not send confirmation or double-spend",async()=>{
 let {db,opts,mail}=fixture();
 let calls=0;opts.busyTimes=async()=>++calls===1?[]:[[1,2]];
 await assert.rejects(confirmQuickBooking(opts,input),/slot_changed/);
 assert.equal((await quickPackages(db,"alpha",second))[0].remaining,2);assert.equal(mail.length,0);
 let f=fixture();const native=f.opts.gcal;f.opts.gcal=async(...args)=>{if(args[2]==="POST")throw Error("fake timeout");return native(...args);};
 await assert.rejects(confirmQuickBooking(f.opts,input),/calendar_pending/);
 assert.equal((await quickPackages(f.db,"alpha",second))[0].remaining,1);assert.equal(f.mail.length,0);
 f.opts.gcal=native;
 assert.equal((await confirmQuickBooking(f.opts,input)).state,"confirmed");
 assert.equal((await quickPackages(f.db,"alpha",second))[0].remaining,1);assert.equal(f.mail.length,1);
});
test("an expired package or a payment under refund review never appears as usable",async()=>{
 const {db,sql}=fixture();
 assert.deepEqual(await quickPackages(db,"alpha","2027-03-07T17:00:00.000Z"),[]);
 sql.exec("INSERT INTO practice_admin_refunds(id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,stripe_status,updated_ms) VALUES ('refund-test','pi_fixture','ch_fixture','first','owner',1,'usd',1,1,'pending',1)");
 assert.deepEqual(await quickPackages(db,"alpha",start),[]);
});
