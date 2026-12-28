import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {parseRows,readLeads} from "../src/admin-lead-import.mjs";
import {coffeeGreeting} from "../src/coffee-invite.mjs";
import {slotOutreachDraft} from "../src/admin-kanban-dashboard.mjs";

const origin="https://masonpalmer.co",path="/admin/leads/import";
const phone=v=>{const d=v.replace(/\D/g,"").replace(/^1(?=\d{10}$)/,"");return d.length===10?"+1"+d:null;};
const brief=r=>r.leads.map(l=>[l.name,l.email,l.phone,l.status]);

test("rows may have any mix of name, email and phone",()=>{
 const want=[["Pat Chen","pat@example.com","+15035550125","ready"],["Sam Lee","","+15035550126","ready"],["","lee@example.com","","ready"],["","","+15035550127","ready"],["Only Name","","","invalid"]];
 const headed="Name,Phone,Email\nPat Chen,503-555-0125,PAT@example.com\nSam Lee,(503) 555-0126,\n,,lee@example.com\n,5035550127,\nOnly Name,,";
 assert.deepEqual(brief(readLeads(headed,"b2c",phone)),want);
 const pasted="Pat Chen, 503-555-0125, pat@example.com\nSam Lee, 503-555-0126\nlee@example.com\n503-555-0127\nOnly Name";
 assert.deepEqual(brief(readLeads(pasted,"b2c",phone)),want);
 assert.deepEqual(brief(readLeads("Pat Chen <pat@example.com> 503-555-0125\nSam Lee 503-555-0126\nlee@example.com\n(503) 555-0127\nOnly Name","b2c",phone)),want);
});
test("quoted cells, tabs, semicolons and common exports are understood",()=>{
 assert.deepEqual(parseRows('a,"b, ""c""\nd"\n\ne,f'),[{line:1,cells:["a",'b, "c"\nd']},{line:4,cells:["e","f"]}]);
 const google=readLeads("\uFEFFFirst Name,Last Name,Notes,E-mail 1 - Value,Phone 1 - Value\r\nPat,Chen,hi,pat@example.com ::: p2@example.com,503-555-0125",'b2c',phone);
 assert.deepEqual(brief(google),[["Pat Chen","pat@example.com","+15035550125","ready"]]);assert.deepEqual(google.ignored,["Notes"]);
 assert.deepEqual(brief(readLeads("full_name\temail\tphone_number\nPat Chen\t\tp:+15035550125","facebook",phone)),[["Pat Chen","","+15035550125","ready"]]);
 assert.deepEqual(brief(readLeads("\tpat@example.com","b2c",phone)),[["","pat@example.com","","ready"]]);
 const [bad]=readLeads("Name;Email;Phone\nPat;pat@example.com;12","b2c",phone).leads;
 assert.equal(bad.status,"ready");assert.match(bad.notes[0],/phone isn’t valid/);
});
test("nameless leads are never greeted by their email or phone number",()=>{
 for(const n of ["lee@example.com","+15035550127"]){
  assert.equal(coffeeGreeting(n),"Hi there,");assert.match(slotOutreachDraft(n,"2027-01-05T18:00:00Z"),/^Hey! /);
 }
});

function fixture(t){
 const sql=new DatabaseSync(":memory:");
 for(const m of ["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0036_facebook_lead_dm_draft","0044_lead_archive"])sql.exec(readFileSync(new URL("../migrations/"+m+".sql",import.meta.url),"utf8"));
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 const db={prepare:q=>stmt(q),batch:async items=>{const out=[];for(const i of items)out.push(await i.run());return out;}};
 const issuer="https://import-test.cloudflareaccess.com",aud="import-fixture",{privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const head=pack({alg:"RS256",kid:"k"})+"."+pack({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:Date.now()/1000+100});
 const jwt=head+"."+sign("RSA-SHA256",Buffer.from(head),privateKey).toString("base64url");
 t.mock.method(globalThis,"fetch",async url=>{assert.equal(url,issuer+"/cdn-cgi/access/certs");return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"k"}]});});
 const env={PRACTICE_DB:db,PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_BOOKING_LEAD_GATE:"enabled",PRACTICE_LEAD_PIPELINES:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud};
 const get=(p,auth=jwt)=>worker.fetch(new Request(origin+p,{headers:auth?{"Cf-Access-Jwt-Assertion":auth}:{}}),env);
 const post=(data,from=origin)=>worker.fetch(new Request(origin+path,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":jwt,Origin:from},body:new URLSearchParams(data)}),env);
 const proof=h=>h.match(/name="proof" value="([^"]+)"/)?.[1];
 const preview=async(type,rows)=>{const r=await post({proof:proof(await (await get(path)).text()),step:"preview",type,rows});return {status:r.status,html:await r.text()};};
 return {sql,get,post,proof,preview};
}
const count=(sql,table)=>sql.prepare("SELECT COUNT(*) n FROM "+table).get().n;

