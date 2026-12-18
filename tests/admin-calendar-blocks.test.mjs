import test from "node:test";
import assert from "node:assert/strict";
import {buildTimeBlock,saveTimeBlock,removeTimeBlock,timeBlockControl,timeBlockList} from "../src/admin-calendar-blocks.mjs";
import {quickBookingCalendar,quickRange} from "../src/admin-quick-booking.mjs";

const now=Date.parse("2026-12-13T20:00Z");
const id="8c1636342cda430c94883ff0782d32e5";
const fields=(v={})=>new URLSearchParams({day:"2026-12-15",mode:"hours",start:"09:00",end:"11:30",...v});
const req=new Request("https://masonpalmer.co/admin",{headers:{"Cf-Access-Jwt-Assertion":"fixture"}});
test("Block time sits above the calendar grid with selected date and an all-day option",async()=>{
 const range=quickRange(now,"2026-12-15","week");
 const control=await timeBlockControl(req,range);
 const {calendar}=quickBookingCalendar(range,[],"other",true,{blockControl:control});
 assert.ok(calendar.indexOf("<summary>Block time")<calendar.indexOf('aria-label="Booking calendar controls"'));
 assert.match(control,/name="day" value="2026-12-15"/);
 assert.match(control,/<option value="day">All day/);
 assert.match(control,/action="\/admin\/actions\/time-block"/);
});
test("the requested hours use Pacific offsets and a full day has an exclusive end",()=>{
 const t=buildTimeBlock(fields(),now);
 assert.deepEqual(t,{
  day:"2026-12-15",start:{dateTime:"2026-12-15T17:00:00.000Z",timeZone:"America/Los_Angeles"},
  end:{dateTime:"2026-12-15T19:30:00.000Z",timeZone:"America/Los_Angeles"}
 });
 assert.deepEqual(buildTimeBlock(fields({mode:"day",day:"2026-12-16",start:"",end:""}),now),
  {day:"2026-12-16",start:{date:"2026-12-16"},end:{date:"2026-12-17"}});
 assert.equal(buildTimeBlock(fields({end:"08:30"}),now),null);
 assert.equal(buildTimeBlock(fields({day:"2026-02-30"}),now),null);
 const spring=Date.parse("2026-03-01T20:00Z"),fall=Date.parse("2026-10-25T20:00Z");
 assert.equal(buildTimeBlock(fields({day:"2026-03-08",start:"02:30",end:"03:30"}),spring),null);
 assert.equal(buildTimeBlock(fields({day:"2026-11-01",start:"01:30",end:"02:30"}),fall),null);
});
test("a saved block is private, busy, retried once, and removable without touching appointments",async()=>{
 let event=null,posts=0,deletes=0;
 const gcal=async(_env,path,method="GET",data,opts={})=>{
  if(path.startsWith("?"))return {items:[event]};
  if(method==="POST"){posts++;event={...data,etag:"valid-version"};return event;}
  if(method==="DELETE"){assert.equal(opts.ifMatch,"valid-version");deletes++;event=null;return {};}
  return event;
 };
 assert.equal(await saveTimeBlock({},gcal,fields(),id,now),"2026-12-15");
 assert.equal(await saveTimeBlock({},gcal,fields(),id,now),"2026-12-15");
 assert.equal(posts,1);
 assert.equal(event.transparency,"opaque");
 assert.equal(event.visibility,"private");
 assert.equal(event.summary,"Blocked time");
 assert.doesNotMatch(JSON.stringify(event),/attendees/);
 assert.match(await timeBlockList(req,{},gcal,"2026-12-15"),/9:00 AM to 11:30 AM/);
 assert.equal(await removeTimeBlock({},gcal,id),true);
 assert.equal(deletes,1);
 event={id,etag:"other-client-event"};
 assert.equal(await removeTimeBlock({},gcal,id),false);
 assert.equal(deletes,1);
 await assert.rejects(saveTimeBlock({},gcal,fields(),id,now),/not_confirmed/);
});

test("Google may omit default opaque; named blocks preserve descriptions and replay safely",async()=>{
 let event,posts=0;
 const fake=async(_env,path,method,data)=>{
  if(path.startsWith("?"))return {items:[event]};
  if(method==="POST"){posts++;const {transparency,...rest}=data;assert.equal(transparency,"opaque");event={...rest,etag:"v1"};}
  return event;
 };
 const input=fields({start:"13:30",end:"14:30",name:"Lunch & admin",description:"Private <notes>\nSecond line"});
 assert.equal(await saveTimeBlock({},fake,input,id,now),"2026-12-15");
 assert.equal(await saveTimeBlock({},fake,input,id,now),"2026-12-15");assert.equal(posts,1);
 assert.equal(event.start.dateTime,"2026-12-15T21:30:00.000Z");
 assert.equal(event.description,"Private <notes>\nSecond line");assert.equal(event.visibility,"private");
 const html=await timeBlockList(req,{},fake,"2026-12-15");
 assert.match(html,/Lunch &amp; admin/);assert.match(html,/Private &lt;notes&gt;/);
 assert.match(await timeBlockControl(req,quickRange(now,"2026-12-15","day")),/textarea name="description"/);
 event.transparency="transparent";
 await assert.rejects(saveTimeBlock({},fake,input,id,now),/not_confirmed/);
});
