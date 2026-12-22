import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {campaignMessage,greetingName,pacificTime,runCampaigns} from "../src/admin-campaigns.mjs";

const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,n)=>'from "'+new URL("../src/"+n,import.meta.url).href+'"');
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co",path=origin+"/admin/campaigns",gift="holiday-gift-2026-announcement",last="holiday-gift-2026-last-call";
const pair=generateKeyPairSync("rsa",{modulusLength:2048}),aud="campaign-aud",issuer="https://test-campaigns.cloudflareaccess.com";
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const signed=enc({alg:"RS256",kid:"campaign"})+"."+enc({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:Date.parse("2027-06-01")/1000});
const token=signed+"."+sign("RSA-SHA256",Buffer.from(signed),pair.privateKey).toString("base64url");
const today=Date.parse("2026-12-22T20:00:00Z");

function setup(t,{respond=()=>null,now=today}={}){
 t.mock.timers.enable({apis:["Date"],now});
 const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
 sql.exec(`CREATE TABLE clients(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT);
  CREATE TABLE practice_checkout_leads(id TEXT,email TEXT,name TEXT);
  INSERT INTO clients VALUES('c1','Ana@site.test','ANA SAMPLE'),('c2','bo@site.test','Bo Sample'),('c3','cy@site.test',NULL),('c4','nope@example.invalid','Test Entry');
  INSERT INTO practice_checkout_leads VALUES('l1','lead@site.test','A Lead')`);
 const db={prepare(q){const call=(...a)=>({async all(){return {results:sql.prepare(q).all(...a)};},async first(){return sql.prepare(q).get(...a)??null;},
   async run(){const s=sql.prepare(q);return s.columns().length?{results:s.all(...a),meta:{changes:0}}:{meta:s.run(...a)};}});return {...call(),bind:call};},
  async batch(list){sql.exec("BEGIN");try{const out=[];for(const s of list)out.push(await s.run());sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const mail=[];
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(String(url)===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...pair.publicKey.export({format:"jwk"}),kid:"campaign"}]});
  assert.equal(String(url),"https://api.resend.com/emails");
  const m={...JSON.parse(init.body),key:init.headers["Idempotency-Key"]};
  const special=respond(m,mail);if(special)return special;
  mail.push(m);return Response.json({id:crypto.randomUUID()});
 });
 const env={ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,PRACTICE_DB:db,RESEND_API_KEY:"re_"+"a".repeat(32)};
 const jobs=[],ctx={waitUntil:p=>jobs.push(p)};
 const call=(url,init={},own=true)=>worker.fetch(new Request(url,{redirect:"manual",...init,headers:{...(own?{"Cf-Access-Jwt-Assertion":token}:{}),...init.headers}}),env,ctx);
 const page=async q=>{const r=await call(path+q);return {status:r.status,html:await r.text()};};
 const proofOn=html=>/name="proof" value="([^"]+)"/.exec(html)[1];
 const post=async(fields,from=origin)=>{const r=await call(path,{method:"POST",headers:{Origin:from,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields).toString()});await Promise.all(jobs.splice(0));return r;};
 const act=async(id,action,extra=[])=>{const {html}=await page("?id="+id);return post([["proof",proofOn(html)],["action",action],["shown",/name="shown" value="([^"]*)"/.exec(html)?.[1]||""],...extra]);};
 const everyone=[["to","c1"],["to","c2"],["to","c3"]];
 const tick=async()=>{await worker.scheduled({scheduledTime:Date.now()},env,ctx);await Promise.allSettled(jobs.splice(0));};
 return {sql,mail,env,call,page,post,act,proofOn,everyone,tick,states:id=>Object.fromEntries(sql.prepare("SELECT email,state FROM practice_campaign_recipients WHERE campaign_id=?").all(id).map(r=>[r.email,r.state]))};
}

test("the tab is owner-only and viewing it sends nothing",async t=>{
 const s=setup(t);
 assert.equal((await s.call(path,{},false)).status,403);
 const list=await s.page("");
 assert.equal(list.status,200);assert.match(list.html,/href="\/admin\/campaigns" aria-current="page"/);
 assert.match(list.html,/Holiday gift cards: announcement/);
 const {html}=await s.page("?id="+gift);
 assert.match(html,/ana@site\.test/);assert.doesNotMatch(html,/lead@site|nope@example/);
 assert.equal((await s.post([["action","send"],["proof",s.proofOn(html)],...s.everyone],"https://evil.test")).status,403);
 assert.equal((await s.post([["action","send"],["proof","x.y"],...s.everyone])).status,403);
 assert.equal(s.mail.length,0);
});
test("sends once to every client and never to leads",async t=>{
 const s=setup(t),{html}=await s.page("?id="+gift);
 const fields=[["proof",s.proofOn(html)],["action","send"],["shown","c1,c2,c3"],...s.everyone];
 await Promise.all([s.post(fields),s.post(fields)]);
 await s.post(fields);await s.tick();
 assert.deepEqual(s.mail.map(m=>m.to[0]).sort(),["ana@site.test","bo@site.test","cy@site.test"]);
 assert.equal(new Set(s.mail.map(m=>m.key)).size,3);
 for(const m of s.mail){
  const link=/^<(https:\/\/masonpalmer\.co\/unsubscribe\?t=[a-f0-9]{32})>$/.exec(m.headers["List-Unsubscribe"])[1];
  assert.equal(m.headers["List-Unsubscribe-Post"],"List-Unsubscribe=One-Click");
  assert.ok(m.html.includes(link)&&m.text.includes(link));
  assert.doesNotMatch(m.html+m.text,/{{|}}/);assert.equal(m.reply_to,"hello@masonpalmer.co");assert.equal(m.cc,undefined);
 }
 assert.match(s.mail.find(m=>m.to[0].startsWith("ana")).text,/^Hi Ana,/);
 assert.match(s.mail.find(m=>m.to[0].startsWith("cy")).text,/^Hi there,/);
 assert.match((await s.page("?id="+gift)).html,/Sent to 3/);
});
test("unticked clients are left out",async t=>{
 const s=setup(t);await s.act(gift,"send",[["to","c2"]]);
 assert.deepEqual(s.mail.map(m=>m.to[0]),["bo@site.test"]);
});
test("a test email goes only to the owner",async t=>{
 const s=setup(t);await s.act(gift,"test");
 assert.deepEqual(s.mail.map(m=>[m.to[0],m.subject]),[["hello@masonpalmer.co","[Test] $100 off massage gift cards, ends Dec 24"]]);
 assert.match((await s.page("?id="+gift)).html,/Who gets it/);
});
test("the last call only goes out on December 24, on schedule",async t=>{
 const s=setup(t);
 assert.match((await s.act(last,"send",s.everyone)).headers.get("Location"),/note=early/);
 assert.match((await s.act(last,"schedule",[["at","2026-12-23T09:00"],...s.everyone])).headers.get("Location"),/note=early/);
 assert.match((await s.act(last,"schedule",[["at","2026-12-25T00:00"],...s.everyone])).headers.get("Location"),/note=time/);
 assert.equal((await s.act(last,"schedule",[["at","2026-12-24T09:00"],["to","c1"],["to","c2"]])).status,303);
 assert.match((await s.page("?id="+last)).html,/Scheduled for Thu, Dec 24, 9:00 AM Pacific/);
 await s.tick();assert.equal(s.mail.length,0);
 s.sql.exec("INSERT INTO practice_email_optouts VALUES('bo@site.test',1);INSERT INTO clients VALUES('c5','new@site.test','New Client')");
 t.mock.timers.setTime(Date.parse("2026-12-24T17:00:00Z"));await s.tick();await s.tick();
 assert.deepEqual(s.mail.map(m=>m.to[0]).sort(),["ana@site.test","new@site.test"]);
});
test("a schedule can be canceled, and a missed one never sends after the offer",async t=>{
 const s=setup(t),at=[["at","2026-12-24T09:00"],...s.everyone];
 await s.act(last,"schedule",at);await s.act(last,"cancel");
 t.mock.timers.setTime(Date.parse("2026-12-24T16:00:00Z"));await s.act(last,"schedule",at);
 t.mock.timers.setTime(Date.parse("2026-12-25T08:00:00Z"));await s.tick();
 assert.equal(s.mail.length,0);assert.match((await s.page("?id="+last)).html,/wasn’t sent/);
});
test("a daily limit pauses, a timeout retries with the same key, a bad address stops",async t=>{
 const keys=[];let mode="limit";
 const s=setup(t,{respond:m=>{keys.push(m.to[0]+" "+m.key);
  if(m.to[0].startsWith("bo")&&mode==="limit")return Response.json({},{status:429});
  if(m.to[0].startsWith("bo")&&mode==="down")return Response.json({},{status:500});
  if(m.to[0].startsWith("cy"))return Response.json({},{status:422});}});
 await s.act(gift,"send",s.everyone);
 assert.deepEqual(s.states(gift),{"ana@site.test":"sent","bo@site.test":"pending","cy@site.test":"pending"});
 mode="down";await s.tick();mode="ok";await s.tick();await s.tick();
 assert.deepEqual(s.states(gift),{"ana@site.test":"sent","bo@site.test":"sent","cy@site.test":"failed"});
 assert.equal(new Set(keys.filter(k=>k.startsWith("bo"))).size,1);
 assert.equal(s.mail.length,2);assert.match((await s.page("?id="+gift)).html,/1 didn’t send/);
});
test("unsubscribing needs a press, then blocks later campaigns",async t=>{
 const s=setup(t);await s.act(gift,"send",s.everyone);
 const link=s.mail.find(m=>m.to[0].startsWith("bo")).headers["List-Unsubscribe"].slice(1,-1);
 const optouts=()=>s.sql.prepare("SELECT COUNT(*) n FROM practice_email_optouts").get().n;
 const seen=await s.call(link,{},false);assert.equal(seen.status,200);assert.doesNotMatch(await seen.text(),/bo@site/);assert.equal(optouts(),0);
 for(let i=0;i<2;i++)assert.equal((await s.call(link,{method:"POST",body:"List-Unsubscribe=One-Click",headers:{"Content-Type":"application/x-www-form-urlencoded"}},false)).status,200);
 assert.equal(optouts(),1);
 assert.equal((await s.call(origin+"/unsubscribe?t="+"0".repeat(32),{method:"POST"},false)).status,404);
 assert.doesNotMatch((await s.page("?id="+last)).html,/value="c2"/);
});
test("new campaigns are saved, escaped and sent",async t=>{
 const s=setup(t),{html}=await s.page("?new=1");
 const base={action:"save",proof:s.proofOn(html),name:"January",subject:"Hello",message:"Hi {{first_name}},\n\n<b>News</b>",button_label:"Book",button_url:"https://masonpalmer.co/book/"};
 assert.equal((await s.post({...base,button_url:"javascript:alert(1)"})).status,400);
 assert.equal((await s.post({...base,message:"{{secret}}"})).status,400);
 const id=new URL((await s.post(base)).headers.get("Location"),origin).searchParams.get("id");
 await s.act(id,"send",[["to","c1"]]);
 assert.match(s.mail[0].html,/Hi Ana,/);assert.match(s.mail[0].html,/&lt;b&gt;News/);assert.match(s.mail[0].html,/1311 SE Miller St/);
 assert.equal((await s.page("?edit="+id)).status,404);
});
test("times are Pacific, names are safe and nothing runs before setup",async()=>{
 assert.equal(pacificTime("2026-12-24T09:00"),Date.parse("2026-12-24T17:00:00Z"));
 assert.equal(pacificTime("2027-07-01T09:00"),Date.parse("2027-07-01T16:00:00Z"));
 assert.equal(pacificTime("2027-03-14T02:30"),null);
 assert.equal(greetingName("<img>"),"there");assert.equal(greetingName("jo smith"),"Jo");
 assert.doesNotMatch(campaignMessage({id:gift,subject:"x"},{name:"$& Bo",url:"https://x.test/$&"}).text,/{{/);
 await runCampaigns({},{sendMail:()=>assert.fail(),origin});
});
