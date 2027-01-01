import assert from "node:assert/strict";
import {test} from "node:test";
import {createHmac} from "node:crypto";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {contactView,loadContact,twilioIncomingToken} from "../src/admin-communications.mjs";
import {inboundVoiceHistory,inboundVoiceMedia} from "../src/admin-inbound-voice.mjs";
const origin="https://masonpalmer.co", account="AC"+"a".repeat(32), call="CA"+"b".repeat(32), recording="RE"+"c".repeat(32);
const start={Direction:"inbound",From:"+15035550102",To:"+15035550101"};
const find=(sql,id)=>sql.prepare("SELECT * FROM practice_inbound_calls WHERE call_sid=?").get(id);
async function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0004_single_booking_admin.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql","0021_lead_pipelines.sql","0027_admin_visit_phone.sql","0030_contact_activity.sql","0039_inbound_voice.sql"]){
  sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 }
 sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?, 'browse', '', ?, ?, ?)").run("fixture","Fixture","sample@example.test","(503) 555-0102");
 const db={prepare(q){const p=sql.prepare(q);return {bind(...v){return {first:async()=>p.get(...v),all:async()=>({results:p.all(...v)}),run:async()=>({meta:{changes:Number(p.run(...v).changes)}})}}}}};
 const env={PRACTICE_DB:db,PRACTICE_COMMUNICATIONS:"enabled",PRACTICE_TWILIO_INBOUND_VOICE:"enabled",TWILIO_ACCOUNT_SID:account,TWILIO_AUTH_TOKEN:"dummy-token",TWILIO_FROM_NUMBER:start.To,TWILIO_INBOUND_VOICE_MODE:"crm",TWILIO_API_KEY_SID:"SK"+"d".repeat(32),TWILIO_API_KEY_SECRET:"sdk-test"};
 const post=(path,values={},overrideSignature=false)=>{
  const u=origin+"/api/twilio/inbound-voice"+path,p={AccountSid:account,CallSid:call,...values};
  const signed=createHmac("sha1",env.TWILIO_AUTH_TOKEN).update(u+Object.keys(p).sort().map(k=>k+p[k]).join("")).digest("base64");
  return worker.fetch(new Request(u,{method:"POST",headers:{"X-Twilio-Signature":overrideSignature?"wrong":signed},body:new URLSearchParams(p)}),env,{});
 };
 return {env,sql,post};
}
test("inbound route requires its independent opt-in, explicit CRM mode and browser credentials, valid signature and correct business number",async()=>{
 const {post,env,sql}=await fixture();
 env.PRACTICE_TWILIO_INBOUND_VOICE="disabled";assert.equal((await post("",start)).status,404);
 env.PRACTICE_TWILIO_INBOUND_VOICE="enabled";delete env.TWILIO_INBOUND_VOICE_MODE;assert.equal((await post("",start)).status,404);
 env.TWILIO_INBOUND_VOICE_MODE="forward";assert.equal((await post("",start)).status,404);
 env.TWILIO_INBOUND_VOICE_MODE="crm"; assert.equal((await post("",start,true)).status,403);
 assert.equal((await post("",{...start,AccountSid:"AC"+"d".repeat(32)})).status,403);
 assert.equal((await post("",{...start,To:"+15035550188"})).status,403);
 assert.equal(find(sql,call),undefined);
 const twiml=await (await post("",start)).text();
 assert.match(twiml,/<Dial[^>]*><Client><Identity>mason_crm_owner_inbound<\/Identity><Parameter name="crmCallerName" value="Fixture"\/><\/Client>/);assert.doesNotMatch(twiml,/<Record|record=|<Number>/);
 await post("",start);assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_inbound_calls").get().n,1);
});
test("matched caller names are XML escaped and never taken from webhook input",async()=>{
 const {post,sql}=await fixture();
 sql.prepare("UPDATE practice_checkout_leads SET name=? WHERE id='fixture'").run('Sam & "Jo" <CRM>');
 const matched=await (await post("",{...start,CallerName:"Untrusted input"})).text();
 assert.match(matched,/value="Sam &amp; &quot;Jo&quot; &lt;CRM&gt;"/);
 assert.doesNotMatch(matched,/Untrusted input/);
});
test("answered calls show duration, missed calls record voicemail only, duplicate recording callbacks do not overwrite",async()=>{
 const {post,env,sql}=await fixture();
 await post("",start);assert.equal(find(sql,call).contact_id,"fixture");
 assert.doesNotMatch(await (await post("-result",{DialCallStatus:"completed",DialCallDuration:"38"})).text(),/<Record/);
 const result=await inboundVoiceHistory(env.PRACTICE_DB,{id:"fixture",kind:"b2c"},true);assert.equal(result[0].duration_seconds,38);
 assert.equal(result[0].status,"Answered");
 const rejected=await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"12",RecordingStatus:"completed"});assert.equal(rejected.status,204);assert.equal(find(sql,call).recording_sid,null);
 const miss="CA"+"d".repeat(32);
 await post("",{...start,CallSid:miss});
 const fallback=await (await post("-result",{CallSid:miss,DialCallStatus:"busy"})).text();
 assert.match(fallback,/<Record[^>]*recordingStatusCallback=/);
 assert.match(fallback,/transcribe="true"/);
 assert.doesNotMatch(await (await post("-result",{CallSid:miss,DialCallStatus:"busy"})).text(),/<Record/);
 const callback={CallSid:miss,RecordingSid:recording,RecordingDuration:"12",RecordingStatus:"completed",RecordingSource:"RecordVerb"};
 assert.equal((await post("-recording?call="+call,callback)).status,403);
 await post("-recording?call="+miss,{...callback,RecordingSource:"DialVerb"});
 assert.equal(find(sql,miss).recording_sid,null);
 await post("-recording?call="+miss,callback);
 await post("-recording?call="+miss,{...callback,RecordingSid:"RE"+"e".repeat(32)});
 assert.equal(find(sql,miss).recording_sid,recording);
 const c=await loadContact(env.PRACTICE_DB,"b2c","fixture");
 const {body}=await contactView(env.PRACTICE_DB,env,c,"text",x=>x);
 assert.match(body,/Incoming · Missed call/);assert.match(body,/Play voicemail/);assert.doesNotMatch(body,/api\.twilio\.com/);
});
test("caller hangup is missed, a shared number remains unassigned, and unknown routing never defaults to voicemail",async()=>{
 const {post,env,sql}=await fixture();
 sql.exec("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('other','browse','','Other','other@example.test','5035550102')");
 const unknown=await (await post("",start)).text();assert.doesNotMatch(unknown,/crmCallerName/);assert.match(unknown,/<Client>mason_crm_owner_inbound<\/Client>/);assert.equal(find(sql,call).contact_id,null);
 await post("-status",{CallStatus:"completed",CallDuration:"0"});assert.equal(find(sql,call).status,"missed");
 assert.deepEqual(await inboundVoiceHistory(env.PRACTICE_DB,{id:"fixture",kind:"b2c"},true),[]);
 const next="CA"+"e".repeat(32);
 delete env.TWILIO_INBOUND_VOICE_MODE;
 assert.equal((await post("",{...start,CallSid:next})).status,404);
 env.TWILIO_INBOUND_VOICE_MODE="voicemail";
 assert.match(await (await post("",{...start,CallSid:next})).text(),/<Record/);
 assert.equal(find(sql,next).voicemail_attempt,1);
});
test("incoming calls and voicemail join the same exact group as live SMS",async()=>{
 const {post,env,sql}=await fixture();
 sql.exec("INSERT INTO clients(id,email,name) VALUES('client1','sample@example.test','Owner'); INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p','client1','cs_link','single',1); UPDATE practice_checkout_leads SET stripe_session_id='cs_link' WHERE id='fixture'; INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('aaa-copy','browse','','Copy','sample@example.test','503-555-0102');");
 assert.match(await (await post("",start)).text(),/<Dial/);
 assert.equal(find(sql,call).contact_id,"aaa-copy");
 await post("-result",{DialCallStatus:"no-answer"});
 await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"8",RecordingStatus:"completed"});
 for(const [kind,id] of [["client","client1"],["b2c","fixture"],["b2c","aaa-copy"]]){
  const c=await loadContact(env.PRACTICE_DB,kind,id);
  assert.deepEqual((await inboundVoiceHistory(env.PRACTICE_DB,c,true)).map(x=>x.status),["Missed call","Voicemail"]);
 }
 assert.deepEqual(await inboundVoiceHistory(env.PRACTICE_DB,{kind:"b2c",id:"other",email:"other@example.test",phone:start.From},true),[]);
});
test("voicemail playback is owner-only and sends Twilio media only through the authenticated server proxy",async()=>{
 const {post,env}=await fixture();
 await post("",start);await post("-result",{DialCallStatus:"no-answer"});
 await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"8",RecordingStatus:"completed"});
 const u=origin+"/admin/communications/voicemail?call="+call;
 assert.equal((await worker.fetch(new Request(u),env,{})).status,403);
 let used=false;
 const r=await inboundVoiceMedia(new Request(u,{headers:{Range:"bytes=0-5"}}),env,async(url,init)=>{
  used=true;assert.equal(url,"https://api.twilio.com/2010-04-01/Accounts/"+account+"/Recordings/"+recording+".mp3");assert.equal(init.redirect,"manual");
  assert.match(init.headers.Authorization,/^Basic /);assert.equal(init.headers.Range,"bytes=0-5");
  return new Response("sample",{status:206,headers:{"Content-Type":"audio/mpeg","Content-Range":"bytes 0-5/6"}});
 });
 assert.equal(used,true);assert.equal(r.status,206);assert.equal(r.headers.get("Cache-Control"),"private, no-store");assert.equal(await r.text(),"sample");
 const invalid=await inboundVoiceMedia(new Request(u.replace(call,recording)),env,()=>assert.fail("A recording ID isn't a valid caller resource"));
 assert.equal(invalid.status,404);
});

