import {feedbackSmsAllowed} from "../src/visit-feedback-sms-consent.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import {createHmac,generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import worker from "../worker.js";
import {ensureCommunicationSchema,communicationAction,communicationHistory,conversationEntries,incomingActivity,contactLink,contactView,dialPhone,twilioCallback,verifyTwilio} from "../src/admin-communications.mjs";
const org="https://masonpalmer.co", contact={id:"example",kind:"b2c",email:"fixture@example.invalid",phone:"+15035550102",name:"Fixture"};
const other={...contact,id:"other"};
const ac="AC"+"a".repeat(32), sk="SK"+"1".repeat(32), ap="AP"+"2".repeat(32), ca="CA"+"3".repeat(32), mg="MG"+"4".repeat(32);
async function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql","0021_lead_pipelines.sql","0027_admin_visit_phone.sql","0030_contact_activity.sql","0041_inbound_sms_receipts.sql"])sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?, 'browse', '', ?, ?, ?)").run(contact.id,contact.name,contact.email,contact.phone);
 const db={batch:async statements=>{
  sql.exec("BEGIN");
  try{const out=[];for(const statement of statements)out.push(await statement.run());sql.exec("COMMIT");return out;}
  catch(err){sql.exec("ROLLBACK");throw err;}
 },prepare(q){const p=sql.prepare(q);return {all:async()=>({results:p.all()}),bind(...x){return {run:async()=>({meta:{changes:Number(p.run(...x).changes)}}),first:async()=>p.get(...x),all:async()=>({results:p.all(...x)})}}};}};
 return {sql,PRACTICE_DB:db,RESEND_API_KEY:"re_test",TWILIO_ACCOUNT_SID:ac,TWILIO_API_KEY_SID:sk,TWILIO_API_KEY_SECRET:"fixture",TWILIO_VOICE_APP_SID:ap,TWILIO_AUTH_TOKEN:"fake-token",TWILIO_FROM_NUMBER:"+15035550101",TWILIO_MESSAGING_SERVICE_SID:mg,PRACTICE_TWILIO_VOICE:"enabled",PRACTICE_TWILIO_SMS:"enabled"};
}
const req=data=>new Request(org+"/admin/contact",{method:"POST",headers:{"Content-Type":"application/json","Origin":org},body:JSON.stringify(data)});
const hook=(env,path,params,forged=false)=>{
 const values={AccountSid:ac,...params}, u=org+"/api/twilio/"+path;
 const sig=createHmac("sha1",env.TWILIO_AUTH_TOKEN).update(u+Object.keys(values).sort().map(k=>k+values[k]).join("")).digest("base64");
 return new Request(u,{method:"POST",headers:{"X-Twilio-Signature":forged?"not-a-signature":sig},body:new URLSearchParams(values)});
};
test("dialer rejects invalid destinations and anonymous admin access",async()=>{
 assert.equal(dialPhone("503-555-0102"),contact.phone);
 assert.equal(dialPhone("911"),null);assert.equal(dialPhone("+19005550102"),null);assert.equal(dialPhone("+442070000000"),null);
 assert.match(contactLink("client","fixture",contact.phone),/admin\/contact/);
 assert.equal((await worker.fetch(new Request(org+"/admin/contact?kind=b2c&id=example"),{PRACTICE_COMMUNICATIONS:"enabled"},{})).status,403);
});
test("call grant binds one record, requires signed Twilio callbacks, and records a duration",async()=>{
 const env=await fixture(), id=crypto.randomUUID();
 const r=await communicationAction(req({id,action:"call",destination:"+15035550999"}),env,contact,null,org);
 assert.equal(r.status,200);
 const {token}=await r.json(), [,payload]=token.split(".");
 assert.equal(JSON.parse(Buffer.from(payload,"base64url")).grants.voice.outgoing.application_sid,ap);
 const data={intent:id,CallSid:ca,From:"client:practice_"+id.replaceAll("-","")};
 assert.equal((await twilioCallback(hook(env,"voice",data,true),env,org)).status,403);
 const dial=await (await twilioCallback(hook(env,"voice",data),env,org)).text();
 assert.match(dial,/\+15035550102<\/Number>/);assert.doesNotMatch(dial,/5550999/);
 assert.match(await (await twilioCallback(hook(env,"voice",data),env,org)).text(),/<Hangup/);
 await twilioCallback(hook(env,"voice-result?id="+id,{CallSid:ca,DialCallStatus:"completed",DialCallDuration:"19"}),env,org);
 const [call]=await communicationHistory(env.PRACTICE_DB,contact);
 assert.equal(call.status,"completed");assert.equal(call.duration_seconds,19);
});
test("emails require explicit Send, preserve exact content and never send a duplicate retry",async()=>{
 const env=await fixture(), id=crypto.randomUUID();let calls=0;
 const payload={id,action:"email",subject:"One-to-one",body:"Hi, quick follow-up.",to:"different@example.invalid"};
 const send=async(_env,key,data)=>{calls++;assert.equal(data.to,contact.email);assert.equal(key,"practice-contact/"+id);return "fixture-receipt";};
 assert.equal((await communicationAction(req(payload),env,contact,send,org)).status,400);
 assert.equal((await communicationAction(req({...payload,confirmed:true}),env,contact,send,org)).status,200);
 assert.equal((await communicationAction(req({...payload,confirmed:true}),env,contact,send,org)).status,409);assert.equal(calls,1);
 const [email]=await communicationHistory(env.PRACTICE_DB,contact);assert.equal(email.body,payload.body);assert.equal(email.status,"accepted");
 assert.equal((await communicationHistory(env.PRACTICE_DB,{...other,email:"other@example.invalid",phone:"+15035550202"})).length,0);
});
test("texts are allowed by default, and a signed STOP blocks them",async()=>{
 const env=await fixture(), id=crypto.randomUUID();
 const consent=()=>communicationAction(req({id,action:"consent",confirmed:true,evidence:"Opted in by phone today"}),env,contact,null,org);
 assert.equal((await consent()).status,200);
 const stop=hook(env,"inbound-sms",{From:contact.phone,Body:"STOP"});
 assert.equal((await twilioCallback(stop,env,org)).status,200);
 assert.equal((await consent()).status,409);
 assert.equal((await communicationAction(req({id:crypto.randomUUID(),action:"sms",confirmed:true,body:"Hello"}),env,contact,null,org)).status,409);
 assert.match((await contactView(env.PRACTICE_DB,env,contact,"text",x=>x)).body,/opted out/);
});

