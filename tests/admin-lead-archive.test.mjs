import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {leadArchiveBoard,leadArchiveScript} from "../src/admin-lead-archive.mjs";

const origin="https://masonpalmer.co", archive="/admin/leads/archived";
const migrations=["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0036_facebook_lead_dm_draft","0044_lead_archive"];
const d1=(sql)=>{
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {prepare:q=>stmt(q),batch:async items=>{const out=[];for(const item of items)out.push(await item.run());return out;}};
};
const fixture=(t)=>{
 const sql=new DatabaseSync(":memory:");
 for(const m of migrations)sql.exec(readFileSync(new URL("../migrations/"+m+".sql",import.meta.url),"utf8"));
 const db=d1(sql),issuer="https://archive-test.cloudflareaccess.com",aud="archive-fixture";
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claim=email=>{const token=pack({alg:"RS256",kid:"archive"})+"."+pack({iss:issuer,aud:[aud],email,exp:Date.now()/1000+100});return token+"."+sign("RSA-SHA256",Buffer.from(token),privateKey).toString("base64url");};
 t.mock.method(globalThis,"fetch",async url=>{
  assert.equal(url,issuer+"/cdn-cgi/access/certs");
  return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"archive"}]});
 });
 const jwt=claim("hello@masonpalmer.co"),env={PRACTICE_DB:db,PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_BOOKING_LEAD_GATE:"enabled",PRACTICE_LEAD_PIPELINES:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud};
 function get(path,auth=jwt){return worker.fetch(new Request(origin+path,{headers:auth?{"Cf-Access-Jwt-Assertion":auth}:{}}),env);}
 function submit(mode,proof,from=origin,auth=jwt){return worker.fetch(new Request(origin+archive,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":auth,Origin:from},body:new URLSearchParams({mode,proof})}),env);}
 function stage(path,proof,stage,auth=jwt){return worker.fetch(new Request(origin+path,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":auth,Origin:origin},body:new URLSearchParams({proof,stage})}),env);}
 function checkout(id,name,email,phone,cta,date="now"){sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta,created_at) VALUES(?,'browse','',?,?,?,?,datetime(?))").run(id,name,email,phone,cta,date);}
 function business(id,name){sql.prepare("INSERT INTO practice_business_leads (id,name,company) VALUES(?,?,'Fixture Studio')").run(id,name);}
 return {sql,db,get,submit,stage,checkout,business,claim};
};
const proofFrom=html=>html.match(/<form[^>]*class="pipe-move lead-archive-form"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)?.[1];
const html=async response=>{const r=await response;assert.equal(r.status,200);return r.text();};

test("a real signed archive hides leads in all five List/Kanban views and restore preserves stage and records",async t=>{
 const {sql,get,submit,checkout,business,claim}=fixture(t);
 business("business-fixture","Studio Test Lead");
 business("already-closed","Historical Closed Lead");
 checkout("consumer-fixture","Checkout Test Lead","customer@example.test","+15035550123","book");
 checkout("facebook-fixture","Facebook Test Lead","fb@example.test","503-555-0124","admin-facebook");
 sql.exec("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES ('b2b','already-closed','closed',1),('b2b','business-fixture','conversation',1),('b2c','consumer-fixture','checkout',1)");
 sql.exec("INSERT INTO practice_instagram_leads(handle,display_name,stage) VALUES ('archive.test','Instagram Test Lead','dmed')");
 assert.equal((await get(archive,"")).status,403);
 assert.equal((await get(archive,claim("other@example.test"))).status,403);
 assert.match(await html(get(archive)),/No archived leads/);
 const entries=[
  ["/admin/leads?segment=b2b","Studio Test Lead","In conversation"],
  ["/admin/leads?segment=b2c","Checkout Test Lead","Checkout started"],
  ["/admin/leads/facebook","Facebook Test Lead","New - warm website leads"],
  ["/admin/leads/instagram","Instagram Test Lead","Contacted"],
 ];
 for(const [path,name] of entries){
  const board=await html(get(path+"?view=kanban".replace("?",path.includes("?")?"&":"?")));
  assert.ok(board.includes(name));assert.match(board,/data-crm-lead-board/);
  let proof;
  for(const match of board.matchAll(/<article[\s\S]*?<\/article>/g)){
   if(match[0].includes(name)){proof=proofFrom(match[0]);break;}
  }
  assert.ok(proof,"expected exact row's signed Archive form on "+path);
  assert.equal((await submit("archive",proof,"https://other.example.test")).status,403);
  assert.equal((await submit("restore",proof)).status,403);
  const result=await submit("archive",proof);
  assert.equal(result.status,303);assert.match(result.headers.get("Location"),/archived=1$/);
  assert.equal((await submit("archive",proof)).status,303);
 }
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_lead_archive").get().n,4);
 // Incoming duplicate changes the board's representative but must not resurrect it.
 checkout("consumer-next","Checkout Duplicate Name","CUSTOMER@example.test","(503) 555-0123","book");
 assert.match(await html(get("/admin/leads")),/Historical Closed Lead/);
 for(const path of ["/admin/leads",...entries.map(([path])=>path)])for(const view of ["list","kanban"]){
  const table=await html(get(path+(path.includes("?")?"&":"?")+"view="+view));
  for(const [,name] of entries)assert.ok(!table.includes(name),name+" leaked into "+path);
  assert.doesNotMatch(table,/Checkout Duplicate Name/);
 }
 const saved=await html(get(archive));
 for(const [,name,label] of entries){assert.ok(saved.includes(name));assert.ok(saved.includes(label));}
 assert.doesNotMatch(saved,/Historical Closed Lead/);
 const proof=proofFrom(saved.match(/<tr><th scope="row">Checkout Test Lead[\s\S]*?<\/tr>/)[0]);
 assert.equal((await submit("restore",proof)).status,303);
 assert.match(await html(get("/admin/leads?segment=b2c&view=kanban")),/Checkout (Test Lead|Duplicate Name)/);
 assert.doesNotMatch(await html(get(archive)),/Checkout Test Lead/);
 assert.equal(sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id='consumer-fixture'").get().stage,"checkout");
 assert.equal(sql.prepare("SELECT stage FROM practice_instagram_leads WHERE handle='archive.test'").get().stage,"dmed");
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_checkout_leads").get().n,3);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_business_leads").get().n,2);
});

test("an older archived checkout remains discoverable, and paid rows cannot be hidden",async t=>{
 const {sql,db,get,submit,checkout}=fixture(t);
 checkout("old-test","Older hidden lead","old@example.test","5035550110","book");
 const board=await html(get("/admin/leads?segment=b2c&view=kanban"));
 const proof=proofFrom(board);
 assert.ok(proof);assert.equal((await submit("archive",proof)).status,303);
 sql.prepare("UPDATE practice_checkout_leads SET created_at=datetime('now','-60 days') WHERE id='old-test'").run();
 assert.match(await html(get(archive)),/Older hidden lead/);
 const rows=[{id:"new-paid",name:"Paid row",email:"old@example.test",phone:"+15035550110",stage:"paid"}];
 const checked=await leadArchiveBoard(new Request(origin),db,rows,r=>({...r,kind:"b2c"}));
 assert.equal(checked.rows.length,1);assert.equal(checked.rows[0].archiveMarkup,undefined);
});

test("Archive gets a current proof after Access renews, including Kanban templates, and never submits a different lead",async t=>{
 const {sql,get,submit,business,claim}=fixture(t);
 business("old-open", "Lead with an old form");
 business("leave-untouched", "Leave this lead alone");
 const route="/admin/leads?segment=b2b&view=kanban";
 const old=await html(get(route));
 const card=old.match(/<article[^>]*>[\s\S]*?<\/article>/g).find(s=>s.includes("Lead with an old form"));
 const oldProof=proofFrom(card),ref=card.match(/data-archive-ref="([^"]+)"/)[1];
 const renewed=claim("hello@masonpalmer.co");
 assert.equal((await submit("archive",oldProof,origin,renewed)).status,403);

 async function click(nextRef){
  const button={disabled:false},proof={value:oldProof},note={textContent:"",setAttribute(){}};
  let handler,posted=[];
  const form={dataset:{archiveRef:ref},querySelector:s=>s.startsWith("button")?button:proof,after(n){assert.equal(n,note);}};
  runInNewContext(leadArchiveScript,{
   document:{addEventListener:(type,fn)=>{assert.equal(type,"submit");handler=fn;},createElement:()=>note},
   location:{pathname:"/admin/leads",search:"?segment=b2b&view=kanban"},
   fetch:(path,opts)=>{assert.equal(path,route);assert.equal(opts.cache,"no-store");return get(path,renewed);},
   DOMParser:class{parseFromString(markup){return {querySelector:()=>null,querySelectorAll:s=>{
    assert.equal(s,"template[data-kanban-content]");
    return markup.match(/<article[^>]*>[\s\S]*?<\/article>/g).map(row=>({content:{querySelector:selector=>row.includes('data-archive-ref="'+nextRef+'"')&&selector.includes(nextRef)?{value:proofFrom(row)}:null}}));
   }};}},
   HTMLFormElement:class{submit(){posted.push(submit("archive",this.querySelector('input[name="proof"]').value,origin,renewed));}}
  });
  let prevented=false;
  const event={target:form,preventDefault:()=>{prevented=true;}};
  await Promise.all([handler(event),handler(event)]);
  assert.equal(prevented,true);
  return {posted,note,button};
 }
 const unavailable=await click("archive-"+"0".repeat(64));
 assert.equal(unavailable.posted.length,0);assert.match(unavailable.note.textContent,/may have changed/);
 assert.equal(unavailable.button.disabled,false);
 const actual=await click(ref);
 assert.equal(actual.posted.length,1);assert.equal((await actual.posted[0]).status,303);
 assert.match(await html(get(archive)),/Lead with an old form/);
 assert.doesNotMatch(await html(get(archive)),/Leave this lead alone/);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_business_leads").get().n,2);
});

test("a drag can move a lead after sign-in refresh without replacing an intervening stage change",async t=>{
 const {sql,get,stage,business,claim}=fixture(t);
 const id="5e57841aa79d427b8e924690728cd7eb",route="/admin/leads?segment=b2b&view=kanban";
 business(id,"Drag fixture");
 const moveFrom=html=>html.match(/data-lead-move-ref="([^"]+)"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)?.slice(1);
 const [ref,oldProof]=moveFrom(await html(get(route)));
 const renewed=claim("hello@masonpalmer.co");
 assert.equal((await stage(route,oldProof,"contacted",renewed)).status,403);
 const outcome=[];
 async function click(){
  let handler;
  const note={textContent:"",setAttribute(){}}, proof={value:oldProof};
  const form={dataset:{leadMoveRef:ref},querySelector:s=>s.startsWith("input")?proof:null,after(){}};
  runInNewContext(leadArchiveScript,{
   document:{addEventListener:(type,fn)=>{handler=fn;},createElement:()=>note},
   location:{pathname:"/admin/leads",search:"?segment=b2b&view=kanban"},fetch:path=>get(path,renewed),
   DOMParser:class{parseFromString(s){
    const [current,challenge]=moveFrom(s);
    return {querySelector:()=>null,querySelectorAll:()=>[{content:{querySelector:selector=>selector.includes('data-lead-move-ref="'+current+'"')?{value:challenge}:null}}]};
   }},
   HTMLFormElement:class{submit(){outcome.push(stage(route,proof.value,"contacted",renewed));}}
  });
  await handler({target:form,preventDefault(){}});
  return note.textContent;
 }
 assert.equal(await click(),"");
 assert.equal((await outcome[0]).status,303);
 assert.deepEqual({...sql.prepare("SELECT stage,revision FROM practice_lead_pipeline_stages WHERE lead_id=?").get(id)},{stage:"contacted",revision:1});
 assert.match(await click(),/lead may have changed/i);
 assert.equal(outcome.length,1);
 assert.match(await html(get(route)),/Drag fixture/);
 assert.doesNotMatch(await html(get(archive)),/Drag fixture/);
});
