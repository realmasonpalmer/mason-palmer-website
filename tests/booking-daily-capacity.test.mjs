import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {wallTime} from "../src/admin-calendar-blocks.mjs";
import {capacityBlocks,dailyCapacityWindows} from "../src/booking-daily-capacity.mjs";
import app,{BookingLock} from "../worker.js";

const DAY=86400000, HOUR=3600000;
const fixture=()=>{
 const db=new DatabaseSync(":memory:");
 db.exec(`CREATE TABLE practice_bookings(id TEXT PRIMARY KEY,starts_at TEXT,cancelled_at TEXT);
 CREATE TABLE practice_manual_visits(id TEXT PRIMARY KEY,starts_at TEXT,state TEXT,cancelled_at TEXT);
 CREATE TABLE practice_invite_checkout(event_id TEXT,starts_at TEXT);
 CREATE TABLE practice_schedule_actions(booking_id TEXT,kind TEXT,status TEXT,target_start TEXT);
 CREATE TABLE practice_manual_schedule_actions(visit_id TEXT,kind TEXT,state TEXT,target_start TEXT);`);
 const d1={prepare(q){
  const stmt=args=>({all:async()=>({results:db.prepare(q).all(...args)}),first:async()=>db.prepare(q).get(...args),run:async()=>({meta:db.prepare(q).run(...args)})});
  return {...stmt([]),bind:(...args)=>stmt(args)};
 }};
 return {db,d1};
};
const event=(id,start,booking="hold",status="tentative")=>({id,status,start:{dateTime:start},extendedProperties:{private:{booking}}});

test("Pacific-day capacity combines promotions, staff, purchases, holds and pending moves without duplicating a visit",async()=>{
 const {db,d1}=fixture();
 const day="2027-03-14", first=wallTime(day,"00:00"),next=wallTime("2027-03-15","00:00");
 assert.equal(Date.parse(next)-Date.parse(first),23*HOUR);
 const at=h=>wallTime(day,h);
 db.prepare("INSERT INTO practice_bookings VALUES (?,?,NULL)").run("paid",at("09:00"));
 db.prepare("INSERT INTO practice_bookings VALUES (?,?,?)").run("cancelled",at("12:00"),at("08:00"));
 db.prepare("INSERT INTO practice_manual_visits VALUES (?,?,?,NULL)").run("manual",at("10:00"),"confirmed");
 db.prepare("INSERT INTO practice_manual_visits VALUES (?,?,?,NULL)").run("released",at("13:00"),"released");
 db.prepare("INSERT INTO practice_invite_checkout VALUES (?,?)").run("promo",at("11:00"));
 db.prepare("INSERT INTO practice_invite_checkout VALUES (?,?)").run("cancelled",at("12:00"));
 db.prepare("INSERT INTO practice_manual_schedule_actions VALUES (?,?,?,?)").run("manual","move","pending",at("15:00"));
 db.prepare("INSERT INTO practice_schedule_actions VALUES (?,?,?,?)").run("move","reschedule","pending",at("16:00"));
 const env={PRACTICE_DB:d1};
 let cursor=0;
 const gcal=async(_e,path)=>{
  const params=new URLSearchParams(path.slice(1));assert.equal(params.get("timeMin"),first);
  assert.equal(params.get("timeMax"),next);
  assert.equal(params.get("fields"),"nextPageToken,items(id,status,start(dateTime),extendedProperties(private))");
  assert.equal(params.get("pageToken"),cursor%2?"next":null);
  return cursor++%2?{items:[event("promo",at("11:00")),event("ignore",at("06:00"),null,"confirmed")]}:
    {nextPageToken:"next",items:[event("paid",at("09:00"),"paid","confirmed"),event("cancelled",at("12:00"),"paid","cancelled")]};
 };
 const from=Date.parse(at("09:30")),to=Date.parse(at("12:30"));
 let cap=await dailyCapacityWindows(env,from,to,gcal);
 assert.equal(cap.length,1);
 assert.equal(capacityBlocks(cap[0],Date.parse(first)-1),false);
 assert.equal(capacityBlocks(cap[0],Date.parse(first)),true);
 assert.equal(capacityBlocks(cap[0],Date.parse(next)),false);
 assert.deepEqual(await dailyCapacityWindows(env,from,to,gcal,{excludeId:"move"}),[]);
 assert.deepEqual(await dailyCapacityWindows(env,from,to,gcal,{exemptStart:at("10:00")}),[]);
 db.prepare("UPDATE practice_schedule_actions SET status='rejected'").run();
 cap=await dailyCapacityWindows(env,from,to,gcal);
 assert.deepEqual(cap,[]);
 await assert.rejects(dailyCapacityWindows(env,from,to,async()=>null),/daily_capacity_calendar_unavailable/);
});

