import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {adminIntake} from "../src/admin-intake.mjs";
import {createFullIntakeTable,readFullIntakes} from "../src/public-full-intake.mjs";
const origin="https://masonpalmer.co",path="/admin/intake-form";
const owner="a".repeat(32), other="b".repeat(32), intake="12345678-1234-4abc-abcd-0123456789ab";
function fixture(){
 const sql=new DatabaseSync(":memory:");
 sql.exec("CREATE TABLE clients(id TEXT PRIMARY KEY,name TEXT,email TEXT);"+createFullIntakeTable);
 const insert=sql.prepare("INSERT INTO clients VALUES(?,?,?)");
 insert.run(owner,"Legal Name"," Client@Example.Test ");
 insert.run(other,"Other Client","other@example.test");
 sql.prepare("INSERT INTO practice_full_intakes(id,version,name,email,phone,appointment_date,answers,signature) VALUES(?,?,?,?,?,?,?,?)")
  .run(intake,1,"Nickname & Surname","client@example.test","+15035550100","","[\"fixture-only answer\",\"\",\"\",\"\",\"\"]",'{"mode":"type","value":"Fixture"}');
 const db={prepare(statement){
   const q=sql.prepare(statement);
   const bind=(...params)=>({first:async()=>q.get(...params),all:async()=>({results:q.all(...params)}),run:async()=>({meta:{changes:q.run(...params).changes}})});
   return {...bind(),bind};
 }};
 const send=(suffix="",init)=>adminIntake(new Request(origin+path+suffix,init),{PRACTICE_DB:db},{render:(body,status)=>new Response(body,{status}),when:String});
 const link=(client=owner,requestOrigin=origin)=>send("",{method:"POST",headers:{Origin:requestOrigin},body:new URLSearchParams({intake,client})});
 return {insert,send,link,sql,db};
}
test("review offers a matching email even when names differ, then links the unchanged signed intake",async()=>{
 const {send,link,db}=fixture();
 const queue=await (await send()).text();
 assert.match(queue,/Find matching client/);
 const review=await send("?match="+intake);
 assert.equal(review.status,200);
 const page=await review.text();
 assert.match(page,/Nickname &amp; Surname/);
 assert.match(page,/Legal Name/);
 assert.doesNotMatch(page,/fixture-only answer/);
 const before=(await readFullIntakes(db))[0];
 assert.equal((await readFullIntakes(db,owner)).length,0);
 const result=await link();
 assert.equal(result.status,303);
 assert.equal(result.headers.get("Location"),"/admin/clients/"+owner+"?tab=intake");
 assert.deepEqual(await readFullIntakes(db,owner),[before]);
 assert.deepEqual(await readFullIntakes(db),[]);
 assert.equal((await link()).status,409);
});
test("cross-origin writes, a different email, and duplicate email matches are rejected",async()=>{
 const {send,insert,link,db}=fixture();
 assert.equal((await link(owner,"https://different.example")).status,403);
 assert.equal((await link(other)).status,409);
 insert.run("c".repeat(32),"Duplicate","client@example.test");
 const review=await send("?match="+intake);
 assert.equal(review.status,409);
 assert.doesNotMatch(await review.text(),/Link to this client/);
 assert.equal((await link()).status,409);
 assert.equal((await readFullIntakes(db)).length,1);
});
