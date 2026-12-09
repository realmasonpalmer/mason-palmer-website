import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {loadAdminClientDirectory,renderAdminClientDirectory} from "../src/admin-client-directory.mjs";

const escape=x=>String(x??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
async function fixture(full=true){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_practice.sql",...(full?["0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql"]:[])]){
    sql.exec(await readFile(new URL("../migrations/"+name,import.meta.url),"utf8"));
  }
  const db={prepare(statement){const p=sql.prepare(statement);return {bind(...values){return {run:async()=>({results:p.all(...values)})}}};}};
  sql.exec("INSERT INTO clients(id,email,name) VALUES('a','ava@example.invalid','Ava <script>'),('b','BEN@example.invalid','Ben'),('c','nobook@example.invalid','No visit');");
  if(full)sql.exec(`
    INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p1','a','cs1','single',1),('p2','a','cs2','single',1),('p3','a','cs3','single',1),('p4','b','cs4','single',1);
    INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status,cancelled_at) VALUES
    ('visit1','a','p1','2026-12-01T18:00:00Z','confirmed',NULL),
    ('pended','a','p2','2026-12-10T18:00:00Z','pending',NULL),
    ('canceled','a','p3','2026-12-11T18:00:00Z','confirmed','2026-12-03T18:00:00Z'),
    ('visit2','b','p4','2026-12-15T18:00:00Z','confirmed',NULL);
    INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at) VALUES
    ('m1','a','2026-12-18T18:00:00Z','confirmed','2026-12-07T18:00:00Z'),
    ('m2','a','2026-12-09T18:00:00Z','released','2026-12-07T18:00:00Z');
    INSERT INTO practice_payments VALUES('pi_1','visit1',25000,'usd','2026-12-01T18:00:00Z');
    INSERT INTO practice_booking_sms_consent VALUES('visit1','+15035550102','v1','2026-12-01T18:00:00.000Z');
    `);
  return {sql,db};
}
test("owner directory markup from D1 shows known clients only, including manual visits and stored phone",async()=>{
  const {db}=await fixture();
  const found=await loadAdminClientDirectory(db,{now:new Date("2026-12-08T20:00:00Z")});
  assert.equal(found.total,3);
  assert.deepEqual(found.clients.map(x=>[x.id,x.visits]),[["a",2],["b",1],["c",0]]);
  assert.equal(found.clients[0].last_visit,"2026-12-01 18:00:00");
  assert.equal(found.clients[0].next_visit,"2026-12-18 18:00:00");
  assert.equal(found.clients[1].phone,null);
  const html=await renderAdminClientDirectory(new Request("https://example.invalid/admin/clients"),db,{escape,formatDate:x=>x});
  assert.match(html,/href="\/admin\/clients\/a">Ava &lt;script&gt;/);
  assert.match(html,/\(503\) 555-0102/);
  assert.doesNotMatch(html,/<script>|cs1|pi_1/);
});
test("search treats SQL syntax literally, matches case-insensitive name or email, and bounds page size",async()=>{
  const {sql,db}=await fixture(false);
  for(let n=0;n<41;n++)sql.prepare("INSERT INTO clients VALUES(?,?,?,CURRENT_TIMESTAMP)").run("f"+n,"f"+n+"@example.invalid","Fictional "+String(n).padStart(2,"0"));
  assert.equal((await loadAdminClientDirectory(db,{query:"EN@exAM"})).clients[0].id,"b");
  assert.deepEqual((await loadAdminClientDirectory(db,{query:"' OR 1=1 --"})).clients,[]);
  const second=await loadAdminClientDirectory(db,{query:"fictional",page:999999});
  assert.equal(second.page,2);assert.equal(second.clients.length,11);assert.equal(second.clients[0].id,"f30");
  const req=new Request("https://example.invalid/admin/clients",{method:"POST",body:new URLSearchParams({q:"fictional",page:"2"})});
  const html=await renderAdminClientDirectory(req,db,{escape,formatDate:x=>x});
  assert.match(html,/Page 2 of 2/);assert.match(html,/name="q" value="fictional"/);
  assert.doesNotMatch(html,/Fictional 00|\?q=fictional/);
});
