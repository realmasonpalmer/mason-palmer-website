import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHmac,generateKeyPairSync} from "node:crypto";
import {readSelfPackageProof} from "../src/package-self-booking.mjs";
import {saveLegacyClient,enableLegacyCredits} from "../src/admin-legacy-credits.mjs";
import {enableTopups,topupsForClient} from "../src/credit-topup.mjs";
import {checkoutLeads} from "../src/checkout-leads.mjs";
import {renderAdminPayments} from "../src/admin-payments.mjs";
import {readClientBookingGroups} from "../src/admin-all-leads.mjs";
const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co",now=Date.parse("2026-12-18T20:00:00Z"),slot="2026-12-22T18:00:00.000Z",later="2026-12-23T18:00:00.000Z";
const first="1".repeat(32),attempt="aa123456-1234-1234-1234-123456789012",second="bb123456-1234-1234-1234-123456789012";
const email="fixture@example.invalid";

function fixture(t,{packaged=true}={}){
 t.mock.timers.enable({apis:["Date"],now});
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0014_fixed_installments.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0023_six_month_package_expiry.sql","0024_package_self_booking.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 sql.prepare("INSERT INTO clients(id,name,email) VALUES('client-a','Fixture Person',?)").run(email);
 if(packaged){
  sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pkg-a','client-a','cs_fixture','6-full',6)").run();
  sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES(?,'client-a','pkg-a','2026-12-07T17:00:00.000Z','confirmed')").run(first);
  sql.prepare("INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES('pi_fixture',?,135000,'usd','2026-12-07T16:00:00.000Z')").run(first);
  sql.prepare("INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES('first','pkg-a',?,-1)").run(first);
 }
 const db={prepare(q){const bind=(...v)=>({first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>{const s=sql.prepare(q);return /^\s*(SELECT|PRAGMA)/i.test(q)?{results:s.all(...v),meta:{changes:0}}:{meta:{changes:s.run(...v).changes}};}});return {bind,run:()=>bind().run(),all:()=>bind().all(),first:()=>bind().first()};},
  async batch(ops){sql.exec("BEGIN");try{const r=ops.map(q=>q.run());sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"}});
 const env={PRACTICE_DB:db,PRACTICE_INTAKE:"enabled",PRACTICE_INTAKE_SECRET:"a".repeat(64),PRACTICE_SELF_PACKAGE_BOOKING:"enabled",
  STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"sk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",RESEND_API_KEY:"re_fixture",
  GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"booking@example.invalid"})};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const events=new Map(),mail=[],sessions=new Map(),keys=new Map();
 const charge={paid:true,amount_refunded:0,refunded:false,disputed:false};
 const world={sql,db,env,events,mail,sessions,charge,price:{},mailOk:true};
 t.mock.method(globalThis,"fetch",async(url,opts={})=>{
  if(url.includes("oauth2.googleapis.com"))return Response.json({access_token:"mock"});
  if(url.includes("/events?"))return Response.json({items:[...events.values()]});
  if(url.includes("/freeBusy")){const cal=JSON.parse(opts.body).items[0].id;return Response.json({calendars:{[cal]:{busy:[...events.values()].map(e=>({start:e.start.dateTime,end:e.end.dateTime}))}}});}
  if(url.endsWith("/events")&&opts.method==="POST"){const e=JSON.parse(opts.body);events.set(e.id,e);return Response.json(e);}
  if(url.includes("/events/")){const id=url.split("/events/")[1].split("?")[0];return events.has(id)?Response.json(events.get(id)):Response.json({}, {status:404});}
  if(url==="https://api.resend.com/emails"){if(!world.mailOk)return Response.json({}, {status:500});mail.push(JSON.parse(opts.body));return Response.json({id:"mail"+mail.length});}
  if(url.includes("/payment_intents/pi_"))return Response.json({status:"succeeded",livemode:true,currency:"usd",amount_received:135000,latest_charge:url.includes("pi_fixture")?{paid:true,amount_refunded:0,refunded:false,disputed:false}:{...charge}});
  if(url.includes("/v1/prices/")){const cents={price_1UkEOK1iTSsvutijxtyYEIht:25000,price_1Ukckd1iTSsvutijwExhdEdz:135000,price_1Ukckw1iTSsvutijtukOFwjm:240000}[url.split("/").at(-1)];
   return Response.json({active:true,livemode:true,currency:"usd",type:"one_time",unit_amount:cents,...world.price});}
  if(url.endsWith("/v1/checkout/sessions")&&opts.method==="POST"){
   const key=opts.headers["Idempotency-Key"];
   if(!keys.has(key)){
    const raw=Object.fromEntries(opts.body),id="cs_live_Top"+(sessions.size+1),metadata={};
    for(const [k,v] of Object.entries(raw))if(k.startsWith("metadata["))metadata[k.slice(9,-1)]=v;
    sessions.set(id,{id,raw,metadata,mode:"payment",livemode:true,currency:"usd",amount_total:Number(metadata.cents),status:"open",payment_status:"unpaid",created:now/1000,...(raw.ui_mode?{ui_mode:raw.ui_mode,client_secret:id+"_secret_abc"}:{}),payment_intent:"pi_top"+(sessions.size+1),url:"https://checkout.stripe.com/c/pay/"+id});
    keys.set(key,id);
   }
   return Response.json(sessions.get(keys.get(key)));
  }
  const s=sessions.get(url.split("/v1/checkout/sessions/")[1]);if(s)return Response.json(s);
  throw Error("Unexpected mocked route: "+url);
 });
 const post=(path,body,{site=origin,ip="203.0.113.1"}={})=>worker.fetch(new Request(origin+path,{method:"POST",headers:{Origin:site,"Content-Type":"application/json","CF-Connecting-IP":ip},body:JSON.stringify(body)}),env);
 world.portal=async(action,body={},opts)=>{const r=await post("/api/client-portal",{action,...body},opts);return {status:r.status,raw:await r.clone().text(),data:await r.json()};};
 world.visit=async body=>{const r=await post("/api/booking/package",body);return {status:r.status,data:await r.json()};};
 world.webhook=(type,object)=>{const ts=Date.now()/1000,raw=JSON.stringify({livemode:true,type,data:{object}});
  return worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body:raw,headers:{"stripe-signature":"t="+ts+",v1="+createHmac("sha256","whsec_fixture").update(ts+"."+raw).digest("hex")}}),env);};
 world.buy=async(pack="p6",cents=135000,id=attempt)=>{
  const r=await world.portal("topup",{email,pack,cents,attempt:id});assert.equal(r.status,200,r.raw);
  const s=sessions.get(r.data.url.split("/").at(-1));assert.equal(s.raw["payment_intent_data[setup_future_usage]"],"off_session");Object.assign(s,{status:"complete",payment_status:"paid"});return s;};
 return world;
}

