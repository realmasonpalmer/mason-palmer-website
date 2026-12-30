import {readCashPayments} from "../src/admin-appointment-checkout.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {planFixture,visits} from "./support/plan-checkout-fixture.mjs";
import {PLAN_OPTIONS} from "../src/plan-checkout.mjs";
import {eligiblePackage} from "../src/package-self-booking.mjs";
import {quickPackages} from "../src/admin-quick-booking.mjs";
const start=Date.parse("2026-12-21T20:00:00Z");
function setup(t,options){t.mock.timers.enable({apis:["Date"],now:start});const w=planFixture({now:start,...options});t.mock.method(globalThis,"fetch",w.fetch);return w;}
const sales=w=>w.sql.prepare("SELECT * FROM practice_plan_sales ORDER BY created_ms").all();
const credits=w=>w.sql.prepare("SELECT p.id,p.plan,p.sessions,p.sessions+COALESCE((SELECT SUM(delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS left FROM purchases p WHERE p.id LIKE 'topup%'").all().map(r=>({...r}));

test("the drawer offers every published plan at its published price",()=>{
 assert.deepEqual(Object.fromEntries(Object.values(PLAN_OPTIONS).map(o=>[o.id,[o.cents,o.totalCents]])),{
  "90-1":[25000,25000],"90-6":[135000,135000],"90-6-3":[50000,150000],"90-12":[240000,240000],"90-12-3":[100000,300000],
  "60-1":[17500,17500],"60-6":[95000,95000],"60-6-3":[35000,105000]});
});
test("free, unpaid and already-paid visits all show the plans, not just an upgrade",async t=>{
 const w=setup(t);
 for(const id of Object.values(visits)){
  const html=await w.panel(id);
  for(const plan of Object.keys(PLAN_OPTIONS))assert.match(html,new RegExp('name="plan" value="'+plan+'"'));
  assert.equal(html.includes("this visit</small>"),id===visits.long);
 }
});
test("a six-session plan charges the saved card once and today becomes session one",async t=>{
 const w=setup(t),l=await w.lookup(visits.long);
 assert.deepEqual(l.cards,[{id:"pm_visa",label:"Visa 4242"}]);
 const body={proof:l.proof,plan:"90-6",cents:"135000",cover:"yes",pay:"card",card:"pm_visa"};
 const r=await w.post(body);
 assert.equal(r.paid,true,JSON.stringify(r));assert.equal(r.message,"Paid $1,350 · 5 sessions left");
 assert.equal((await w.post(body)).status,409);
 assert.equal(w.charges.length,1);assert.equal(w.charges[0].amount,"135000");assert.equal(w.charges[0].customer,"cus_fixture");assert.equal(w.charges[0].payment_method,"pm_visa");
 const [c]=credits(w);assert.equal(c.left,5);
 assert.equal(w.sql.prepare("SELECT package_id FROM practice_manual_visits WHERE id=?").get(visits.long).package_id,c.id);
 assert.equal((await quickPackages(w.db,"buyer","2026-12-29T18:00:00.000Z"))[0].remaining,5);
 assert.equal(w.mail.length,1);assert.match(w.mail[0].text,/This visit was session 1/);
 assert.match(await w.panel(visits.long),/✓ Paid \$1,350/);
});
test("leaving the visit out keeps all six credits; an already-paid visit is never counted",async t=>{
 const w=setup(t);
 await w.buy(visits.long,"90-6",135000,{cover:"no"});await w.buy(visits.online,"90-12",240000);
 assert.deepEqual(credits(w).map(c=>c.left).sort(),[12,6]);
});
test("a matching single pays for this visit; after a free visit it is a credit for next time",async t=>{
 const w=setup(t);
 assert.equal((await w.buy(visits.long,"90-1",25000)).message,"Paid $250");assert.equal(credits(w).length,0);
 assert.match(await w.panel(visits.long),/\$250\.00<.*Amount owed<\/dt><dd>Paid</);
 assert.equal((await w.buy(visits.free,"90-1",25000)).message,"Paid $250 · 1 session left");assert.equal(credits(w)[0].left,1);
});
test("sixty-minute plans become sixty-minute credits and stay out of 90-minute admin booking",async t=>{
 const w=setup(t);await w.buy(visits.online,"60-6",95000);
 const [c]=credits(w);assert.match(c.id,/^topup60:/);
 const pkg=await eligiblePackage(w.db,"s"+c.id.slice(8));assert.equal(pkg.remaining,6);assert.equal(pkg.plan,"topup60-6-full");
 assert.deepEqual(await quickPackages(w.db,"buyer","2026-12-29T18:00:00.000Z"),[]);
});
for(const [plan,cents,price] of [["90-6-3",50000,"price_1Ukcss1iTSsvutijPA2vxEHN"],["90-12-3",100000,"price_1Ukcxe1iTSsvutijSXRNfvpI"],["60-6-3",35000,"price_1UkriM1iTSsvutijNubs2oor"]])
test(plan+" charges the first payment and schedules exactly two more",async t=>{
 const w=setup(t),r=await w.buy(visits.long,plan,cents);
 assert.equal(r.paid,true,JSON.stringify(r));assert.equal(r.warning,"");
 assert.equal(w.schedules.length,1);const s=w.schedules[0];
 assert.equal(s["phases[0][items][0][price]"],price);assert.equal(s["phases[0][duration][interval_count]"],"2");assert.equal(s.end_behavior,"cancel");
 assert.equal(s.start_date,String(Date.parse("2027-01-21T20:00:00Z")/1000));
 assert.match(w.mail[0].text,/2 more automatic monthly payments/);
 const c=credits(w)[0],pkg=await eligiblePackage(w.db,(plan[0]==="6"?"s":"t")+c.id.split(":")[1]);assert.equal(pkg.schedule_id,"sub_sched_1");
});
test("a failed monthly setup never recharges; Finish completes only the schedule",async t=>{
 const w=setup(t);w.scheduleOk=false;
 const r=await w.buy(visits.long,"90-6-3",50000);assert.equal(r.paid,true);assert.match(r.warning,/isn’t set up/);assert.equal(w.mail.length,0);
 assert.match(await w.panel(visits.long),/Finish monthly billing/);
 w.scheduleOk=true;assert.equal((await w.resume(visits.long)).warning,"");
 assert.equal(w.charges.length,1);assert.equal(w.schedules.length,1);assert.equal(w.mail.length,1);assert.equal(credits(w).length,1);
});
test("a changed Stripe price stops a monthly plan before any charge",async t=>{
 const w=setup(t);w.priceCents=1;assert.equal((await w.buy(visits.long,"90-6-3",50000)).status,503);assert.equal(w.charges.length,0);
});
test("a decline records nothing and the next card can be charged right away",async t=>{
 const w=setup(t,{cards:2});w.mode="declined";
 const l=await w.lookup(visits.long),r=await w.post({proof:l.proof,plan:"90-6",cents:"135000",cover:"yes",pay:"card",card:"pm_visa"});
 assert.equal(r.status,402);assert.match(r.error,/Nothing was charged/);assert.equal(credits(w).length,0);
 w.mode="ok";assert.equal((await w.post({proof:l.proof,plan:"90-6",cents:"135000",cover:"yes",pay:"card",card:"pm_mc"})).paid,true);
 assert.equal(w.charges[0].payment_method,"pm_mc");
});
test("a bank challenge is canceled, not left hanging",async t=>{
 const w=setup(t);w.mode="challenge";assert.equal((await w.buy(visits.long,"90-6",135000)).status,402);
 assert.equal([...w.intents.values()][0].status,"canceled");assert.equal(sales(w)[0].status,"failed");
});
test("a lost Stripe answer is looked up, never charged twice",async t=>{
 const w=setup(t);w.mode="charged-but-lost";
 assert.equal((await w.buy(visits.long,"90-6",135000)).paid,true);assert.equal(w.charges.length,1);assert.equal(credits(w)[0].left,5);
 const x=planFixture({now:start});globalThis.fetch.mock.mockImplementation(x.fetch);x.mode="lost";
 assert.equal((await x.buy(visits.long,"90-6",135000)).pending,true);
 assert.match(await x.panel(visits.long),/Check payment/);
 assert.equal((await x.buy(visits.long,"90-6",135000)).status,409);
 t.mock.timers.tick(120000);assert.match((await x.resume(visits.long)).error,/Nothing was charged/);
 x.mode="ok";assert.equal((await x.buy(visits.long,"90-6",135000)).paid,true);assert.equal(x.charges.length,1);
});
test("a new card goes through Stripe once and is on file for the next visit",async t=>{
 const w=setup(t,{cards:0});
 const r=await w.buy(visits.long,"90-6-3",50000,{pay:"link"});assert.equal(r.url,"https://checkout.stripe.com/c/pay/cs_live_plan1");
 const raw=w.sessions.get("cs_live_plan1").raw;assert.equal(raw["payment_intent_data[setup_future_usage]"],"off_session");assert.match(raw["custom_text[submit][message]"],/2 automatic monthly payments/);
 assert.equal((await w.resume(visits.long,"resume")).url,r.url);
 const s=w.payLink("cs_live_plan1");
 assert.equal((await w.webhook("checkout.session.completed",s)).status,200);assert.equal((await w.webhook("checkout.session.completed",s)).status,200);
 const page=await w.request("/admin/plan-payment?session_id=cs_live_plan1");assert.equal(page.status,200);assert.match(await page.text(),/Paid \$500/);
 assert.equal(credits(w).length,1);assert.equal(w.schedules.length,1);assert.equal(w.mail.length,1);assert.equal(sales(w)[0].card,"pm_new");
});
test("paying in full lets the client choose to save the card; Start over closes the link",async t=>{
 const w=setup(t,{cards:0});await w.buy(visits.long,"90-6",135000,{pay:"link"});
 assert.equal(w.sessions.get("cs_live_plan1").raw["saved_payment_method_options[payment_method_save]"],"enabled");
 await w.resume(visits.long,"cancel");assert.equal(w.sessions.get("cs_live_plan1").status,"expired");assert.match(await w.panel(visits.long),/data-plan-form/);
});
test("a refund of the first payment pauses the credits",async t=>{
 const w=setup(t);await w.buy(visits.online,"90-6",135000);
 const p=[...w.intents.values()][0];Object.assign(p.latest_charge,{refunded:true,amount_refunded:135000});
 assert.equal((await w.webhook("charge.refunded",{id:"ch_1",livemode:true,currency:"usd",amount:135000,amount_refunded:135000,payment_intent:p.id,metadata:p.metadata})).status,200);
 assert.equal(w.sql.prepare("SELECT state FROM practice_credit_topups").get().state,"revoked");
});
test("wrong prices, foreign cards, other sites and signed-out visitors cannot charge",async t=>{
 const w=setup(t),l=await w.lookup(visits.long),base={proof:l.proof,plan:"90-6",cents:"135000",pay:"card",card:"pm_visa"};
 assert.equal((await w.post({...base,cents:"1"})).status,409);assert.equal((await w.post({...base,card:"pm_other"})).status,400);assert.equal((await w.post({...base,plan:"90-99"})).status,400);
 assert.equal((await w.request("/admin/actions/plan-checkout",{method:"POST",headers:{Origin:"https://outside.invalid"},body:new URLSearchParams(base)})).status,403);
 assert.equal((await w.request("/admin/api/plan-checkout?client=buyer&visit="+visits.long,{headers:{"Cf-Access-Jwt-Assertion":"x"}})).status,403);
 assert.equal(w.charges.length,0);
});

