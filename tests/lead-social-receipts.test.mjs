import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";

const origin="https://masonpalmer.co", path="/admin/api/lead-log";
const migrations=["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0036_facebook_lead_dm_draft","0044_lead_archive"];
const d1=(sql)=>{
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {prepare:q=>stmt(q),batch:async items=>{const out=[];for(const item of items)out.push(await item.run());return out;}};
};
const fixture=(t)=>{
 const sql=new DatabaseSync(":memory:");
 for(const m of migrations)sql.exec(readFileSync(new URL("../migrations/"+m+".sql",import.meta.url),"utf8"));
 const db=d1(sql),issuer="https://social-receipts-test.cloudflareaccess.com",aud="social-receipts-fixture";
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claim=email=>{const token=pack({alg:"RS256",kid:"social-receipts"})+"."+pack({iss:issuer,aud:[aud],email,exp:Date.now()/1000+100});return token+"."+sign("RSA-SHA256",Buffer.from(token),privateKey).toString("base64url");};
 t.mock.method(globalThis,"fetch",async url=>{
  assert.equal(url,issuer+"/cdn-cgi/access/certs");
  return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"social-receipts"}]});
 });
 const jwt=claim("hello@masonpalmer.co"),env={PRACTICE_DB:db,PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_BOOKING_LEAD_GATE:"enabled",PRACTICE_LEAD_PIPELINES:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud};
 function get(path,auth=jwt){return worker.fetch(new Request(origin+path,{headers:auth?{"Cf-Access-Jwt-Assertion":auth}:{}}),env);}
 function submit(kind,id,task,{from=origin,auth=jwt,site="same-origin",action="social-complete",channel}={}){
  const headers={Origin:from,"Sec-Fetch-Site":site};if(auth)headers["Cf-Access-Jwt-Assertion"]=auth;
  return worker.fetch(new Request(origin+path,{method:"POST",headers,body:new URLSearchParams({action,kind,id,task,...(channel?{channel}:{})})}),env);
 }
 function checkout(id,name,email,phone,cta,date="now"){sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta,created_at) VALUES(?,'browse','',?,?,?,?,datetime(?))").run(id,name,email,phone,cta,date);}
 function business(id,name){sql.prepare("INSERT INTO practice_business_leads (id,name,company) VALUES(?,?,'Fixture Studio')").run(id,name);}
 return {sql,db,get,submit,checkout,business,claim};
};
test("only the owner can record a social completion from the same origin",async t=>{
 const {get,submit,checkout,claim}=fixture(t);
 checkout("fb","Facebook Fixture","fb@example.test","","admin-facebook");
 assert.equal((await get(path+"?kind=b2c&id=fb","")).status,403);
 assert.equal((await submit("b2c","fb","dm",{auth:""})).status,403);
 assert.equal((await submit("b2c","fb","dm",{auth:claim("other@example.test")})).status,403);
 assert.equal((await submit("b2c","fb","dm",{from:"https://example.test"})).status,403);
 assert.equal((await submit("b2c","fb","dm",{site:"cross-site"})).status,403);
 assert.deepEqual((await (await get(path+"?kind=b2c&id=fb")).json()).completedTasks,[]);
});

test("manual completion is scoped to one verified social record and idempotent per task",async t=>{
 const {sql,get,submit,checkout,business}=fixture(t);
 checkout("fb","Facebook Fixture","fb@example.test","","admin-facebook");
 checkout("engaged","Engaged Facebook Fixture","other@example.test","","admin-facebook-engaged");
 checkout("consumer","Consumer Fixture","customer@example.test","503-555-0124","book");
 business("business","Business Fixture");
 sql.exec("INSERT INTO practice_instagram_leads(handle,display_name,stage) VALUES ('instagram.test','Instagram Test Lead','dmed')");
 sql.exec("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES ('b2c','fb','contacted',1)");
 assert.equal((await submit("b2c","consumer","dm")).status,404);
 assert.equal((await submit("b2c","bad","dm")).status,404);
 assert.equal((await submit("instagram","missing.test","dm")).status,404);
 assert.equal((await submit("b2b","business","dm")).status,400);
 assert.equal((await submit("b2c","fb","constructor")).status,400);
 assert.equal((await submit("b2c","fb","invalid")).status,400);
 assert.equal((await submit("b2c","fb","dm",{action:"copy"})).status,400);
 const tasks=["dm","followup","reply","comment-1","comment-2"];
 for(const [kind,id,completed] of [["b2c","fb",tasks],["b2c","engaged",["dm"]],["instagram","instagram.test",tasks]]){
  for(const task of completed){
   const r=await submit(kind,id,task);
   assert.equal(r.status,200);
   const initial=await r.json();
   assert.equal(initial.completed,true);
   assert.ok(initial.completedTasks.includes(task));
   assert.equal(initial.log.filter(x=>x.task===task).length,1);
   const retry=await (await submit(kind,id,task)).json();
   assert.equal(retry.completed,false);
   assert.deepEqual(retry.log,initial.log);
  }
  const result=await (await get(path+"?"+new URLSearchParams({kind,id}))).json();
  assert.deepEqual(result.completedTasks.sort(),completed.slice().sort());
  assert.equal(result.total,completed.length);
 }
 assert.equal(sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id='fb'").get().stage,"contacted");
 assert.equal(sql.prepare("SELECT stage FROM practice_instagram_leads WHERE handle='instagram.test'").get().stage,"dmed");
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_lead_touches").get().n,0);
});

test("completing an Instagram DM moves a new lead to Contacted exactly once",async t=>{
 const {sql,submit}=fixture(t);
 sql.exec("INSERT INTO practice_instagram_leads(handle,stage) VALUES ('fresh.test','new'),('advanced.test','replied')");
 const row=id=>sql.prepare("SELECT stage,last_touch_at FROM practice_instagram_leads WHERE handle=?").get(id);
 assert.equal((await (await submit("instagram","fresh.test","comment-1")).json()).movedToContacted,undefined);
 assert.equal(row("fresh.test").stage,"new");
 const dm=await (await submit("instagram","fresh.test","dm")).json();
 assert.equal(dm.movedToContacted,true);
 assert.equal(row("fresh.test").stage,"dmed");
 assert.ok(row("fresh.test").last_touch_at);
 const replay=await (await submit("instagram","fresh.test","dm")).json();
 assert.equal(replay.completed,false);
 assert.equal(replay.movedToContacted,undefined);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_instagram_lead_events WHERE handle='fresh.test' AND stage='dmed'").get().n,1);
 assert.equal((await (await submit("instagram","advanced.test","dm")).json()).movedToContacted,undefined);
 assert.equal(row("advanced.test").stage,"replied");
});
