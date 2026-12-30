import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync,sign } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { createFullIntakeTable } from "../src/public-full-intake.mjs";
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
  const db={prepare(query){const p=sql.prepare(query);const run=(...v)=>({run:async()=>({results:p.all(...v)}),all:async()=>({results:p.all(...v)}),first:async()=>p.get(...v)??null});return {...run(),bind:run}},async batch(ops){return Promise.all(ops.map(x=>x.run()))}};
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

test("an exact calendar visit stays isolated; owner can review and safely apply a duration change",async t=>{
 const {default: app,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
 const sql=new DatabaseSync(":memory:");
 t.after(()=>sql.close());
 for(const name of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql"])
   sql.exec(await readFile(new URL("../migrations/"+name,import.meta.url),"utf8"));
 const db={prepare(q){
  const statement=sql.prepare(q);
  const bind=(...vals)=>({
   first:async()=>statement.get(...vals)||null,
   all:async()=>({results:statement.all(...vals)}),
   run:async()=>statement.columns().length?{results:statement.all(...vals)}:{meta:statement.run(...vals)},
  });
  return {...bind(),bind};
 },batch:async work=>Promise.all(work.map(op=>op.run()))};
 const day=new Date(Date.now()+7*86400000);day.setUTCHours(20,0,0,0);
 const st=day.toISOString(), prior=new Date(+day-7*86400000).toISOString();
 const own="1".repeat(32),other="2".repeat(32),paid="3".repeat(32);
 sql.exec("INSERT INTO clients(id,email,name) VALUES('a','ava@example.invalid','Ava'),('b','bryn@example.invalid','Bryn Secret'); INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p','a','cs_testfixture','single',1)");
 const row=sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at,duration_minutes) VALUES(?,'a',?,'confirmed',?,?)");
 row.run(own,st,prior,30);
 row.run(other,new Date(+day+86400000).toISOString(),prior,90);
 sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES(?,'a','p',?,'confirmed')").run(paid,new Date(+day+2*86400000).toISOString());
 sql.prepare("INSERT INTO practice_payments VALUES('pi_fixture',?,25000,'usd',?)").run(paid,prior);
 const jwt=req("/admin").headers.get("Cf-Access-Jwt-Assertion");
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience,PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",PRACTICE_ADMIN_ACTIONS:"enabled",
    GOOGLE_BOOKING_INVITE_ORGANIZER:"hello@masonpalmer.co",GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:"fixture@example.invalid",private_key:privateKey.export({type:"pkcs8",format:"pem"})})};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 let event={id:own,status:"confirmed",etag:'"revision1"',start:{dateTime:st},end:{dateTime:new Date(+day+1800000).toISOString()},
  attendees:[{email:"ava@example.invalid"}],extendedProperties:{private:{manualBooking:own,practiceClientRsvp:"1"}}};
 let busy=[], writes=0, losePatchReply=false, denyRead=false;
 t.mock.method(globalThis,"fetch",async (url,init={})=>{
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"fixture"});
  if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[]});
  if(url.endsWith("/freeBusy"))return Response.json({calendars:Object.fromEntries(JSON.parse(init.body).items.map(({id})=>[id,{busy}]))});
  if(url.endsWith("/events/"+own)){if(denyRead){denyRead=false;return new Response(null,{status:503});}return Response.json(event);}
  if(init.method==="PATCH"&&url.endsWith("/events/"+own+"?sendUpdates=all")){
   assert.equal(init.headers["If-Match"],event.etag);writes++;
   event={...event,...JSON.parse(init.body),etag:'"revision2"'};
   if(losePatchReply){losePatchReply=false;denyRead=true;return new Response(null,{status:503});}
   return Response.json(event);
  }
  throw Error("Unexpected call "+url);
 });
 const exact="/admin/clients/a?appointment="+own;
 const get=(path,panel=false)=>app.fetch(new Request(origin+path,{headers:{"Cf-Access-Jwt-Assertion":jwt,...(panel?{"Sec-Fetch-Dest":"iframe","Sec-Fetch-Site":"same-origin"}:{})}}),env);
 const post=(action,body,panel=true)=>app.fetch(new Request(origin+"/admin/actions/"+action+(panel?"?panel=client":""),{method:"POST",headers:{"Cf-Access-Jwt-Assertion":jwt,"Origin":origin,"Content-Type":"application/x-www-form-urlencoded","Sec-Fetch-Site":"same-origin",...(panel?{"Sec-Fetch-Dest":"iframe"}:{})},body:new URLSearchParams(body)}),env);
 const proof=(html,action)=>html.match(new RegExp('action="/admin/actions/'+action+'(?:[?]panel=client)?"[^>]*><input type="hidden" name="proof" value="([^"]+)"'))?.[1];
 const board=await (await get("/admin?quickDate="+st.slice(0,10)+"&quickView=day")).text();
 assert.ok(board.includes(exact), "real calendar HTML uses the focused visit link");
 const frame=await get(exact+"&panel=client",true);
 assert.equal(frame.status,200);
 assert.match(frame.headers.get("Content-Security-Policy"),/frame-ancestors 'self'/);
 const view=await frame.text();
 assert.match(view,/Complimentary 30-minute massage/);
 assert.match(view,/Reschedule/);assert.match(view,/Cancel appointment/);assert.match(view,/data-visit-do="edit">Edit</);
 const visitOnly=view.slice(0,view.indexOf("<h2>History</h2>"));
 assert.ok(!visitOnly.includes(other)&&!visitOnly.includes(paid)&&!view.includes("Client sections"));
 assert.match(view,/<form id="visit-edit" data-visit-editing hidden action="\/admin\/actions\/appointment-edit[?]panel=client"/);
 assert.doesNotMatch(view,/<form target="_top" action="[^"]*appointment-(?:type|edit)/);
 const standalone=await get(exact);
 assert.match(await standalone.text(),/<aside class="side">/);
 assert.match(standalone.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);
 assert.match(view,/main#admin-content\{margin:0;padding:0/);
 assert.equal((await get(exact.replace("/a?","/b?"))).status,404);
 const paidView=await (await get(exact.replace(own,paid))).text();
 assert.match(paidView,/Total price<\/dt><dd>\$250.00/);assert.match(paidView,/Amount owed<\/dt><dd>Paid</); assert.match(paidView,/Cancel appointment/);
 assert.doesNotMatch(paidView,/<select id="visit-minutes"/);
 const choose=proof(view,"appointment-edit");
 assert.ok(choose);
 const field=name=>view.match(new RegExp('name="'+name+'" value="([^"]*)"'))[1],details={first:field("first"),last:field("last"),phone:field("phone")};
 assert.equal((await post("appointment-edit",{proof:choose,...details,minutes:"75"})).status,400);
 const review=await post("appointment-edit",{proof:choose,...details,minutes:"60"});
 assert.equal(review.status,200);
 assert.match(review.headers.get("Content-Security-Policy"),/frame-ancestors 'self'/);
 const reviewHtml=await review.text();
 assert.doesNotMatch(reviewHtml,/<aside class="side">/);
 assert.match(reviewHtml,/appointment-type-apply[?]panel=client/);
 assert.match(reviewHtml,/panel=client">Go back without changes/);
 const apply=proof(reviewHtml,"appointment-type-apply");
 assert.ok(apply);
 busy=[{start:new Date(+day+2100000).toISOString(),end:new Date(+day+4400000).toISOString()}];
 const conflict=await post("appointment-type-apply",{proof:apply});
 assert.equal(conflict.status,409);
 assert.match(conflict.headers.get("Content-Security-Policy"),/frame-ancestors 'self'/);
 const conflictHtml=await conflict.text();
 assert.match(conflictHtml,/conflicts with another event/);
 assert.match(conflictHtml,/panel=client">Back to appointment/);
 assert.equal(writes,0);
 busy=[];
 losePatchReply=true;
 const unverifiable=await post("appointment-type-apply",{proof:apply});
 assert.equal(unverifiable.status,503);
 assert.equal(sql.prepare("SELECT duration_minutes FROM practice_manual_visits WHERE id=?").get(own).duration_minutes,30);
 const recoveryPage=await (await get(exact+"&panel=client",true)).text();
 assert.match(recoveryPage,/Check type change/);
 assert.doesNotMatch(recoveryPage,/<button[^>]+value="cancel">/);
 const recovery=proof(recoveryPage,"appointment-type-apply");
 assert.ok(recovery);
 for(let i=0;i<2;i++){
  const result=await post("appointment-type-apply",{proof:i===0?recovery:apply});
  assert.equal(result.status,303);
  assert.equal(result.headers.get("Location"),exact+"&panel=client&typeSaved=1");
  const reopened=await get(result.headers.get("Location"),true);
  const drawer=await reopened.text();
  assert.match(drawer,/data-appointment-type-saved>Appointment type saved/);
  assert.match(drawer,/visit-service">60-minute massage</);
  assert.doesNotMatch(drawer,/<aside class="side">/);
 }
 assert.equal(writes,1);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_appointment_type_edits").get().n,0);
 assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),3600000);
 assert.equal(sql.prepare("SELECT appointment_duration_override FROM practice_manual_visits WHERE id=?").get(own).appointment_duration_override,60);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_payments").get().n,1);
 const standaloneSaved=await (await get(exact)).text();
 assert.match(standaloneSaved,/visit-service">60-minute massage</);
 assert.doesNotMatch(standaloneSaved,/main#admin-content\{margin:0;padding:0/);
 assert.equal((await post("appointment-edit",{proof:choose,...details,minutes:"90"})).status,409);
});
test("a full intake form on file shows as View intake on every appointment view, only for that client",async t=>{
  const env={...await setup(t),PRACTICE_INTAKE:"enabled",PRACTICE_INTAKE_SECRET:"a".repeat(64)},own="a".repeat(32),other="b".repeat(32),sql=q=>env.PRACTICE_DB.prepare(q).run();
  await sql("DELETE FROM practice_booking_intake WHERE 1");
  for(const [id,client,p] of [[own,"a","p5"],[other,"b","p6"]]){
    await sql(`INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('${p}','${client}','cs_${p}','single',1)`);
    await sql(`INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('${id}','${client}','${p}',strftime('%Y-%m-%dT%H:%M:%SZ','now','+1 day'),'confirmed')`);
  }
  const page=async path=>(await worker.fetch(req(path),env)).text(),link=/href="\/admin\/clients\/a\?tab=intake"[^>]*>View intake</;
  const views=["/admin/clients/a?appointment="+own,"/admin/clients/a","/admin/clients/a?tab=appointments","/admin/appointments"];
  for(const path of views){const html=await page(path);assert.match(html,/Intake pending/,path);assert.doesNotMatch(html,link,path);}
  await sql(createFullIntakeTable);
  await sql("INSERT INTO practice_full_intakes(id,client_id,version,name,email,phone,appointment_date,answers,signature) VALUES('f1','a',1,'Ava','ava@example.invalid','+15035550100','','[\"Neck\",\"\",\"\",\"\",\"\"]','{\"mode\":\"type\",\"value\":\"Ava\"}')");
  for(const path of views)assert.match(await page(path),link,path);
  for(const path of views.slice(0,3))assert.doesNotMatch(await page(path),/Intake pending/,path);
  assert.match(await page("/admin/clients/a?tab=intake"),/Full intake form/);
  const bryn=await page("/admin/clients/b?appointment="+other);
  assert.match(bryn,/Intake pending/);assert.doesNotMatch(bryn,/View intake/);
});
