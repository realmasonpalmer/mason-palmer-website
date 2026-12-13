import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync,sign } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
const src=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,file)=>'from "'+new URL("../src/"+file,import.meta.url).href+'"');
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
const issuer="https://owner.cloudflareaccess.com";
const audience="practice-profile";
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk={...publicKey.export({format:"jwk"}),kid:"t"};
const origin="https://masonpalmer.co";
function req(path,email="hello@masonpalmer.co",method="GET",host=origin){
  const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  const base=pack({alg:"RS256",kid:"t"})+"."+pack({iss:issuer,aud:[audience],email,exp:Date.now()/1000+300});
  const jwt=base+"."+sign("RSA-SHA256",Buffer.from(base),privateKey).toString("base64url");
  return new Request(host+path,{method,headers:email?{"Cf-Access-Jwt-Assertion":jwt}:{}});
}
async function setup(t,extras=true){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_practice.sql","0004_single_booking_admin.sql",...(extras?["0005_admin_refunds.sql","0006_admin_scheduling.sql","0008_admin_action_emails.sql","0010_booking_intake.sql"]:[])])
    sql.exec(await readFile(new URL("../migrations/"+name,import.meta.url),"utf8"));
  const db={prepare(query){const p=sql.prepare(query);return {run:async()=>({results:p.all()}),bind(...v){return {run:async()=>({results:p.all(...v)})}}}},async batch(ops){return Promise.all(ops.map(x=>x.run()))}};
  sql.exec(`INSERT INTO clients(id,email,name) VALUES('a','ava@example.invalid','Ava <script>'),('b','bryn@example.invalid','Bryn Secret');
    INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p1','a','cs_a','single',1),('p2','b','cs_b','single',1),('p3','a','cs_c','single',1),('p4','a','cs_d','single',1);
    INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('b1','a','p1',datetime('now','+2 day'),'confirmed'),('b2','b','p2','2026-12-31T21:00:00Z','confirmed'),('b3','a','p3',datetime('now','-2 day'),'confirmed'),('b4','a','p4',datetime('now','-3 day'),'confirmed');
    INSERT INTO practice_payments VALUES('pi_a','b1',25000,'usd','2026-12-25 01:00:00'),('pi_b','b2',99999,'usd','2026-12-27 01:00:00');
    INSERT INTO email_attempts(id,booking_id,template_id,status) VALUES('b1:clientSent','b1','booking_confirmation','accepted'),('b2:clientSent','b2','booking_confirmation','failed');`);
  if (extras)sql.exec(`INSERT INTO practice_booking_intake(booking_id,schema_version,visit,focus,pressure) VALUES('b1',1,'first','body-awareness','light'),('b2',1,'returning','relaxation','firm'),('b3',1,'skip','discuss','discuss');
    INSERT INTO practice_admin_refunds(id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,stripe_status,updated_ms)
      VALUES('r1','pi_a','secret_charge_1','b1','hello@masonpalmer.co',2000,'usd',1,1798419600000,'succeeded',1798419600000),
      ('r2','pi_b','secret_charge_2','b2','hello@masonpalmer.co',7000,'usd',1,1798419600000,'succeeded',1798419600000);
    INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,target_start,status)
      VALUES('s1','b1','reschedule','2026-12-27T17:00:00Z','2026-12-28T19:00:00Z','completed'),
      ('s2','b2','cancel','2026-12-31T17:00:00Z',NULL,'completed');
    INSERT INTO practice_action_emails(kind,operation_id,recipient,subject,body,delivery_mode,status,created_ms)
      VALUES('reschedule','s1','ava@example.invalid','One','Private message body','live','accepted',1798419600000),
      ('cancel','s2','ava@example.invalid','Wrong linked customer','Private message body','live','failed',1798419600000),
      ('refund','r1','ava@example.invalid','One refund','Private message body','sandbox','failed',1798419600000);`);
  t.mock.method(globalThis,"fetch",async url=>{
    assert.equal(url,issuer+"/cdn-cgi/access/certs");
    return Response.json({keys:[jwk]});
  });
  return {PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience};
}
test("authorized portal links to a profile and limits every section to the selected client",async t=>{
  const env=await setup(t);
  assert.match(await (await worker.fetch(req("/admin/clients"),env)).text(),/href="\/admin\/clients\/a"/);
  const resp=await worker.fetch(req("/admin/clients/a"),env);
  assert.equal(resp.status,200);
  assert.match(resp.headers.get("Cache-Control"),/private, no-store/);
  const html=await resp.text();
  for (const label of ["Ava &lt;script&gt;","Next appointment","Submitted","Paid checkout recorded","/admin/clients/a/intake/b1?from=overview","/admin/clients/a?tab=appointments","Skip to main content"])assert.ok(html.includes(label),label);
  const tabs=await Promise.all(["appointments","billing","activity"].map(async tab=>await (await worker.fetch(req("/admin/clients/a?tab="+tab),env)).text()));
  for(const label of ["/admin/clients/a/intake/b1?from=appointments"])assert.ok(tabs[0].includes(label),label);
  for(const label of ["$250.00","$20.00","Succeeded"])assert.ok(tabs[1].includes(label),label);
  for(const label of ["Reschedule","Reschedule notice","Accepted by Resend (inbox delivery not verified)"])assert.ok(tabs[2].includes(label),label);
  for (const gone of ["Bryn","$999.99","$70.00","secret_charge_1","Private message body","Wrong linked customer","Cancellation notice","Refund notice","<script>","SMS"])assert.ok(![html,...tabs].join("").includes(gone),gone);
  const alternate=await (await worker.fetch(req("/admin/clients/b?tab=activity"),env)).text();
  assert.match(alternate,/Bryn Secret/); assert.doesNotMatch(alternate,/Ava|Body awareness|Reschedule notice/);
});
test("anonymous, wrong account and alternate host fail closed; profile has no write endpoint",async t=>{
  const env=await setup(t);
  for(const request of [req("/admin/clients/a",null),req("/admin/clients/a","wrong@example.invalid"),req("/admin/clients/a","hello@masonpalmer.co","GET","https://preview.example.invalid")]){
    const r=await worker.fetch(request,env);
    assert.equal(r.status,403);assert.doesNotMatch(await r.text(),/Ava/);
  }
  assert.equal((await worker.fetch(req("/admin/clients/a","hello@masonpalmer.co","POST"),env)).status,405);
  assert.equal((await worker.fetch(req("/admin/clients/unknown"),env)).status,404);
});
test("older schema without intake/scheduling/refunds still shows the core profile",async t=>{
  const env=await setup(t,false);
  const response=await worker.fetch(req("/admin/clients/a"),env);assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/Intake storage is not connected yet/);
  assert.match(await (await worker.fetch(req("/admin/clients/a?tab=activity"),env)).text(),/Booking confirmation/);
  assert.equal((await worker.fetch(req("/admin/clients/a/b"),env)).status,404);
});
test("the separate demo is owner-only, read-only and never touches customer storage",async t=>{
  const env=await setup(t);
  const link=await (await worker.fetch(req("/admin/clients"),env)).text();
  assert.doesNotMatch(link,/Open demo client|href="\/admin\/demo-client"/);
  assert.doesNotMatch(link,/<td>Demo client/);
  env.PRACTICE_DB=new Proxy({}, {get(){throw Error("Demo accessed live data");}});
  const r=await worker.fetch(req("/admin/demo-client"),env);
  assert.equal(r.status,200);
  const h=await r.text();
  for(const label of ["Demo record","Demo client","Appointments","Billing","Activity","/admin/demo-client/intake/demo-upcoming?from=overview"]) assert.ok(h.includes(label),label);
  const intake=await worker.fetch(req("/admin/demo-client/intake/demo-upcoming?from=overview"),env);
  assert.match(await intake.text(),/Move more comfortably/);
  assert.doesNotMatch(h,/<form|Ava|Bryn/);
  assert.equal((await worker.fetch(req("/admin/demo-client",null),env)).status,403);
  assert.equal((await worker.fetch(req("/admin/demo-client","wrong@example.invalid"),env)).status,403);
  assert.equal((await worker.fetch(req("/admin/demo-client","hello@masonpalmer.co","POST"),env)).status,405);
});