test("owner initialization installs only the two communication tables and is idempotent",async()=>{
 const sql=new DatabaseSync(":memory:");
 const db={batch:async statements=>{for(const s of statements)s.exec();},prepare(statement){return {exec:()=>sql.exec(statement),bind(...params){return {all:async()=>({results:sql.prepare(statement).all(...params)})};}};}};
 await ensureCommunicationSchema(db);await ensureCommunicationSchema(db);
 assert.deepEqual(sql.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(x=>x.name),["practice_communications","practice_contact_sms_consent"]);
});

test("contact tabs isolate call, text, and an exact-sender email composer",async()=>{
 const env=await fixture(), db=env.PRACTICE_DB, when=x=>x;
 const sender="Mason Palmer <hello@bookings.masonpalmer.co>";
 const email=await contactView(db,env,contact,"email",when,sender);
 assert.equal(email.voice,false);
 assert.match(email.body,/hello@bookings\.masonpalmer\.co/);
 assert.match(email.body,/data-recipient="fixture@example\.invalid"/);
 assert.match(email.body,/aria-current="page">Email/);
 assert.doesNotMatch(email.body,/id="dial-call"/);
 const call=await contactView(db,env,contact,"phone",when,sender);
 assert.equal(call.voice,true);
 assert.match(call.body,/aria-current="page">Call/);
 const text=await contactView(db,env,contact,"text",when,sender);
 assert.equal(text.voice,false);
 assert.match(text.body,/aria-current="page">Text/);
 assert.match(text.body,/id="contact-sms"/);
 assert.doesNotMatch(text.body,/Record permission to text/);
 assert.doesNotMatch(text.body,/id="dial-call"/);
});

test("B2C email and SMS use Send directly and email has an editable starter",async()=>{
 const env=await fixture();
 const mail=(await contactView(env.PRACTICE_DB,env,contact,"email",x=>x)).body;
 assert.match(mail,/id="contact-email"[^>]*data-send-direct="true"/);
 assert.match(mail,/>Send email</);
 assert.match(mail,/name="subject"[^>]*value="A note from Mason Palmer"/);
 assert.match(mail,/Hi Fixture,/);
 const sms=(await contactView(env.PRACTICE_DB,env,contact,"text",x=>x)).body;
 assert.match(sms,/id="contact-sms"[^>]*data-send-direct="true"/);
 assert.match(sms,/>Send text</);
 const b2b=(await contactView(env.PRACTICE_DB,env,{...contact,kind:"b2b"},"email",x=>x)).body;
 assert.doesNotMatch(b2b,/data-send-direct/);assert.match(b2b,/>Review email</);
});