test("Edit saves the name and phone once, refuses stale or unusable details, and never offers the email",async t=>{
 const w=setup(t),page=async()=>(await w.request("/admin/clients/buyer?appointment="+visits.long)).text();
 const html=await page(),proof=html.match(/action="\/admin\/actions\/appointment-edit"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)[1];
 assert.doesNotMatch(html,/name="email"/);
 const save=(fields,p=proof)=>w.request("/admin/actions/appointment-edit",{method:"POST",headers:{Origin:"https://masonpalmer.co","Sec-Fetch-Site":"same-origin","Content-Type":"application/x-www-form-urlencoded"},body:String(new URLSearchParams({proof:p,...fields}))});
 assert.equal((await save({first:"",last:"Fixture",phone:""})).status,400);
 assert.equal((await save({first:"Jordan",last:"Fixture",phone:"12"})).status,400);
 assert.equal((await save({first:"Jordan",last:"Fixture",phone:"",minutes:"60"})).status,400,"a past visit keeps its type");
 const ok=await save({first:"Jordan Lee",last:"Fixture",phone:"(503) 555-0123"});
 assert.equal(ok.status,303);assert.match(ok.headers.get("Location"),/&saved=1$/);
 assert.equal(w.sql.prepare("SELECT name FROM clients").get().name,"Jordan Lee Fixture");
 assert.deepEqual({...w.sql.prepare("SELECT phone,revision FROM practice_client_phones").get()},{phone:"+15035550123",revision:1});
 assert.equal((await save({first:"Old",last:"Tab",phone:""})).status,409);
 assert.match(await page(),/<h1>Jordan Lee Fixture<\/h1>/);
});
test("the appointment page shows the price, what is owed, and the visits either side",async t=>{
 const w=setup(t),page=async id=>(await w.request("/admin/clients/buyer?appointment="+id)).text();
 const due=await page(visits.long);
 assert.match(due,/Total price<\/dt><dd>\$250.00<.*Amount owed<\/dt><dd>\$250.00</);
 assert.match(due,new RegExp("Previous appointment</dt><dd><a href=\"[^\"]*appointment="+visits.free));
 assert.match(due,/Next appointment<\/dt><dd>None/);
 assert.match(await page(visits.free),/Complimentary<.*Nothing owed</);
 assert.match(await page(visits.online),/\$250.00<.*Amount owed<\/dt><dd>Paid</);
});

