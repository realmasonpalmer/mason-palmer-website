import test from 'node:test';
import assert from 'node:assert/strict';
import {quickRange,quickBookingCalendar,quickBookingCalendarCss,loadQuickCalendarRange} from '../src/admin-quick-booking.mjs';
const monday="2026-12-14", now=Date.parse(monday+"T16:00:00Z"), range=quickRange(now,monday,"week");
const open=["2026-12-14T18:00:00.000Z"];
const event={start:'2026-12-14T20:00:00.000Z',end:'2026-12-14T21:30:00.000Z',name:'Drew <Sample>',status:'confirmed',href:'/admin/clients/demo'};
const render=(options)=>quickBookingCalendar(range,open,'demo+proof',true,options);
test('grid shows a signed half-hour start alongside the exact 90-minute appointment',()=>{
 const {calendar,datePicker}=render({appointments:[event]});
 assert.match(calendar,/class="quick-time-grid quick-is-week"/);
 assert.match(calendar,/action="\/admin\/actions\/quick-client" method="post"/);
 assert.match(calendar,/name="proof" value="demo\+proof"/);
 assert.match(calendar,/name="slot" value="2026-12-14T18:00:00.000Z" style="--quick-top:0.00000%;--quick-length:6.25000%/);
 assert.match(calendar,/quick-event .*--quick-top:25.00000%;--quick-length:18.75000%/);
 assert.match(calendar,/12:00 PM–1:30 PM/);
 assert.match(calendar,/Drew &lt;Sample&gt;/);
 assert.match(calendar,/href="\/admin\/clients\/demo"/);
 assert.match(datePicker,/Choose booking date/);
 assert.match(quickBookingCalendarCss,/repeating-linear-gradient/);
});
test('overlapping events display alongside one another without stretching the calendar for external all-day blocks',()=>{
 const busy=[[Date.parse('2026-12-14T08:00:00Z'),Date.parse('2026-12-15T08:00:00Z')]];
 const {calendar}=render({appointments:[{...event,status:'pending'}],busy});
 assert.match(calendar,/--quick-hours:8/);
 assert.match(calendar,/is-busy.*?<strong>Busy<\/strong>/);
 assert.match(calendar,/is-pending.*?--quick-width:50%/);
});
test('safe private links only, canceled events not shown',()=>{
 const {calendar}=render({appointments:[
  {...event,href:'https://example.com/outer'},{...event,href:'/admin/../other'},
  {...event,href:'/admin\\@bad.com'},{...event,name:'Cancelled example',status:'canceled'}]});
 assert.doesNotMatch(calendar,/example.com|\/other|bad.com|Cancelled example/);
});
test('month and day remain independently addressable',()=>{
 const day=quickBookingCalendar(quickRange(now,monday,"day"),open,'proof');
 const month=quickBookingCalendar(quickRange(now,monday,"month"),open,'proof');
 assert.match(day,/--quick-days:1/);
 assert.match(month,/class="quick-month"/);
});

test('an existing 9 AM appointment stays visible before the new opening time',()=>{
 const {calendar}=render({appointments:[{...event,start:'2026-12-14T17:00:00.000Z',end:'2026-12-14T18:30:00.000Z'}]});
 assert.match(calendar,/--quick-hours:9/);
 assert.match(calendar,/9:00 AM–10:30 AM/);
});

test("default week advances after the final appointment ends, not just after Wednesday",async()=>{
 const tueEnd="2026-12-16T02:30:00.000Z",last={...event,start:"2026-12-16T01:30:00.000Z",end:tueEnd};
 const calls=[];
 const read=async r=>{calls.push(r.days[0]);return r.days[0]==="2026-12-14"?[last]:[{...event,start:"2026-12-21T20:00:00.000Z",end:"2026-12-21T21:30:00.000Z"}]};
 let result=await loadQuickCalendarRange(Date.parse(tueEnd)-1,null,null,read);
 assert.equal(result.range.days[0],"2026-12-14");assert.deepEqual(calls,["2026-12-14"]);
 calls.length=0;
 result=await loadQuickCalendarRange(Date.parse(tueEnd),null,null,read);
 assert.equal(result.range.days[0],"2026-12-21");assert.equal(result.range.automatic,true);
 assert.deepEqual(calls,["2026-12-14","2026-12-21"]);
 assert.equal(result.appointments[0].start,"2026-12-21T20:00:00.000Z");
 const {calendar}=quickBookingCalendar(result.range,[],"proof",true,{appointments:result.appointments});
 assert.match(calendar,/Mon, Dec 21 – Sun, Dec 27/);
 assert.match(calendar,/data-calendar-auto="true"/);
 assert.match(calendar,/quickDate=2026-12-15&quickView=week[^"]*"[^>]*>Today/);
 assert.match(calendar,/quickDate=2026-12-15&quickView=week[^"]*" aria-label="Previous dates"/);
});
test("future custom appointments on closed days and ongoing visits keep the current week",async()=>{
 const now=Date.parse("2026-12-18T19:00:00Z");
 const friday={...event,start:"2026-12-18T18:30:00Z",end:"2026-12-18T20:00:00Z"};
 const sunday={...event,start:"2026-12-20T22:00:00Z",end:"2026-12-20T23:30:00Z"};
 for(const appointments of [[friday],[sunday],[{...sunday,status:"pending"}]]){
  const result=await loadQuickCalendarRange(now,null,null,async()=>appointments);
  assert.equal(result.range.days[0],"2026-12-14");
 }
 const result=await loadQuickCalendarRange(now,null,null,async()=>[{...sunday,status:"canceled"}]);
 assert.equal(result.range.days[0],"2026-12-21");
});
test("explicit date and view do not roll; empty week rolls only after usual working hours; unknown records fail safe",async()=>{
 const now=Date.parse("2026-12-18T17:41:00Z"),past={...event};
 for(const [date,view] of [["2026-12-18","week"],[null,"day"],[null,"month"]]){
  const r=await loadQuickCalendarRange(now,date,view,async()=>[past]);
  assert.equal(r.range.first,"2026-12-18");assert.equal(r.range.automatic,false);
 }
 const empty=async()=>[];
 assert.equal((await loadQuickCalendarRange(Date.parse("2026-12-17T01:59:59Z"),null,null,empty)).range.days[0],"2026-12-14");
 assert.equal((await loadQuickCalendarRange(Date.parse("2026-12-17T02:00:00Z"),null,null,empty)).range.days[0],"2026-12-21");
 assert.equal((await loadQuickCalendarRange(now,null,null,async()=>{throw Error("unavailable")})).range.days[0],"2026-12-14");
 const nextReadFails=async r=>{if(r.days[0]==="2026-12-21")throw Error("unavailable");return [past]};
 const r=await loadQuickCalendarRange(now,null,null,nextReadFails);
 assert.equal(r.range.days[0],"2026-12-14");assert.equal(r.appointments[0],past);
});