test("shared thread orders email, call and manually logged outreach and keeps them above the composer",async()=>{
 const env=await fixture(),db=env.PRACTICE_DB,now=Date.now();
 await db.prepare("CREATE TABLE practice_lead_touches (id INTEGER PRIMARY KEY, kind TEXT, lead_id TEXT, channel TEXT, note TEXT, at TEXT)").bind().run();
 const add=db.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)");
 await add.bind("new-email","b2c",contact.id,"email",contact.email,"Newest note","<script>alert(1)</script>","accepted",now).run();
 await add.bind("earlier-call","b2c",contact.id,"call",contact.phone,null,null,"completed",now-10000).run();
 await db.prepare("INSERT INTO practice_lead_touches VALUES(?,?,?,?,?,?)").bind(1,"b2c",contact.id,"dm","Logged in Facebook",new Date(now-5000).toISOString()).run();
 for(const tab of ["email","text","call"]){
  const {body}=await contactView(db,env,contact,tab,x=>x);
  const i=body.indexOf('id="contact-activity"');
  assert.ok(i>=0&&i<body.indexOf('class="contact-pane '));
  assert.ok(body.indexOf("Completed")<body.indexOf("Logged in Facebook"));
  assert.ok(body.indexOf("Logged in Facebook")<body.indexOf("Newest note"));
  assert.match(body,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(body,/<script>alert\(1\)/);
  if(tab==="text")assert.match(body,/Hi Fixture, it’s Mason/);
 }
});

test("contacts with missing identity fields never inherit someone else’s log",async()=>{
 const env=await fixture(),db=env.PRACTICE_DB;
 await db.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?, 'browse', '', ?, '', '')").bind("different-empty","Another contact").run();
 await db.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,body,status,created_at) VALUES(?,?,?,?,?,?,?,?)").bind("unmatched","b2c","different-empty","sms","+15035550132","Not this contact","sent",Date.now()).run();
 assert.deepEqual(await communicationHistory(db,{...contact,email:null,phone:null}),[]);
});

test("the shared thread shows the newest twelve and exposes an older-history control",async()=>{
 const env=await fixture(),db=env.PRACTICE_DB;
 const add=db.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,body,status,created_at) VALUES(?,?,?,?,?,?,?,?)");
 for(let i=1;i<=18;i++)await add.bind("event-"+i,"b2c",contact.id,"sms",contact.phone,"Message "+i,"delivered",Date.now()+i).run();
 const {body}=await contactView(db,env,contact,"text",x=>x);
 assert.match(body,/Show older messages/);
 assert.equal((body.match(/data-thread-entry hidden/g)||[]).length,6);
 assert.equal((body.match(/data-thread-entry/g)||[]).length,18);
 assert.ok(body.indexOf(">Message 1<")<body.indexOf(">Message 18<"));
});

