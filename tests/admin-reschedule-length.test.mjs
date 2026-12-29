import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,sign,createPublicKey} from "node:crypto";
import {signAdminForm} from "../src/admin-action-forms.mjs";
import {manualVisitMinutes} from "../src/invite-cash.mjs";

const base=Date.parse("2026-12-29T18:00:00Z");
const origin="https://masonpalmer.co",issuer="https://mock-access.cloudflareaccess.com",aud="fixture-length";
const at=time=>new Date("2026-12-30T"+time+"-08:00").toISOString();

async function harness(t){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0023_six_month_package_expiry.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 sql.exec("INSERT INTO clients(id,name,email) VALUES('client','Sample Client','client@example.test')");
 const db={prepare(q){const statement=(...v)=>({first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>{const r=sql.prepare(q).run(...v);return {meta:{changes:Number(r.changes)}}}});return {...statement(),bind:statement}},
  batch(q){sql.exec("BEGIN");try{const out=q.map(x=>x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 t.mock.timers.enable({apis:["Date"],now:base});
 const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
 const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
 const chunk=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claims=chunk({alg:"RS256",kid:"t"})+"."+chunk({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:base/1000+1000});
 const jwt=claims+"."+sign("RSA-SHA256",Buffer.from(claims),privateKey).toString("base64url");
 const env={PRACTICE_DB:db,PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",PRACTICE_ADMIN_ACTIONS:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,
  GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"mock@example.test"}),RESEND_API_KEY:"re_fixture"};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 const events=new Map(),mail=[];
 t.mock.method(globalThis,"fetch",async(u,i={})=>{
  if(u===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...createPublicKey(publicKey).export({format:"jwk"}),kid:"t"}]});
  if(String(u).includes("oauth2.googleapis.com"))return Response.json({access_token:"fake"});
  if(String(u).includes("/events?")&&String(u).includes("nextPageToken%2Citems"))return Response.json({items:[...events.values()]});
  if(String(u).includes("/freeBusy")){
   const c=JSON.parse(i.body).items[0].id;
   return Response.json({calendars:{[c]:{busy:[...events.values()].map(e=>({start:e.start.dateTime,end:e.end.dateTime}))}}});
  }
  if(String(u).endsWith("/events")&&i.method==="POST"){const event={...JSON.parse(i.body),etag:'"calendar-v1"'};events.set(event.id,event);return Response.json(event);}
  if(String(u).includes("/events/")){
   const id=String(u).split("/events/")[1].split("?")[0],event=events.get(id);
   if(i.method==="PATCH"){const next={...event,...JSON.parse(i.body),etag:'"calendar-v2"'};events.set(id,next);return Response.json(next);}
   return event?Response.json(event):new Response(null,{status:404});
  }
  if(u==="https://api.resend.com/emails"){mail.push(JSON.parse(i.body));return Response.json({id:"mock-receipt"});}
  throw new Error("Unexpected provider "+u);
 });
 const signed=data=>signAdminForm(new Request(origin,{headers:{"Cf-Access-Jwt-Assertion":jwt}}),data);
 const post=(path,body)=>worker.fetch(new Request(origin+"/admin/actions/"+path,{method:"POST",headers:{Origin:origin,"Cf-Access-Jwt-Assertion":jwt},body:new URLSearchParams(body)}),env);
 const proof=(html,action)=>html.match(new RegExp('action="/admin/actions/'+action+'"[^>]*><input type="hidden" name="proof" value="([^"]+)"'))[1];
 return {sql,post,signed,events,mail,proof};
}

async function book(h,start,minutes){
 const review=await h.post("quick-review",{clientId:"client",durationMinutes:String(minutes),proof:await h.signed({action:"quick-review",slot:start})});
 assert.equal(review.status,200,await review.clone().text());
 const page=await review.text();
 const confirm=await h.post("quick-confirm",{proof:h.proof(page,"quick-confirm"),package:"none"});
 assert.equal(confirm.status,200,await confirm.clone().text());
 return h.sql.prepare("SELECT * FROM practice_manual_visits WHERE starts_at=? AND state='confirmed'").get(start);
}

test("a length change can reuse the appointment's own time and keeps the selected length",async t=>{
 const h=await harness(t);
 const own=await book(h,at("12:00:00"),30);
 await book(h,at("13:00:00"),30);
 await book(h,at("14:00:00"),30);

 const listed=await h.post("quick-edit",{kind:"move",durationMinutes:"60",proof:await h.signed({action:"quick-edit",visitId:own.id,expectedStart:own.starts_at})});
 assert.equal(listed.status,200);
 const listedHtml=await listed.text();
 const times=[...listedHtml.matchAll(/data-slot-time="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(times.includes(at("11:30:00")),true);
 assert.equal(times.includes(at("11:00:00")),true);
 assert.match(listedHtml,/name="durationMinutes"/);

 const custom=await h.post("quick-change-review",{customDay:"2026-12-30",customTime:"11:30",durationMinutes:"60",proof:h.proof(listedHtml,"quick-change-review")});
 assert.equal(custom.status,200,await custom.clone().text());
 const reviewHtml=await custom.text();
 assert.match(reviewHtml,/60 minutes/);
 assert.match(reviewHtml,/Type changes from complimentary 30-minute massage to 60-minute massage/);
 assert.match(reviewHtml,/\$175\.00 owed/);
 assert.doesNotMatch(reviewHtml,/complimentary 30 minutes/);

 const apply=await h.post("quick-change-apply",{proof:h.proof(reviewHtml,"quick-change-apply")});
 assert.equal(apply.status,200,await apply.clone().text());
 const saved=h.sql.prepare("SELECT * FROM practice_manual_visits WHERE id=?").get(own.id);
 assert.equal(saved.starts_at,at("11:30:00"));
 assert.equal(manualVisitMinutes(saved),60);
 assert.equal(Date.parse(h.events.get(own.id).end.dateTime)-Date.parse(h.events.get(own.id).start.dateTime),3600000);
 assert.equal(h.mail.at(-1).to[0],"client@example.test");
 assert.match(h.mail.at(-1).text,/session/);
 assert.equal(h.sql.prepare("SELECT count(*) n FROM practice_payments").get().n,0);

 const stale=await h.post("quick-edit",{kind:"move",proof:await h.signed({action:"quick-edit",visitId:own.id,expectedStart:saved.starts_at})});
 const staleHtml=await stale.text();
 const ignored=await h.post("quick-change-review",{target:at("15:00:00"),durationMinutes:"90",proof:h.proof(staleHtml,"quick-change-review")});
 assert.equal(ignored.status,409);
 assert.match(await ignored.text(),/different length/);
});

test("another appointment and its buffer still block a length-changing reschedule",async t=>{
 const h=await harness(t);
 const own=await book(h,at("12:00:00"),30);
 await book(h,at("13:00:00"),30);
 const listed=await h.post("quick-edit",{kind:"move",durationMinutes:"90",proof:await h.signed({action:"quick-edit",visitId:own.id,expectedStart:own.starts_at})});
 const listedHtml=await listed.text();
 const blocked=await h.post("quick-change-review",{customDay:"2026-12-30",customTime:"11:30",durationMinutes:"90",proof:h.proof(listedHtml,"quick-change-review")});
 assert.equal(blocked.status,409);
 assert.equal(h.sql.prepare("SELECT starts_at FROM practice_manual_visits WHERE id=?").get(own.id).starts_at,at("12:00:00"));
});
