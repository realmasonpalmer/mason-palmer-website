import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {allLeadsPage,readBookedPositions,applyBookedPosition} from "../src/admin-all-leads.mjs";
import {leadArchivePage} from "../src/admin-lead-archive.mjs";
const origin="https://masonpalmer.co",route="/admin/leads",archive="/admin/leads/archived";
const migrations=["0001_practice","0004_single_booking_admin","0005_admin_refunds","0013_checkout_leads","0015_admin_quick_booking","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0036_facebook_lead_dm_draft","0044_lead_archive"];
const fixture=()=>{
 const sql=new DatabaseSync(":memory:");
 for(const m of migrations)sql.exec(readFileSync(new URL("../migrations/"+m+".sql",import.meta.url),"utf8"));
 sql.exec("ALTER TABLE practice_manual_visits ADD COLUMN phone_e164 TEXT;ALTER TABLE practice_manual_visits ADD COLUMN duration_minutes INT;ALTER TABLE practice_manual_visits ADD COLUMN cancelled_at TEXT;ALTER TABLE practice_bookings ADD COLUMN cancelled_at TEXT");
 sql.exec("INSERT INTO clients(id,email,name) VALUES ('client-test','owner@example.test','Owner Test Client'),('client-free','free@example.test','Free Booked Client'),('client-paid','paid@example.test','Paid Booked Client');INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at,phone_e164,duration_minutes) VALUES ('test','client-test','2026-12-14T20:00:00Z','confirmed','2026-12-14','',60),('free','client-free','2026-12-21T20:00:00Z','confirmed','2026-12-14','',30); INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('purchase','client-paid','session','single',1); INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES ('paid','client-paid','purchase','2026-12-21T22:00:00Z','confirmed'); INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES ('pi-test','paid',7500,'usd','2026-12-14')");
 sql.exec("INSERT INTO practice_instagram_leads(handle,display_name,stage) VALUES ('free.fixture','Free Booked Client','dmed'),('free.other','Paid Booked Client','dmed')");
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 const db={prepare:q=>stmt(q),batch:async items=>Promise.all(items.map(q=>q.run()))};
 const render=(s,status=200)=>new Response(s,{status}),req=(path,data)=>new Request(origin+path,{headers:{"Cf-Access-Jwt-Assertion":"fixture-token",...(data?{Origin:origin}:{})},...(data?{method:"POST",body:new URLSearchParams(data)}:{})});
 const get=path=>allLeadsPage(req(path),{db,origin,consumers:[],pretty:{},render});
 const move=(proof,stage)=>allLeadsPage(req(route,{proof,stage}),{db,origin,consumers:[],pretty:{},render});
 const arc=(mode,proof)=>leadArchivePage(req(archive,mode?{mode,proof}:undefined),{db,origin,render});
 return {sql,db,get,move,arc};
};
const card=(html,name)=>[...html.matchAll(/<article[^>]*>[\s\S]*?<\/article>/g)].find(x=>x[0].includes(name))?.[0];
const proof=(html,klass)=>html.match(new RegExp('<form[^>]*'+klass+'[^>]*><input type="hidden" name="proof" value="([^"]+)"'))?.[1];
const lane=(html,group)=>html.match(new RegExp('<section class="pipe-lane" data-board-group="'+group+'"[\\s\\S]*?<\\/section>'))?.[0]||"";
test("Move and archive client-only, name-matched and paid booked cards without changing appointments, payment or outreach",async()=>{
 const {sql,db,get,move,arc}=fixture();
 let board=await (await get(route)).text();
 for(const name of ["Owner Test Client","Free Booked Client","Paid Booked Client"]){
  const c=card(board,name);assert.ok(c,name);assert.match(c,/draggable="true"/);assert.match(c,/data-lead-move-ref="client:/);assert.match(c,/data-lead-archive-form/);
 }
 assert.match(lane(board,"paid_group"),/Owner Test Client/);assert.match(lane(board,"free_group"),/Free Booked Client/);
 const firstMove=proof(card(board,"Owner Test Client"),'data-lead-move-ref');
 assert.equal((await move(firstMove,"contacted")).status,303);
 assert.equal((await move(firstMove,"new")).status,409);
 board=await (await get(route)).text();
 assert.match(lane(board,"contacted_group"),/Owner Test Client/);assert.match(card(board,"Owner Test Client"),/Confirmed, no payment recorded/);
 assert.equal((await move(proof(card(board,"Owner Test Client"),"data-lead-move-ref"),"paid")).status,409);
 assert.equal((await move(proof(card(board,"Owner Test Client"),"data-lead-move-ref"),"auto")).status,303);
 board=await (await get(route)).text();assert.match(lane(board,"paid_group"),/Owner Test Client/);
 for(const name of ["Owner Test Client","Free Booked Client","Paid Booked Client"]){
  const a=proof(card(board,name),"data-lead-archive-form");assert.ok(a);
  assert.equal((await arc("archive",a)).status,303);
 }
 board=await (await get(route)).text();
 assert.doesNotMatch(board,/Owner Test Client|Free Booked Client|Paid Booked Client/);
 assert.doesNotMatch(await (await get(route+"?view=list")).text(),/Owner Test Client|Free Booked Client|Paid Booked Client/);
 const archived=await (await arc()).text();assert.match(archived,/Owner Test Client/);
 const row=archived.match(/<tr><th scope="row">Owner Test Client[\s\S]*?<\/tr>/)[0];
 assert.equal((await arc("restore",proof(row,"data-archive-ref"))).status,303);
 assert.match(await (await get(route)).text(),/Owner Test Client/);
 assert.equal(sql.prepare("SELECT state FROM practice_manual_visits WHERE id='test'").get().state,"confirmed");
 assert.equal(sql.prepare("SELECT amount_cents FROM practice_payments").get().amount_cents,7500);
 assert.equal(sql.prepare("SELECT stage FROM practice_instagram_leads WHERE handle='free.fixture'").get().stage,"dmed");
 const positions=await readBookedPositions(db);
 assert.equal(applyBookedPosition({bookingGroup:"packages_group",clientId:"client-test"},positions).manualBoardGroup,"");
});
