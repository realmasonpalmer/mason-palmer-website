import assert from "node:assert/strict";
import {generateKeyPairSync,createPublicKey,sign} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {loadAdminClientDirectory} from "../src/admin-client-directory.mjs";
import {dialPhone,loadContact,communicationAction} from "../src/admin-communications.mjs";
import {signAdminForm} from "../src/admin-action-forms.mjs";
import {matchFullIntake} from "../src/public-full-intake.mjs";
import {clientPhoneAdmin,clientPhonePath,clientPhoneScript} from "../src/admin-client-phone.mjs";

const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co",endpoint=origin+clientPhonePath;
const issuer="https://fixture.cloudflareaccess.com",aud="owner-fixture";
function setup(){
 const sql=new DatabaseSync(":memory:");
 for(const file of ["0001_practice.sql","0004_single_booking_admin.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql","0027_admin_visit_phone.sql"])
   sql.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 sql.exec(`INSERT INTO clients(id,name,email) VALUES('owner-a','Fixture Person','one@example.invalid'),('owner-b','Other Client','two@example.invalid');
 INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pkg','owner-a','cs_fixture','single',1);
 INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('visit','owner-a','pkg','2027-02-20T19:00:00Z','confirmed');
 INSERT INTO practice_payments VALUES('pi_fixture','visit',25000,'usd','2026-12-01T18:00:00Z');
 INSERT INTO practice_booking_sms_consent(booking_id,phone_e164,disclosure_version,consented_at) VALUES('visit','+15035550102','v1','2026-12-01T18:00:00.000Z');`);
 const db={prepare(q){
   const st=sql.prepare(q);
   const bind=(...v)=>({first:async()=>st.get(...v)??null,all:()=>({results:st.all(...v)}),run:()=>st.columns().length?{results:st.all(...v)}:{meta:st.run(...v)}});
   return {...bind(),bind};
 }};
 return {db,sql};
}
function ownerSession(t){
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const jwk={...createPublicKey(privateKey).export({format:"jwk"}),kid:"fixture"};
 const signing=[{alg:"RS256",kid:"fixture"},{iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:Math.floor(Date.now()/1000)+3600}].map(x=>Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
 const token=signing+"."+sign("RSA-SHA256",Buffer.from(signing),privateKey).toString("base64url");
 t.mock.method(globalThis,"fetch",async url=>{
  assert.equal(url,issuer+"/cdn-cgi/access/certs");
  return Response.json({keys:[jwk]});
 });
 return token;
}
const proofReq=(token,client="owner-a",revision=0)=>new Request(endpoint+"?"+new URLSearchParams({client,revision}),{headers:{"Cf-Access-Jwt-Assertion":token,"Sec-Fetch-Site":"same-origin"}});
const saveReq=(token,proof,phone,host=origin)=>new Request(endpoint,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":token,Origin:host},body:new URLSearchParams({proof,phone,client:"owner-b"})});

test("inline phone editing is private, durable, scoped to the selected client and keeps prior opt-in untouched",async t=>{
 const {db,sql}=setup(),token=ownerSession(t);
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud};
 assert.equal((await worker.fetch(proofReq(""),env)).status,403);
 const directory=await worker.fetch(new Request(origin+"/admin/clients",{headers:{"Cf-Access-Jwt-Assertion":token}}),env);
 assert.equal(directory.status,200);
 const html=await directory.text();
 assert.match(html,/class="client-phone-trigger"[^>]*>\(503\) 555-0102<\/button>/);
 assert.match(html,/class="client-phone-trigger"[^>]*>Add phone<\/button>/);
 assert.match(html,/<form class="client-phone-form"[^>]* hidden><input type="tel"[^>]*><button type="submit" class="client-phone-save">Save<\/button>/);
 assert.match(html,/href="\/admin\/clients\/owner-a"/);
 assert.match(clientPhoneScript,/event.key!=="Escape"/);
 const first=await worker.fetch(proofReq(token),env);assert.equal(first.status,200);
 const {proof}=await first.json();assert.ok(proof);
 assert.equal((await worker.fetch(saveReq("",proof,"5035550177"),env)).status,403);
 assert.equal((await worker.fetch(saveReq(token,proof,"5035550177","https://evil.invalid"),env)).status,403);
 assert.equal((await worker.fetch(saveReq(token,proof,"123"),env)).status,400);
 const saved=await worker.fetch(saveReq(token,proof,"(503) 555-0177"),env);
 assert.equal(saved.status,200,await saved.clone().text());assert.deepEqual(await saved.json(),{phone:"+15035550177",revision:1});
 assert.equal((await worker.fetch(saveReq(token,proof,"5035550199"),env)).status,409);
 assert.equal((await worker.fetch(proofReq(token),env)).status,409);
 assert.equal((await worker.fetch(proofReq(token,"missing"),env)).status,404);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_client_phones").get().n,1);
 assert.equal(sql.prepare("SELECT phone_e164 FROM practice_booking_sms_consent").get().phone_e164,"+15035550102");
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM sqlite_schema WHERE name='practice_contact_sms_consent'").get().n,0);
 const row=(await loadAdminClientDirectory(db,{communication:true})).clients.find(x=>x.id==="owner-a");
 assert.equal(row.phone,"+15035550177");assert.equal(row.phone_revision,1);
 const client=await loadContact(db,"client","owner-a");
 assert.equal(client.phone,"+15035550177");assert.equal((await loadContact(db,"client","owner-b")).phone,null);
 const profile=await worker.fetch(new Request(origin+"/admin/clients/owner-a",{headers:{"Cf-Access-Jwt-Assertion":token}}),env);
 assert.equal(profile.status,200);assert.match(await profile.text(),/\+15035550177/);
 assert.equal(await matchFullIntake(db,{name:"Fixture Person",email:"one@example.invalid",phone:"+15035550177"},loadContact),"owner-a");
 assert.equal(await matchFullIntake(db,{name:"Fixture Person",email:"one@example.invalid",phone:"+15035550102"},loadContact),null);
 const stale=await communicationAction(new Request(origin+"/admin/contact",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   id:"00000000-0000-4000-8000-000000000000",action:"sms",recipient:"+15035550102",confirmed:true,body:"fixture"
 })}),env,client,()=>assert.fail("No outbound"),origin);
 assert.equal(stale.status,409);
 assert.match((await stale.json()).error,/number changed/);
 const fresh=await worker.fetch(proofReq(token,"owner-a",1),env);
 const second=(await fresh.json()).proof;
 assert.deepEqual(await (await worker.fetch(saveReq(token,second,"5035550188"),env)).json(),{phone:"+15035550188",revision:2});
});

test("editing an empty number is supported; an expired or altered proof cannot write",async()=>{
 const {db,sql}=setup(),token="fictional-owner-test";
 const handler=req=>clientPhoneAdmin(req,db,{origin,normalizePhone:dialPhone});
 const old=await signAdminForm(proofReq(token,"owner-b"),{action:"save-client-phone",id:"owner-b",revision:0},Date.now()-700000);
 assert.equal((await handler(saveReq(token,old,"5035550199"))).status,403);
 const proof=(await (await handler(proofReq(token,"owner-b"))).json()).proof;
 assert.equal((await handler(saveReq(token+"changed",proof,"5035550199"))).status,403);
 assert.deepEqual(await (await handler(saveReq(token,proof,"5035550199"))).json(),{phone:"+15035550199",revision:1});
 assert.equal(sql.prepare("SELECT phone FROM practice_client_phones WHERE client_id='owner-b'").get().phone,"+15035550199");
});
