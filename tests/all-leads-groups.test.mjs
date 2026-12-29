import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {ALL_STAGES,ALL_BOARD_GROUPS,allBoardGroup,applyClientBookingGroups,readClientBookingGroups} from "../src/admin-all-leads.mjs";
import {pipelineScript} from "../src/admin-lead-pipelines.mjs";
import {nextTask} from "../src/next-task.mjs";
test("All Leads has seven active lanes, every underlying stage remains represented once",()=>{
 const active=ALL_BOARD_GROUPS.filter(([id])=>id!=="closed");
 assert.equal(active.length,7);
 assert.deepEqual(active.map(([,title])=>title),["Cold leads","To Contact","Contacted","Engaged","Free 30-Minute Massage","Paid Bookings & Clients","Packages"]);
 assert.deepEqual(ALL_BOARD_GROUPS.flatMap(([, ,stages])=>stages).sort(),ALL_STAGES.map(([id])=>id).sort());
 for(const state of ["checkout","booked","won","client"])assert.equal(allBoardGroup(state),"engaged_group");
 assert.equal(allBoardGroup("paid"),"paid_group");
 assert.equal(allBoardGroup("past"),"to_contact");assert.equal(allBoardGroup("liked"),"to_contact");assert.equal(allBoardGroup("social"),"to_contact");assert.equal(allBoardGroup("engaged"),"engaged_group");assert.equal(allBoardGroup("conversation"),"engaged_group");assert.equal(allBoardGroup("closed"),"closed");
 for(const name of ["free_group","paid_group","packages_group"])assert.equal(ALL_BOARD_GROUPS.find(([key])=>key===name)[3].length,0);
 const task=nextTask({kind:"b2c",id:"demo",name:"Demo",stage:"past",boardGroup:allBoardGroup("past")});
 assert.equal(task.stage,"past");assert.equal(task.boardGroup,"to_contact");
});
test("grouped lane selects only an allowed underlying destination; never marks a booking paid",()=>{
 const boardHandlers={},submissions=[];
 const select={value:"contacted",options:[{value:"contacted"},{value:"replied"},{value:"paid",disabled:true}]};
 const form={isConnected:false,querySelector:()=>select,requestSubmit(){submissions.push(select.value);}};
 const old={dataset:{dropStages:"contacted"}},next={dataset:{dropStages:"conversation,replied"}};
 const card={closest:q=>q==="[data-board-group]"?old:null,querySelector:key=>key==="[data-kanban-content]"?{content:{querySelector:()=>({querySelector:()=>select,cloneNode:()=>form})}}:null,append(f){f.isConnected=true;}};
 const board={addEventListener:(event,fn)=>{boardHandlers[event]=fn;},querySelectorAll:()=>[]};
 vm.runInNewContext(pipelineScript,{document:{addEventListener(){},querySelector:q=>q===".pipe-board"?board:null,createElement:()=>({dataset:{},setAttribute(){},removeAttribute(){},addEventListener(){}}),body:{append(){}}},URL,URLSearchParams});
 const start=()=>boardHandlers.dragstart({target:{closest:()=>card},dataTransfer:{setData(){}}});
 start();boardHandlers.drop({target:{closest:q=>q==="[data-drop-stages]"?old:null},preventDefault(){assert.fail("same lane accepted");}});
 assert.deepEqual(submissions,[]);
 start();boardHandlers.drop({target:{closest:q=>q==="[data-drop-stages]"?{dataset:{dropStages:"paid"}}:null},preventDefault(){assert.fail("disabled paid stage accepted");}});
 assert.deepEqual(submissions,[]);
 start();boardHandlers.drop({target:{closest:q=>q==="[data-drop-stages]"?next:null},preventDefault(){}});
 assert.deepEqual(submissions,["replied"]);
});

test("verified booking outcomes place clients in exactly one lane and preserve original stage",()=>{
 const leads=[{kind:"b2c",id:"lead",stage:"contacted",email:"a@example.test"},{kind:"instagram",id:"ig",stage:"new",email:"b@example.test"},{kind:"b2c",id:"checkout",stage:"checkout",email:"c@example.test"}];
 const result=applyClientBookingGroups(leads,[{id:"a",email:"A@example.test",rank:1},{id:"b",email:"b@example.test",rank:2},{id:"d",name:"Client",email:"d@example.test",rank:3}]);
 assert.deepEqual(result.map(allBoardGroup),["free_group","paid_group","engaged_group","packages_group"]);
 assert.equal(result[0].stage,"contacted");assert.equal(leads[0].bookingGroup,undefined);
 assert.equal(result[3].kind,"client");
 assert.equal(allBoardGroup({stage:"closed",bookingGroup:"free_group"}),"closed");
});