test("signed ordinary inbound SMS attaches only to the right conversation and retries are idempotent",async t=>{
 const env=await fixture();
 const values={From:contact.phone,To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,Body:"Reply <here>",MessageSid:"SM"+"1".repeat(32)};
 env.PRACTICE_COMMUNICATIONS="enabled";
 const post=(edits={},forged=false)=>worker.fetch(hook(env,"inbound-sms",{...values,...edits},forged),env,{});
 await post();assert.equal((await communicationHistory(env.PRACTICE_DB,contact)).length,0);
 env.PRACTICE_TWILIO_INBOUND_SMS="enabled";
 assert.equal((await post({},true)).status,403);
 await post({To:"+15035550999"});await post({MessagingServiceSid:"MG"+"2".repeat(32)});
 assert.equal((await communicationHistory(env.PRACTICE_DB,contact)).length,0);
 assert.equal((await post()).status,200);assert.equal((await post()).status,200);
 const entries=await conversationEntries(env.PRACTICE_DB,contact);
 assert.equal(entries.length,1);assert.equal(entries[0].direction,"inbound");
 const shown=(await contactView(env.PRACTICE_DB,env,contact,"text",x=>x)).body;
 assert.match(shown,/Text · Incoming · Received/);assert.match(shown,/Reply &lt;here&gt;/);
 assert.match(shown,/data-inbound-id="inbound-SM1/);
 const live=await incomingActivity(env.PRACTICE_DB,contact,x=>x);
 assert.equal(live.headers.get("Cache-Control"),"private, no-store");
 assert.deepEqual((await live.json()).items.map(r=>[r.channel,r.body]),[["sms","Reply <here>"]]);
 assert.equal((await (await incomingActivity(env.PRACTICE_DB,{...other,email:"other@example.invalid",phone:"+15035550108"},x=>x)).json()).items.length,0);
 assert.equal((await (await incomingActivity(env.PRACTICE_DB,contact,x=>x,true)).json()).items.length,0);
 assert.equal((await worker.fetch(new Request(org+"/admin/contact?kind=b2c&id=example&activity=inbound"),env,{})).status,403);
 env.sql.exec("INSERT INTO practice_business_leads(id,name,company,phone) VALUES('b2b-test','Other','Other','5035550102')");
 await post({MessageSid:"SM"+"2".repeat(32),Body:"Do not match shared number"});
 await post({MessageSid:"SM"+"3".repeat(32),Body:"START",OptOutType:"START"});
 await post({From:"+15035550109",MessageSid:"SM"+"5".repeat(32),Body:"Unmatched private content"});
 const receipts=env.sql.prepare("SELECT * FROM practice_inbound_sms_receipts ORDER BY sid").all();
 assert.deepEqual(receipts.map(x=>x.state),["assigned","shared","assigned"]);
 assert.equal(receipts[1].contact_id,null);
 assert.doesNotMatch(JSON.stringify(receipts),/Unmatched private content|Do not match shared number|15035550109/);
 await post({MessageSid:"SM"+"4".repeat(32),Body:"STOP",OptOutType:"STOP",To:"+15035550999"});
 assert.doesNotMatch((await contactView(env.PRACTICE_DB,env,contact,"text",x=>x)).body,/opted out/);
 await post({MessageSid:"SM"+"4".repeat(32),Body:"STOP",OptOutType:"STOP"});
 assert.equal((await communicationHistory(env.PRACTICE_DB,contact)).length,1);
 assert.match((await contactView(env.PRACTICE_DB,env,contact,"text",x=>x)).body,/opted out/);
});

test("unassigned texts are visible only to the owner; their private bodies are never copied",async t=>{
 const env=await fixture(), path=org+"/admin/sms/unassigned";
 env.PRACTICE_TWILIO_INBOUND_SMS="enabled";env.PRACTICE_COMMUNICATIONS="enabled";
 env.sql.exec("INSERT INTO practice_business_leads(id,name,company,phone) VALUES('business-unassigned','Other','Other','5035550102')");
 await worker.fetch(hook(env,"inbound-sms",{To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,From:contact.phone,Body:"Never displayed in CRM",MessageSid:"SM"+"6".repeat(32)}),env,{});
 assert.equal((await worker.fetch(new Request(path),env,{})).status,403);
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"sms-review"};
 env.ADMIN_ACCESS_ISSUER="https://fixture.cloudflareaccess.com";env.ADMIN_ACCESS_AUD="sms-review";
 t.mock.method(globalThis,"fetch",async url=>{
   assert.equal(url,env.ADMIN_ACCESS_ISSUER+"/cdn-cgi/access/certs");
   return Response.json({keys:[jwk]});
 });
 const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const token=encode({alg:"RS256",kid:jwk.kid})+"."+encode({iss:env.ADMIN_ACCESS_ISSUER,aud:[env.ADMIN_ACCESS_AUD],email:"hello@masonpalmer.co",exp:Date.now()/1000+300});
 const verified=new Request(path,{headers:{"Cf-Access-Jwt-Assertion":token+"."+sign("RSA-SHA256",Buffer.from(token),privateKey).toString("base64url")}});
 const res=await worker.fetch(verified,env,{});
 assert.equal(res.status,200);assert.match(res.headers.get("Cache-Control"),/private, no-store/);
 const html=await res.text();
 assert.match(html,/Number ending 0102/);assert.match(html,/Shared number/);assert.match(html,new RegExp("SM"+"6".repeat(32)));
 assert.doesNotMatch(html,/Never displayed in CRM|15035550102/);
});

test("outbound delivery updates cannot duplicate or downgrade an existing final status",async()=>{
 const env=await fixture();env.PRACTICE_COMMUNICATIONS="enabled";
 const id=crypto.randomUUID(), other=crypto.randomUUID(), id1="SM"+"7".repeat(32), id2="SM"+"8".repeat(32);
 const write=env.sql.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,status,created_at) VALUES(?,'b2c',?,'sms',?,'accepted',?)");
 write.run(id,contact.id,contact.phone,100);write.run(other,contact.id,contact.phone,110);
 const post=(key,MessageSid,MessageStatus)=>worker.fetch(hook(env,"sms-result?id="+key,{MessageSid,MessageStatus}),env,{});
 for(const status of ["sent","delivered","sent","delivered"])assert.equal((await post(id,id1,status)).status,204);
 for(const status of ["undelivered","sent"])assert.equal((await post(other,id2,status)).status,204);
 assert.deepEqual((await communicationHistory(env.PRACTICE_DB,contact)).map(r=>r.status),["undelivered","delivered"]);
});
test("one paid checkout and its linked client share the incoming message",async()=>{
 const env=await fixture();env.PRACTICE_TWILIO_INBOUND_SMS="enabled";env.PRACTICE_COMMUNICATIONS="enabled";
 const email=contact.email;
 env.sql.prepare("INSERT INTO clients(id,email,name) VALUES('c1',?,'Sample')").run(email);
 env.sql.exec("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pay','c1','cs_link','single',1); UPDATE practice_checkout_leads SET stripe_session_id='cs_link' WHERE id='example';");
 const sid="SM"+"9".repeat(32);
 const res=await worker.fetch(hook(env,"inbound-sms",{From:contact.phone,To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,Body:"Shared transaction",MessageSid:sid}),env,{});
 assert.equal(res.status,200);
 assert.equal((await communicationHistory(env.PRACTICE_DB,contact))[0]?.body,"Shared transaction");
 assert.equal((await communicationHistory(env.PRACTICE_DB,{...contact,kind:"client",id:"c1"}))[0]?.body,"Shared transaction");
});

