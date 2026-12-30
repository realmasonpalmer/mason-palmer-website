import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,createPublicKey,createHmac,sign} from "node:crypto";
import {readFileSync} from "node:fs";
import worker,{BookingLock} from "../worker.js";
const issuer="https://checkout-fixture.cloudflareaccess.com",origin="https://masonpalmer.co";
const now=Date.parse("2026-12-13T22:00:00Z"),start="2026-12-15T19:00:00.000Z";
const openUrl="https://checkout.stripe.com/c/pay/cs_live_manualFixture",secret="whsec_fixture";
function setup(t){
 t.mock.timers.enable({apis:["Date"],now});
 const sqlite=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0025_gift_card_ledger.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql","0028_manual_visit_intake.sql"]){
  sqlite.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));
 }
 sqlite.exec("INSERT INTO clients(id,name,email) VALUES('buyer','Fixture','fixture@example.invalid'),('other','Other','other@example.invalid')");
 const v=sqlite.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,created_at,state,duration_minutes) VALUES(?,'buyer',?,?,?,?)");
 v.run("6323175c7c4b4987996d9f0dc91845ee",start,new Date(now).toISOString(),"confirmed",90);
 v.run("65c1489b41184f07830d8366498014f2","2026-12-15T21:00:00.000Z",new Date(now).toISOString(),"confirmed",30);
 v.run("pending","2026-12-16T19:00:00.000Z",new Date(now).toISOString(),"pending",90);
 const pending=[];
 const db={prepare(q){const bind=(...a)=>({first:async()=>sqlite.prepare(q).get(...a)??null,all:async()=>({results:sqlite.prepare(q).all(...a)}),run:async()=>sqlite.prepare(q).columns().length?{results:sqlite.prepare(q).all(...a)}:{meta:sqlite.prepare(q).run(...a)}});return {...bind(),bind};},
 batch:async ops=>Promise.all(ops.map(o=>o.run()))};
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const jwk={...createPublicKey(privateKey).export({format:"jwk"}),kid:"fixture"};
 const data=[{alg:"RS256",kid:"fixture"},{iss:issuer,aud:["fixture"],email:"hello@masonpalmer.co",exp:now/1000+600}].map(x=>Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
 const bearer=data+"."+sign("RSA-SHA256",Buffer.from(data),privateKey).toString("base64url");
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:"fixture",PRACTICE_ADMIN_ACTIONS:"enabled",
 PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",STRIPE_BOOKING_MODE:"live",
 STRIPE_SECRET_KEY:"sk_live_fixture",STRIPE_WEBHOOK_SECRET:secret};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 let stripeSession;
 let priorCustomer=false;
 t.mock.method(globalThis,"fetch",async(url,opts={})=>{
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
  if(url==="https://api.stripe.com/v1/checkout/sessions"&&opts.method==="POST"){
   pending.push(opts);
   const params=opts.body;
   stripeSession={id:"cs_live_manualFixture",status:"open",payment_status:"unpaid",livemode:true,url:openUrl,mode:"payment",currency:"usd",
    amount_total:Number(params.get("line_items[0][price_data][unit_amount]")),metadata:{
      flow:params.get("metadata[flow]"),visit:params.get("metadata[visit]"),operation:params.get("metadata[operation]")}};
   return Response.json(stripeSession);
  }
  if(priorCustomer&&url==="https://api.stripe.com/v1/checkout/sessions/cs_live_prior")return Response.json({id:"cs_live_prior",livemode:true,status:"complete",payment_status:"paid",customer:"cus_fixture",customer_details:{email:"fixture@example.invalid"}});
  if(priorCustomer&&url==="https://api.stripe.com/v1/customers/cus_fixture")return Response.json({id:"cus_fixture",livemode:true,email:"fixture@example.invalid"});
  if(url==="https://api.stripe.com/v1/checkout/sessions/cs_live_manualFixture")return Response.json(stripeSession);
  assert.fail("Unexpected external call "+url);
 });
 const request=(path,options={})=>new Request(origin+path,{...options,headers:{"Cf-Access-Jwt-Assertion":bearer,...options.headers}});
 const profile=()=>worker.fetch(request("/admin/clients/buyer?tab=appointments&panel=client",{headers:{"Sec-Fetch-Dest":"iframe","Sec-Fetch-Site":"same-origin"}}),env);
 const proof=async p=>{
  const text=await (await profile()).text(),row=text.split('id="client-appointment-'+p+'"')[1]?.split("</tr>")[0];
  return row?.match(/data-appointment-checkout[\s\S]*?name="proof" value="([^"]+)"/)?.[1];
 };
 const submit=(proof,{amount="250",site=origin,offer=""}={})=>worker.fetch(request("/admin/actions/appointment-checkout",{method:"POST",
  headers:{Origin:site},body:new URLSearchParams({proof,amount,offer,visitId:"65c1489b41184f07830d8366498014f2",email:"ignored@example.invalid"})}),env);
 const webhook=(extra={})=>{
  const s={...stripeSession,status:"complete",payment_status:"paid",payment_intent:"pi_manualFixture",...extra};
  const payload=JSON.stringify({type:"checkout.session.completed",livemode:true,data:{object:s}}), ts=String(now/1000);
  const sig=createHmac("sha256",secret).update(ts+"."+payload).digest("hex");
  return worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body:payload,headers:{"Stripe-Signature":"t="+ts+",v1="+sig}}),env);
 };
 return {sqlite,env,pending,request,profile,proof,submit,webhook,priorCustomer:()=>{priorCustomer=true;}};
}