test("notes save per appointment and per client, never cross clients, and refuse a stale tab",async t=>{
 const w=setup(t),page=async id=>(await w.request("/admin/clients/buyer?appointment="+id)).text();
 const save=(fields,headers={})=>w.request("/admin/api/visit-notes",{method:"POST",headers:{Origin:"https://masonpalmer.co","Sec-Fetch-Site":"same-origin","Content-Type":"application/x-www-form-urlencoded",...headers},body:String(new URLSearchParams({client:"buyer",visit:visits.long,revision:"0",...fields}))});
 assert.match(await page(visits.long),/data-visit-note="visit"/);
 assert.deepEqual(await (await save({kind:"visit",body:"Left shoulder </textarea><b>"})).json(),{revision:1});
 assert.equal((await save({kind:"client",body:"Prefers firm pressure"})).status,200);
 const same=await page(visits.long),other=await page(visits.online);
 assert.match(same,/Left shoulder &lt;\/textarea&gt;&lt;b&gt;/);assert.match(same,/Prefers firm pressure/);
 assert.doesNotMatch(other,/Left shoulder/);assert.match(other,/Prefers firm pressure/);
 assert.equal((await save({kind:"visit",body:"stale"})).status,409);
 assert.equal((await save({kind:"visit",body:"",revision:"1"})).status,200);
 assert.equal((await save({kind:"visit",client:"someone",body:"x"})).status,404);
 assert.equal((await save({kind:"client",body:"x".repeat(5001),revision:"1"})).status,413);
 assert.equal((await save({kind:"client",body:"x",revision:"1"},{Origin:"https://evil.example"})).status,403);
 assert.equal(w.sql.prepare("SELECT body FROM practice_notes WHERE kind='client'").get().body,"Prefers firm pressure");
});