test("the owner registration token grants stable incoming identity, no outbound authority",async()=>{
 const {env}=await fixture();
 const grant=await twilioIncomingToken(env,10);
 const claims=JSON.parse(Buffer.from(grant.split(".")[1],"base64url"));
 assert.deepEqual(claims.grants,{identity:"mason_crm_owner_inbound",voice:{incoming:{allow:true}}});
 assert.equal(claims.exp,910);
 const r=await worker.fetch(new Request(origin+"/admin/communications/incoming-token",{method:"POST",headers:{Origin:origin}}),env,{});
 assert.equal(r.status,403);
});
test("browser controls use a private token, preserve other admin content and exclude embedded dialogs",async()=>{
 const {attachIncomingVoiceUi}=await import("../src/admin-incoming-ui.mjs");
 const original='<html><main>Existing CRM</main></html>';
 const make=()=>new Response(original,{headers:{"Content-Type":"text/html","Content-Security-Policy":"script-src 'nonce-abc123'; connect-src 'self'"}});
 const response=await attachIncomingVoiceUi(new Request(origin+"/admin"),make());
 assert.match(response.headers.get("Content-Security-Policy"),/wss:\/\/\*\.twilio\.com/);
 const html=await response.text();
 assert.match(html,/Existing CRM/);assert.match(html,/Incoming call/);assert.match(html,/Answer/);assert.match(html,/Decline/);
 assert.match(html,/class="phone-surface"/); assert.match(html,/class="phone-controls"/);
 assert.match(html,/id="incoming-crm-end-label">Decline/); assert.match(html,/incoming-slide/);
 const inline=[...html.matchAll(/<script nonce="abc123">(.*?)<\/script>/gs)];
 assert.equal(inline.length,1);assert.doesNotThrow(()=>new Function(inline[0][1]));
 assert.equal(await (await attachIncomingVoiceUi(new Request(origin+"/admin",{headers:{"Sec-Fetch-Dest":"iframe"}}),make())).text(),original);
});

