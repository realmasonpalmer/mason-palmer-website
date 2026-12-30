import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,sign,createPublicKey} from "node:crypto";
import {saveLegacyClient} from "../src/admin-legacy-credits.mjs";
import {signAdminForm} from "../src/admin-action-forms.mjs";
import {manualVisitMinutes} from "../src/invite-cash.mjs";

const base=Date.parse("2026-12-09T20:00:00Z");
const origin="https://masonpalmer.co",issuer="https://mock-access.cloudflareaccess.com",aud="fixture-sixty";
const at=(day,time)=>new Date(day+"T"+time+"-08:00").toISOString();

function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0023_six_month_package_expiry.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 sql.exec("INSERT INTO clients(id,name,email) VALUES('nocredit','No Credit','nocredit@example.test'),('booked','Already Booked','booked@example.test')");
 const db={prepare(q){const statement=(...v)=>({first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>{const r=sql.prepare(q).run(...v);return {meta:{changes:Number(r.changes)}}}});return {...statement(),bind:statement}},
  batch(q){sql.exec("BEGIN");try{const out=q.map(x=>x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 return {sql,db};
}

async function harness(t){
 const {sql,db}=fixture();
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
  if(String(u).includes("/events?")&&String(u).includes("nextPageToken%2Citems"))return Response.json({items:[]});
  if(String(u).includes("/freeBusy")){const c=JSON.parse(i.body).items[0].id;return Response.json({calendars:{[c]:{busy:[]}}});}
  if(String(u).endsWith("/events")&&i.method==="POST"){const event={...JSON.parse(i.body),etag:'"calendar-v1"'};events.set(event.id,event);return Response.json(event);}
  if(String(u).includes("/events/")){
   const id=String(u).split("/events/")[1].split("?")[0],event=events.get(id);
   if(i.method==="PATCH"){const next={...event,...JSON.parse(i.body),etag:'"calendar-v2"'};events.set(id,next);return Response.json(next);}
   if(i.method==="DELETE"){events.delete(id);return new Response(null,{status:204});}
   return event?Response.json(event):new Response(null,{status:404});
  }
  if(u==="https://api.resend.com/emails"){mail.push(JSON.parse(i.body));return Response.json({id:"mock-receipt"});}
  throw new Error("Unexpected provider "+u);
 });
 const signed=data=>signAdminForm(new Request(origin,{headers:{"Cf-Access-Jwt-Assertion":jwt}}),data);
 const post=(path,body)=>worker.fetch(new Request(origin+"/admin/actions/"+path,{method:"POST",headers:{Origin:origin,"Cf-Access-Jwt-Assertion":jwt},body:new URLSearchParams(body)}),env);
 const proof=(html,action)=>html.match(new RegExp('action="/admin/actions/'+action+'"[^>]*><input type="hidden" name="proof" value="([^"]+)"'))[1];
 return {sql,db,post,signed,events,mail,proof};
}

async function book(h,{clientId,name,email,minutes,start,pkg="none"}){
 const review=await h.post("quick-review",{...(clientId?{clientId}:{name,email}),durationMinutes:String(minutes),proof:await h.signed({action:"quick-review",slot:start})});
 assert.equal(review.status,200,await review.clone().text());
 const page=await review.text();
 const confirm=await h.post("quick-confirm",{proof:h.proof(page,"quick-confirm"),package:pkg});
 assert.equal(confirm.status,200,await confirm.clone().text());
 const id=clientId||h.sql.prepare("SELECT id FROM clients WHERE email=?").get(email).id;
 const visit=h.sql.prepare("SELECT * FROM practice_manual_visits WHERE client_id=? AND starts_at=? AND state='confirmed'").get(id,start);
 return {page,visit,event:h.events.get(visit.id)};
}

async function reschedule(h,visit,target,minutes){
 const open=await h.post("quick-edit",{kind:"move",durationMinutes:String(minutes??manualVisitMinutes(visit)),proof:await h.signed({action:"quick-edit",visitId:visit.id,expectedStart:visit.starts_at})});
 assert.equal(open.status,200,await open.clone().text());
 const openHtml=await open.text();
 assert.match(openHtml,/name="durationMinutes"/);
 assert.match(openHtml,/60-minute massage/);
 const review=await h.post("quick-change-review",{target,durationMinutes:String(minutes??manualVisitMinutes(visit)),proof:h.proof(openHtml,"quick-change-review")});
 assert.equal(review.status,200,await review.clone().text());
 const reviewHtml=await review.text();
 const apply=await h.post("quick-change-apply",{proof:h.proof(reviewHtml,"quick-change-apply")});
 assert.equal(apply.status,200,await apply.clone().text());
 return {openHtml,reviewHtml,applyHtml:await apply.text(),visit:h.sql.prepare("SELECT * FROM practice_manual_visits WHERE id=?").get(visit.id),event:h.events.get(visit.id)};
}

test("booking drawer offers 60 minutes for imported-credit, no-credit, and already-booked clients",async t=>{
 const h=await harness(t);
 const imported="73ce1d54-f73e-4895-9dbd-20cbea2f0763";
 await saveLegacyClient(h.db,{id:imported,first:"Imported",last:"Credit",email:"imported@example.test",phone:"+15035550222",minutes:60,credits:2});
 const picker=await h.post("quick-client",{slot:at("2026-12-14","10:00:00"),proof:await h.signed({action:"quick-client"})});
 const pickerHtml=await picker.text();
 assert.match(pickerHtml,/<option value="90">90-minute massage<\/option>/);
 assert.match(pickerHtml,/<option value="60">60-minute massage<\/option>/);
 assert.match(pickerHtml,/<option value="30">Complimentary 30-minute massage<\/option>/);
 assert.doesNotMatch(pickerHtml,/60-minute imported credit/);

 const importedReview=await h.post("quick-review",{clientId:imported,durationMinutes:"60",proof:await h.signed({action:"quick-review",slot:at("2026-12-14","10:00:00")})});
 const importedHtml=await importedReview.text();
 assert.equal(importedReview.status,200);
 assert.match(importedHtml,/Use an imported 60-minute credit/);
 assert.match(importedHtml,/value="none"[^>]*checked/);
 const importedBook=await book(h,{clientId:imported,minutes:60,start:at("2026-12-14","10:00:00")});
 assert.equal(manualVisitMinutes(importedBook.visit),60);
 assert.equal(importedBook.visit.package_id,null);
 assert.equal(h.sql.prepare("SELECT remaining FROM practice_quick_book_packages WHERE client_id=?").get(imported).remaining,2);
 assert.equal(Date.parse(importedBook.event.end.dateTime)-Date.parse(importedBook.event.start.dateTime),3600000);

 const none=await book(h,{clientId:"nocredit",minutes:60,start:at("2026-12-14","12:00:00")});
 assert.equal(manualVisitMinutes(none.visit),60);
 assert.equal(none.visit.package_id,null);

 const first=await book(h,{clientId:"booked",minutes:90,start:at("2026-12-14","14:00:00")});
 const second=await book(h,{clientId:"booked",minutes:60,start:at("2026-12-15","10:00:00")});
 assert.equal(manualVisitMinutes(first.visit),90);
 assert.equal(manualVisitMinutes(second.visit),60);

 const created=await book(h,{name:"New Sixty",email:"new-sixty@example.test",minutes:60,start:at("2026-12-15","12:00:00")});
 assert.equal(manualVisitMinutes(created.visit),60);
 assert.equal(h.mail.length,5);
});

test("imported credit is used only when staff picks it",async t=>{
 const h=await harness(t);
 const imported="73ce1d54-f73e-4895-9dbd-20cbea2f0763",pkg="legacy-60:"+imported;
 await saveLegacyClient(h.db,{id:imported,first:"Imported",last:"Credit",email:"imported@example.test",phone:"+15035550222",minutes:60,credits:2});
 const unpaid=await book(h,{clientId:imported,minutes:60,start:at("2026-12-14","10:00:00"),pkg:"none"});
 assert.equal(unpaid.visit.package_id,null);
 assert.equal(h.sql.prepare("SELECT remaining FROM practice_quick_book_packages WHERE id=?").get(pkg).remaining,2);
 const paid=await book(h,{clientId:imported,minutes:60,start:at("2026-12-14","12:00:00"),pkg});
 assert.equal(paid.visit.package_id,pkg);
 assert.equal(h.sql.prepare("SELECT remaining FROM practice_quick_book_packages WHERE id=?").get(pkg).remaining,1);
});

test("reschedule keeps or changes type for imported-credit, no-credit, and already-booked clients",async t=>{
 const h=await harness(t);
 const imported="73ce1d54-f73e-4895-9dbd-20cbea2f0763";
 await saveLegacyClient(h.db,{id:imported,first:"Imported",last:"Credit",email:"imported@example.test",phone:"+15035550222",minutes:60,credits:2});
 await book(h,{clientId:"booked",minutes:90,start:at("2026-12-14","10:00:00")});
 const cases=[
  {clientId:imported,start:at("2026-12-15","10:00:00"),keep:at("2026-12-15","12:00:00"),changeStart:at("2026-12-16","10:00:00"),changeTarget:at("2026-12-16","13:00:00")},
  {clientId:"nocredit",start:at("2026-12-15","14:00:00"),keep:at("2026-12-15","16:00:00"),changeStart:at("2026-12-16","15:00:00"),changeTarget:at("2026-12-21","10:00:00")},
  {clientId:"booked",start:at("2026-12-21","12:00:00"),keep:at("2026-12-21","14:00:00"),changeStart:at("2026-12-22","10:00:00"),changeTarget:at("2026-12-22","13:00:00")},
 ];
 for(const c of cases){
  const sixty=await book(h,{clientId:c.clientId,minutes:60,start:c.start});
  const kept=await reschedule(h,sixty.visit,c.keep,60);
  assert.equal(kept.visit.starts_at,c.keep);
  assert.equal(manualVisitMinutes(kept.visit),60);
  assert.equal(Date.parse(kept.event.end.dateTime)-Date.parse(kept.event.start.dateTime),3600000);
  const ninety=await book(h,{clientId:c.clientId,minutes:90,start:c.changeStart});
  const changed=await reschedule(h,ninety.visit,c.changeTarget,60);
  assert.match(changed.reviewHtml,/Type changes from 90-minute massage to 60-minute massage/);
  assert.match(changed.reviewHtml,/\$175(?:\.00)? owed/);
  assert.equal(changed.visit.starts_at,c.changeTarget);
  assert.equal(manualVisitMinutes(changed.visit),60);
  assert.equal(changed.visit.appointment_duration_override,60);
  assert.equal(Date.parse(changed.event.end.dateTime)-Date.parse(changed.event.start.dateTime),3600000);
  assert.equal(h.sql.prepare("SELECT count(*) n FROM practice_payments").get().n,0);
 }
 assert.equal(h.sql.prepare("SELECT remaining FROM practice_quick_book_packages WHERE client_id=?").get(imported).remaining,2);
});

test("lengthening a reschedule rechecks overlap and leaves a recorded payment unchanged",async t=>{
 const h=await harness(t);
 const first=await book(h,{clientId:"nocredit",minutes:30,start:at("2026-12-14","10:00:00")});
 await book(h,{clientId:"booked",minutes:30,start:at("2026-12-14","11:00:00")});
 const open=await h.post("quick-edit",{kind:"move",durationMinutes:"90",proof:await h.signed({action:"quick-edit",visitId:first.visit.id,expectedStart:first.visit.starts_at})});
 const openHtml=await open.text();
 const blocked=await h.post("quick-change-review",{target:at("2026-12-14","10:30:00"),durationMinutes:"90",proof:h.proof(openHtml,"quick-change-review")});
 assert.equal(blocked.status,409);
 h.sql.exec("CREATE TABLE IF NOT EXISTS practice_appointment_checkouts(visit_id TEXT PRIMARY KEY,client_id TEXT,operation TEXT,starts_at TEXT,email TEXT,amount_cents INTEGER,created_ms INTEGER,session_id TEXT,stripe_intent_id TEXT,status TEXT,upgrade_minutes INTEGER,checkout_customer TEXT,paid_at TEXT,refunded_cents INTEGER DEFAULT 0)");
 h.sql.prepare("INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,status,paid_at) VALUES(?,?,?,?,?,?,?,'paid',?)")
  .run(first.visit.id,"nocredit","paid-op",first.visit.starts_at,"nocredit@example.test",7500,base,new Date(base).toISOString());
 const moved=await reschedule(h,first.visit,at("2026-12-14","13:00:00"),60);
 assert.match(moved.reviewHtml,/Nothing more is owed|still owed|recorded|owed/);
 assert.equal(h.sql.prepare("SELECT amount_cents FROM practice_appointment_checkouts WHERE visit_id=?").get(first.visit.id).amount_cents,7500);
 assert.equal(h.sql.prepare("SELECT status FROM practice_appointment_checkouts WHERE visit_id=?").get(first.visit.id).status,"paid");
 assert.equal(manualVisitMinutes(moved.visit),60);
});