const panelHeaders={Origin:"https://masonpalmer.co","Sec-Fetch-Dest":"iframe","Sec-Fetch-Site":"same-origin"};
const cashProof=(html,action="appointment-cash")=>html.match(new RegExp('action="/admin/actions/'+action+'(?:\\?panel=client)?"[\\s\\S]*?name="proof" value="([^"]+)"'))?.[1];
const act=(w,action,fields)=>w.request("/admin/actions/"+action+"?panel=client",{method:"POST",headers:panelHeaders,body:new URLSearchParams(fields)});
test("cash typed into the drawer marks the visit paid everywhere, once, and can be undone",async t=>{
 const w=setup(t),proof=cashProof(await w.panel(visits.long));
 assert.ok(proof);
 for(const amount of ["","0","-5","abc","3000.01"])assert.equal((await act(w,"appointment-cash",{proof,amount})).status,400);
 const r=await act(w,"appointment-cash",{proof,amount:"120.50"});
 assert.equal(r.status,303);assert.match(r.headers.get("Location"),/panel=client&cash=saved$/);
 assert.equal((await act(w,"appointment-cash",{proof,amount:"120.50"})).status,303);
 assert.equal((await act(w,"appointment-cash",{proof,amount:"90"})).status,409);
 assert.deepEqual({...w.sql.prepare("SELECT COUNT(*) n,SUM(amount_cents) cents FROM practice_appointment_checkouts WHERE status='paid'").get()},{n:1,cents:12050});
 const paid=await w.panel(visits.long);
 assert.match(paid,/\$120.50<.*Amount owed<\/dt><dd>Paid in cash</);assert.equal(cashProof(paid),undefined);
 const billing=await (await w.request("/admin/clients/buyer?tab=billing")).text();assert.match(billing,/\$120.50<\/strong>[^<]*· Cash/);
 const list=await (await w.request("/admin/payments")).text();assert.match(list,/Cash payment<\/td><td>Paid<\/td><td>\$120.50/);
 assert.deepEqual((await readCashPayments(w.db)).map(p=>[p.amountCents,p.status]),[[12050,"verified"]]);
 assert.equal(w.charges.length,0);
 const undo=cashProof(paid,"appointment-cash-undo");assert.ok(undo);
 assert.equal((await act(w,"appointment-cash-undo",{proof:undo})).status,303);
 assert.equal((await act(w,"appointment-cash-undo",{proof:undo})).status,409);
 assert.deepEqual(await readCashPayments(w.db),[]);assert.ok(cashProof(await w.panel(visits.long)));
});
test("cash on a free visit records the upgrade; visits paid online offer no cash button",async t=>{
 const w=setup(t);
 assert.equal((await act(w,"appointment-cash",{proof:cashProof(await w.panel(visits.free)),amount:"75"})).status,303);
 assert.equal(w.sql.prepare("SELECT upgrade_minutes m FROM practice_appointment_checkouts").get().m,60);
 assert.match(await w.panel(visits.free),/60-minute session paid in cash/);
 assert.equal(cashProof(await w.panel(visits.online)),undefined);
});
test("an open card link closes before cash is saved, and Start over allows a new amount",async t=>{
 const w=setup(t),card=html=>html.match(/<form data-appointment-checkout[\s\S]*?name="proof" value="([^"]+)"/)?.[1];
 const pay=fields=>w.request("/admin/actions/appointment-checkout",{method:"POST",headers:{Origin:"https://masonpalmer.co"},body:new URLSearchParams(fields)});
 assert.equal((await pay({proof:card(await w.panel(visits.long)),amount:"75"})).status,200);
 let html=await w.panel(visits.long);assert.match(html,/Start over/);
 assert.equal((await pay({proof:card(html),do:"restart"})).status,303);
 assert.equal(w.sessions.get("cs_live_plan1").status,"expired");
 html=await w.panel(visits.long);assert.match(html,/name="amount"/);
 assert.equal((await pay({proof:card(html),amount:"110"})).status,200);
 assert.equal(w.sessions.get("cs_live_plan2").amount_total,11000);
 assert.equal((await act(w,"appointment-cash",{proof:cashProof(await w.panel(visits.long)),amount:"110"})).status,303);
 assert.equal(w.sessions.get("cs_live_plan2").status,"expired");
 assert.match(await w.panel(visits.long),/Paid in cash/);
});
test("cash is refused while a plan payment is open or already recorded, and from another site",async t=>{
 const w=setup(t,{cards:0}),proof=cashProof(await w.panel(visits.long));
 assert.equal((await w.request("/admin/actions/appointment-cash",{method:"POST",headers:{Origin:"https://evil.example"},body:new URLSearchParams({proof,amount:"100"})})).status,403);
 await w.buy(visits.long,"90-1",25000,{pay:"link"});
 assert.equal((await act(w,"appointment-cash",{proof,amount:"250"})).status,409);
 w.payLink("cs_live_plan1");await w.resume(visits.long);
 assert.equal((await act(w,"appointment-cash",{proof,amount:"250"})).status,409);
 assert.deepEqual(await readCashPayments(w.db),[]);
});