test("the default recording fetch keeps the Worker fetch receiver",async()=>{
 const {post,env}=await fixture();
 await post("",start);await post("-result",{DialCallStatus:"no-answer"});
 await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"8",RecordingStatus:"completed"});
 const saved=globalThis.fetch;
 let called=false;
 try{
  globalThis.fetch=function(_url,init){
   assert.equal(this,globalThis);assert.equal(init.redirect,"manual");
   called=true;return Promise.resolve(new Response("sample",{headers:{"Content-Type":"audio/mpeg"}}));
  };
  const res=await inboundVoiceMedia(new Request(origin+"/admin/communications/voicemail?call="+call),env);
  assert.equal(called,true);assert.equal(res.status,200);assert.equal(await res.text(),"sample");
 }finally{globalThis.fetch=saved;}
});

test("recording media follows one trusted redirect without forwarding credentials",async()=>{
 const {post,env}=await fixture();
 await post("",start);await post("-result",{DialCallStatus:"no-answer"});
 await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"8",RecordingStatus:"completed"});
 const req=new Request(origin+"/admin/communications/voicemail?call="+call,{headers:{Range:"bytes=0-5"}});
 let requests=0;
 const r=await inboundVoiceMedia(req,env,async(url,init)=>{
  requests++;assert.equal(init.redirect,"manual");assert.equal(init.headers.Range,"bytes=0-5");
  if(requests===1){assert.match(init.headers.Authorization,/^Basic /);return Response.redirect("https://media.twilio.com/recording?sign=opaque");}
  assert.equal(url,"https://media.twilio.com/recording?sign=opaque");assert.equal(init.headers.Authorization,undefined);
  return new Response("sample",{status:206,headers:{"Content-Type":"audio/mpeg","Content-Range":"bytes 0-5/6"}});
 });
 assert.equal(r.status,206);assert.equal(requests,2);
 const refused=await inboundVoiceMedia(req,env,async()=>Response.redirect("https://twilio.com.example.net/recording"));
 assert.equal(refused.status,502);assert.equal((await refused.json()).code,"recording-redirect");
 const unauth=await inboundVoiceMedia(req,env,async()=>new Response(null,{status:401}));
 assert.equal((await unauth.json()).code,"recording-provider-access");
});