test("a client and an unlinked but exact checkout copy share SMS without merging records",async()=>{
 const env=await fixture();env.PRACTICE_TWILIO_INBOUND_SMS="enabled";env.PRACTICE_COMMUNICATIONS="enabled";
 env.sql.prepare("INSERT INTO clients(id,email,name) VALUES('c1',?,'Sample')").run(contact.email);
 env.sql.exec("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pay','c1','cs_link','single',1); UPDATE practice_checkout_leads SET stripe_session_id='cs_link' WHERE id='example';");
 env.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('unlinked','browse','','Copy',?,?)").run(contact.email.toUpperCase(),"503-555-0102");
 const event=(char,Body)=>worker.fetch(hook(env,"inbound-sms",{From:contact.phone,To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,Body,MessageSid:"SM"+char.repeat(32)}),env,{});
 await event("7","Live SMS exact group");await event("7","Live SMS exact group");
 for(const c of [contact,{...contact,id:"unlinked"},{...contact,kind:"client",id:"c1"}]){
  const {items}=await (await incomingActivity(env.PRACTICE_DB,c,x=>x)).json();
  assert.deepEqual(items.map(x=>x.body),["Live SMS exact group"]);
 }
 env.sql.prepare("INSERT INTO clients(id,email,name) VALUES('c2',?,'Different person')").run("different@example.invalid");
 env.sql.exec("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pay2','c2','cs_conflict','single',1); UPDATE practice_checkout_leads SET stripe_session_id='cs_conflict' WHERE id='unlinked';");
 await event("8","Do not attach on conflicting linkage");
 const rec=env.sql.prepare("SELECT state FROM practice_inbound_sms_receipts WHERE sid=?").get("SM"+"8".repeat(32));
 assert.equal(rec.state,"shared");
 assert.equal(env.sql.prepare("SELECT count(*) n FROM practice_communications").get().n,1);
});
test("repeat checkout records share one incoming SMS without losing records or unrelated email matches",async()=>{
 const env=await fixture();
 env.PRACTICE_COMMUNICATIONS="enabled";
 env.PRACTICE_TWILIO_INBOUND_SMS="enabled";
 const add=env.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?, 'browse', '', 'Fixture', ?, ?)");
 add.run("repeat",contact.email.toUpperCase(),"503-555-0102");
 const post=(char,Body)=>worker.fetch(hook(env,"inbound-sms",{From:contact.phone,To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,Body,MessageSid:"SM"+char.repeat(32)}),env,{});
 assert.equal((await post("b","One group reply")).status,200);
 assert.equal((await post("b","One group reply")).status,200);
 for(const c of [contact,{...contact,id:"repeat"}]){
  const items=await communicationHistory(env.PRACTICE_DB,c);
  assert.equal(items.length,1);assert.equal(items[0].body,"One group reply");
 }
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM practice_checkout_leads").get().n,2);
 add.run("different","other@example.invalid","503-555-0102");
 await post("c","Leave genuinely ambiguous");
 assert.equal((await communicationHistory(env.PRACTICE_DB,contact)).length,1);
 assert.deepEqual(env.sql.prepare("SELECT state FROM practice_inbound_sms_receipts ORDER BY sid").all().map(r=>r.state),["assigned","shared"]);
});

test("new numbers create exactly one unnamed lead with all their inbound texts",async()=>{
 const env=await fixture();env.PRACTICE_COMMUNICATIONS="enabled";env.PRACTICE_TWILIO_INBOUND_SMS="enabled";
 const newPhone="+15035550109";
 const post=(c,body)=>worker.fetch(hook(env,"inbound-sms",{To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,From:newPhone,Body:body,MessageSid:"SM"+c.repeat(32)}),env,{});
 for(const [c,body] of [["e","First"],["f","Second"],["f","Second"]])assert.equal((await post(c,body)).status,200);
 const leads=env.sql.prepare("SELECT id,name,email,phone FROM practice_checkout_leads WHERE phone=?").all(newPhone);
 assert.equal(leads.length,1);assert.equal(leads[0].name,"Unnamed lead");assert.equal(leads[0].email,"");
 assert.deepEqual((await communicationHistory(env.PRACTICE_DB,{...leads[0],kind:"b2c"})).map(x=>x.body).sort(),["First","Second"]);
 const {body}=await contactView(env.PRACTICE_DB,env,{...leads[0],kind:"b2c"},"text",x=>x);
 assert.doesNotMatch(body,/Unassigned texts/);
});