test("an email alone opens the portal with credits and reveals nothing else about the client",async t=>{
 const w=fixture(t);
 const r=await w.portal("open",{email:"  FIXTURE@example.invalid "});
 assert.equal(r.status,200,r.raw);
 assert.deepEqual(Object.keys(r.data).sort(),["packages","packs"]);
 assert.deepEqual(r.data.packages.map(({proof,...p})=>p),[{remaining:5,minutes:90,expires:"2027-06-07"}]);
 assert.deepEqual(r.data.packs.map(p=>[p.sessions,p.cents,p.eachCents,p.saveCents]),[[6,135000,22500,15000],[12,240000,20000,60000],[1,25000,25000,0]]);
 assert.doesNotMatch(r.raw,/Fixture Person|client-a|pi_|2026-12-07/);
 assert.equal(w.mail.length,0);
 // Access from an unverified email is short-lived.
 assert.equal(await readSelfPackageProof(w.env,r.data.packages[0].proof,now+3600000),first);
 assert.equal(await readSelfPackageProof(w.env,r.data.packages[0].proof,now+3*3600000),null);
 const view=await w.visit({proof:r.data.packages[0].proof,action:"view"});assert.ok(view.data.slots.includes(slot));
 const booked=await w.visit({proof:r.data.packages[0].proof,action:"book",slot,operation:attempt});
 assert.equal(booked.status,200);assert.equal(booked.data.remaining,4);
 assert.deepEqual(w.mail[0].to,[email]);
});
test("unknown emails, other sites and rapid guessing are refused",async t=>{
 const w=fixture(t);
 const none=await w.portal("open",{email:"nobody@example.invalid"});assert.equal(none.status,404);assert.equal(none.data.code,"not_found");
 assert.equal((await w.portal("open",{email:"nope"})).status,400);
 assert.equal((await w.portal("open",{email},{site:"https://other.invalid"})).status,400);
 assert.equal((await w.portal("open",{proof:"1".repeat(32)+".1234567890."+"a".repeat(64)})).data.code,"expired");
 let last;for(let i=0;i<20;i++)last=await w.portal("open",{email:"guess"+i+"@example.invalid"});
 assert.equal(last.status,429);
 assert.equal((await w.portal("open",{email},{ip:"203.0.113.9"})).status,200);
});
test("a paid top-up adds credits once, books a visit and expires six months after first use",async t=>{
 const w=fixture(t,{packaged:false});
 assert.deepEqual((await w.portal("open",{email})).data.packages,[]);
 const s=await w.buy();
 assert.equal(s.raw.customer_email,email);assert.equal(s.raw["line_items[0][price]"],"price_1Ukckd1iTSsvutijwExhdEdz");
 assert.equal((await w.buy()).id,s.id); // Same attempt, same Stripe session.
 const [hook,back]=await Promise.all([w.webhook("checkout.session.completed",s),w.portal("receipt",{session:s.id})]);
 assert.equal(hook.status,200);assert.deepEqual(back.data,{status:"added",sessions:6});
 assert.equal((await w.webhook("checkout.session.completed",s)).status,200);
 assert.equal(w.sql.prepare("SELECT COUNT(*) n FROM purchases").get().n,1);
 assert.equal(w.mail.length,1);assert.match(w.mail[0].text,/6 massage credits \(\$1,350\) have been added/);
 const p=(await w.portal("open",{email})).data.packages;
 assert.deepEqual(p.map(({proof,...x})=>x),[{remaining:6,minutes:90,expires:null}]);
 const view=await w.visit({proof:p[0].proof,action:"view"});assert.equal(view.status,200);assert.equal(view.data.expires,null);
 const book=()=>w.visit({proof:p[0].proof,action:"book",slot,operation:attempt});
 assert.equal((await book()).data.remaining,5);assert.equal((await book()).data.remaining,5);
 assert.equal((await w.visit({proof:p[0].proof,action:"book",slot:later,operation:second})).data.remaining,4);
 assert.equal(w.events.size,2);
 const after=(await w.portal("open",{email})).data.packages[0];
 assert.equal(after.remaining,4);assert.equal(after.expires,"2027-06-22");
 const html=await renderAdminPayments(w.db,{formatDate:x=>x,planName:x=>x});
 assert.match(html,/Fixture Person/);assert.match(html,/\$1,350\.00/);
 assert.equal((await readClientBookingGroups(w.db))[0].rank,3);
});
test("unpaid, altered or mispriced top-ups never grant credits",async t=>{
 const w=fixture(t,{packaged:false});
 assert.equal((await w.portal("topup",{email,pack:"p6",cents:1,attempt})).status,409);
 assert.equal((await w.portal("topup",{email,pack:"p99",cents:135000,attempt})).status,400);
 w.price={unit_amount:1};assert.equal((await w.portal("topup",{email,pack:"p6",cents:135000,attempt})).status,503);w.price={};
 const s=await w.buy();
 Object.assign(s,{status:"open",payment_status:"unpaid"});
 assert.equal((await w.portal("receipt",{session:s.id})).data.status,"pending");
 Object.assign(s,{status:"complete",payment_status:"paid"});
 assert.equal((await w.webhook("checkout.session.completed",{...s,amount_total:100})).status,503);
 assert.equal(w.sql.prepare("SELECT COUNT(*) n FROM purchases").get().n,0);
 assert.equal((await w.portal("receipt",{session:"cs_live_missing"})).status,503);
 w.env.PRACTICE_CREDIT_TOPUP="disabled";
 assert.deepEqual((await w.portal("open",{email})).data.packs,[]);
 assert.equal((await w.portal("topup",{email,pack:"p6",cents:135000,attempt})).status,409);
});
test("refunds and disputes pause unused credits, and a failed receipt email is retried",async t=>{
 const w=fixture(t,{packaged:false});const s=await w.buy();
 w.mailOk=false;assert.equal((await w.webhook("checkout.session.completed",s)).status,503);
 w.mailOk=true;assert.equal((await w.webhook("checkout.session.completed",s)).status,200);assert.equal(w.mail.length,1);
 const [p]=(await w.portal("open",{email})).data.packages;
 w.charge.amount_refunded=100;
 assert.equal((await w.webhook("charge.refunded",{id:"ch_1",object:"charge",livemode:true,payment_intent:s.payment_intent})).status,200);
 assert.deepEqual((await w.portal("open",{email})).data.packages,[]);
 assert.equal((await w.visit({proof:p.proof,action:"book",slot,operation:attempt})).status,404);
 assert.equal((await topupsForClient(w.db,"client-a"))[0].state,"revoked");
 assert.equal((await w.portal("receipt",{session:s.id})).data.status,"review");
});
test("top-up and imported credits share the reservation view in either order",async t=>{
 const w=fixture(t);
 const count=()=>w.sql.prepare("SELECT sql FROM sqlite_schema WHERE name='practice_quick_book_packages'").get().sql.split("UNION ALL").length;
 await enableTopups(w.db);await enableTopups(w.db);await enableLegacyCredits(w.db);await enableLegacyCredits(w.db);
 assert.equal(count(),3);
 assert.equal(w.sql.prepare("SELECT remaining FROM practice_quick_book_packages WHERE id='pkg-a'").get().remaining,5);
 const id="11111111-1111-4111-8111-111111111111";
 await saveLegacyClient(w.db,{id,first:"Older",last:"Client",email:"older@example.invalid",phone:"+15035550123",credits:3});
 const [p]=(await w.portal("open",{email:"older@example.invalid"})).data.packages;
 assert.equal(p.remaining,3);assert.equal(p.expires,null);
 assert.equal((await w.visit({proof:p.proof,action:"book",slot,operation:attempt})).data.remaining,2);
});
test("public entry points lead straight to the email portal with no emailed link",()=>{
 const file=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
 for(const p of ["book/index.html","book/package/index.html","book/package/flow.js"]){
  assert.doesNotMatch(file(p),/package\/recovery|private link/i);
 }
 assert.match(file("book/index.html"),/data-package-entry href="\/book\/package\/"/);
});