test("real availability and serialized checkout refuse a fifth visit, then allow booking after a hold is released",async t=>{
 const {db,d1}=fixture();
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
 const now=Date.now(), future=now+14*DAY;
 const fmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});
 const dow=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short"});
 const date=Array.from({length:7},(_,i)=>new Date(future+i*DAY)).find(x=>["Mon","Tue","Wed"].includes(dow.format(x)));
 const day=fmt.format(date), at=h=>wallTime(day,h);
 for(let i=0;i<3;i++)db.prepare("INSERT INTO practice_manual_visits VALUES (?,?,?,NULL)").run("manual-"+i,at("0"+(7+i)+":00"),"confirmed");
 const env={PRACTICE_DB:d1,STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"rk_live_FAKE",STRIPE_WEBHOOK_SECRET:"whsec_FAKE",RESEND_API_KEY:"re_FAKE",
   GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"calendar@example.invalid"})};
 const lock=new BookingLock(null,env),origin="https://masonpalmer.co";
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const events=new Map(), stripe=new Map();
 t.mock.method(globalThis,"fetch",async (url,init={})=>{
  const u=new URL(url);
  if(u.hostname==="oauth2.googleapis.com")return Response.json({access_token:"fixture"});
  if(u.pathname.endsWith("/freeBusy")){
   const {items}=JSON.parse(init.body);
   return Response.json({calendars:Object.fromEntries(items.map(x=>[x.id,{busy:[...events.values()].map(e=>({start:e.start.dateTime,end:e.end.dateTime}))}]))});
  }
  if(u.pathname.endsWith("/events")&&init.method==="GET")return Response.json({items:[...events.values()]});
  if(u.pathname.endsWith("/events")&&init.method==="POST"){
   const e=JSON.parse(init.body);events.set(e.id,e);return Response.json(e);
  }
  if(u.pathname.includes("/events/")){
   const id=u.pathname.split("/").at(-1),e=events.get(id);
   if(!e)return new Response(null,{status:404});
   if(init.method==="PATCH")Object.assign(e,JSON.parse(init.body));
   if(init.method==="DELETE"){events.delete(id);return new Response(null,{status:204});}
   return Response.json(e);
  }
  if(u.pathname.includes("/prices/"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time",recurring:null});
  if(u.pathname.endsWith("/checkout/sessions")&&init.method==="POST"){
   const id="cs_live_fixture"+(stripe.size+1), session={id,url:"https://checkout.stripe.com/c/pay/"+id,status:"open",payment_status:"unpaid"};
   stripe.set(id,session);return Response.json(session);
  }
  if(u.pathname.includes("/checkout/sessions/")){
   const parts=u.pathname.split("/"), session=stripe.get(parts.at(-1)==="expire"?parts.at(-2):parts.at(-1));
   if(!session)assert.fail("Unknown fixture Stripe checkout");
   if(parts.at(-1)==="expire")session.status="expired";
   return Response.json(session);
  }
  assert.fail("Unexpected fixture route: "+u.hostname+u.pathname);
 });
 const home=async()=>app.fetch(new Request(origin+"/api/booking/availability?days=90"),env,{});
 const checkout=start=>lock.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",
   body:JSON.stringify({plan:"single",first:"Sample",last:"Client",email:"client@example.invalid",phone:"5035550123",start})}));
 const first=at("12:00"),second=at("14:00");
 let r=await home();assert.equal(r.status,200);assert.ok((await r.json()).slots.includes(first));
 const responses=await Promise.all([checkout(first),checkout(second)]);
 assert.deepEqual(responses.map(x=>x.status),[200,409]);
 assert.equal(stripe.size,1);
 r=await home();assert.equal(r.status,200);assert.ok(!(await r.json()).slots.includes(second));
 const id=events.keys().next().value;
 assert.equal((await lock.fetch(new Request(origin+"/api/booking/release",{method:"POST",body:JSON.stringify({event:id})}))).status,200);
 assert.equal(events.size,0);
 assert.equal((await checkout(second)).status,200);
});
