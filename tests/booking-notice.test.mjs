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
  const r=await lock.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan,start:new Date(start).toISOString(),name:"Fixture Visitor",email:"fixture@example.invalid",phone:"5035550123"})}));
  assert.equal(r.status,409);assert.equal((await r.json()).reason,"minimum_notice");
 }
});