test("preview saves nothing, import adds once, and existing leads are skipped",async t=>{
 const {sql,get,post,proof,preview}=fixture(t);
 sql.exec("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('"+"a".repeat(32)+"','browse','','Old Lead','old@example.com','(503) 555-0100')");
 const rows="Name,Email,Phone\r\nOld Lead,OLD@example.com,\r\n,,503-555-0100\r\n<b>Pat</b> Chen,pat@example.com,\r\nSam Lee,,503-555-0126\r\nSam Again,,503 555 0126\r\n,lee@example.com,\r\nNo Contact,,";
 const seen=await preview("b2c",rows);
 assert.equal(seen.status,200);assert.match(seen.html,/<strong>3<\/strong> will import/);assert.match(seen.html,/<strong>3<\/strong> duplicates/);assert.match(seen.html,/<strong>1<\/strong> can’t import/);
 assert.doesNotMatch(seen.html,/<b>Pat/);assert.equal(count(sql,"practice_checkout_leads"),1);
 const send={proof:proof(seen.html),step:"import",type:"b2c",rows};
 assert.equal((await post({...send,rows:rows+"\r\nX,x@example.com,"})).status,409);
 assert.equal((await post({...send,type:"b2b"})).status,409);
 assert.equal((await post(send,"https://evil.example")).status,403);
 assert.equal(count(sql,"practice_checkout_leads"),1);
 assert.match(await (await post(send)).text(),/3 leads imported/);
 assert.match(await (await post(send)).text(),/0 leads imported/);
 assert.deepEqual(sql.prepare("SELECT name,email,phone,entry_cta FROM practice_checkout_leads WHERE id NOT LIKE 'aaaa%' ORDER BY name").all().map(r=>({...r})),[
  {name:"<b>Pat</b> Chen",email:"pat@example.com",phone:"",entry_cta:"admin-import"},
  {name:"Sam Lee",email:"",phone:"+15035550126",entry_cta:"admin-import"},
  {name:"lee@example.com",email:"lee@example.com",phone:"",entry_cta:"admin-import"}]);
 // Imported leads stay on the board after the 30-day window.
 sql.exec("UPDATE practice_checkout_leads SET created_at=datetime('now','-60 days')");
 const board=await (await get("/admin/leads")).text();
 assert.match(board,/Sam Lee/);assert.match(board,/lee@example\.com/);assert.doesNotMatch(board,/Old Lead/);
 assert.match(board,/href="\/admin\/leads\/import"/);
});
test("business and Facebook lists go to their own boards; the page is owner-only",async t=>{
 const {sql,get,post,proof,preview}=fixture(t);
 const send=async(type,rows)=>post({proof:proof((await preview(type,rows)).html),step:"import",type,rows});
 const biz="Company,Contact Name,Phone\nAcme,Pat Chen,503-555-0125\nAcme,Sam Lee,503-555-0125\nBolt,,503-555-0126";
 assert.match(await (await send("b2b",biz)).text(),/3 leads imported/);
 assert.match((await preview("b2b",biz)).html,/<strong>0<\/strong> will import/);
 assert.equal(sql.prepare("SELECT name FROM practice_business_leads WHERE company='Bolt'").get().name,"General business contact");
 assert.match(await (await get("/admin/leads?segment=b2b")).text(),/Import leads/);
 await send("facebook","Fay Book, 503-555-0130");
 assert.match(await (await get("/admin/leads/facebook")).text(),/Fay Book/);
 assert.equal((await preview("nope","a@example.com")).status,400);
 assert.notEqual((await get(path,"")).status,200);
});
test("a very long list imports whole and every lead reaches the board",async t=>{
 const {sql,get,post,proof,preview}=fixture(t),n=6200;
 const rows=Array.from({length:n},(_,i)=>"Lead N"+i+", n"+i+"@example.com").join("\n")+"\nAgain, n0@example.com\nNobody";
 const seen=await preview("b2c",rows);
 assert.match(seen.html,/<strong>6200<\/strong> will import/);assert.match(seen.html,/<strong>1<\/strong> duplicate</);
 assert.match(seen.html,/Showing 300 of 6202 rows/);assert.match(seen.html,/<td>Nobody<\/td>/);
 const send={proof:proof(seen.html),step:"import",type:"b2c",rows};
 assert.match(await (await post(send)).text(),/6200 leads imported/);
 assert.match(await (await post(send)).text(),/0 leads imported/);
 assert.equal(count(sql,"practice_checkout_leads"),n);
 assert.match((await preview("b2c",rows)).html,/<strong>0<\/strong> will import/);
 // The oldest lead is in progress, so it stays on page one however many are imported.
 const old=sql.prepare("SELECT id FROM practice_checkout_leads WHERE email='n7@example.com'").get().id;
 sql.prepare("UPDATE practice_checkout_leads SET created_at=datetime('now','-9 days') WHERE id=?").run(old);
 sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES('b2c',?,'contacted',1)").run(old);
 for(const p of ["/admin/leads","/admin/leads?view=list","/admin/leads?segment=b2c","/admin/leads?segment=b2c&view=kanban"]){
  const found=new Set();let next=p,pages=0;
  while(next){
   const html=await (await get(next)).text();pages++;
   assert.ok(html.length<8e6,next+" is "+html.length);
   if(pages===1)assert.match(html,/Lead N7\b/,p);
   for(const m of html.matchAll(/Lead (N\d+)\b/g))found.add(m[1]);
   next=html.match(/href="([^"]+)">Next<\/a>/)?.[1].replaceAll("&amp;","&");
  }
  assert.equal(pages,7,p);assert.equal(found.size,n,p);
 }
});