test("booking classification query uses actual confirmed visits, successful payments and package size",async()=>{
 const {DatabaseSync}=await import("node:sqlite"),sql=new DatabaseSync(":memory:");
 sql.exec(`CREATE TABLE clients(id TEXT,name TEXT,email TEXT);CREATE TABLE practice_manual_visits(id TEXT,client_id TEXT,duration_minutes INT,package_id TEXT,starts_at TEXT,phone_e164 TEXT,state TEXT,cancelled_at TEXT);CREATE TABLE purchases(id TEXT,sessions INT);CREATE TABLE practice_bookings(id TEXT,client_id TEXT,purchase_id TEXT,starts_at TEXT,calendar_status TEXT,cancelled_at TEXT);CREATE TABLE practice_payments(booking_id TEXT,amount_cents INT);CREATE TABLE practice_appointment_checkouts(visit_id TEXT,status TEXT,amount_cents INT,refunded_cents INT);
 INSERT INTO clients VALUES ('free','Free','free@x.test'),('paid','Paid','paid@x.test'),('pkg','Package','pkg@x.test'),('cancel','Canceled','cancel@x.test'),('hold','Hold','hold@x.test'),('manualpaid','Manual','manual@x.test'),('unpaid','Unpaid','unpaid@x.test'),('intro','Original Promo','intro@x.test'),('edited','Edited Intro','edited@x.test');
 INSERT INTO practice_manual_visits VALUES ('a','free',30,NULL,'2026-12-21','', 'confirmed',NULL),('b','paid',30,NULL,'2026-12-21','','confirmed',NULL),('c','pkg',30,NULL,'2026-12-21','','confirmed',NULL),('d','cancel',30,NULL,'2026-12-21','','released','2026-12-17'),('e','hold',30,NULL,'2026-12-21','','pending',NULL),('f','manualpaid',90,NULL,'2026-12-21','','confirmed',NULL),('g','unpaid',60,NULL,'2026-12-30','','confirmed',NULL);
 INSERT INTO purchases VALUES ('p',1),('q',6);INSERT INTO practice_bookings VALUES ('bp','paid','p','2026-12-21','confirmed',NULL),('bq','pkg','q','2026-12-21','confirmed',NULL);INSERT INTO practice_payments VALUES ('bp',7500),('bq',50000);INSERT INTO practice_appointment_checkouts VALUES ('f','paid',25000,0);`);
 const {createHash}=await import("node:crypto");const promoId=createHash("sha256").update("promo-visit-v1:intro@x.test").digest("hex").slice(0,32);
 sql.prepare("INSERT INTO practice_manual_visits VALUES (?,?,60,NULL,'2026-12-30','','confirmed',NULL)").run(promoId,"intro");
 sql.exec("CREATE TABLE practice_manual_visit_type_origin(visit_id TEXT,original_minutes INTEGER);INSERT INTO practice_manual_visits VALUES ('editedid','edited',90,NULL,'2026-12-30','','confirmed',NULL);INSERT INTO practice_manual_visit_type_origin VALUES ('editedid',30)");
 const db={prepare(query){return {all:async()=>({results:sql.prepare(query).all()})}}};
 const actual=await readClientBookingGroups(db);
 assert.deepEqual(Object.fromEntries(actual.map(c=>[c.id,c.rank])),{edited:1,free:1,intro:1,manualpaid:2,paid:2,pkg:3,unpaid:2});
 assert.equal(actual.find(c=>c.id==='unpaid').paid,0);
 sql.prepare("INSERT INTO practice_appointment_checkouts VALUES (?,'paid',7500,0)").run(promoId);
 assert.equal((await readClientBookingGroups(db)).find(c=>c.id==='intro').rank,2);assert.equal(actual.find(c=>c.id==='manualpaid').paid,1);
 sql.close();
});

