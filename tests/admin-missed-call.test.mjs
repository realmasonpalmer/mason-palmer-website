import assert from "node:assert/strict";
import {test} from "node:test";
import {createHmac} from "node:crypto";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {classifyMissedCall,inQuietHours,nextPacificOpen,finishMissedCall,ensureMissedCallSchema,DEFAULT_MISSED_CALL_TEXTBACK} from "../src/admin-missed-call.mjs";
import {readUnhandledCallAlerts} from "../src/admin-missed-call.mjs";

const origin="https://masonpalmer.co", account="AC"+"a".repeat(32), call="CA"+"b".repeat(32), recording="RE"+"c".repeat(32);
const start={Direction:"inbound",From:"+15035550102",To:"+15035550101"};
const find=(sql,id)=>sql.prepare("SELECT * FROM practice_inbound_calls WHERE call_sid=?").get(id);

async function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0004_single_booking_admin.sql","0009_booking_sms_consent.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql","0021_lead_pipelines.sql","0027_admin_visit_phone.sql","0030_contact_activity.sql","0039_inbound_voice.sql"]){
  sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 }
 sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?, 'browse', '', ?, ?, ?)").run("fixture","Fixture","sample@example.test","(503) 555-0102");
 const db={prepare(q){const p=sql.prepare(q);return {bind(...v){return {first:async()=>p.get(...v)??null,all:async()=>({results:p.all(...v)}),run:async()=>({meta:{changes:Number(p.run(...v).changes)}})}}}}};
 const env={PRACTICE_DB:db,PRACTICE_COMMUNICATIONS:"enabled",PRACTICE_TWILIO_INBOUND_VOICE:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:account,TWILIO_AUTH_TOKEN:"dummy-token",TWILIO_FROM_NUMBER:start.To,TWILIO_INBOUND_VOICE_MODE:"crm",TWILIO_API_KEY_SID:"SK"+"d".repeat(32),TWILIO_API_KEY_SECRET:"sdk-test",TWILIO_MESSAGING_SERVICE_SID:"MG"+"e".repeat(32)};
 const post=(path,values={})=>{
  const u=origin+"/api/twilio/inbound-voice"+path,p={AccountSid:account,CallSid:call,...values};
  const signed=createHmac("sha1",env.TWILIO_AUTH_TOKEN).update(u+Object.keys(p).sort().map(k=>k+p[k]).join("")).digest("base64");
  return worker.fetch(new Request(u,{method:"POST",headers:{"X-Twilio-Signature":signed,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(p)}),env,{});
 };
 return {env,sql,post,db};
}

test("quiet hours hold a text-back until 8am Pacific",()=>{
 const evening=Date.parse("2026-12-30T06:30:00Z"); // 10:30pm PST on Dec 29
 assert.equal(inQuietHours(evening),true);
 const open=nextPacificOpen(evening);
 assert.equal(inQuietHours(open),false);
 assert.equal(new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",hourCycle:"h23"}).format(open),"08");
 assert.equal(inQuietHours(Date.parse("2026-12-30T18:00:00Z")),false);
});

test("real booking voicemails stay real; warranty pitches and silent short calls are spam",()=>{
 assert.equal(classifyMissedCall({transcript:"Hi Mason, I want to book a massage tomorrow afternoon.",kind:"b2c",contact_id:"fixture"}).spam,false);
 assert.equal(classifyMissedCall({transcript:"This is your auto warranty department, press 1 to speak with us.",recording_sid:recording,recording_seconds:27,transcription_status:"completed"}).spam,true);
 assert.equal(classifyMissedCall({recording_sid:null,call_seconds:4,voicemail_outcome:"none"}).spam,true);
 assert.equal(classifyMissedCall({kind:"b2c",contact_id:"fixture",call_seconds:4}).spam,false);
});

test("text-back waits until the voicemail and transcript finish, then sends once and flags the call",async()=>{
 const {post,env,sql}=await fixture();
 const texts=[];
 const saved=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  const href=String(url);
  if(href.includes("/Messages.json")){texts.push(Object.fromEntries(new URLSearchParams(init.body)));return Response.json({sid:"SM"+"f".repeat(32)});}
  if(href.includes("lookups.twilio.com"))return Response.json({line_type_intelligence:{type:"mobile"}});
  if(href.includes("/Transcriptions"))return Response.json({transcriptions:[]});
  return new Response("no",{status:404});
 };
 try{
  await post("",start);
  await post("-result",{DialCallStatus:"no-answer"});
  assert.equal(find(sql,call).textback_status,null);
  await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"18",RecordingStatus:"completed",RecordingSource:"RecordVerb"});
  assert.equal(texts.length,0);
  await post("-transcription?call="+call,{TranscriptionSid:"TR"+"1".repeat(32),TranscriptionStatus:"completed",TranscriptionText:"Hi, I would like to book a massage this week."});
  assert.equal(texts.length,0);
  await post("-status",{CallStatus:"completed",CallDuration:"42"});
  await post("-end?call="+call,{});
  const row=find(sql,call);
  assert.equal(row.spam_label,"real");
  assert.equal(row.textback_status,"sent");
  assert.equal(row.handled_at,null);
  assert.match(row.transcript,/book a massage/);
  assert.equal(texts.length,1);
  assert.equal(texts[0].To,start.From);
  assert.equal(texts[0].Body,DEFAULT_MISSED_CALL_TEXTBACK);
  await post("-status",{CallStatus:"completed",CallDuration:"42"});
  assert.equal(texts.length,1);
  const alerts=await readUnhandledCallAlerts(env.PRACTICE_DB);
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].needsAction,true);
  assert.match(alerts[0].detail,/book a massage/);
 }finally{globalThis.fetch=saved;}
});