test("intake deep links open the exact visit and restore the source tab",async t=>{
  const env=await setup(t);
  const get=async path=>await worker.fetch(req(path),env);
  const first=await get("/admin/clients/a/intake/b1?from=today");
  assert.equal(first.status,200);
  const a=await first.text();
  assert.match(a,/href="\/admin\/appointments#today"/);
  assert.match(a,/Have you booked with Mason before\?.*No, this is my first visit.*What would you like to get out of this session\?.*Build body awareness.*What pressure do you usually prefer\?.*Light/s);
  assert.doesNotMatch(a,/Prefer not to say|Relaxation/);
  const b=await (await get("/admin/clients/a/intake/b3?from=appointments")).text();
  assert.match(b,/href="\/admin\/clients\/a\?tab=appointments"/);
  assert.match(b,/Prefer not to say.*Discuss in person.*Decide together during the session/s);
  assert.doesNotMatch(b,/Build body awareness|First visit/);
  const pending=await get("/admin/clients/a/intake/b4?from=overview");
  assert.equal(pending.status,200);
  assert.match(await pending.text(),/No intake submitted for this appointment/);
  for(const path of ["/admin/clients/a/intake/b2","/admin/clients/b/intake/b1","/admin/clients/a/intake/b1/extra","/admin/clients/a/intake/"])assert.equal((await get(path)).status,404);
  assert.equal((await worker.fetch(req("/admin/clients/a/intake/b1",null),env)).status,403);
  assert.equal((await worker.fetch(req("/admin/clients/a/intake/b1","wrong@example.invalid"),env)).status,403);
  assert.equal((await worker.fetch(req("/admin/clients/a/intake/b1","hello@masonpalmer.co","POST"),env)).status,405);
});