test("call outcome requires an explicit choice and a terminal call on this contact, with safe retries",async()=>{
 const env=await fixture();
 for(const outcome of ["answered","no-answer","voicemail"]){
  const id=crypto.randomUUID(), payload={action:"call-outcome",id,outcome};
  const record=(p=payload,c=contact)=>communicationAction(req(p),env,c,null,org);
  assert.equal((await record()).status,409);
  assert.equal((await communicationAction(req({id,action:"call"}),env,contact,null,org)).status,200);
  assert.equal((await record()).status,409);
  const data={intent:id,CallSid:ca,From:"client:practice_"+id.replaceAll("-","")};
  await twilioCallback(hook(env,"voice",data),env,org);
  assert.equal((await record()).status,409);
  await twilioCallback(hook(env,"voice-result?id="+id,{CallSid:ca,DialCallStatus:"completed",DialCallDuration:"19"}),env,org);
  assert.equal((await record(payload,other)).status,409);
  assert.equal((await record({...payload,outcome:"constructor"})).status,400);
  const before=env.sql.prepare("SELECT * FROM practice_communications WHERE id=?").get(id);
  assert.equal(before.subject,null);
  assert.deepEqual(await (await record()).json(),{ok:true,completed:true,outcome});
  assert.deepEqual(await (await record()).json(),{ok:true,completed:false,outcome});
  assert.equal((await record({...payload,outcome:outcome==="answered"?"voicemail":"answered"})).status,409);
  assert.deepEqual({...env.sql.prepare("SELECT * FROM practice_communications WHERE id=?").get(id)},{...before,subject:outcome});
 }
 assert.match((await contactView(env.PRACTICE_DB,env,contact,"call",()=>"Today")).body,/Outgoing · Left voicemail/);
 assert.match((await contactView(env.PRACTICE_DB,env,contact,"call",()=>"Today")).body,/<form id="call-outcome" hidden>/);
 assert.equal(env.sql.prepare("SELECT count(*) AS n FROM practice_communications").get().n,3);
});

test("client activity shows automatic visit and paid-booking confirmations without sending again",async()=>{
 const {sql,PRACTICE_DB:db}=await fixture();
 const c={id:"mail-client",kind:"client",email:"mail@example.invalid"};
 sql.exec(`
  INSERT INTO clients(id,email,name) VALUES ('mail-client','mail@example.invalid','Recipient'),('different','other@example.invalid','Different');
  INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('purchase','mail-client','cs_fixture','single',1);
  INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES ('booking','mail-client','purchase','2026-12-30T20:00:00Z','confirmed');
  INSERT INTO email_attempts(id,booking_id,template_id,status,provider_message_id,created_at)
   VALUES ('booking:clientSent','booking','booking_confirmation','accepted','paid-resend-receipt','2026-12-15 04:00:00'),
          ('booking:ownerSent','booking','owner_booking_notice','accepted','owner-receipt','2026-12-15 04:00:00');
  INSERT INTO practice_manual_visits(id,client_id,starts_at,state,mail_state,mail_attempted_at,created_at)
   VALUES ('manual','mail-client','2026-12-30T01:00:00Z','confirmed','accepted',1797307210000,'2026-12-15 04:00:10'),
          ('private-other','different','2026-12-30T02:00:00Z','confirmed','accepted',1797307210000,'2026-12-15 04:00:10');
 `);
 const entries=await conversationEntries(db,c);
 assert.deepEqual(entries.map(x=>[x.id,x.direction,x.status,x.subject]),[
  ['booking-email:booking:clientSent','outbound','accepted','Booking confirmation'],
  ['visit-email:manual','outbound','accepted','Booking confirmation']
 ]);
 const rendered=await contactView(db,{},c,"email",s=>s);
 assert.match(rendered.body,/Accepted by provider/);
 assert.match(rendered.body,/<summary>Booking confirmation<\/summary>/);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_communications").get().n,0);
 sql.exec("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,provider_id,status,created_at) VALUES ('existing','client','mail-client','email','mail@example.invalid','paid-resend-receipt','accepted',1797307200000)");
 assert.deepEqual((await conversationEntries(db,c)).map(x=>x.id).sort(),["existing","visit-email:manual"]);
});

