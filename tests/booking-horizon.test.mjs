import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import worker,{BookingLock} from "../worker.js";
import {quickRange,quickBookingCalendar,loadQuickCalendarRange} from "../src/admin-quick-booking.mjs";
import {googleBusyWindows} from "../src/booking-conflict-calendar.mjs";
import {readBookingHorizon,saveBookingHorizon,DEFAULT_BOOKING_WEEKS,bookingHorizonPath} from "../src/booking-horizon.mjs";
const workerSource=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {adminFlexibleSlot}=await import("data:text/javascript;base64,"+Buffer.from(workerSource+"\nexport { adminFlexibleSlot };").toString("base64"));

const origin="https://masonpalmer.co";
const now=Date.parse("2026-12-30T20:00:00Z");
const feb1="2027-02-01",feb22="2027-02-22",feb22Slot="2027-02-22T18:00:00.000Z";

function dbMock(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql","0051_booking_horizon.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 const db={prepare(q){const statement=(...v)=>({first:async()=>sql.prepare(q).get(...v)??null,all:async()=>({results:sql.prepare(q).all(...v)}),run:async()=>sql.prepare(q).run(...v)});return {...statement(),bind:statement}},
  batch(q){sql.exec("BEGIN");try{const out=q.map(x=>x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 return {sql,db};
}

function adminEnv(t,db){
 t.mock.timers.enable({apis:["Date"],now});
 const rsa=generateKeyPairSync("rsa",{modulusLength:2048}),issuer="https://horizon.cloudflareaccess.com",aud="horizon";
 const b=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const raw=b({alg:"RS256",kid:"h"})+"."+b({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:now/1000+86400});
 const token=raw+"."+sign("RSA-SHA256",Buffer.from(raw),rsa.privateKey).toString("base64url");
 const env={PRACTICE_DB:db,PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",PRACTICE_ADMIN_ACTIONS:"enabled",
  ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fake",
  STRIPE_WEBHOOK_SECRET:"whsec_fake",RESEND_API_KEY:"re_fake",
  GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:"share-to@service.example",private_key:rsa.privateKey.export({format:"pem",type:"pkcs8"})})};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 const events=new Map();
 t.mock.method(globalThis,"fetch",async(url,init={})=>{
  url=String(url);
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...rsa.publicKey.export({format:"jwk"}),kid:"h"}]});
  if(url.includes("oauth2.googleapis.com"))return Response.json({access_token:"fixture"});
  if(url.includes("/events?"))return Response.json({items:[...events.values()]});
  if(url.endsWith("/freeBusy"))return Response.json({calendars:Object.fromEntries(JSON.parse(init.body).items.map(({id})=>[id,{busy:[]}]))});
  if(url.endsWith("/events")&&init.method==="POST"){const e=JSON.parse(init.body);events.set(e.id,e);return Response.json(e);}
  if(url.includes("/events/")){const id=decodeURIComponent(url.split("/events/")[1].split("?")[0]);return events.has(id)?Response.json(events.get(id)):Response.json({},{status:404});}
  if(url==="https://api.resend.com/emails")return Response.json({id:"mail"});
  throw Error("Unexpected fetch "+url);
 });
 const headers={"Cf-Access-Jwt-Assertion":token};
 return {env,headers,token,events};
}

test("the default horizon is 26 weeks and admin calendar dates stay open through February",()=>{
 assert.equal(DEFAULT_BOOKING_WEEKS,26);
 const range=quickRange(now,feb1,"week");
 assert.equal(range.first,feb1);
 assert.equal(range.max,"2027-06-29");
 assert.ok(range.days.includes(feb1));
 const day=quickRange(now,feb22,"day");
 assert.equal(day.first,feb22);
 const html=quickBookingCalendar(day,[feb22Slot],"proof");
 assert.match(html,/quickDate=2027-02-22/);
 assert.match(html,/name="slot" value="2027-02-22T18:00:00.000Z"/);
 assert.equal(quickRange(now,"2027-02-01","day").first,"2027-02-01");
 assert.equal(quickRange(now,"2027-07-01","day").first,"2026-12-30");
});

test("February 22 remains a valid staff opening under the existing hour rules",()=>{
 assert.equal(adminFlexibleSlot(Date.parse(feb22Slot),[],now,90*60000,182),true);
 assert.equal(adminFlexibleSlot(Date.parse("2027-02-22T16:00:00.000Z"),[],now,90*60000,182),false);
 assert.equal(adminFlexibleSlot(Date.parse("2027-02-25T18:00:00.000Z"),[],now,90*60000,182),false);
 assert.equal(adminFlexibleSlot(Date.parse("2027-02-22T00:00:00.000Z"),[],now,90*60000,182),false);
});

test("saving a shorter horizon keeps the setting and the calendar follows it",async()=>{
 const {db}=dbMock();
 assert.deepEqual(await readBookingHorizon(db),{weeks:26,days:182});
 assert.deepEqual(await saveBookingHorizon(db,8),{weeks:8,days:56});
 assert.deepEqual(await readBookingHorizon(db),{weeks:8,days:56});
 assert.equal(await saveBookingHorizon(db,3),null);
 const range=quickRange(now,"2027-03-01","day",56);
 assert.equal(range.first,"2026-12-30");
 assert.equal(quickRange(now,feb22,"day",56).first,feb22);
});

