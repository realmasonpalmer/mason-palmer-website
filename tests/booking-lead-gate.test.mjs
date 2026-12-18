import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {checkoutLeads} from "../src/checkout-leads.mjs";
import {clickTrail,leadClicksHtml} from "../src/lead-clicks.mjs";
import {chooseBookingLead,linkBookingLead} from "../src/booking-lead-gate.mjs";
const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin="https://masonpalmer.co",path="/api/booking/lead-entry";
const booking={id:"205decdf-8da6-4881-9e3d-4e1030235789",source:"booking-hero",first:"Zoë",last:"O’Neil",email:"Zoe@example.invalid",phone:"5035550100"};
const gift={...booking,id:"ee45b746-a9bf-472c-90a2-ef50decbe4f6",source:"gift-250"};
function setup(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0013_checkout_leads.sql","0018_public_booking_lead_gate.sql","0033_checkout_lead_social_urls.sql","0036_facebook_lead_dm_draft.sql"])sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 sql.exec("CREATE TABLE purchases(id TEXT,stripe_session_id TEXT); CREATE TABLE practice_bookings(id TEXT,purchase_id TEXT); CREATE TABLE practice_payments(booking_id TEXT)");
 const db={prepare(q){return {bind(...args){return {run:()=>{const r=sql.prepare(q).run(...args);return {meta:{changes:r.changes}};},first:()=>sql.prepare(q).get(...args)}},all:()=>({results:sql.prepare(q).all()})}}};
 const env={PRACTICE_DB:db,PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_BOOKING_LEAD_GATE:"enabled"};
 function post(body,site=origin){return worker.fetch(new Request(origin+path,{method:"POST",headers:{Origin:site,"Content-Type":"application/json"},body:JSON.stringify(body)}),env);}
 return {sql,env,post,db};
}
test("lead entry is flag-gated, same origin, no-store, never reads contact details publicly",async()=>{
 const {sql,env,post}=setup();
 for(const flags of [{PRACTICE_BOOKING_LEAD_GATE:"off"},{PRACTICE_CHECKOUT_LEADS:"off"}]){
  const r=await worker.fetch(new Request(origin+path),{...env,...flags});assert.deepEqual(await r.json(),{enabled:false,smsOptInEnabled:false});
 }
 assert.equal((await post(booking,"https://elsewhere.invalid")).status,403);
 assert.equal((await post({...booking,last:""})).status,400);
 assert.equal((await post({...booking,source:"unknown"})).status,400);
 assert.equal((await post({...booking,phone:"123"})).status,400);
 assert.deepEqual(await (await post(booking)).json(),{saved:true});
 assert.deepEqual(await (await post(booking)).json(),{saved:true});
 assert.equal((await post({...booking,email:"other@example.invalid"})).status,409);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_checkout_leads").get().n,1);
 const show=await worker.fetch(new Request(origin+path+"?id="+booking.id),env);
 assert.match(show.headers.get("Cache-Control"),/no-store/);
 assert.deepEqual(await show.json(),{enabled:true,smsOptInEnabled:false});
});
test("one booking record becomes exact option/payment progress and a gift never enters checkout",async()=>{
 const {sql,db,post}=setup();
 assert.equal((await post(booking)).status,200);
 assert.equal((await post(gift)).status,200);
 const m={plan:"6-2",start:"2027-01-05T17:00:00Z",name:"Zoë O’Neil",email:"Zoe@example.invalid",phone:"+15035550100"};
 assert.equal(await chooseBookingLead(db,gift.id,m),false);
 assert.equal(await chooseBookingLead(db,booking.id,{...m,phone:"+15035550109"}),false);
 assert.equal(await chooseBookingLead(db,booking.id,m),true);
 await linkBookingLead(db,booking.id,"cs_test_fake_lead");
 const bookingRow=sql.prepare("SELECT * FROM practice_checkout_leads WHERE id=?").get(booking.id);
 assert.equal(bookingRow.entry_cta,"booking-hero");
 assert.equal(bookingRow.entry_plan,"browse");
 assert.equal(bookingRow.plan,"6-2");
 assert.equal(bookingRow.starts_at,m.start);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_checkout_leads").get().n,2);
 assert.deepEqual(new Set((await checkoutLeads(db,true)).map(l=>l.status)),new Set(["Checkout created","Gift card requested"]));
 sql.exec("INSERT INTO purchases VALUES('p','cs_test_fake_lead'); INSERT INTO practice_bookings VALUES('b','p'); INSERT INTO practice_payments VALUES('b')");
 assert.equal((await checkoutLeads(db,true)).find(l=>l.id===booking.id).status,"Paid");
 assert.equal(await chooseBookingLead(db,booking.id,m),false);
});

test("a lead keeps the options it clicked, and bad click data never costs the lead",async()=>{
 const {sql,db,post}=setup();
 assert.equal((await post({...booking,option:"12",clicks:[["6",3],["12",9],["12",12],["<b>",1],["6",-1],"x"]})).status,200);
 let lead=(await checkoutLeads(db,true))[0];
 assert.equal(lead.plan,"12-choice");assert.equal(lead.entry_cta,"booking-hero");
 assert.equal(clickTrail(lead),"Clicked: 6 sessions → 12 sessions → 12 sessions");
 const html=leadClicksHtml([{...lead,name:"<i>Zoë"}],{source:()=>"Hero",activity:()=>"Today"});
 assert.match(html,/&lt;i&gt;Zoë/);assert.match(html,/class="cell h1">1</);assert.match(html,/class="cell h2 chosen">2</);
 const priced={...booking,id:"905decdf-8da6-4881-9e3d-4e1030235789",email:"b@example.invalid",source:"pricing-6",option:"6",clicks:"junk"};
 assert.equal((await post(priced)).status,200);
 lead=(await checkoutLeads(db,true)).find(l=>l.email==="b@example.invalid");
 assert.equal(clickTrail(lead),"Clicked: 6 sessions");
 sql.exec("DROP TABLE practice_lead_clicks; CREATE VIEW practice_lead_clicks AS SELECT 1 x");
 assert.equal((await post({...booking,id:"a05decdf-8da6-4881-9e3d-4e1030235789",option:"single",clicks:[]})).status,200);
 assert.equal((await checkoutLeads(db,true)).some(l=>l.plan==="single"),true);
 assert.equal((await post({...gift,option:"6",clicks:[["6",1]]})).status,200);
 assert.equal(sql.prepare("SELECT plan FROM practice_checkout_leads WHERE id=?").get(gift.id).plan,"gift-250");
});
