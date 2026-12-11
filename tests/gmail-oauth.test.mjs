import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {gmailOwnerPage,gmailAdminPath,syncBusinessGmail} from "../src/admin-gmail-oauth.mjs";
const org="https://masonpalmer.co", url=org+gmailAdminPath, scope="https://www.googleapis.com/auth/gmail.readonly";
async function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0013_checkout_leads.sql","0021_lead_pipelines.sql","0030_contact_activity.sql","0037_gmail_reply_index.sql","0042_gmail_connection.sql"])
  sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 const db={prepare(q){const s=sql.prepare(q);return {bind(...v){return {first:async()=>s.get(...v),all:async()=>({results:s.all(...v)}),run:async()=>({meta:{changes:s.run(...v).changes}})};}};}};
 return {sql,PRACTICE_DB:db,PRACTICE_GMAIL_READONLY:"enabled",GMAIL_OAUTH_CLIENT_ID:"fixture.apps.googleusercontent.com",GMAIL_OAUTH_CLIENT_SECRET:"fixture-at-least-16-bytes"};
}
const render=html=>new Response(html);
const post=(path,origin=org)=>new Request(url+path,{method:"POST",headers:{Origin:origin}});
const begin=async e=>{
 const response=await gmailOwnerPage(post("/connect"),e,render);
 assert.equal(response.status,200);
 assert.equal(response.headers.get("Location"),null);
 assert.match(response.headers.get("Content-Security-Policy"),/script-src 'nonce-/);
 const html=await response.text();
 const location=new URL(html.match(/href="([^"]+)"/)[1].replaceAll("&amp;","&"));
 assert.match(html,/location.replace/);
 assert.equal(location.hostname,"accounts.google.com");
 assert.equal(location.searchParams.get("scope"),scope);
 assert.equal(location.searchParams.get("redirect_uri"),url+"/callback");
 assert.equal(location.searchParams.get("code_challenge_method"),"S256");
 const cookie=response.headers.get("Set-Cookie").split(";")[0];
 const req=new Request(url+"/callback?code=fixture&state="+location.searchParams.get("state"),{headers:{Cookie:cookie}});
 return req;
};
test("live app rejects anonymous access and cross-site connection requests",async()=>{
 const e=await fixture();
 assert.equal((await worker.fetch(new Request(url),e,{})).status,403);
 assert.equal((await gmailOwnerPage(post("/connect","https://elsewhere.example"),e,render)).status,403);
});
test("connection is browser-bound, single-use, exact account and encrypted; disconnect removes it",async()=>{
 const e=await fixture(), request=await begin(e);let calls=0;
 const fake=async (u,o)=>{
  calls++;const s=String(u);
  if(s.endsWith("/token")){assert.ok(new URLSearchParams(o.body).get("code_verifier"));return Response.json({access_token:"access-fixture",refresh_token:"refresh-fixture",scope});}
  if(s.endsWith("/revoke")){assert.equal(o.body.get("token"),"refresh-fixture");return new Response(null);}
  return Response.json({emailAddress:"hello@masonpalmer.co",historyId:"300"});
 };
 const wrong=new Request(request.url,{headers:{Cookie:"__Host-mason-gmail-connect="+"b".repeat(43)}});
 assert.match((await gmailOwnerPage(wrong,e,render,fake)).headers.get("Location"),/retry/);
 assert.equal(calls,0);
 assert.equal((await gmailOwnerPage(request,e,render,fake)).headers.get("Location"),gmailAdminPath);
 const row=e.sql.prepare("SELECT * FROM practice_gmail_connection").get();
 assert.equal(row.history_id,"300");assert.doesNotMatch(row.sealed_refresh,/refresh-fixture/);
 assert.match((await gmailOwnerPage(request,e,render,fake)).headers.get("Location"),/retry/);
 assert.equal(calls,2);
 assert.match(await (await gmailOwnerPage(new Request(url),e,render)).text(),/Disconnect Gmail/);
 await gmailOwnerPage(post("/disconnect"),e,render,fake);
 assert.equal(e.sql.prepare("SELECT count(*) n FROM practice_gmail_connection").get().n,0);
 assert.equal(calls,3);
 assert.deepEqual(await syncBusinessGmail(e,()=>assert.fail("Disconnected Gmail cannot be read")),{state:"idle"});
});
test("a different Gmail account cannot be connected",async()=>{
 const e=await fixture(), req=await begin(e);
 const fake=async u=>String(u).endsWith("/token")?Response.json({access_token:"access",refresh_token:"refresh",scope}):Response.json({emailAddress:"personal@example.test",historyId:"300"});
 assert.match((await gmailOwnerPage(req,e,render,fake)).headers.get("Location"),/retry/);
 assert.equal(e.sql.prepare("SELECT count(*) n FROM practice_gmail_connection").get().n,0);
});

test("production token fetch retains the Worker receiver and rejects credential redirects",async t=>{
 const e=await fixture(), req=await begin(e);
 let number=0;
 t.mock.method(globalThis,"fetch",async function (url,init){
  number++;
  assert.equal(this,globalThis);assert.equal(url,"https://oauth2.googleapis.com/token");
  assert.equal(init.headers["Content-Type"],"application/x-www-form-urlencoded");
  assert.equal(init.redirect,"manual");
  assert.equal(new URLSearchParams(init.body).get("grant_type"),"authorization_code");
  return new Response(null,{status:307,headers:{Location:"https://example.test"}});
 });
 assert.match((await gmailOwnerPage(req,e,render)).headers.get("Location"),/token-redirect/);
 assert.equal(number,1);
});

test("scheduled sync stores one message across an exact repeat checkout group and advances the checkpoint",async()=>{
 const e=await fixture(), request=await begin(e);
 const address="fixture@example.test";
 const lead=e.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?,'browse','','Fixture',?,?)");
 lead.run("first",address,"+15035550102");lead.run("later",address,"503-555-0102");
 const fake=async (u,o)=>{
  const x=new URL(u);
  if(x.pathname==="/token")return Response.json({access_token:"access-fixture",refresh_token:"refresh-fixture",scope});
  if(x.pathname.endsWith("/profile"))return Response.json({emailAddress:"hello@masonpalmer.co",historyId:"300"});
  if(x.pathname.endsWith("/history"))return Response.json({historyId:"310",history:[{messagesAdded:[{message:{id:"known"}},{message:{id:"known"}}]}]});
  if(x.pathname.endsWith("/messages/known")){
   if(x.searchParams.get("format")==="full")return Response.json({id:"known",payload:{mimeType:"text/plain",body:{data:"aGVsbG8"}}});
   return Response.json({id:"known",labelIds:["INBOX"],internalDate:"1797013383123",payload:{headers:[{name:"From",value:address}]}});
  }
  assert.fail("Unexpected provider path: "+x.pathname);
 };
 assert.equal((await gmailOwnerPage(request,e,render,fake)).headers.get("Location"),gmailAdminPath);
 assert.deepEqual(await syncBusinessGmail(e,fake),{state:"ready"});
 assert.deepEqual(await syncBusinessGmail(e,fake),{state:"ready"});
 const rows=e.sql.prepare("SELECT contact_id,body FROM practice_communications").all();
 assert.equal(rows.length,1);assert.equal(rows[0].contact_id,"first");assert.equal(rows[0].body,"hello");
 assert.equal(e.sql.prepare("SELECT history_id FROM practice_gmail_connection").get().history_id,"310");
});