const paid=(s,customer)=>Object.assign(s,{status:"complete",payment_status:"paid",customer_details:customer});
test("a new client buys a package with no appointment or account, then schedules from the receipt",async t=>{
 const w=fixture(t,{packaged:false});Object.assign(w.env,{STRIPE_PUBLISHABLE_KEY:"pk_live_"+"a".repeat(40),PRACTICE_EMBEDDED_BOOKING:"enabled"});
 const buy=await w.portal("buy",{pack:"p6",cents:135000,attempt,embedded:true});
 assert.equal(buy.status,200,buy.raw);assert.match(buy.data.checkout.clientSecret,/^cs_live_Top1_secret_/);
 const s=w.sessions.get("cs_live_Top1");
 assert.equal(s.raw.customer_email,undefined);assert.equal(s.raw["phone_number_collection[enabled]"],"true");assert.equal(s.raw.cancel_url,undefined);
 assert.equal(w.events.size,0); // Nothing is held on the calendar.
 paid(s,{email:"New@Example.invalid",name:"New Person",phone:"+15035550123"});
 const [back,hook]=await Promise.all([w.portal("receipt",{session:s.id}),w.webhook("checkout.session.completed",s)]);
 assert.equal(hook.status,200);assert.equal(back.data.sessions,6);assert.ok(back.data.proof);
 assert.deepEqual({...w.sql.prepare("SELECT c.name,c.email,p.phone FROM clients c JOIN practice_client_phones p ON p.client_id=c.id").get()},{name:"New Person",email:"new@example.invalid",phone:"+15035550123"});
 assert.equal(w.sql.prepare("SELECT COUNT(*) n FROM purchases").get().n,1);
 assert.equal(w.mail.length,1);assert.deepEqual(w.mail[0].to,["new@example.invalid"]);assert.match(w.mail[0].text,/\/book\/package\/#t[0-9a-f]{32}\./);
 const opened=await w.portal("open",{proof:back.data.proof});assert.equal(opened.data.packages[0].remaining,6);
 const booked=await w.visit({proof:opened.data.packages[0].proof,action:"book",slot,operation:attempt});
 assert.equal(booked.data.remaining,5);
 // An old receipt address no longer opens the account by itself.
 s.created-=27*3600;assert.equal((await w.portal("receipt",{session:s.id})).data.proof,undefined);
});
test("a package bought with an existing client’s email joins that account unchanged; altered sessions are refused",async t=>{
 const w=fixture(t);
 const r=await w.portal("buy",{pack:"p12",cents:240000,attempt,embedded:true});
 assert.match(r.data.url,/^https:\/\/checkout\.stripe\.com/); // No publishable key: hosted checkout.
 const s=w.sessions.get("cs_live_Top1");
 paid(s,{email:"FIXTURE@example.invalid",name:"Someone Else",phone:"+15035550999"});
 const {buyer,...noBuyer}=s.metadata;
 assert.equal((await w.webhook("checkout.session.completed",{...s,metadata:noBuyer})).status,503);
 assert.equal((await w.webhook("checkout.session.completed",s)).status,200);
 assert.equal(w.sql.prepare("SELECT COUNT(*) n FROM clients").get().n,1);
 assert.equal(w.sql.prepare("SELECT name FROM clients").get().name,"Fixture Person");
 assert.deepEqual((await w.portal("open",{email})).data.packages.map(p=>p.remaining).sort((a,b)=>a-b),[5,12]);
 assert.equal((await w.portal("buy",{pack:"p6",cents:1,attempt})).status,409);
});
test("contact details already given on the booking page carry into the purchase and mark the lead paid",async t=>{
 const w=fixture(t,{packaged:false});Object.assign(w.env,{PRACTICE_BOOKING_LEAD_GATE:"enabled",PRACTICE_CHECKOUT_LEADS:"enabled"});
 w.sql.exec("CREATE TABLE practice_checkout_leads(id TEXT PRIMARY KEY,plan TEXT,starts_at TEXT,name TEXT,email TEXT,phone TEXT,stripe_session_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,entry_cta TEXT)");
 w.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta,created_at) VALUES('cc123456-1234-4234-8234-123456789012','browse','','Lead Person','lead@example.invalid','+15035550144','booking-direct',datetime('now'))").run();
 const r=await w.portal("buy",{pack:"p6",cents:135000,attempt,email:"lead@example.invalid",lead:"cc123456-1234-4234-8234-123456789012"});
 assert.equal(r.status,200,r.raw);
 const s=w.sessions.get("cs_live_Top1");assert.equal(s.raw.customer_email,"lead@example.invalid");assert.equal(s.raw["phone_number_collection[enabled]"],undefined);
 paid(s,{email:"lead@example.invalid",name:"Card Name",phone:null});
 assert.equal((await w.webhook("checkout.session.completed",s)).status,200);
 assert.equal(w.sql.prepare("SELECT name FROM clients WHERE email='lead@example.invalid'").get().name,"Lead Person");
 assert.equal(w.sql.prepare("SELECT phone FROM practice_client_phones").get().phone,"+15035550144");
 assert.equal((await checkoutLeads(w.db))[0].status,"Paid");
});
test("the full calendar lists and books times up to six months out",async t=>{
 const w=fixture(t),[p]=(await w.portal("open",{email})).data.packages,far="2027-02-16T18:00:00.000Z",later="2027-04-06T17:00:00.000Z";
 assert.ok(!(await w.visit({proof:p.proof,action:"view"})).data.slots.includes(far));
 const full=await w.visit({proof:p.proof,action:"view",days:90});
 assert.equal(full.data.horizonDays,182);
 assert.ok(full.data.slots.includes(far));
 assert.ok(full.data.slots.includes(later));
 assert.equal((await w.visit({proof:p.proof,action:"book",slot:far,operation:attempt})).data.remaining,4);
 assert.equal((await w.visit({proof:p.proof,action:"book",slot:"2027-06-22T17:00:00.000Z",operation:second})).status,409);
});