test("incoming drawer features the name, retains the number and resets for unknown calls",async()=>{
 const {attachIncomingVoiceUi}=await import("../src/admin-incoming-ui.mjs");
 const {runInNewContext}=await import("node:vm");
 const page=await attachIncomingVoiceUi(new Request(origin+"/admin"),new Response("<html></html>",{headers:{"Content-Type":"text/html","Content-Security-Policy":"script-src 'nonce-abc123'"}}));
 const code=(await page.text()).match(/<script nonce="abc123">([\s\S]*?)<\/script>/)[1];
 const els=new Map(),events={};
 const make=()=>({addEventListener(){},setAttribute(){},focus(){},showModal(){this.open=true;},close(){this.open=false;}});
 const el=id=>{if(!els.has(id))els.set(id,make());return els.get(id);};
 runInNewContext(code,{document:{getElementById:id=>el(id.replace("incoming-crm-",""))},window:{addEventListener(){}},Twilio:{Device:class{on(name,cb){events[name]=cb;}async register(){}}},fetch:async()=>({ok:true,json:async()=>({token:"test"})})});
 await el("toggle").onclick();
 await new Promise(resolve=>setImmediate(resolve));
 const callEvents={};
 const incoming=name=>({parameters:{From:start.From},customParameters:new Map(name?[["crmCallerName",name]]:[]),on(event,cb){callEvents[event]=cb;}});
 events.incoming(incoming("Mason Palmer"));
 assert.equal(el("title").textContent,"Mason Palmer");
 assert.equal(el("number").textContent,"+1 (503) 555-0102");
 assert.equal(el("state").textContent,"Incoming call");
 callEvents.accept();
 assert.equal(el("title").textContent,"Mason Palmer");
 assert.equal(el("state").textContent,"Call connected");
 callEvents.disconnect();
 events.incoming(incoming(null));
 assert.equal(el("title").textContent,"Incoming call");
 assert.equal(el("state").hidden,true);
});

test("a current client number takes precedence over an unnamed SMS placeholder; unknown calls stay unassigned",async()=>{
 const {post,env,sql}=await fixture();
 const known="+15035550109", unknown="+15035550108";
 sql.exec("CREATE TABLE IF NOT EXISTS practice_client_phones(client_id TEXT PRIMARY KEY,phone TEXT NOT NULL,revision INTEGER NOT NULL)");
 sql.exec("INSERT INTO clients(id,email,name) VALUES('known','known@example.test','Known Client')");
 sql.prepare("INSERT INTO practice_client_phones(client_id,phone,revision) VALUES('known',?,1)").run(known);
 sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('placeholder','browse','','Unnamed lead','',?)").run(known);
 assert.match(await (await post("",{...start,From:known})).text(),/crmCallerName" value="Known Client"/);
 assert.equal(find(sql,call).contact_id,"known");
 assert.equal(find(sql,call).kind,"client");
 await post("-result",{DialCallStatus:"completed",DialCallDuration:"12"});
 const client=await loadContact(env.PRACTICE_DB,"client","known");
 assert.equal((await inboundVoiceHistory(env.PRACTICE_DB,client,true))[0].status,"Answered");
 const otherSid="CA"+"9".repeat(32);
 assert.equal((await post("",{...start,CallSid:otherSid,From:unknown})).status,200);
 assert.equal(find(sql,otherSid).contact_id,null);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_checkout_leads WHERE name='Unnamed lead'").get().n,1);
});
