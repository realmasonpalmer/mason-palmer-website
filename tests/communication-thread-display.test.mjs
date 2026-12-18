import test from "node:test";
import assert from "node:assert/strict";
import {renderConversation,renderCommunications} from "../src/admin-communications.mjs";
import {contactCss,contactScript} from "../src/admin-contact-ui.mjs";

test("both directions of long texts and manual SMS display in full, but emails collapse",()=>{
 const body="A long text: "+"word ".repeat(100)+"\nSecond line with <tag>.";
 const row={id:"sms-in",channel:"sms",direction:"inbound",status:"received",created_at:Date.now(),body};
 const rows=[row,{...row,id:"sms-out",direction:"outbound",status:"delivered"},{...row,id:"manual",channel:"text",direction:"manual"},{...row,id:"dm",channel:"dm"},{...row,id:"email",channel:"email",subject:"Email subject",direction:"outbound"}];
 const html=renderConversation(rows,()=>"Today");
 assert.equal((html.match(/<details/g)||[]).length,1);
 assert.match(html,/<details><summary>Email subject<\/summary>/);
 assert.equal((html.match(/Second line with &lt;tag&gt;\./g)||[]).length,5);
 assert.equal((renderCommunications(rows.slice(0,2),()=> "Today").match(/<details/g)||[]).length,0);
 assert.match(renderCommunications([rows[4]],()=> "Today"),/<details>/);
 assert.match(contactCss,/\.conversation-entry p\{[^}]*white-space:pre-wrap/);
});
test("live incoming and outgoing paths collapse only email",()=>{
 assert.match(contactScript,/if\(msg.channel==="email"\)\{/);
 assert.match(contactScript,/if\(payload.action==="email"\)\{/);
 assert.doesNotMatch(contactScript,/message\.length>220|body\.textContent\.length>220/);
});