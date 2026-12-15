import test from "node:test";
import assert from "node:assert/strict";
import {pipelineStyles} from "../src/admin-lead-pipelines.mjs";
import {quickRange,quickBookingCalendar,quickBookingCalendarCss} from "../src/admin-quick-booking.mjs";
import {contactCss} from "../src/admin-contact-ui.mjs";
import {clientDrawerCss} from "../src/admin-client-drawer.mjs";

test("mobile agenda keeps the desktop booking form and exact appointment drawer link",()=>{
 const range=quickRange(Date.parse("2026-12-14T18:00:00Z"),"2026-12-15","week");
 const start="2026-12-15T20:00:00.000Z";
 const html=quickBookingCalendar(range,[start],"fixture",false,{appointments:[{
  start:"2026-12-15T22:00:00.000Z",end:"2026-12-15T23:00:00.000Z",name:"Fixture",href:"/admin/clients/fixture",appointmentId:"visit-1"
 }]});
 assert.match(html,/<div class="quick-time-grid quick-is-week"/);
 assert.match(html,/<h3 class="quick-agenda-heading">Tue, Dec 15<\/h3>/);
 assert.match(html,/<button[^>]+name="slot" value="2026-12-15T20:00:00\.000Z"/);
 assert.match(html,/<a[^>]+href="\/admin\/clients\/fixture" data-client-appointment="visit-1"/);
 assert.match(quickBookingCalendarCss,/\.quick-agenda-heading\{display:none\}/);
 assert.match(quickBookingCalendarCss,/@media\(max-width:680px\)[\s\S]*\.quick-agenda-heading\{display:block/);
});

test("phone layout keeps touch sizing and composer styles in phone-only rules",()=>{
 assert.match(pipelineStyles,/repeat\(5,minmax\(202px,1fr\)\)/);
 assert.match(pipelineStyles,/@media\(max-width:680px\)[\s\S]*grid-template-columns:minmax\(0,1fr\)/);
 assert.match(contactCss,/@media\(max-width:680px\)[\s\S]*textarea\{font-size:16px\}/);
 assert.match(clientDrawerCss,/@media\(max-width:680px\)[\s\S]*safe-area-inset-bottom/);
});

test("phone's collapsed date picker targets the chosen day and next appointment points to the same drawer",()=>{
 const now=Date.parse("2026-12-16T17:00:00Z"),range=quickRange(now,null,"week");
 const entry=(start,end,name,status,id)=>({start,end,name,status,href:"/admin/clients/fixture",appointmentId:id});
 const appointments=[
  entry("2026-12-16T18:00:00Z","2026-12-16T18:30:00Z","Pending appointment","pending","hold"),
  entry("2026-12-17T19:00:00Z","2026-12-17T19:30:00Z","Later appointment","confirmed","later"),
  entry("2026-12-16T16:00:00Z","2026-12-16T16:30:00Z","Finished appointment","confirmed","finished"),
  entry("2026-12-16T19:00:00Z","2026-12-16T19:30:00Z","Next <fixture>","confirmed","exact-visit")
 ];
 const blockControl='<details class="quick-time-block"><summary>Block time</summary></details>';
 const {calendar,datePicker}=quickBookingCalendar(range,[],"fixture",true,{appointments,blockControl,now});
 assert.match(calendar,/<h2 class="quick-mobile-heading">Today’s agenda<\/h2>/);
 assert.match(calendar,/<details class="quick-mobile-date"><summary>Choose date<\/summary>[\s\S]*quickDate=2026-12-17&quickView=day/);
 assert.match(datePicker,/quickDate=2026-12-17&quickView=week/);
 const next=calendar.match(/<div class="quick-mobile-next">.*?<\/div>/)?.[0];
 assert.match(next,/data-client-appointment="exact-visit".*Next &lt;fixture&gt;.*Wed, Dec 16 at 11:00 AM/);
 assert.doesNotMatch(next,/Pending|Later|Finished/);
 assert.ok(calendar.indexOf(blockControl)<calendar.indexOf(next));
 assert.ok(calendar.indexOf('class="quick-mobile-search"')>calendar.indexOf('class="quick-grid-scroll'));
});
