import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {pipelineRows,movePipelineLead,pipelineStages,renderPipelines} from "../src/admin-lead-pipelines.mjs";
import {allBoardGroup} from "../src/admin-all-leads.mjs";
import {leadsApi} from "../src/leads-api.mjs";
import {checkoutLeads} from "../src/checkout-leads.mjs";
import {nextTask} from "../src/next-task.mjs";

const origin="https://masonpalmer.co", key="d".repeat(64);
const migrations=["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0036_facebook_lead_dm_draft","0044_lead_archive","0047_past_clients","0049_cold_leads"];
const d1=sql=>{
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args)??null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {prepare:q=>stmt(q),batch:async items=>{const out=[];for(const item of items)out.push(await item.run());return out;}};
};
const apply=(sql,names)=>{for(const m of names)sql.exec(readFileSync(new URL("../migrations/"+m+".sql",import.meta.url),"utf8"));};
const pretty={product:()=>"Undecided",source:r=>r.entry_cta,time:()=>"Not selected"};

test("migration keeps saved stages and then allows Engaged without rewriting anyone",()=>{
 const sql=new DatabaseSync(":memory:");
 apply(sql,migrations);
 const keep="a".repeat(32),liked="b".repeat(32);
 sql.exec("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta) VALUES('"+keep+"','browse','','Pat Contact','p@example.test','','hero'),('"+liked+"','browse','','Lee Like','','', 'admin-facebook-engaged')");
 sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision,updated_at) VALUES('b2c',?,'contacted',2,'2026-12-01 00:00:00')").run(keep);
 const read=()=>sql.prepare("SELECT lead_id,stage,revision FROM practice_lead_pipeline_stages ORDER BY lead_id").all().map(r=>({...r}));
 const before=read();
 sql.exec(readFileSync(new URL("../migrations/0050_engaged_replied.sql",import.meta.url),"utf8"));
 assert.deepEqual(read(),before);
 sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES('b2c',?,'engaged',1)").run(liked);
 assert.equal(sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id=?").get(liked).stage,"engaged");
 assert.throws(()=>sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES('b2c',?,'social',1)").run("c".repeat(32)));
});

test("likes and comments stay Liked or commented; a stored reply can be Engaged",async()=>{
 const sql=new DatabaseSync(":memory:");
 apply(sql,[...migrations,"0050_engaged_replied"]);
 const db=d1(sql);
 const liked="1".repeat(32),fresh="2".repeat(32),replied="3".repeat(32),held="4".repeat(32);
 sql.exec(`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta) VALUES
  ('${liked}','browse','','Liked Person','','','admin-facebook-engaged'),
  ('${fresh}','browse','','New Facebook','','','admin-facebook'),
  ('${replied}','browse','','Replied B2C','r@example.test','5035550101','hero'),
  ('${held}','browse','','Held Contact','h@example.test','5035550102','admin-facebook-engaged')`);
 sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES('b2c',?,'contacted',1)").run(held);
 let rows=await pipelineRows(db,"b2c",await checkoutLeads(db,true,true));
 assert.equal(rows.find(r=>r.id===liked).stage,"social");
 assert.equal(rows.find(r=>r.id===fresh).stage,"new");
 assert.equal(rows.find(r=>r.id===replied).stage,"new");
 assert.equal(rows.find(r=>r.id===held).stage,"contacted");
 assert.equal(await movePipelineLead(db,{segment:"b2c",id:replied,stage:"engaged",revision:0}),true);
 assert.equal(await movePipelineLead(db,{segment:"b2c",id:liked,stage:"engaged",revision:0}),true);
 rows=await pipelineRows(db,"b2c",await checkoutLeads(db,true,true));
 assert.equal(rows.find(r=>r.id===replied).stage,"engaged");
 assert.equal(rows.find(r=>r.id===liked).stage,"engaged");
 assert.equal(rows.find(r=>r.id===held).stage,"contacted");
 assert.deepEqual(pipelineStages("b2c").map(([k])=>k),["cold","new","past","contacted","engaged","checkout","paid","closed"]);
 assert.deepEqual(pipelineStages("facebook").map(([k])=>k),["cold","new","past","social","contacted","engaged","checkout","paid","closed"]);
 assert.equal(allBoardGroup("social"),"to_contact");
 assert.equal(allBoardGroup("engaged"),"engaged_group");
 assert.equal(nextTask({kind:"b2c",id:replied,name:"Replied B2C",stage:"engaged"}).title,"Answer their reply and book them");
});

test("Facebook, B2C and All boards can move a replied lead to Engaged",async t=>{
 const sql=new DatabaseSync(":memory:");
 apply(sql,[...migrations,"0050_engaged_replied"]);
 const db=d1(sql),issuer="https://engaged-test.cloudflareaccess.com",aud="engaged-fixture";
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const token=pack({alg:"RS256",kid:"engaged"})+"."+pack({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:Date.now()/1000+100});
 const jwt=token+"."+sign("RSA-SHA256",Buffer.from(token),privateKey).toString("base64url");
 t.mock.method(globalThis,"fetch",async url=>{
  assert.equal(url,issuer+"/cdn-cgi/access/certs");
  return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"engaged"}]});
 });
 const env={PRACTICE_DB:db,PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_BOOKING_LEAD_GATE:"enabled",PRACTICE_LEAD_PIPELINES:"enabled",PRACTICE_LEADS_TOKEN:key,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud};
 const get=path=>worker.fetch(new Request(origin+path,{headers:{"Cf-Access-Jwt-Assertion":jwt}}),env);
 const post=(path,proof,stage)=>worker.fetch(new Request(origin+path,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":jwt,Origin:origin},body:new URLSearchParams({proof,stage})}),env);
 const html=async path=>{const r=await get(path);assert.equal(r.status,200);return r.text();};
 const lane=(page,name)=>page.match(new RegExp('<section class="pipe-lane"[^>]*aria-label="'+name+'"[^>]*>[\\s\\S]*?</section>'))?.[0]||"";
 const cardProof=(page,name)=>{
  for(const match of page.matchAll(/<article[\s\S]*?<\/article>/g))if(match[0].includes(name))return match[0].match(/name="proof" value="([^"]+)"/)?.[1];
 };
 sql.exec(`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta) VALUES
  ('${"a".repeat(32)}','browse','','Fay Book','','','admin-facebook'),
  ('${"b".repeat(32)}','browse','','Liked Comment','','','admin-facebook-engaged'),
  ('${"c".repeat(32)}','browse','','Riley Reply','riley@example.test','5035550199','hero')`);
 sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES('b2c',?,'contacted',1)").run("c".repeat(32));

 const facebook=await html("/admin/leads/facebook?view=kanban");
 assert.match(facebook,/Liked or commented/);
 assert.match(lane(facebook,"Liked or commented"),/Liked Comment/);
 assert.doesNotMatch(lane(facebook,"Engaged"),/Liked Comment/);
 assert.match(facebook,/data-drop-stage="engaged"/);
 assert.doesNotMatch(facebook,/data-drop-stage="social"/);
 const fbMove=await post("/admin/leads/facebook?view=kanban",cardProof(facebook,"Liked Comment"),"engaged");
 assert.equal(fbMove.status,303);
 const facebookAfter=await html("/admin/leads/facebook?view=kanban");
 assert.match(lane(facebookAfter,"Engaged"),/Liked Comment/);
 assert.doesNotMatch(lane(facebookAfter,"Liked or commented"),/Liked Comment/);

 const b2c=await html("/admin/leads?segment=b2c&view=kanban");
 assert.match(b2c,/aria-label="Engaged"/);
 assert.match(b2c,/data-drop-stage="engaged"/);
 assert.match(lane(b2c,"Contacted"),/Riley Reply/);
 const b2cMove=await post("/admin/leads?segment=b2c&view=kanban",cardProof(b2c,"Riley Reply"),"engaged");
 assert.equal(b2cMove.status,303);
 assert.match(lane(await html("/admin/leads?segment=b2c&view=kanban"),"Engaged"),/Riley Reply/);
 const b2cSelect=await html("/admin/leads?segment=b2c&view=kanban");
 assert.match(b2cSelect,/<option value="engaged" selected>Engaged<\/option>/);

 const all=await html("/admin/leads?view=kanban");
 assert.match(lane(all,"Engaged"),/Riley Reply/);
 assert.match(lane(all,"Engaged"),/Liked Comment/);
 assert.match(lane(all,"To Contact"),/Fay Book/);
 assert.doesNotMatch(lane(all,"To Contact"),/Liked Comment/);

 const api=await leadsApi(new Request(origin+"/api/leads",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({segment:"b2c",action:"move",updates:[{id:"c".repeat(32),stage:"contacted",from:"engaged"}]})}),env,origin,x=>x);
 assert.equal(api.status,200);
 assert.deepEqual((await api.json()).moved,["c".repeat(32)]);
 const listed=await leadsApi(new Request(origin+"/api/leads?segment=facebook&stage=social",{headers:{Authorization:"Bearer "+key}}),env,origin,x=>x);
 assert.equal((await listed.json()).total,0);
});

test("B2C board lists Engaged after Contacted and keeps Paid derived",()=>{
 const board=renderPipelines({segment:"b2c",view:"kanban",rows:[{id:"e".repeat(32),name:"Website Lead",entry_cta:"hero",email:"web@example.test",phone:"5035550111",status:"Details submitted",stage:"engaged",revision:1,plan:"browse"}],auth:new Map([["e".repeat(32),"t"]]),pretty});
 assert.match(board,/aria-label="Contacted"[\s\S]*aria-label="Engaged"[\s\S]*aria-label="Checkout started"/);
 assert.match(board,/data-drop-stage="engaged"/);
 assert.doesNotMatch(board,/data-drop-stage="paid"/);
 assert.match(board,/<option value="engaged" selected>Engaged<\/option>/);
 assert.doesNotMatch(board,/Liked or commented/);
});