test("options and contact details share one page, and checkout needs a saved lead",()=>{
 const file=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8"),html=file("book/index.html");
 const form=html.match(/<form id="entry-form">[\s\S]*?<\/form>/)[0];
 assert.deepEqual([...form.matchAll(/type="radio" name="option" value="([^"]+)"/g)].map(m=>m[1]),["6","12","single"]);
 assert.match(form,/name="email"[\s\S]+id="entry-submit"/);assert.doesNotMatch(html,/id="choose"/);
 for(const p of ["promo.html","book/invite/index.html","massage-therapy-portland-oregon/index.html","book/package/index.html"])
  assert.doesNotMatch(file(p),/href="\/book\/package\/buy\//);
 // Saving the contact form comes before the package checkout.
 assert.match(html,/entryId=submittedId;[\s\S]+?if\(buyingPackage\(\)\)return beginBooking\(\);/);
 assert.match(file("book/package/buy/buy.js"),/if\(!buyer\.lead&&!params\.has\("direct"\)\)location\.replace\("\/book\//);
});

test("imported 60-minute credit appears correctly in portal and books a one-hour visit without payment",async t=>{
 const w=fixture(t),id="73ce1d54-f73e-4895-9dbd-20cbea2f0763",email="short-legacy@example.invalid";
 await saveLegacyClient(w.db,{id,first:"Short",last:"Legacy",email,phone:"+15035550199",credits:2,minutes:60});
 const portal=await w.portal("open",{email});assert.equal(portal.status,200,portal.raw);
 const [pkg]=portal.data.packages;assert.equal(pkg.minutes,60);assert.equal(pkg.remaining,2);assert.equal(pkg.expires,null);
 const view=await w.visit({proof:pkg.proof,action:"view"});assert.equal(view.data.durationMinutes,60);assert.ok(view.data.slots.includes(slot));
 const booked=await w.visit({proof:pkg.proof,action:"book",slot,operation:attempt});assert.equal(booked.status,200,JSON.stringify(booked.data));assert.equal(booked.data.remaining,1);
 const [event]=w.events.values();assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),3600000);
 assert.equal((await w.visit({proof:pkg.proof,action:"book",slot,operation:attempt})).data.remaining,1);
 assert.equal(w.sql.prepare("SELECT count(*) n FROM session_ledger WHERE purchase_id=?").get("legacy-60:"+id).n,1);
 assert.equal(w.sessions.size,0);
});
