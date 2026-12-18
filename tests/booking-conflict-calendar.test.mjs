import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker,{BookingLock} from "../worker.js";
import {parseConflictCalendarId} from "../src/booking-conflict-calendar.mjs";

const origin="https://masonpalmer.co",path="/admin/calendar/conflicts";
const conflict="owner@example.invalid";
const today=Date.parse("2026-12-26T20:00:00Z"),slot="2026-12-28T18:00:00.000Z";
const settings=(t)=>{
 const sql=new DatabaseSync(":memory:");
 const db={prepare:q=>({bind:(...args)=>({first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>sql.prepare(q).run(...args)})})};
 const rsa=generateKeyPairSync("rsa",{modulusLength:2048}),issuer="https://calendar-fixture.cloudflareaccess.com",aud="calendar-fixture";
 const b=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const raw=b({alg:"RS256",kid:"test"})+"."+b({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:Date.now()/1000+86400*7});
 const token=raw+"."+sign("RSA-SHA256",Buffer.from(raw),rsa.privateKey).toString("base64url");
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fake",
  STRIPE_WEBHOOK_SECRET:"whsec_fake",RESEND_API_KEY:"re_fake",GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:"share-to@service.example",private_key:rsa.privateKey.export({format:"pem",type:"pkcs8"})})};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 let state="denied";
 const scopes=[],queries=[];
 t.mock.method(globalThis,"fetch",async(url,init={})=>{
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...rsa.publicKey.export({format:"jwk"}),kid:"test"}]});
  if(url.includes("oauth2.googleapis.com")){
   scopes.push(JSON.parse(Buffer.from(init.body.get("assertion").split(".")[1],"base64url").toString()).scope);
   return Response.json({access_token:"fixture"});
  }
  if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[]});
  if(url.endsWith("/freeBusy")){
   const ids=JSON.parse(init.body).items.map(x=>x.id);queries.push(ids);
   const results={[ids[0]]:{busy:[]}};
   if(ids[1])results[ids[1]]=state==="denied"?{errors:[{reason:"notFound"}]}:{busy:[{start:slot,end:"2026-12-28T19:00:00Z",summary:"private title"}]};
   return Response.json({calendars:results});
  }
  if(url.includes("/prices/"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time"});
  assert.fail("No Google calendar event or booking should be created.");
 });
 const admin=(payload,from=origin,authenticated=true)=>worker.fetch(new Request(origin+path,{
  method:payload?"POST":"GET",headers:{...(authenticated?{"Cf-Access-Jwt-Assertion":token}:{}),...(payload?{Origin:from}:{})},
  body:payload?new URLSearchParams(payload):undefined
 }),env);
 return {env,admin,scopes,queries,allow:()=>{state="allowed";},deny:()=>{state="denied";}};
};
test("owner can activate a verified free/busy calendar; conflict hides public slots and rejects checkout before payment",async t=>{
 t.mock.timers.enable({apis:["Date"],now:today});
 const {env,admin,scopes,queries,allow,deny}=settings(t);
 assert.equal((await admin(null,origin,false)).status,403);
 const open=await admin(),screen=await open.text(),proof=screen.match(/name="proof" value="([^"]+)"/)[1];
 assert.match(screen,/share-to@service\.example/);
 assert.doesNotMatch(screen,/PRIVATE KEY|private title/);
 const input={proof,mode:"connect",calendar_id:"https://calendar.google.com/calendar/embed?src="+encodeURIComponent(conflict)};
 assert.equal((await admin(input,"https://other.example")).status,403);
 assert.equal((await admin(input)).status,409);
 assert.match(await (await admin()).text(),/No extra calendar connected/);
 const available=()=>worker.fetch(new Request(origin+"/api/booking/availability"),env);
 const before=await available();
 assert.equal(before.status,200);
 assert.ok((await before.json()).slots.includes(slot));
 assert.equal(queries.at(-1).length,1);
 allow();
 assert.equal((await admin(input)).status,303);
 assert.equal(scopes.at(-1),"https://www.googleapis.com/auth/calendar.events.freebusy");
 const after=await available(),visible=await after.text();
 assert.equal(after.status,200);
 assert.ok(!JSON.parse(visible).slots.includes(slot));
 assert.doesNotMatch(visible,/owner@example|private title/);
 assert.equal(queries.at(-1)[1],conflict);
 const checkout=await worker.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",body:JSON.stringify({
  plan:"single",first:"Calendar",last:"Fixture",email:"fixture@example.invalid",phone:"5035550112",start:slot
 })}),env);
 assert.equal(checkout.status,409);
 assert.deepEqual(await checkout.json(),{error:"taken"});
 deny();
 assert.equal((await available()).status,503);
 const next=(await (await admin()).text()).match(/name="proof" value="([^"]+)"/)[1];
 assert.equal((await admin({proof:next,mode:"disconnect"})).status,303);
 assert.ok((await (await available()).json()).slots.includes(slot));
});

test("a pasted calendar link identifies one calendar without fetching or accepting private iCal URLs",()=>{
 assert.equal(parseConflictCalendarId(conflict),conflict);
 assert.equal(parseConflictCalendarId("https://calendar.google.com/calendar/u/0?cid="+Buffer.from(conflict).toString("base64url")),conflict);
 for(const bad of [
 "https://calendar.google.com.evil.invalid/calendar/embed?src="+conflict,
 "https://calendar.google.com/calendar/ical/"+conflict+"/private-123/basic.ics",
 "https://calendar.google.com/calendar/embed?src="+conflict+"&src=other@example.invalid",
 "https://calendar.google.com/calendar/event?eid=123"
 ])assert.equal(parseConflictCalendarId(bad),"");
});