test("booking email preview keeps the exact first sent copy and scopes older Resend lookups",async()=>{
 const {bookingEmailCopyId,saveBookingEmailCopy,readBookingEmailCopy}=await import("../src/booking-email-preview.mjs");
 const {sql,PRACTICE_DB:db}=await fixture();
 assert.equal(bookingEmailCopyId("quick-booking/manual"),"visit-email:manual");
 assert.equal(bookingEmailCopyId("live-booking/paid/clientSent"),"booking-email:paid:clientSent");
 assert.equal(bookingEmailCopyId("live-booking/paid/ownerSent"),null);
 assert.equal(bookingEmailCopyId("quick-booking/change/manual"),null);
 const c={kind:"client",id:"preview-client",email:"preview@example.invalid"};
 const receipt="03b118a1-02bb-4cd4-b05a-ee9a49a29b33";
 sql.exec(`
  INSERT INTO clients(id,email,name) VALUES ('preview-client','preview@example.invalid','Preview');
  INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('pr','preview-client','cs_example','single',1);
  INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES ('paid','preview-client','pr','2026-12-30T20:00:00Z','confirmed');
  INSERT INTO email_attempts(id,booking_id,template_id,status,provider_message_id,created_at)
   VALUES ('paid:clientSent','paid','booking_confirmation','accepted','${receipt}','2026-12-15 04:00:00');
  INSERT INTO practice_manual_visits(id,client_id,starts_at,state,mail_state,mail_attempted_at,created_at)
   VALUES ('manual','preview-client','2026-12-30T01:00:00Z','confirmed','accepted',1797307210000,'2026-12-15 04:00:10');
 `);
 const paid="booking-email:paid:clientSent";
 const forbidden=()=>assert.fail("Unexpected historical provider request");
 assert.equal(await readBookingEmailCopy(db,{...c,id:"different"},paid,"key",forbidden),null);
 assert.equal(await readBookingEmailCopy(db,c,"visit-email:manual","key",forbidden),null);
 const supplier=(to)=>async (url,options)=>{
  assert.equal(url,"https://api.resend.com/emails/"+receipt);
  assert.equal(options.redirect,"error");
  return Response.json({id:receipt,to:[to],subject:"Actual sent subject",text:"Original <text>\nSecond line"});
 };
 assert.equal(await readBookingEmailCopy(db,c,paid,"key",supplier("different@example.invalid")),null);
 assert.deepEqual(await readBookingEmailCopy(db,c,paid,"key",supplier(c.email)),{subject:"Actual sent subject",body:"Original <text>\nSecond line"});
 await saveBookingEmailCopy(db,"visit-email:manual",{subject:"Promo confirmation",text:"Recorded intake and arrival directions"},"promo-receipt");
 await saveBookingEmailCopy(db,"visit-email:manual",{subject:"New template",text:"Changed after send"},"promo-receipt");
 const html=(await contactView(db,{},c,"email",s=>s)).body;
 assert.match(html,/<details><summary>Booking confirmation · Actual sent subject<\/summary>/);
 assert.match(html,/Original &lt;text&gt;\nSecond line/);
 assert.match(html,/Recorded intake and arrival directions/);
 assert.doesNotMatch(html,/Changed after send/);
});

test("email Send & Next contacts an early lead and credits only the accepted email",async()=>{
 const {readRevenueActions}=await import("../src/admin-revenue-actions.mjs");
 const env=await fixture(), {sql}=env;
 const stage=id=>sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id=?").get(id)?.stage;
 const add=id=>sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?,'browse','','Test','fixture@example.invalid','')").run(id);
 const attempt=(id=crypto.randomUUID(),advance=true)=>({id,action:"email",subject:"Test outreach",body:"Fixture only",confirmed:true,advance});
 let deliveries=0;
 const send=async()=>{deliveries++;return "provider-receipt";};
 const before=await readRevenueActions(env.PRACTICE_DB);
 const payload=attempt(), first=await communicationAction(req(payload),env,contact,send,org);
 assert.equal((await first.json()).stageChanged,true);
 assert.equal(stage(contact.id),"contacted");
 assert.equal((await communicationAction(req(payload),env,contact,send,org)).status,409);
 assert.equal(deliveries,1);
 const after=await readRevenueActions(env.PRACTICE_DB);
 assert.equal(after.total,before.total+1);
 assert.equal(after.breakdown.email,before.breakdown.email+1);
 assert.equal(after.breakdown.stage,before.breakdown.stage);
 add("plain"); add("rejected"); add("closed"); add("checkout");
 sql.exec("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES ('b2c','closed','closed',3); UPDATE practice_checkout_leads SET stripe_session_id='cs_fixture' WHERE id='checkout';");
 await communicationAction(req(attempt(undefined,false)),env,{...contact,id:"plain"},send,org);
 assert.equal(stage("plain"),undefined);
 const fail=await communicationAction(req(attempt()),env,{...contact,id:"rejected"},async()=>{throw Error("provider rejected");},org);
 assert.equal(fail.status,503);assert.equal(stage("rejected"),undefined);
 for(const [id,want] of [["closed","closed"],["checkout",undefined]]){
  const r=await communicationAction(req(attempt()),env,{...contact,id},send,org);
  assert.equal((await r.json()).stageChanged,false);
  assert.equal(stage(id),want);
 }
 sql.exec(await readFile(new URL("../migrations/0022_b2b_lead_import.sql",import.meta.url),"utf8"));
 sql.exec("INSERT INTO practice_business_leads(id,name,company,email) VALUES ('business','Test','Studio','fixture@example.invalid');");
 const b2b=await communicationAction(req(attempt()),env,{...contact,id:"business",kind:"b2b"},send,org);
 assert.equal((await b2b.json()).stageChanged,true);
 assert.equal(stage("business"),"contacted");
});

