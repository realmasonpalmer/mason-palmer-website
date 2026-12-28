import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {adminIntake,adminIntakeScript} from "../src/admin-intake.mjs";
import {createFullIntakeTable,readFullIntakes} from "../src/public-full-intake.mjs";
const origin="https://masonpalmer.co",path="/admin/intake-form";
// Same id format the booking flow gives real clients.
const owner="aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa", other="bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbbbb", intake="12345678-1234-4abc-abcd-0123456789ab";
function fixture(){
 const sql=new DatabaseSync(":memory:");
 sql.exec("CREATE TABLE clients(id TEXT PRIMARY KEY,name TEXT,email TEXT,created_at TEXT);"+createFullIntakeTable);
 const insert=sql.prepare("INSERT INTO clients(id,name,email) VALUES(?,?,?)");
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
 return {send,link,db};
}
const search=(send,q)=>send("",{method:"POST",headers:{Origin:origin},body:new URLSearchParams({q})});
test("the queue offers an inline search and confirm control, not a separate page",async()=>{
 const {send}=fixture(),queue=await (await send()).text();
 assert.match(queue,/<button type="button"[^>]*>Find matching client<\/button>/);
 assert.match(queue,/data-intake-match="12345678-/);
 assert.match(queue,/Confirm match/);
 assert.doesNotMatch(queue,/\?match=/);
 assert.doesNotThrow(()=>new Function(adminIntakeScript));
});
test("search is fuzzy, returns only client fields, and needs two characters",async()=>{
 const {send}=fixture();
 for(const q of ["Legal","Leagl","legal","legl","Legel Nam","client@ex"]){
  const response=await search(send,q);
  assert.equal(response.status,200);
  assert.match(response.headers.get("Cache-Control"),/no-store/);
  assert.equal((await response.json()).clients[0].id,owner,q);
 }
 assert.deepEqual(Object.keys((await (await search(send,"legal")).json()).clients[0]),["id","name","email"]);
 assert.deepEqual((await (await search(send,"l")).json()).clients,[]);
 assert.deepEqual((await (await search(send,"zzzz")).json()).clients,[]);
});
test("confirming links the unchanged signed intake once, even when the email differs",async()=>{
 const {link,db}=fixture(),before=(await readFullIntakes(db))[0];
 const result=await link(other);
 assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{ok:true});
 assert.deepEqual(await readFullIntakes(db,other),[before]);
 assert.deepEqual(await readFullIntakes(db),[]);
 assert.equal((await link(owner)).status,409);
 assert.equal((await readFullIntakes(db,other)).length,1);
});
test("cross-origin requests, unknown clients, and malformed ids change nothing",async()=>{
 const {link,db}=fixture();
 assert.equal((await link(owner,"https://different.example")).status,403);
 assert.equal((await link("cccccccc-3333-4ccc-8ccc-cccccccccccc")).status,409);
 assert.equal((await link("not an id")).status,400);
 assert.equal((await readFullIntakes(db)).length,1);
});
test("the browser script still runs after the deploy bundler adds __name helpers",()=>{
 const bundled=adminIntakeScript.replace(/(function setupIntakeMatch\([^)]*\)\s*\{)/,'$1__name(()=>{},"send");');
 assert.notEqual(bundled,adminIntakeScript);
 let looked=0;
 new Function("document",bundled)({querySelectorAll(){looked++;return [];}});
 assert.equal(looked,1);
});
test("a matched intake keeps its slide deck on the intake page",async()=>{
 const {send,link}=fixture(),deck="/admin/clients/"+owner+"/plan-of-care/"+intake;
 assert.doesNotMatch(await (await send()).text(),/Intake forms and slide decks/);
 await link();
 const page=await (await send()).text();
 assert.doesNotMatch(page,/Intakes to review/);
 assert.match(page,/<h2>Intake forms and slide decks<\/h2>/);
 assert.ok(page.includes('href="'+deck+'"'));
 assert.ok(page.includes('href="/admin/clients/'+owner+'?tab=intake">View intake form</a>'));
 assert.match(page,/Legal Name/);
 assert.doesNotMatch(page,/fixture-only answer/);
 const stale=await send("?plan="+intake);
 assert.equal(stale.status,303);
 assert.equal(stale.headers.get("Location"),deck);
});