test("spam voicemails are logged with a reason, not texted, and not flagged for action",async()=>{
 const {post,env,sql}=await fixture();
 const texts=[];
 const saved=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  if(String(url).includes("/Messages.json")){texts.push(init);return Response.json({sid:"SM"+"f".repeat(32)});}
  if(String(url).includes("lookups.twilio.com"))return Response.json({line_type_intelligence:{type:"mobile"},caller_name:{caller_name:"TELEMARKETER"}});
  return Response.json({transcriptions:[]});
 };
 try{
  await post("",{...start,CallerName:"TELEMARKETER",StirVerstat:"TN-Validation-Failed-A"});
  await post("-result",{DialCallStatus:"no-answer"});
  await post("-recording?call="+call,{RecordingSid:recording,RecordingDuration:"22",RecordingStatus:"completed"});
  await post("-transcription?call="+call,{TranscriptionSid:"TR"+"2".repeat(32),TranscriptionStatus:"completed",TranscriptionText:"We have been trying to reach you about your car warranty."});
  await post("-end?call="+call,{CallDuration:"40"});
  const row=find(sql,call);
  assert.equal(row.spam_label,"likely_spam");
  assert.match(row.spam_reason,/warranty|telemarketer|STIR/i);
  assert.equal(row.textback_status,"skipped");
  assert.equal(texts.length,0);
  assert.equal((await readUnhandledCallAlerts(env.PRACTICE_DB)).length,0);
 }finally{globalThis.fetch=saved;}
});

test("opted-out numbers are not texted, and historical backfill never sends",async()=>{
 const {env,sql,db}=await fixture();
 await ensureMissedCallSchema(db);
 sql.prepare("INSERT INTO practice_contact_sms_consent(phone,evidence,consented_at,revoked_at) VALUES(?,?,?,?)").run(start.From,"Twilio opt-out",0,1);
 sql.prepare(`INSERT INTO practice_inbound_calls(call_sid,caller_phone,kind,contact_id,status,created_at,voicemail_attempt,recording_sid,recording_seconds,call_ended_at,voicemail_outcome,transcript,transcription_status)
  VALUES(?,?,?,?, 'missed', ?,1,?,?,?, 'completed', ?, 'completed')`).run(call,start.From,"b2c","fixture",Date.now()-86400000,recording,16,Date.now()-86400000,"Hi, can I book a massage?");
 const texts=[];
 const saved=globalThis.fetch;
 globalThis.fetch=async(url)=>{if(String(url).includes("/Messages.json")){texts.push(url);return Response.json({sid:"SM"+"f".repeat(32)});}return Response.json({transcriptions:[]});};
 try{
  await finishMissedCall(env,call,{allowTextback:false,origin});
  assert.equal(find(sql,call).textback_status,"skipped");
  assert.match(find(sql,call).textback_reason,/Historical/);
  assert.equal(texts.length,0);
  sql.prepare("UPDATE practice_inbound_calls SET classified_at=NULL,spam_label=NULL,textback_status=NULL,textback_reason=NULL WHERE call_sid=?").run(call);
  await finishMissedCall(env,call,{allowTextback:true,origin});
  assert.equal(find(sql,call).textback_status,"skipped");
  assert.match(find(sql,call).textback_reason,/opt-out/);
  assert.equal(texts.length,0);
 }finally{globalThis.fetch=saved;}
});

test("admin JSON lists missed calls for the owner API and can mark one handled",async()=>{
 const {env,sql,db}=await fixture();
 await ensureMissedCallSchema(db);
 sql.prepare(`INSERT INTO practice_inbound_calls(call_sid,caller_phone,kind,contact_id,status,created_at,classified_at,spam_label,spam_reason,transcript,recording_sid,recording_seconds)
  VALUES(?,?, 'b2c','fixture','missed',?,?, 'real','No spam or robocall signals.',?,?,18)`).run(call,start.From,Date.now(),Date.now(),"Please call me about booking.",recording);
 const unauth=await worker.fetch(new Request(origin+"/admin/api/missed-calls"),env,{});
 assert.equal(unauth.status,403);
 const {missedCallApi}=await import("../src/admin-missed-call.mjs");
 const listed=await missedCallApi(new Request(origin+"/admin/api/missed-calls"),db);
 const data=await listed.json();
 assert.equal(data.items[0].needsAction,true);
 assert.equal(data.items[0].transcript,"Please call me about booking.");
 const handled=await missedCallApi(new Request(origin+"/admin/api/missed-calls",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({callSid:call,handled:true})}),db,origin);
 assert.equal((await handled.json()).handled,true);
 assert.equal((await (await missedCallApi(new Request(origin+"/admin/api/missed-calls"),db)).json()).items[0].needsAction,false);
});