test("Google free/busy is chunked and merged across a six-month window",async t=>{
 const calls=[];
 t.mock.method(globalThis,"fetch",async(url,init={})=>{
  if(String(url).includes("oauth2"))return Response.json({access_token:"fixture"});
  const body=JSON.parse(init.body);calls.push(body);
  const start=Date.parse(body.timeMin),end=Date.parse(body.timeMax);
  assert.ok(end-start<=60*86400000+1000);
  return Response.json({calendars:{[body.items[0].id]:{busy:[{start:new Date(start+3600000).toISOString(),end:new Date(start+7200000).toISOString()}]}}});
 });
 const from=now,to=now+182*86400000;
 const busy=await googleBusyWindows({GOOGLE_SERVICE_ACCOUNT_JSON:"{}"},async()=>"token",["cal@example.invalid"],from,to);
 assert.ok(calls.length>=3);
 assert.equal(busy.length,calls.length);
});

test("admin can open February 1 and book February 22, and the public calendar lists months ahead",async t=>{
 const {db,sql}=dbMock();
 sql.exec("INSERT INTO clients(id,name,email) VALUES('alpha','Jordan Sample','jordan@example.test')");
 const {env,headers}=adminEnv(t,db);
 const admin=await worker.fetch(new Request(origin+"/admin?quickDate=2027-02-01&quickView=day",{headers}),env);
 assert.equal(admin.status,200);
 const page=await admin.text();
 assert.match(page,/data-calendar-date="2027-02-01"/);
 assert.match(page,/name="slot" value="2027-02-01T18:00:00.000Z"/);
 assert.match(page,/Booking horizon/);
 const feb22Page=await worker.fetch(new Request(origin+"/admin?quickDate=2027-02-22&quickView=day",{headers}),env);
 assert.equal(feb22Page.status,200);
 const feb22Html=await feb22Page.text();
 assert.match(feb22Html,/data-calendar-date="2027-02-22"/);
 assert.match(feb22Html,/name="slot" value="2027-02-22T18:00:00.000Z"/);

 const settings=await worker.fetch(new Request(origin+bookingHorizonPath,{headers}),env);
 assert.equal(settings.status,200);
 const settingsHtml=await settings.text();
 assert.match(settingsHtml,/26 weeks/);
 const proof=settingsHtml.match(/name="proof" value="([^"]+)"/)[1];
 const saved=await worker.fetch(new Request(origin+bookingHorizonPath,{method:"POST",headers:{...headers,Origin:origin},body:new URLSearchParams({proof,weeks:"26"})}),env);
 assert.equal(saved.status,303);

 const availability=await worker.fetch(new Request(origin+"/api/booking/availability?days=full"),env);
 assert.equal(availability.status,200);
 const data=await availability.json();
 assert.equal(data.horizonDays,182);
 assert.ok(data.slots.includes(feb22Slot));
 assert.ok(data.slots.some(slot=>slot.startsWith("2027-04-")||slot.startsWith("2027-05-")||slot.startsWith("2027-06-")));

 const started=Date.now();
 const wide=await worker.fetch(new Request(origin+"/api/booking/availability?days=full"),env);
 assert.equal(wide.status,200);
 assert.ok(Date.now()-started<1500);

 const signed=async payload=>{
  const {signAdminForm}=await import("../src/admin-action-forms.mjs");
  return signAdminForm(new Request(origin,{headers}),payload);
 };
 const review=await worker.fetch(new Request(origin+"/admin/actions/quick-review",{method:"POST",headers:{...headers,Origin:origin},body:new URLSearchParams({clientId:"alpha",proof:await signed({action:"quick-review",slot:feb22Slot})})}),env);
 assert.equal(review.status,200);
 const confirmProof=(await review.text()).match(/name="proof" value="([^"]+)"/)[1];
 const booked=await worker.fetch(new Request(origin+"/admin/actions/quick-confirm",{method:"POST",headers:{...headers,Origin:origin},body:new URLSearchParams({package:"none",proof:confirmProof})}),env);
 assert.equal(booked.status,200);
 assert.match(await booked.text(),/Appointment confirmed/);
 assert.equal(sql.prepare("SELECT starts_at FROM practice_manual_visits WHERE client_id='alpha'").get().starts_at,feb22Slot);
});

test("the public booking page no longer hard-codes a 90-day horizon",()=>{
 const html=readFileSync(new URL("../public/book/index.html",import.meta.url),"utf8");
 const pack=readFileSync(new URL("../public/book/package/flow.js",import.meta.url),"utf8");
 assert.match(html,/availability\?days=full/);
 assert.doesNotMatch(html,/horizonDays!==90/);
 assert.match(pack,/days=full/);
 assert.doesNotMatch(pack,/90\*86400000/);
});

test("loadQuickCalendarRange keeps an explicit February date",async()=>{
 const result=await loadQuickCalendarRange(now,feb1,"day",async()=>[]);
 assert.equal(result.range.first,feb1);
});
