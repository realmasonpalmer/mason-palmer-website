import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {parseBusinessLead,addBusinessLead,businessLeads,pipelineRows,movePipelineLead,renderPipelines,pipelineScript} from "../src/admin-lead-pipelines.mjs";
import vm from "node:vm";
const id="a".repeat(32), b2c="b".repeat(32);
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const path of ["0001_practice","0004_single_booking_admin","0013_checkout_leads","0021_lead_pipelines"])sql.exec(readFileSync(new URL("../migrations/"+path+".sql",import.meta.url),"utf8"));
 return {sql,db:{prepare(q){return{bind(...args){return{all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:sql.prepare(q).run(...args).changes}})};}};}}};
}
test("pipeline rejects missing records, invalid stages, stale revisions, and replay",async()=>{
 const {db}=fixture();const lead=parseBusinessLead({name:"  Pat  Chen ",company:"Example Inc.",email:"PAT@example.com",phone:"503-555-0125"});
 assert.deepEqual(lead,{name:"Pat Chen",company:"Example Inc.",email:"pat@example.com",phone:"503-555-0125"});
 assert.equal(parseBusinessLead({name:"Pat",company:""}),null);
 assert.equal(await addBusinessLead(db,id,lead),true);
 assert.equal(await addBusinessLead(db,id,lead),false);
 assert.equal(await movePipelineLead(db,{segment:"b2c",id,stage:"contacted",revision:0}),false);
 assert.equal(await movePipelineLead(db,{segment:"b2b",id,stage:"paid",revision:0}),false);
 assert.equal(await movePipelineLead(db,{segment:"b2b",id,stage:"contacted",revision:0}),true);
 assert.equal(await movePipelineLead(db,{segment:"b2b",id,stage:"won",revision:0}),false);
 assert.equal(await movePipelineLead(db,{segment:"b2b",id,stage:"won",revision:1}),true);
 const row=(await pipelineRows(db,"b2b",await businessLeads(db)))[0];
 assert.equal(row.stage,"won");assert.equal(row.revision,2);
});
test("B2C uses checkout status for Paid and still supports manual stages",async()=>{
 const {db,sql}=fixture();
 sql.exec(`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,stripe_session_id) VALUES('${b2c}','single','','Fixture','fixture@example.com','5550110','cs_test');`);
 const row={id:b2c,status:"Checkout created"};assert.equal((await pipelineRows(db,"b2c",[row]))[0].stage,"checkout");
 assert.equal(await movePipelineLead(db,{segment:"b2c",id:b2c,stage:"contacted",revision:0}),true);
 assert.equal((await pipelineRows(db,"b2c",[row]))[0].stage,"contacted");
 sql.exec("INSERT INTO clients(id,email,name) VALUES('c','fixture@example.com','Fixture');INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p','c','cs_test','single',1);INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('b','c','p','2030-01-02','confirmed');INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES('pi','b',25000,'usd','2030-01-01');");
 assert.equal((await pipelineRows(db,"b2c",[{...row,status:"Paid"}]))[0].stage,"paid");
 assert.equal(await movePipelineLead(db,{segment:"b2c",id:b2c,stage:"closed",revision:1}),false);
});
test("each view exposes the same escaped records, lane names and a signed stage control",()=>{
 const rows=[{id,name:"<Fake>",company:"'Sample' & Co",email:"p@example.com",phone:"123",stage:"new"}];
 for(const view of ["list","kanban"]){
   const out=renderPipelines({segment:"b2b",view,rows,auth:new Map([[id,"proof_value"]]),pretty:{}});
   assert.match(out,/&lt;Fake&gt;/);assert.match(out,/proof_value/);assert.match(out,/B2B/);assert.match(out,/B2C/);
   assert.doesNotMatch(out,/<Fake>/);assert.match(out,/p@example.com/);assert.match(out,/In conversation/);
 }
 vm.runInNewContext(pipelineScript,{document:{querySelector:()=>null}});
});
