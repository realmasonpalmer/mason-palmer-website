import assert from "node:assert/strict";
import test from "node:test";
import {coffeeDraft,coffeeGreeting,COFFEE_SUBJECT} from "../src/coffee-invite.mjs";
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
test("kanban link shows for real leads and sent state for sent ones",async()=>{
 const {coffeeLink,coffeeStatuses}=await import("../src/coffee-invite.mjs");
 assert.equal(coffeeLink({id:"t",email:"t@example.invalid"},esc),"");
 assert.match(coffeeLink({id:"c",email:"y@x.com",coffee:""},esc),/kind=b2b&amp;id=c&amp;tab=email&amp;draft=coffee/);
 assert.match(coffeeLink({id:"a",email:"s@x.com",coffee:"accepted"},esc),/Coffee invite sent/);
 const db={prepare:()=>({bind:()=>({all:async()=>({results:[{contact_id:"a",status:"accepted"}]})})})};
 assert.equal((await coffeeStatuses(db)).get("a"),"accepted");
});
test("contact email form is prefilled and escaped, still needs a manual Send",async()=>{
 const db={prepare:()=>({bind:()=>({first:async()=>null,all:async()=>({results:[]})})})};
 const c={id:"c",kind:"b2b",name:"Sean",email:"s@x.com",phone:null};
 const {body}=await contactView(db,{RESEND_API_KEY:"re_x"},c,"email",x=>x,"",{subject:'A "q"',body:"Hi <b>"});
 assert.match(body,/value="A &quot;q&quot;"/);
 assert.match(body,/>Hi &lt;b&gt;<\/textarea>/);
 assert.match(body,/Review email/);
});
test("a sent B2B email moves a new lead to contacted, once",async()=>{
 const {DatabaseSync}=await import("node:sqlite"),{readFile}=await import("node:fs/promises"),{communicationAction}=await import("../src/admin-communications.mjs");
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0021_lead_pipelines.sql","0022_b2b_lead_import.sql","0030_contact_activity.sql"])sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 sql.prepare("INSERT INTO practice_business_leads(id,name,company,email) VALUES('11111111-1111-1111-1111-111111111111','Sean','Club','s@x.com')").run();
 const db={prepare(q){const p=sql.prepare(q);return {bind(...x){return {run:async()=>({meta:{changes:Number(p.run(...x).changes)}}),first:async()=>p.get(...x),all:async()=>({results:p.all(...x)})}}};}};
 const c={id:"11111111-1111-1111-1111-111111111111",kind:"b2b",name:"Sean",email:"s@x.com",phone:null};
 const req=new Request("https://masonpalmer.co/admin/contact",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:crypto.randomUUID(),action:"email",confirmed:true,subject:COFFEE_SUBJECT,body:"Hi"})});
 const r=await communicationAction(req,{PRACTICE_DB:db,RESEND_API_KEY:"re_x"},c,async()=>"msg_1","https://masonpalmer.co");
 assert.equal(r.status,200);
 assert.equal(sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id=?").get(c.id).stage,"contacted");
});
