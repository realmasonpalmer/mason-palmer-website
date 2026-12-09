import test from 'node:test';
import assert from 'node:assert/strict';
import {quickRange,quickBookingCalendar,quickBookingCalendarCss} from '../src/admin-quick-booking.mjs';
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
