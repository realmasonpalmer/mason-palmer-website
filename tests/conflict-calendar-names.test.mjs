import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import worker,{BookingLock} from "../worker.js";
import {subtractWindows} from "../src/booking-conflict-calendar.mjs";
const origin="https://masonpalmer.co",conflict="owner@example.invalid",appointment="a".repeat(32);
function setup(t){
 t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-14T17:00:00Z")});
 const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
 for(const f of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])sql.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));
 sql.exec(`CREATE TABLE practice_booking_conflict_calendar(id INTEGER PRIMARY KEY,calendar_id TEXT NOT NULL);INSERT INTO practice_booking_conflict_calendar VALUES(1,'${conflict}');
  INSERT INTO clients(id,email,name) VALUES('c1','c1@example.invalid','Sample Client');INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p1','c1','cs_x','single',1);
  INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('${appointment}','c1','p1','2026-12-15T18:00:00.000Z','confirmed');`);
 const wrap=(q,a=[])=>({bind:(...b)=>wrap(q,b),first:async()=>sql.prepare(q).get(...a)??null,all:async()=>({results:sql.prepare(q).all(...a)}),run:async()=>/^\s*(SELECT|PRAGMA|WITH)/i.test(q)?{results:sql.prepare(q).all(...a)}:{meta:{changes:sql.prepare(q).run(...a).changes}}});
 const rsa=generateKeyPairSync("rsa",{modulusLength:2048}),issuer="https://names.cloudflareaccess.com",b=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const raw=b({alg:"RS256",kid:"n"})+"."+b({iss:issuer,aud:["names"],email:"hello@masonpalmer.co",exp:Date.now()/1000+3600}),token=raw+"."+sign("RSA-SHA256",Buffer.from(raw),rsa.privateKey).toString("base64url");
 const env={PRACTICE_DB:{prepare:q=>wrap(q)},ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:"names",PRACTICE_QUICK_BOOKING:"enabled",STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fake",STRIPE_WEBHOOK_SECRET:"whsec_fake",RESEND_API_KEY:"re_fake",
  GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:"share-to@service.example",private_key:rsa.privateKey.export({format:"pem",type:"pkcs8"})})};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 const w={role:"reader",status:200,calls:[],items:[],busy:[],pages:null};
 t.mock.method(globalThis,"fetch",async(url,init={})=>{
  url=String(url);
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...rsa.publicKey.export({format:"jwk"}),kid:"n"}]});
  if(url.includes("oauth2.googleapis.com")){w.scope=JSON.parse(Buffer.from(init.body.get("assertion").split(".")[1],"base64url")).scope;return Response.json({access_token:"fixture"});}
  if(url.includes("/calendars/"+encodeURIComponent(conflict)+"/events?")){
   w.calls.push(new URL(url));assert.equal(init.method??"GET","GET","the conflict calendar is only ever read");
   if(w.status!==200)return Response.json({}, {status:w.status});
   const page=w.pages?.[w.calls.length-1];
   return Response.json({accessRole:w.role,items:w.items,...page});
  }
  if(url.includes("/events?"))return Response.json({items:[]});
  if(url.endsWith("/freeBusy"))return Response.json({calendars:Object.fromEntries(JSON.parse(init.body).items.map(({id})=>[id,{busy:id===conflict?w.busy:[]}]))});
  if(url.includes("/prices/"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time"});
  throw Error("Unexpected fetch "+url);
 });
 w.page=async(path="/admin?quickDate=2026-12-15&quickView=week",auth=true)=>{const r=await worker.fetch(new Request(origin+path,{headers:auth?{"Cf-Access-Jwt-Assertion":token}:{}}),env);w.last=r.status;return await r.text();};
 return w;
}
const at=(start,end,summary,extra={})=>({id:summary||"x",summary,status:"confirmed",start:{dateTime:start},end:{dateTime:end},...extra});
test("conflict calendar events show by name to the owner and never to the public",async t=>{
 const w=setup(t);
 w.items=[at("2026-12-15T21:00:00Z","2026-12-15T22:00:00Z","Dentist <b>& co</b>"),
  at("2026-12-16T04:00:00Z","2026-12-16T05:00:00Z","Evening rehearsal"),
  at("2026-12-16T18:00:00Z","2026-12-16T19:00:00Z","Optional talk",{transparency:"transparent"}),
  at("2026-12-16T20:00:00Z","2026-12-16T21:00:00Z",undefined,{visibility:"private"}),
  at("2026-12-16T22:00:00Z","2026-12-16T23:00:00Z","Declined lunch",{attendees:[{self:true,responseStatus:"declined"}]}),
  at("2026-12-15T18:00:00Z","2026-12-15T19:30:00Z","Massage invite copy",{iCalUID:appointment+"@google.com"}),
  {id:"bday",summary:"Sam’s birthday",transparency:"transparent",start:{date:"2026-12-15"},end:{date:"2026-12-16"}},
  {id:"trip",summary:"Beach trip",start:{date:"2026-12-17"},end:{date:"2026-12-19"}},
  {id:"wl",summary:"Home office",eventType:"workingLocation",transparency:"transparent",start:{date:"2026-12-15"},end:{date:"2026-12-16"}}];
 w.busy=[["2026-12-15T18:00:00Z","2026-12-15T19:30:00Z"],["2026-12-15T21:00:00Z","2026-12-15T22:00:00Z"],["2026-12-16T04:00:00Z","2026-12-16T05:00:00Z"],["2026-12-16T20:00:00Z","2026-12-16T21:00:00Z"],["2026-12-17T08:00:00Z","2026-12-19T08:00:00Z"]].map(([start,end])=>({start,end}));
 const html=await w.page();assert.equal(w.last,200);
 assert.match(html,/<strong>Dentist &lt;b&gt;&amp; co&lt;\/b&gt;<\/strong><small>1:00 PM–2:00 PM<\/small>/);
 assert.match(html,/<strong>Evening rehearsal<\/strong><small>8:00 PM–9:00 PM/);
 assert.match(html,/is-free"[^>]*><strong>Optional talk<\/strong><small>10:00 AM–11:00 AM · Free/);
 assert.match(html,/<strong>Private event<\/strong>/);
 assert.equal(html.match(/<strong>Beach trip<\/strong><small>All day/g)?.length,2);
 assert.match(html,/class="quick-all-day"><span title="Sam’s birthday">/);
 assert.match(html,/Sample Client/);assert.doesNotMatch(html,/Massage invite copy|Declined lunch|Home office|<strong>Busy<\/strong>|busy times only/);
 assert.equal(w.scope.includes("calendar"),true);
 assert.doesNotMatch(w.calls[0].searchParams.get("fields"),/description|location|email/);
 const count=w.calls.length,publicSlots=await w.page("/api/booking/availability",false);
 assert.equal(w.last,200);assert.equal(w.calls.length,count,"public availability never asks for names");
 assert.doesNotMatch(publicSlots,/Dentist|birthday|Beach/);
 assert.ok(!JSON.parse(publicSlots).slots.includes("2026-12-15T21:00:00.000Z"));
 await w.page("/admin?quickDate=2026-12-15",false);assert.equal(w.last,403);
});
test("free/busy-only sharing or a failed lookup keeps Busy blocks and says why",async t=>{
 const w=setup(t);w.busy=[{start:"2026-12-15T21:00:00Z",end:"2026-12-15T22:00:00Z"}];w.items=[at("2026-12-15T21:00:00Z","2026-12-15T22:00:00Z",undefined)];
 w.role="freeBusyReader";let html=await w.page();
 assert.match(html,/<strong>Busy<\/strong><small>1:00 PM–2:00 PM/);assert.match(html,/Showing busy times only/);
 assert.match(await w.page("/admin/calendar/conflicts"),/change the sharing below to <strong>See all event details/);
 w.status=500;html=await w.page();assert.match(html,/<strong>Busy<\/strong>/);assert.match(html,/names couldn’t load/);
 w.status=200;w.role="reader";assert.match(await w.page("/admin/calendar/conflicts"),/Event names are showing/);
});
test("long calendars are read page by page",async t=>{
 const w=setup(t);w.pages=[{items:[at("2026-12-15T21:00:00Z","2026-12-15T22:00:00Z","First page")],nextPageToken:"two"},{items:[at("2026-12-16T21:00:00Z","2026-12-16T22:00:00Z","Second page")]}];
 const html=await w.page();assert.match(html,/First page/);assert.match(html,/Second page/);assert.equal(w.calls[1].searchParams.get("pageToken"),"two");
});
test("busy time not covered by a named event is kept",()=>{
 assert.deepEqual(subtractWindows([[0,10],[20,30]],[[2,4],[25,40]]),[[0,2],[4,10],[20,25]]);
});