test("checkout stays tied to one unpaid visit and records one verified payment without making a new appointment",async t=>{
 const f=setup(t);
 const before=f.sqlite.prepare("SELECT * FROM practice_manual_visits ORDER BY id").all();
 assert.ok(await f.proof("6323175c7c4b4987996d9f0dc91845ee"));assert.ok(await f.proof("65c1489b41184f07830d8366498014f2"));assert.equal(await f.proof("pending"),undefined);
 const saved=await f.proof("6323175c7c4b4987996d9f0dc91845ee");
 assert.equal((await f.submit(saved,{site:"https://outside.invalid"})).status,403);
 assert.equal((await f.submit(saved,{amount:"0"})).status,400);
 const first=await f.submit(saved);assert.equal(first.status,200);assert.match(await first.text(),/Continue in Stripe/);
 const retry=await f.submit(saved);assert.equal(retry.status,200);
 assert.equal(f.pending.length,1);assert.equal(f.pending[0].body.get("metadata[visit]"),"6323175c7c4b4987996d9f0dc91845ee");
 assert.equal(f.pending[0].body.get("customer_email"),"fixture@example.invalid");
 assert.equal(f.pending[0].body.get("line_items[0][price_data][unit_amount]"),"25000");
 assert.equal((await f.webhook({amount_total:1})).status,503);
 assert.equal((await f.webhook()).status,200);
 assert.equal((await f.webhook()).status,200);
 assert.equal(f.sqlite.prepare("SELECT amount_cents FROM practice_appointment_checkouts WHERE status='paid'").get().amount_cents,25000);
 assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM practice_bookings").get().n,0);
 assert.deepEqual(f.sqlite.prepare("SELECT * FROM practice_manual_visits ORDER BY id").all(),before);
 assert.equal(await f.proof("6323175c7c4b4987996d9f0dc91845ee"),undefined);
 assert.match(await (await f.profile()).text(),/Paid \$250.00/);
 const after=await f.submit(saved);assert.equal(after.status,409);assert.equal(f.pending.length,1);
 const success=await worker.fetch(f.request("/admin/appointment-payment?session_id=cs_live_manualFixture"),f.env);
 assert.match(await success.text(),/Payment recorded/);
 const notOwner=await worker.fetch(new Request(origin+"/admin/appointment-payment?session_id=cs_live_manualFixture"),f.env);
 assert.equal(notOwner.status,403);
});

test("a changed appointment makes an old checkout proof unusable",async t=>{
 const f=setup(t),proof=await f.proof("6323175c7c4b4987996d9f0dc91845ee");
 f.sqlite.exec("UPDATE practice_manual_visits SET starts_at='2026-12-15T20:00:00.000Z' WHERE id='6323175c7c4b4987996d9f0dc91845ee'");
 assert.equal((await f.submit(proof)).status,409);assert.equal(f.pending.length,0);
});

