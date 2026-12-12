import test from "node:test";
import assert from "node:assert/strict";
import {renderEmailTracking} from "../src/admin-email-tracking-view.mjs";
test("disabled webhook and unavailable reports never imply zero engagement",()=>{
 const text=renderEmailTracking({configured:false,data:{status:"ready",sent:12,opened:0,clicked:0}});
 assert.match(text,/Webhook not connected/);
 assert.match(text,/<dt>Opened<\/dt><dd>—/);
 assert.match(text,/<dt>Clicked<\/dt><dd>—/);
 assert.match(text,/applies to that domain/);
 assert.match(renderEmailTracking({configured:true,data:{status:"unavailable"}}),/data is unavailable/);
});
test("ready report displays first engagement per email without recipient or message details",()=>{
 const data={status:"ready",sent:5,opened:2,clicked:1,openEvents:3,clickEvents:1,rows:[{
  kind:"<script>",subject:"Private message subject",opens:3,clicks:1,recipient:"never@example.test",sentAt:123,
 }]};
 const text=renderEmailTracking({data,configured:true,days:7,when:()=>"<b>today</b>"});
 assert.match(text,/<dt>Opened<\/dt><dd>2<\/dd>/);
 assert.match(text,/<dt>Clicked<\/dt><dd>1<\/dd>/);
 assert.match(text,/7" aria-current/);
 assert.match(text,/&lt;b&gt;today&lt;\/b&gt;/);
 assert.doesNotMatch(text,/Private message subject|never@example.test|<script>/);
 assert.match(text,/not unique people/);
});