test("name matching reconciles only unique contacted full names without conflicts",()=>{
 const leads=[{kind:"instagram",id:"ig1",name:"Ari Example",stage:"contacted",email:""},{kind:"instagram",id:"ig2",name:"Sam Example",stage:"contacted",email:"wrong@example.test"},{kind:"instagram",id:"ig3",name:"Pat Example",stage:"contacted"},{kind:"b2c",id:"other",name:"Pat Example",stage:"new"},{kind:"b2c",id:"paid",name:"Lee Example",stage:"paid",email:"lee@example.test"},{kind:"instagram",id:"ig4",name:"Lee Example",stage:"contacted"}];
 const clients=[{id:"c1",name:"ari example",email:"ari@example.test",rank:1},{id:"c2",name:"Sam Example",email:"sam@example.test",rank:1},{id:"c3",name:"Pat Example",email:"pat@example.test",rank:1},{id:"c4",name:"Lee Example",email:"lee@example.test",rank:2}];
 const result=applyClientBookingGroups(leads,clients);
 assert.equal(result[0].bookingGroup,"free_group");assert.equal(result[0].stage,"contacted");assert.equal(result[0].matchedByName,true);
 assert.equal(result[1].bookingGroup,undefined);assert.equal(result[1].bookingMatchReview,true);
 assert.equal(result[2].bookingGroup,undefined);assert.equal(result[2].bookingMatchReview,true);
 assert.equal(result[4].bookingGroup,"paid_group");assert.equal(result[5].visualDuplicateOf,"b2c:paid");
 assert.equal(result.filter(r=>r.kind==="client").length,2);
 assert.equal(leads[0].bookingGroup,undefined);
});

test("confirmed unpaid 60-minute visit matches Instagram and Facebook records by unique full name",()=>{
 const leads=[{kind:"instagram",type:"Instagram",id:"ig",name:"Christopher Example",stage:"contacted"},{kind:"b2c",type:"Facebook",id:"fb",name:"Christopher Example",stage:"contacted"}];
 const results=applyClientBookingGroups(leads,[{id:"client",name:"Christopher Example",email:"client@example.test",rank:2,paid:0,nameCount:1}]);
 assert.equal(results.length,2);assert.equal(results[1].bookingGroup,"paid_group");assert.equal(results[1].paymentRecorded,0);assert.equal(results[0].visualDuplicateOf,"b2c:fb");assert.equal(results[1].stage,"contacted");
 const ambiguous=applyClientBookingGroups(leads,[{id:"client",name:"Christopher Example",email:"client@example.test",rank:2,paid:0,nameCount:2}]);
 assert.equal(ambiguous[0].bookingGroup,undefined);assert.equal(ambiguous[1].bookingGroup,undefined);assert.equal(ambiguous[2].kind,"client");
});

test("editing a confirmed appointment preserves its first recorded type through later edits",async()=>{
 const {DatabaseSync}=await import("node:sqlite"), {finishAppointmentType,reserveAppointmentType}=await import("../src/admin-appointment-type.mjs");
 const sql=new DatabaseSync(":memory:");
 sql.exec("CREATE TABLE practice_manual_visits(id TEXT PRIMARY KEY,client_id TEXT,starts_at TEXT,state TEXT,package_id TEXT,duration_minutes INTEGER,appointment_duration_override INTEGER,last_change_id TEXT); INSERT INTO practice_manual_visits VALUES ('v','c','at','confirmed',NULL,30,NULL,NULL)");
 const stmt=(s,args=[])=>({bind:(...a)=>stmt(s,a),first:async()=>sql.prepare(s).get(...args),run:async()=>({meta:{changes:Number(sql.prepare(s).run(...args).changes)}})});
 const db={prepare:s=>stmt(s),batch:async items=>{sql.exec("BEGIN");try{const results=[];for(const i of items)results.push(await i.run());sql.exec("COMMIT");return results;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 for(const [before,after,operation] of [[30,60,"one"],[60,90,"two"]]){
   const a={visitId:"v",clientId:"c",startsAt:"at",minutes:before,newMinutes:after,operation,etag:"etag"};
   await reserveAppointmentType(db,a);assert.equal(await finishAppointmentType(db,a),true);
 }
 assert.equal(sql.prepare("SELECT original_minutes FROM practice_manual_visit_type_origin WHERE visit_id='v'").get().original_minutes,30);
 assert.equal(sql.prepare("SELECT duration_minutes FROM practice_manual_visits WHERE id='v'").get().duration_minutes,90);sql.close();
});