for(const [upgrade,price,offer] of [["60",7500,"promo-60"],["90",15000,"promo-90"],["60",17500,"regular-60"],["90",25000,"regular-90"]])test("selected free visit checkout charges only the fixed "+upgrade+" minute promo price and does not move the calendar",async t=>{
 const f=setup(t);
 const before=f.sqlite.prepare("SELECT * FROM practice_manual_visits ORDER BY id").all();
 const page=await worker.fetch(f.request("/admin/clients/buyer?appointment=65c1489b41184f07830d8366498014f2&panel=client",{headers:{"Sec-Fetch-Dest":"iframe","Sec-Fetch-Site":"same-origin"}}),f.env);
 const html=await page.text();
 assert.equal(page.status,200);assert.match(html,/Upgrade &amp; Pay/);assert.match(html,/does not change the free appointment or book a new time/);
 const proof=html.match(/<form data-appointment-checkout[\s\S]*?name="proof" value="([^"]+)"/)?.[1];
 assert.ok(proof);
 assert.equal((await f.submit(proof,{offer:"",amount:"0.50"})).status,400);
 assert.equal((await f.submit(proof,{offer,amount:"0.50"})).status,200);
 const params=f.pending[0].body;
 assert.equal(params.get("line_items[0][price_data][unit_amount]"),String(price));
 assert.equal(params.get("metadata[visit]"),"65c1489b41184f07830d8366498014f2");
 assert.equal(params.get("customer_creation"),"always");
 assert.equal(params.get("saved_payment_method_options[payment_method_save]"),"enabled");
 assert.equal((await f.submit(proof,{offer:upgrade==="60"?"promo-90":"promo-60"})).status,409);
 assert.equal((await f.submit(proof,{offer})).status,200);
 assert.equal((await f.webhook()).status,200);
 assert.equal((await f.webhook()).status,200);
 assert.equal(f.pending.length,1);
 assert.deepEqual({...f.sqlite.prepare("SELECT amount_cents,upgrade_minutes,status FROM practice_appointment_checkouts").get()},{amount_cents:price,upgrade_minutes:Number(upgrade),status:"paid"});
 assert.deepEqual(f.sqlite.prepare("SELECT * FROM practice_manual_visits ORDER BY id").all(),before);
 assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM practice_bookings").get().n,0);
 const after=await worker.fetch(f.request("/admin/clients/buyer?appointment=65c1489b41184f07830d8366498014f2"),f.env);
 assert.match(await after.text(),new RegExp(upgrade+"-minute session paid"));
});
test("Stripe can redisplay consented cards only for a verified exact-client Customer",async t=>{
 const f=setup(t);f.priorCustomer();
 f.sqlite.exec(`CREATE TABLE practice_appointment_checkouts(visit_id TEXT PRIMARY KEY,client_id TEXT NOT NULL,operation TEXT NOT NULL UNIQUE,starts_at TEXT NOT NULL,email TEXT NOT NULL,amount_cents INTEGER NOT NULL,created_ms INTEGER NOT NULL,session_id TEXT UNIQUE,stripe_intent_id TEXT UNIQUE,status TEXT NOT NULL,paid_at TEXT,refunded_cents INTEGER NOT NULL DEFAULT 0);
 INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,session_id,status,paid_at) VALUES('previous','buyer','fixture','2026-12-01','fixture@example.invalid',7500,1,'cs_live_prior','paid','2026-12-01T00:00:00Z');`);
 assert.equal((await f.submit(await f.proof("65c1489b41184f07830d8366498014f2"),{offer:"promo-60"})).status,200);
 const params=f.pending[0].body;
 assert.equal(params.get("customer"),"cus_fixture");
 assert.equal(params.has("customer_email"),false);
 assert.equal(params.has("saved_payment_method_options[allow_redisplay_filters][0]"),false);
 assert.equal(params.get("saved_payment_method_options[payment_method_save]"),"enabled");
});

test("an existing 90-minute visit cannot use a 60-minute rate and has the 90-minute preset rates",async t=>{
 const f=setup(t);
 const page=await worker.fetch(f.request("/admin/clients/buyer?appointment=6323175c7c4b4987996d9f0dc91845ee&panel=client",{headers:{"Sec-Fetch-Dest":"iframe","Sec-Fetch-Site":"same-origin"}}),f.env);
 const html=await page.text();
 const form=html.split('<form data-appointment-checkout')[1]?.split('</form>')[0];
 assert.match(form,/target="_top"/);
 assert.match(form,/promo-90/);assert.match(form,/regular-90/);assert.doesNotMatch(form,/promo-60|regular-60/);
 const proof=await f.proof("6323175c7c4b4987996d9f0dc91845ee");
 assert.equal((await f.submit(proof,{offer:"promo-60"})).status,400);
 assert.equal(f.pending.length,0);
 const r=await f.submit(proof,{offer:"promo-90"});
 assert.equal(r.status,200);assert.match(await r.text(),/https:\/\/checkout.stripe.com\/c\/pay\/cs_live_manualFixture/);
 assert.equal(f.pending[0].body.get("line_items[0][price_data][unit_amount]"),"15000");
});

test("a custom amount opens Stripe whatever path Stripe puts in the link, but never another site",async t=>{
 for(const [url,status] of [["https://checkout.stripe.com/g/pay/cs_live_manualFixture#x",200],["https://checkout.stripe.com.evil.example/c/pay/x",409],["http://checkout.stripe.com/c/pay/x",409]])await t.test(url,async t=>{
  const f=setup(t),fetchNow=globalThis.fetch;
  t.mock.method(globalThis,"fetch",async(u,o)=>{const r=await fetchNow(u,o);return String(u).includes("/checkout/sessions")?Response.json({...await r.json(),url}):r;});
  const r=await f.submit(await f.proof("6323175c7c4b4987996d9f0dc91845ee"),{amount:"120"}),html=await r.text();
  assert.equal(r.status,status);assert.equal(html.includes('href="'+url+'"'),status===200);
  assert.equal(f.pending[0].body.get("line_items[0][price_data][unit_amount]"),"12000");
 });
});
