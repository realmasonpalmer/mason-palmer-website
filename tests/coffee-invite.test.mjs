import assert from "node:assert/strict";
import test from "node:test";
import {coffeeDraft,coffeeGreeting,coffeeLeads,renderCoffeeInvites,COFFEE_SUBJECT} from "../src/coffee-invite.mjs";
import {contactView} from "../src/admin-communications.mjs";
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
test("draft is short, plain and addresses the contact",()=>{
 const d=coffeeDraft("Sean Williams");
 assert.equal(d.subject,COFFEE_SUBJECT);
 assert.match(d.body,/^Hi Sean,/);
 assert.match(d.body,/Tuesdays, 8:00 to 9:00am at Slow Pour Coffee in Sellwood/);
 assert.match(d.body,/free 30 minute massage/);
 assert.ok(d.body.split(/\s+/).length<=90);
 assert.doesNotMatch(d.body,/—|\*\*|https?:/);
 assert.equal(coffeeGreeting("General business contact"),"Hi there,");
});
test("lead list hides test leads and shows sent state",async()=>{
 const rows=[{id:"a",name:"Sean",company:"Club",email:"s@x.com",mail_status:"accepted"},{id:"b",name:"T",company:"Fictional Test Company",email:"t@example.invalid",mail_status:null},{id:"c",name:"General business contact",company:"Yoga",email:"y@x.com",mail_status:null}];
 const db={prepare:()=>({bind:()=>({all:async()=>({results:rows})})})};
 const leads=await coffeeLeads(db);
 assert.deepEqual(leads.map(l=>l.id),["a","c"]);
 const html=renderCoffeeInvites(leads,esc);
 assert.match(html,/Sent \(accepted by Resend\)/);
 assert.match(html,/kind=b2b&amp;id=c&amp;tab=email&amp;draft=coffee/);
});
test("contact email form is prefilled and escaped, still needs a manual Send",async()=>{
 const db={prepare:()=>({bind:()=>({first:async()=>null,all:async()=>({results:[]})})})};
 const c={id:"c",kind:"b2b",name:"Sean",email:"s@x.com",phone:null};
 const {body}=await contactView(db,{RESEND_API_KEY:"re_x"},c,"email",x=>x,"",{subject:'A "q"',body:"Hi <b>"});
 assert.match(body,/value="A &quot;q&quot;"/);
 assert.match(body,/>Hi &lt;b&gt;<\/textarea>/);
 assert.match(body,/Review email/);
});
