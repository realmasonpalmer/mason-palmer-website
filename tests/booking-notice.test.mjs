import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const text=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {onlineSlotOk,onlineFlexibleSlot,slotOk,adminFlexibleSlot,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(text+"\nexport { onlineSlotOk, onlineFlexibleSlot, slotOk, adminFlexibleSlot };").toString("base64"));
const origin="https://masonpalmer.co";
const start=Date.parse("2026-12-09T18:00:00Z"); // Wednesday at 10 a.m. Pacific
const day=24*3600000;
test("public 60/90-minute booking and flexible invites require a full 24 hours, unlike admin",()=>{
 for(const minutes of [60,90]){
  assert.equal(onlineSlotOk(start,[],start-day,30,minutes*60000),true);
  assert.equal(onlineSlotOk(start,[],start-day+1,30,minutes*60000),false);
 }
 for(const minutes of [30,60,90]){
  assert.equal(onlineFlexibleSlot(start,[],start-day,minutes*60000),true);
  assert.equal(onlineFlexibleSlot(start,[],start-day+1,minutes*60000),false);
  assert.equal(adminFlexibleSlot(start,[],start-2*3600000,minutes*60000),true);
 }
 assert.equal(slotOk(start,[],start-2*3600000),true);
});
test("a stale under-24-hour request cannot open Stripe checkout even if it submits a valid slot",async t=>{
 t.mock.timers.enable({apis:["Date"],now:start-day+1});
 t.mock.method(globalThis,"fetch",()=>{assert.fail("short-notice checkout must not make provider calls");});
 const env={BOOKING_LOCK:{},STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"sk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",GOOGLE_SERVICE_ACCOUNT_JSON:"{}",RESEND_API_KEY:"re_fixture"};
 const lock=new BookingLock(null,env);
 for(const plan of ["single","short-single","6-full","12-3"]){
  const r=await lock.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan,start:new Date(start).toISOString(),first:"Fixture",last:"Visitor",email:"fixture@example.invalid",phone:"5035550123"})}));
  assert.equal(r.status,409);assert.equal((await r.json()).reason,"minimum_notice");
 }
});

test("the temporary closure blocks public dates but not staff, and later dates are available",()=>{
 const now=Date.parse("2026-12-10T17:28:00Z");
 const during=Date.parse("2026-12-16T18:00:00Z");
 const after=Date.parse("2026-12-21T18:00:00Z");
 for(const minutes of [30,60,90]){
  assert.equal(onlineFlexibleSlot(during,[],now,minutes*60000),false);
  assert.equal(onlineFlexibleSlot(after,[],now,minutes*60000),true);
  assert.equal(adminFlexibleSlot(during,[],now,minutes*60000),true);
 }
 assert.equal(onlineSlotOk(during,[],now,90),false);
 assert.equal(onlineSlotOk(after,[],now,90),true);
});

test("a previously displayed time during the closure is rejected before checkout",async t=>{
 const now=Date.parse("2026-12-10T17:28:00Z");
 t.mock.timers.enable({apis:["Date"],now});
 t.mock.method(globalThis,"fetch",()=>{assert.fail("closed dates must not make provider calls");});
 const env={BOOKING_LOCK:{},STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"sk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",GOOGLE_SERVICE_ACCOUNT_JSON:"{}",RESEND_API_KEY:"re_fixture"};
 const r=await new BookingLock(null,env).fetch(new Request(origin+"/api/booking/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan:"single",start:"2026-12-16T18:00:00.000Z",first:"Fixture",last:"Visitor",email:"fixture@example.invalid",phone:"5035550123"})}));
 assert.equal(r.status,409);
 assert.match((await r.json()).error,/unavailable for these dates/);
});

test("the one-day exception offers only sessions contained in Tuesday's Pacific window",()=>{
 const now=Date.parse("2026-12-14T18:00:00Z");
 const t=s=>Date.parse(s);
 const before=t("2026-12-15T19:00:00Z"), open=t("2026-12-15T19:30:00Z");
 const last90=t("2026-12-16T00:00:00Z"), last30=t("2026-12-16T01:00:00Z");
 const wednesday=t("2026-12-16T20:00:00Z");
 assert.equal(onlineSlotOk(before,[],now,90),false);
 assert.equal(onlineSlotOk(open,[],now,90),true);
 assert.equal(onlineSlotOk(open,[],open-day+1,90),false);
 assert.equal(onlineSlotOk(open,[[open,open+1800000]],now,90),false);
 assert.equal(onlineSlotOk(last90,[],now,90),true);
 assert.equal(onlineSlotOk(last90+1800000,[],now,90),false);
 assert.equal(onlineFlexibleSlot(last30,[],now,1800000),true);
 assert.equal(onlineFlexibleSlot(last30,[],now,3600000),false);
 assert.equal(onlineFlexibleSlot(wednesday,[],now,1800000),false);
});

test("Tuesday 3–6 Pacific opens to short-notice public booking without exposing busy or adjacent times",()=>{
 const now=Date.parse("2026-12-15T04:20:00Z");
 const start=Date.parse("2026-12-15T23:00:00Z"), half=30*60000, long=3*half;
 assert.equal(onlineSlotOk(start,[],now,90,long),true);
 assert.equal(onlineFlexibleSlot(start,[],now,half),true);
 assert.equal(onlineSlotOk(start-half,[],now,90,long),false);
 assert.equal(onlineFlexibleSlot(start-half,[],now,half),false);
 const busy=[[start+half,start+2*half]];
 assert.equal(onlineSlotOk(start,busy,now,90,long),false);
 assert.equal(onlineFlexibleSlot(start,busy,now,half),false);
 assert.equal(onlineFlexibleSlot(start,[],start-30*60000,half),false);
 assert.equal(onlineSlotOk(start+3*half,[],now,90,long),false);
 assert.equal(onlineFlexibleSlot(start+5*half,[],now,half),false);
 assert.equal(onlineFlexibleSlot(start+24*3600000,[],now,half),false);
});

 test("December 21–23 reopen on standard hours while conflicts and notice remain enforced",()=>{
 const now=Date.parse("2026-12-17T21:00:00Z");
 for(const d of [21,22,23]){
 const start=Date.parse(`2026-12-${d}T18:00:00Z`);
 assert.equal(onlineSlotOk(start,[],now),true);
 for(const m of [30,60,90]){assert.equal(onlineFlexibleSlot(start,[],now,m*60000),true);assert.equal(onlineFlexibleSlot(start,[[start,start+1800000]],now,m*60000),false);assert.equal(onlineFlexibleSlot(start,[],start-day+1,m*60000),false);}
 }
 assert.equal(onlineSlotOk(Date.parse("2026-12-24T18:00:00Z"),[],now),false);
 });