test("Calendar omits payment rows while the private Payments page keeps them",async t=>{
  const env=await setup(t);
  const calendar=await worker.fetch(req("/admin"),env);
  assert.equal(calendar.status,200);
  const html=await calendar.text();
  assert.match(html,/Appointment records/);
  assert.match(html,/href="\/admin\/payments"/);
  assert.doesNotMatch(html,/Verified paid checkouts recorded|cs_a/);
  const payments=await worker.fetch(req("/admin/payments"),env);
  assert.equal(payments.status,200);
  const paymentPage=await payments.text();
  assert.match(paymentPage,/<h1>Payments<\/h1>[\s\S]*cs_a/);
  assert.match(paymentPage,/id="client-workspace"/);
  assert.match(payments.headers.get("Content-Security-Policy"),/frame-src 'self'/);
  assert.equal((await worker.fetch(req("/admin/payments",null),env)).status,403);
});
test("profile and intake panels embed only on authenticated same-origin iframes",async t=>{
 const env=await setup(t);
 for(const [path,expected] of [
  ["/admin/clients/a?tab=billing&panel=client","Billing"],
  ["/admin/clients/a/intake/b1?from=appointments&panel=client","Client intake"],
 ]){
  const regular=await worker.fetch(req(path),env);
  assert.match(regular.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);
  const request=req(path);
  request.headers.set("Sec-Fetch-Dest","iframe");
  request.headers.set("Sec-Fetch-Site","same-origin");
  const embedded=await worker.fetch(request,env);
  assert.equal(embedded.status,200);
  assert.match(embedded.headers.get("Content-Security-Policy"),/frame-ancestors 'self'/);
  const html=await embedded.text();
  assert.match(html,new RegExp(expected));
  assert.doesNotMatch(html,/Skip to main content|Bryn Secret|id="client-workspace"/);
  const denied=req(path,null);
  denied.headers.set("Sec-Fetch-Dest","iframe");denied.headers.set("Sec-Fetch-Site","same-origin");
  assert.equal((await worker.fetch(denied,env)).status,403);
 }
});