test("profile appointment opt-in requires attestation, exact phone and revision, and never overrides STOP or sends",async t=>{
 const env=await fixture(), db=env.PRACTICE_DB;
 const c={id:"client-example",kind:"client",name:"Client Test",phone:"+15035550129",phoneRevision:1};
 t.mock.method(globalThis,"fetch",()=>assert.fail("Consent does not contact a provider"));
 const base={id:crypto.randomUUID(),action:"appointment-text-consent",confirmed:true,recipient:c.phone,phoneRevision:1,evidence:"Dec 15, client agreed in person"};
 const save=(over={},current=c)=>communicationAction(req({...base,...over}),env,current,null,org);
 assert.equal((await save({confirmed:false})).status,400);
 assert.equal((await save({phoneRevision:0})).status,409);
 assert.equal((await save({recipient:"+15035550199"})).status,409);
 assert.equal((await save({},contact)).status,409);
 assert.equal((await save()).status,200);
 assert.match(env.sql.prepare("SELECT evidence FROM practice_contact_sms_consent WHERE phone=?").get(c.phone).evidence,/^Appointment messaging opt-in:/);
 assert.equal(await feedbackSmsAllowed(db,c),false);
 assert.equal((await save({feedbackConsent:true})).status,200);
 assert.equal(await feedbackSmsAllowed(db,c),true);
 assert.equal(await feedbackSmsAllowed(db,{...c,phoneRevision:2}),false);
 env.sql.prepare("UPDATE practice_contact_sms_consent SET revoked_at=1 WHERE phone=?").run(c.phone);
 assert.equal((await save({feedbackConsent:true})).status,409);
 assert.equal(await feedbackSmsAllowed(db,c),false);
 assert.equal(env.sql.prepare("SELECT COUNT(*) AS n FROM practice_communications").get().n,0);
});

test("replies use the current saved client number with or without a previous placeholder",async()=>{
 const env=await fixture();env.PRACTICE_COMMUNICATIONS="enabled";env.PRACTICE_TWILIO_INBOUND_SMS="enabled";
 const phone="+15035550109", another="+15035550108";
 const post=(from,c,body)=>worker.fetch(hook(env,"inbound-sms",{To:env.TWILIO_FROM_NUMBER,MessagingServiceSid:mg,From:from,Body:body,MessageSid:"SM"+c.repeat(32)}),env,{});
 // Establish a real placeholder using the webhook's unknown-sender path.
 await post(phone,"1","Sent before the client number was saved");
 env.sql.exec("CREATE TABLE IF NOT EXISTS practice_client_phones(client_id TEXT PRIMARY KEY,phone TEXT NOT NULL,revision INTEGER NOT NULL)");
 env.sql.exec("INSERT INTO clients(id,email,name) VALUES('client1','known1@example.test','Known One'),('client2','known2@example.test','Known Two')");
 const save=env.sql.prepare("INSERT INTO practice_client_phones(client_id,phone,revision) VALUES(?,?,1)");
 save.run("client1",phone);save.run("client2",another);
 for(const [num,c,body] of [[phone,"2","For Known One"],[another,"3","For Known Two"],[another,"3","For Known Two"]]){
  assert.equal((await post(num,c,body)).status,200);
 }
 const records=env.sql.prepare("SELECT kind,contact_id,body FROM practice_communications ORDER BY id").all();
 assert.deepEqual(records.slice(1).map(x=>[x.kind,x.contact_id,x.body]),[["client","client1","For Known One"],["client","client2","For Known Two"]]);
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM practice_checkout_leads WHERE name='Unnamed lead'").get().n,1);
 assert.deepEqual((await communicationHistory(env.PRACTICE_DB,{kind:"client",id:"client1",phone,email:"known1@example.test"})).map(x=>x.body),["For Known One"]);
 // Shared client numbers remain unassigned even when an old placeholder exists.
 env.sql.prepare("UPDATE practice_client_phones SET phone=? WHERE client_id='client2'").run(phone);
 await post(phone,"4","Do not guess");
 const ambiguous=env.sql.prepare("SELECT state,contact_id FROM practice_inbound_sms_receipts WHERE sid=?").get("SM"+"4".repeat(32));
 assert.equal(ambiguous.state,"shared");assert.equal(ambiguous.contact_id,null);
 assert.equal(env.sql.prepare("SELECT COUNT(*) n FROM practice_checkout_leads WHERE name='Unnamed lead'").get().n,1);
});
