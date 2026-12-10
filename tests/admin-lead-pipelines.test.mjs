import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {parseBusinessLead,addBusinessLead,businessLeads,pipelineRows,movePipelineLead,groupConsumerLeads,renderPipelines,pipelineScript} from "../src/admin-lead-pipelines.mjs";
import vm from "node:vm";
const id="a".repeat(32), b2c="b".repeat(32);
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const path of ["0001_practice","0004_single_booking_admin","0013_checkout_leads","0021_lead_pipelines","0022_b2b_lead_import","0034_business_lead_social_urls"])sql.exec(readFileSync(new URL("../migrations/"+path+".sql",import.meta.url),"utf8"));
 return {sql,db:{prepare(q){return{bind(...args){return{all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:sql.prepare(q).run(...args).changes}})};}};}}};
}
test("pipeline rejects missing records, invalid stages, stale revisions, and replay",async()=>{
 const {db}=fixture();const lead=parseBusinessLead({name:"  Pat  Chen ",company:"Example Inc.",email:"PAT@example.com",phone:"503-555-0125"});
 assert.deepEqual(lead,{name:"Pat Chen",company:"Example Inc.",email:"pat@example.com",phone:"503-555-0125",facebook_url:"",instagram_url:""});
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

test("B2B company name links to the business website, and only for https URLs",()=>{
 const base={id,name:"Pat",email:"p@example.com",phone:"123",stage:"new"};
 const linked=[{...base,company:"Acme & Co",website:"https://acme.example/?a=1&b=2"}];
 const plain=[{...base,company:"No Site",website:"javascript:alert(1)"}];
 for(const view of ["list","kanban"]){
   const out=renderPipelines({segment:"b2b",view,rows:linked,auth:new Map(),pretty:{}});
   assert.match(out,/<a href="https:\/\/acme\.example\/\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">Acme &amp; Co<\/a>/);
   const bad=renderPipelines({segment:"b2b",view,rows:plain,auth:new Map(),pretty:{}});
   assert.doesNotMatch(bad,/javascript:/);assert.match(bad,/No Site/);
 }
});

test("businessLeads returns the imported company website, falling back to the source URL",async()=>{
 const {sql,db}=fixture();
 sql.exec("INSERT INTO practice_business_leads(id,name,company,email,phone) VALUES('"+id+"','Pat','A','','1'),('"+"c".repeat(32)+"','Sam','B','','2'),('"+"d".repeat(32)+"','Lee','C','','3')");
 sql.exec("INSERT INTO practice_business_lead_sources(lead_id,company_website,source_url,fit_reason) VALUES('"+id+"','https://a.example','https://src-a.example','x'),('"+"c".repeat(32)+"','','https://src-b.example','x')");
 const by=Object.fromEntries((await businessLeads(db)).map(r=>[r.company,r.website]));
 assert.deepEqual(by,{A:"https://a.example",B:"https://src-b.example",C:""});
});

test("B2C groups matching contact data and retains each activity; Paid still wins",()=>{
 const first={id:"1",name:"Ava & Sons",email:"AVA@example.com",phone:"+1 503 555 0123",status:"Details submitted",stage:"new",created_at:"2026-12-09 06:00:00",plan:"6-choice"};
 const paid={...first,id:"2",email:"ava@example.com",phone:"503-555-0123",status:"Paid",stage:"paid",plan:"single"};
 const other={...first,id:"3",phone:"503-555-0124"};
 const pending={...first,id:"4",status:"Checkout created",stage:"contacted",stageUpdated:"2026-12-09 06:28:00",revision:1};
 const rows=[first,pending,paid,other];
 const groups=groupConsumerLeads(rows);
 assert.equal(groups.length,2);assert.equal(groups[0].stage,"paid");
 assert.deepEqual(groups[0].activity.map(x=>x.id),["1","4","2"]);
 assert.equal(groupConsumerLeads([first,pending])[0].stage,"contacted");
 const pretty={product:x=>x.plan,source:x=>"Web",time:x=>"Not selected"};
 const list=renderPipelines({segment:"b2c",view:"list",rows,auth:new Map(),pretty});
 assert.equal((list.match(/data-pipe-expand/g)||[]).length,2);
 assert.match(list,/aria-controls="lead-activity-2"/);assert.match(list,/3 activities/);
 assert.match(list,/Checkout created/);assert.match(list,/Ava &amp; Sons/);
 const board=renderPipelines({segment:"b2c",view:"kanban",rows,auth:new Map(),pretty});
 assert.equal((board.match(/data-lead-card/g)||[]).length,2);
 assert.match(board,/<details class="pipe-card-history">/);
});

test("optional Facebook and Instagram links are cleaned and validated", async()=>{
 const {socialUrl}=await import("../src/social-url.mjs");
 assert.equal(socialUrl("","facebook"),"");
 assert.equal(socialUrl("facebook.com/pat.chen","facebook"),"https://facebook.com/pat.chen");
 assert.equal(socialUrl("https://www.instagram.com/pat/","instagram"),"https://www.instagram.com/pat/");
 assert.equal(socialUrl("https://instagram.com/pat","facebook"),null);
 assert.equal(socialUrl("javascript:alert(1)","instagram"),null);
 assert.equal(parseBusinessLead({name:"Pat",company:"Co",facebook_url:"https://evil.example/x"}),null);
 assert.equal(parseBusinessLead({name:"Pat",company:"Co",instagram_url:"instagram.com/pat"}).instagram_url,"https://instagram.com/pat");
});
