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
