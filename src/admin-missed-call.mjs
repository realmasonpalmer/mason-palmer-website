// Missed-call follow-up: wait until the call and any voicemail finish, classify
// spam, flag real callers until handled, and send at most one text-back.
import {dialPhone,ensureCommunicationSchema,incomingUnknownLeadId,loadContact,sendPracticeSms,smsReady} from "./admin-communications.mjs";

export const missedCallPath="/admin/api/missed-calls";
export const DEFAULT_MISSED_CALL_TEXTBACK="Hey, it's Mason Palmer! Sorry I missed your call, I'm probably with a client. How can I help? You can text me right here. Reply STOP to opt out.";
const SETTING_KEY="missed_call_textback";
const DAY=86_400_000;
const QUIET_START=21, QUIET_END=8;
const TRANSCRIBE_WAIT_MS=120_000;
const CALL_END_WAIT_MS=180_000;
const MEDIA="/admin/communications/voicemail";
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const first=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const all=async(db,sql,...v)=>(await db.prepare(sql).bind(...v).all()).results||[];
const json=(obj,status=200)=>Response.json(obj,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const sid=(s,p)=>new RegExp("^"+p+"[0-9a-f]{32}$","i").test(s||"")?s:null;
const phone=s=>dialPhone(s);
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

const CALL_COLUMNS=[
 ["miss_reason","TEXT"],["call_ended_at","INTEGER"],["call_seconds","INTEGER"],["voicemail_outcome","TEXT"],
 ["stir_verstat","TEXT"],["caller_name","TEXT"],["line_type","TEXT"],["handled_at","INTEGER"],
 ["transcript","TEXT"],["transcription_sid","TEXT"],["transcription_status","TEXT"],
 ["spam_label","TEXT"],["spam_reason","TEXT"],["classified_at","INTEGER"],
 ["textback_status","TEXT"],["textback_reason","TEXT"],["textback_sid","TEXT"],["textback_at","INTEGER"],["textback_after","INTEGER"]
];

export async function ensureMissedCallSchema(db){
 if(!db)return;
 const tables=await all(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name='practice_inbound_calls'");
 if(!tables.length)return;
 const cols=new Set((await all(db,"PRAGMA table_info(practice_inbound_calls)")).map(c=>c.name));
 for(const [name,type] of CALL_COLUMNS)if(!cols.has(name))await run(db,"ALTER TABLE practice_inbound_calls ADD COLUMN "+name+" "+type);
 await run(db,"CREATE INDEX IF NOT EXISTS practice_inbound_calls_unhandled ON practice_inbound_calls(status, handled_at, created_at DESC)");
 await run(db,`CREATE TABLE IF NOT EXISTS practice_missed_call_textbacks (
  phone TEXT PRIMARY KEY, last_sent_at INTEGER NOT NULL, last_call_sid TEXT NOT NULL)`);
 await run(db,"CREATE TABLE IF NOT EXISTS practice_call_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
}

export async function missedCallTextbackMessage(db,env={}){
 const custom=typeof env.MISSED_CALL_TEXTBACK_MESSAGE==="string"?env.MISSED_CALL_TEXTBACK_MESSAGE.trim():"";
 if(custom)return custom.slice(0,480);
 try{
  const row=await first(db,"SELECT value FROM practice_call_settings WHERE key=?",SETTING_KEY);
  if(row?.value?.trim())return String(row.value).trim().slice(0,480);
 }catch{}
 return DEFAULT_MISSED_CALL_TEXTBACK;
}

export async function saveMissedCallTextbackMessage(db,message){
 const value=String(message||"").trim();
 if(!value||value.length>480)return false;
 await run(db,"INSERT INTO practice_call_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",SETTING_KEY,value);
 return true;
}

const pacificParts=ms=>{
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms));
 const out={};for(const p of parts)out[p.type]=p.value;return out;
};
export function pacificHour(ms){return Number(pacificParts(ms).hour);}
export function inQuietHours(ms){const h=pacificHour(ms);return h>=QUIET_START||h<QUIET_END;}
export function nextPacificOpen(ms){
 if(!inQuietHours(ms))return ms;
 const p=pacificParts(ms), hour=Number(p.hour);
 let year=+p.year,month=+p.month,day=+p.day;
 if(hour>=QUIET_START){
  const next=new Date(Date.UTC(year,month-1,day+1));
  year=next.getUTCFullYear();month=next.getUTCMonth()+1;day=next.getUTCDate();
 }
 let guess=Date.UTC(year,month-1,day,QUIET_END,0,0);
 for(let i=0;i<4;i++){
  const got=pacificParts(guess);
  const asUtc=Date.UTC(+got.year,+got.month-1,+got.day,+got.hour,+got.minute,+got.second);
  guess+=Date.UTC(year,month-1,day,QUIET_END,0,0)-asUtc;
 }
 return guess;
}

const spamName=name=>/\b(spam|scam|telemarket(?:er|ing)?|robocall|unknown caller|wireless caller|toll free|unavailable|restricted)\b/i.test(name||"");
const realIntent=text=>/\b(massage|appointment|book(?:ing)?|schedule|available|availability|session|pain|tonight|tomorrow|today|reschedule|cancel(?:lation)?|gift card|package)\b/i.test(text||"");
const robocallText=text=>/\b(auto(?:mobile)? warranty|car warranty|vehicle warranty|final expense|life insurance|health insurance|student loan|debt consolidation|credit card (?:debt|interest)|irs\b|social security|solar(?: panel)?|home warranty|google (?:business )?listing|business listing|search engine|seo\b|press (?:one|1)|call(?:ing)? (?:us )?back at|this is (?:an? )?(?:automated|recorded) (?:call|message)|we(?:'ve| have) been trying to (?:reach|contact) you|do not hang up|limited time offer|act now)\b/i.test(text||"");
const silentText=text=>{
 const clean=String(text||"").replace(/\s+/g," ").trim();
 return !clean||/^(?:\(?\s*(?:silence|no speech|inaudible|unintelligible|blank|empty)\s*\)?|\.|thank you\.?)$/i.test(clean);
};

export function classifyMissedCall(row){
 const reasons=[];
 const transcript=String(row.transcript||"");
 const known=Boolean(row.kind&&row.contact_id);
 if(realIntent(transcript))return {spam:false,reason:"Voicemail asks about a visit, booking, or similar real request."};
 if(robocallText(transcript))reasons.push("Voicemail transcript matches a sales or robocall pitch.");
 if(spamName(row.caller_name))reasons.push("Caller name looks like spam or a telemarketer: "+String(row.caller_name).slice(0,80)+".");
 if(/fail/i.test(row.stir_verstat||""))reasons.push("Twilio STIR/SHAKEN validation failed ("+row.stir_verstat+").");
 if(row.line_type==="premium"&&!known)reasons.push("Lookup line type is premium.");
 const seconds=Number(row.recording_seconds||row.call_seconds||0);
 if(!row.recording_sid&&seconds>0&&seconds<=8&&!known)reasons.push("Very short call with no voicemail.");
 if(row.recording_sid&&silentText(transcript)&&Number(row.recording_seconds||0)<=20&&row.transcription_status==="completed")
  reasons.push("Voicemail is short and has no usable speech.");
 if(row.voicemail_outcome==="absent"&&seconds<=8&&!known)reasons.push("Caller left no voicemail on a very short call.");
 // A saved CRM contact is treated as a real caller unless the voicemail itself is a robocall pitch.
 if(known&&!robocallText(transcript))return {spam:false,reason:reasons.length?"Known contact; ignored weaker spam signals: "+reasons.join(" "):"Known contact."};
 if(reasons.length)return {spam:true,reason:reasons.join(" ")};
 return {spam:false,reason:"No spam or robocall signals."};
}

function twilioAuth(e){
 const user=sid(e.TWILIO_API_KEY_SID,"SK")&&e.TWILIO_API_KEY_SECRET?e.TWILIO_API_KEY_SID:e.TWILIO_ACCOUNT_SID;
 const secret=user===e.TWILIO_ACCOUNT_SID?e.TWILIO_AUTH_TOKEN:e.TWILIO_API_KEY_SECRET;
 return "Basic "+btoa(user+":"+secret);
}

async function lookupCaller(e,caller,fetcher){
 if(!caller||!e.TWILIO_ACCOUNT_SID||!e.TWILIO_AUTH_TOKEN)return {};
 try{
  const r=await fetcher("https://lookups.twilio.com/v2/PhoneNumbers/"+encodeURIComponent(caller)+"?Fields=line_type_intelligence,caller_name",{
   headers:{Authorization:"Basic "+btoa(e.TWILIO_ACCOUNT_SID+":"+e.TWILIO_AUTH_TOKEN)},signal:AbortSignal.timeout(4000)
  });
  if(!r.ok)return {};
  const data=await r.json();
  return {line_type:data?.line_type_intelligence?.type||null,caller_name:data?.caller_name?.caller_name||null,sms_capable:data?.line_type_intelligence?.type? !["landline","premium"].includes(data.line_type_intelligence.type):null};
 }catch{return {};}
}

async function assignUnknownLead(db,env,row){
 if(row.kind&&row.contact_id)return row;
 const caller=phone(row.caller_phone);
 if(!caller||!env.TWILIO_AUTH_TOKEN)return row;
 const id=await incomingUnknownLeadId(env.TWILIO_AUTH_TOKEN,caller);
 await run(db,`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone)
  VALUES(?,'browse','','Unnamed lead','',?) ON CONFLICT(id) DO NOTHING`,id,caller);
 await run(db,"UPDATE practice_inbound_calls SET kind='b2c',contact_id=? WHERE call_sid=? AND contact_id IS NULL",id,row.call_sid);
 return {...row,kind:"b2c",contact_id:id};
}

async function contactName(db,row){
 if(!row.kind||!row.contact_id)return null;
 try{return (await loadContact(db,row.kind,row.contact_id))?.name||null;}catch{return null;}
}

export async function readUnhandledCallAlerts(db,now=Date.now()){
 await ensureMissedCallSchema(db);
 const rows=await all(db,`SELECT call_sid,caller_phone,kind,contact_id,created_at,recording_sid,recording_seconds,transcript,spam_label,handled_at
  FROM practice_inbound_calls WHERE status='missed' AND classified_at IS NOT NULL AND handled_at IS NULL
  AND COALESCE(spam_label,'')<>'likely_spam' AND created_at>? ORDER BY created_at DESC LIMIT 50`,now-30*DAY);
 const alerts=[];
 for(const row of rows){
  const name=await contactName(db,row);
  const voicemail=Boolean(row.recording_sid);
  alerts.push({
   id:row.call_sid,type:voicemail?"Voicemail":"Missed call",at:row.created_at,
   name:name||phone(row.caller_phone)||"Unknown caller",
   text:voicemail?"left a voicemail":"called and missed you",
   detail:[phone(row.caller_phone),row.recording_seconds?row.recording_seconds+" sec":"",row.transcript||""].filter(Boolean).join(" · "),
   href:row.kind&&row.contact_id?"/admin/contact?kind="+encodeURIComponent(row.kind)+"&id="+encodeURIComponent(row.contact_id)+"&tab=call":"/admin/communications/incoming",
   recording:voicemail?MEDIA+"?call="+row.call_sid:null,needsAction:true
  });
 }
 return alerts;
}

export async function readSpamCallNotes(db,now=Date.now()){
 await ensureMissedCallSchema(db);
 return (await all(db,`SELECT call_sid,caller_phone,created_at,spam_reason,transcript FROM practice_inbound_calls
  WHERE status='missed' AND spam_label='likely_spam' AND created_at>? ORDER BY created_at DESC LIMIT 20`,now-30*DAY)).map(row=>({
  id:row.call_sid,type:"Likely spam",at:row.created_at,name:phone(row.caller_phone)||"Unknown caller",
  text:"likely spam call",detail:row.spam_reason||"",href:"/admin/communications/incoming",needsAction:false
 }));
}

async function fetchClassicTranscript(e,recording,fetcher){
 const r=await fetcher("https://api.twilio.com/2010-04-01/Accounts/"+e.TWILIO_ACCOUNT_SID+"/Recordings/"+recording+"/Transcriptions.json",{
  headers:{Authorization:twilioAuth(e)},signal:AbortSignal.timeout(8000)
 });
 if(!r.ok)return null;
 const data=await r.json();
 const item=(data.transcriptions||[])[0];
 if(!item)return null;
 return {sid:item.sid,status:item.status,text:item.transcription_text||item.transcriptionText||""};
}

async function requestBatchTranscript(e,recording,fetcher){
 const listed=await fetcher("https://voice.twilio.com/v3/TranscriptionConfigurations",{headers:{Authorization:twilioAuth(e)},signal:AbortSignal.timeout(8000)}).catch(()=>null);
 let config=e.TWILIO_TRANSCRIPTION_CONFIGURATION_ID||"";
 if(!config&&listed?.ok){
  const data=await listed.json().catch(()=>null);
  config=(data?.configurations||data?.items||[])[0]?.id||"";
 }
 if(!config)return null;
 const created=await fetcher("https://voice.twilio.com/v3/Transcriptions",{
  method:"POST",headers:{Authorization:twilioAuth(e),"Content-Type":"application/json"},
  body:JSON.stringify({sourceId:recording,transcriptionConfigurationId:config}),signal:AbortSignal.timeout(8000)
 });
 if(!created.ok)return null;
 return created.json();
}

async function pollBatchTranscript(e,id,fetcher){
 const r=await fetcher("https://voice.twilio.com/v3/Transcriptions/"+encodeURIComponent(id),{headers:{Authorization:twilioAuth(e)},signal:AbortSignal.timeout(8000)});
 if(!r.ok)return null;
 return r.json();
}

function batchText(data){
 const t=data?.transcription||data;
 if(!t)return "";
 if(typeof t.transcript==="string")return t.transcript;
 const sentences=t.sentences||t.results||[];
 if(Array.isArray(sentences)&&sentences.length)return sentences.map(s=>s.text||s.transcript||"").join(" ").trim();
 return t.text||"";
}

export async function storeTranscript(db,call,fields){
 await run(db,`UPDATE practice_inbound_calls SET transcript=COALESCE(?,transcript),transcription_sid=COALESCE(?,transcription_sid),
  transcription_status=COALESCE(?,transcription_status) WHERE call_sid=?`,fields.text??null,fields.sid??null,fields.status??null,call);
}

export async function transcribeRecording(e,row,{fetcher=globalThis.fetch}={}){
 if(!row?.recording_sid||row.transcript)return row;
 if(Number(row.recording_seconds||0)>0&&Number(row.recording_seconds)<2){
  await storeTranscript(e.PRACTICE_DB,row.call_sid,{status:"skipped",text:""});
  return {...row,transcription_status:"skipped",transcript:""};
 }
 try{
  const classic=await fetchClassicTranscript(e,row.recording_sid,fetcher);
  if(classic?.status==="completed"){
   await storeTranscript(e.PRACTICE_DB,row.call_sid,{sid:classic.sid,status:"completed",text:classic.text||""});
   return {...row,transcription_sid:classic.sid,transcription_status:"completed",transcript:classic.text||""};
  }
  if(classic?.status)await storeTranscript(e.PRACTICE_DB,row.call_sid,{sid:classic.sid,status:classic.status});
 }catch{}
 try{
  if(row.transcription_sid&&String(row.transcription_sid).startsWith("voice_transcription_")){
   const polled=await pollBatchTranscript(e,row.transcription_sid,fetcher);
   if(polled?.status==="COMPLETED"||polled?.transcription?.status==="COMPLETED"){
    const text=batchText(polled);
    await storeTranscript(e.PRACTICE_DB,row.call_sid,{status:"completed",text});
    return {...row,transcription_status:"completed",transcript:text};
   }
  }else{
   const created=await requestBatchTranscript(e,row.recording_sid,fetcher);
   const id=created?.transcription?.id||created?.id;
   if(id){
    await storeTranscript(e.PRACTICE_DB,row.call_sid,{sid:id,status:"pending"});
    return {...row,transcription_sid:id,transcription_status:"pending"};
   }
  }
 }catch{}
 if(!row.transcription_status)await storeTranscript(e.PRACTICE_DB,row.call_sid,{status:"pending"});
 return {...row,transcription_status:row.transcription_status||"pending"};
}

function voicemailSettled(row,now){
 if(!row.voicemail_attempt)return true;
 if(row.recording_sid||row.voicemail_outcome==="absent"||row.voicemail_outcome==="completed")return true;
 return row.call_ended_at&&now-row.call_ended_at>=CALL_END_WAIT_MS;
}
function transcriptSettled(row,now){
 if(!row.recording_sid)return true;
 if(["completed","failed","skipped"].includes(row.transcription_status))return true;
 const start=row.call_ended_at||row.created_at;
 return now-start>=TRANSCRIBE_WAIT_MS;
}
function callSettled(row,now){
 if(row.call_ended_at)return true;
 return now-row.created_at>=CALL_END_WAIT_MS;
}

async function optedOut(db,caller){
 return Boolean(await first(db,"SELECT phone FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NOT NULL",caller).catch(()=>null));
}

async function sendTextback(e,row,now,origin,fetcher){
 const db=e.PRACTICE_DB, caller=phone(row.caller_phone);
 const skip=async(reason)=>{
  await run(db,"UPDATE practice_inbound_calls SET textback_status='skipped',textback_reason=? WHERE call_sid=?",reason,row.call_sid);
  return {sent:false,reason};
 };
 if(row.spam_label==="likely_spam")return skip(row.spam_reason||"Likely spam.");
 if(!caller)return skip("Caller number is missing or invalid.");
 if(caller===phone(e.TWILIO_FROM_NUMBER))return skip("Caller is the business number.");
 if(await optedOut(db,caller))return skip("Number is on the SMS opt-out list.");
 if(row.line_type==="landline"||row.line_type==="premium")return skip("Number cannot receive SMS ("+row.line_type+").");
 const recent=await first(db,"SELECT last_sent_at FROM practice_missed_call_textbacks WHERE phone=?",caller);
 if(recent&&now-recent.last_sent_at<DAY)return skip("Already sent a missed-call text to this number in the last 24 hours.");
 if(!smsReady(e))return skip("Texting is not configured.");
 if(inQuietHours(now)){
  const after=nextPacificOpen(now);
  await run(db,"UPDATE practice_inbound_calls SET textback_status='held',textback_reason=?,textback_after=? WHERE call_sid=?",
   "Held until 8am Pacific.",after,row.call_sid);
  return {sent:false,reason:"held",after};
 }
 const claimed=await first(db,`UPDATE practice_inbound_calls SET textback_status='sending' WHERE call_sid=? AND (textback_status IS NULL OR textback_status IN ('pending','held')) RETURNING call_sid`,row.call_sid);
 if(!claimed)return {sent:false,reason:row.textback_status||"already handled"};
 let contactRow=row;
 if(!contactRow.kind||!contactRow.contact_id)contactRow=await assignUnknownLead(db,e,contactRow);
 await ensureCommunicationSchema(db);
 const body=await missedCallTextbackMessage(db,e);
 const id="missed-textback-"+row.call_sid;
 await run(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,body,status,created_at)
  VALUES(?,?,?,'sms',?,?,'dispatching',?) ON CONFLICT(id) DO NOTHING`,id,contactRow.kind,contactRow.contact_id,caller,body,now);
 try{
  const provider=await sendPracticeSms(e,{destination:caller,body,origin,id});
  await run(db,"UPDATE practice_communications SET provider_id=?,status='accepted' WHERE id=?",provider,id);
  await run(db,"UPDATE practice_inbound_calls SET textback_status='sent',textback_sid=?,textback_at=?,textback_reason=NULL WHERE call_sid=?",provider,now,row.call_sid);
  await run(db,`INSERT INTO practice_missed_call_textbacks(phone,last_sent_at,last_call_sid) VALUES(?,?,?)
   ON CONFLICT(phone) DO UPDATE SET last_sent_at=excluded.last_sent_at,last_call_sid=excluded.last_call_sid`,caller,now,row.call_sid);
  return {sent:true,sid:provider};
 }catch{
  await run(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",id);
  await run(db,"UPDATE practice_inbound_calls SET textback_status='failed',textback_reason=? WHERE call_sid=?","Twilio did not accept the text-back.",row.call_sid);
  return {sent:false,reason:"send failed"};
 }
}

export async function finishMissedCall(e,callSid,{now=Date.now(),origin="https://masonpalmer.co",fetcher=globalThis.fetch,allowTextback=true}={}){
 const db=e.PRACTICE_DB;
 await ensureMissedCallSchema(db);
 let row=await first(db,"SELECT * FROM practice_inbound_calls WHERE call_sid=?",callSid);
 if(!row||row.status!=="missed")return null;
 if(row.classified_at&&row.textback_status&&row.textback_status!=="held"&&row.textback_status!=="pending")return row;
 if(!callSettled(row,now)||!voicemailSettled(row,now))return row;
 if(row.recording_sid&&!transcriptSettled(row,now)){
  row=await transcribeRecording(e,row,{fetcher});
  row=await first(db,"SELECT * FROM practice_inbound_calls WHERE call_sid=?",callSid);
  if(!transcriptSettled(row,now))return row;
 }
 if(row.recording_sid&&!["completed","failed","skipped"].includes(row.transcription_status)){
  await storeTranscript(db,callSid,{status:"failed"});
  row={...row,transcription_status:"failed"};
 }
 if(!row.line_type&&phone(row.caller_phone)){
  const look=await lookupCaller(e,phone(row.caller_phone),fetcher);
  if(look.line_type||look.caller_name){
   await run(db,"UPDATE practice_inbound_calls SET line_type=COALESCE(?,line_type),caller_name=COALESCE(caller_name,?) WHERE call_sid=?",look.line_type,look.caller_name,callSid);
   row={...row,line_type:look.line_type||row.line_type,caller_name:row.caller_name||look.caller_name};
  }
 }
 if(!row.classified_at){
  const verdict=classifyMissedCall(row);
  await run(db,"UPDATE practice_inbound_calls SET spam_label=?,spam_reason=?,classified_at=? WHERE call_sid=? AND classified_at IS NULL",
   verdict.spam?"likely_spam":"real",verdict.reason,now,callSid);
  row={...row,spam_label:verdict.spam?"likely_spam":"real",spam_reason:verdict.reason,classified_at:now};
 }
 if(row.spam_label!=="likely_spam"&&(!row.kind||!row.contact_id))row=await assignUnknownLead(db,e,row);
 if(!allowTextback){
  if(!row.textback_status)await run(db,"UPDATE practice_inbound_calls SET textback_status='skipped',textback_reason=? WHERE call_sid=?","Historical call; text-back was not sent.",callSid);
  return first(db,"SELECT * FROM practice_inbound_calls WHERE call_sid=?",callSid);
 }
 if(row.spam_label==="likely_spam"){
  await run(db,"UPDATE practice_inbound_calls SET textback_status='skipped',textback_reason=? WHERE call_sid=? AND (textback_status IS NULL OR textback_status='pending')",row.spam_reason||"Likely spam.",callSid);
  return first(db,"SELECT * FROM practice_inbound_calls WHERE call_sid=?",callSid);
 }
 if(!row.textback_status||row.textback_status==="pending"||(row.textback_status==="held"&&(!row.textback_after||row.textback_after<=now)))
  await sendTextback(e,row,now,origin,fetcher);
 return first(db,"SELECT * FROM practice_inbound_calls WHERE call_sid=?",callSid);
}

export async function noteInboundSignals(db,call,params){
 await ensureMissedCallSchema(db);
 const stir=String(params.get("StirVerstat")||"").slice(0,80)||null;
 const name=String(params.get("CallerName")||"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,80)||null;
 if(stir||name)await run(db,"UPDATE practice_inbound_calls SET stir_verstat=COALESCE(?,stir_verstat),caller_name=COALESCE(?,caller_name) WHERE call_sid=?",stir,name,call);
}

export async function noteCallEnded(db,call,params,now=Date.now()){
 await ensureMissedCallSchema(db);
 const duration=/^\d{1,5}$/.test(params.get("CallDuration")||"")?Number(params.get("CallDuration")):null;
 const reason=params.get("CallStatus")||params.get("DialCallStatus")||null;
 await run(db,`UPDATE practice_inbound_calls SET call_ended_at=COALESCE(call_ended_at,?),call_seconds=COALESCE(?,call_seconds),
  miss_reason=COALESCE(miss_reason,?) WHERE call_sid=?`,now,duration,reason,call);
}

export async function noteVoicemailOutcome(db,call,outcome){
 await ensureMissedCallSchema(db);
 await run(db,"UPDATE practice_inbound_calls SET voicemail_outcome=? WHERE call_sid=?",outcome,call);
}

export async function backfillMissedCalls(e,{now=Date.now(),fetcher=globalThis.fetch}={}){
 await ensureMissedCallSchema(e.PRACTICE_DB);
 const rows=await all(e.PRACTICE_DB,`SELECT call_sid FROM practice_inbound_calls WHERE status='missed' AND (classified_at IS NULL OR (recording_sid IS NOT NULL AND COALESCE(transcription_status,'') NOT IN ('completed','failed','skipped')))`);
 for(const row of rows){
  await run(e.PRACTICE_DB,"UPDATE practice_inbound_calls SET call_ended_at=COALESCE(call_ended_at,created_at), voicemail_outcome=COALESCE(voicemail_outcome, CASE WHEN recording_sid IS NOT NULL THEN 'completed' WHEN voicemail_attempt=1 THEN 'absent' ELSE 'none' END) WHERE call_sid=?",row.call_sid);
  await finishMissedCall(e,row.call_sid,{now,fetcher,allowTextback:false,origin:"https://masonpalmer.co"});
 }
}

export async function runMissedCallMaintenance(e,{now=Date.now(),origin="https://masonpalmer.co",fetcher=globalThis.fetch}={}){
 if(!e?.PRACTICE_DB)return;
 await backfillMissedCalls(e,{now,fetcher});
 const due=await all(e.PRACTICE_DB,`SELECT call_sid FROM practice_inbound_calls WHERE status='missed' AND (
  classified_at IS NULL OR textback_status IN ('pending','held') OR (recording_sid IS NOT NULL AND COALESCE(transcription_status,'') NOT IN ('completed','failed','skipped'))
 ) ORDER BY created_at DESC LIMIT 25`);
 for(const row of due)await finishMissedCall(e,row.call_sid,{now,origin,fetcher,allowTextback:true});
}

export async function markCallHandled(db,callSid,now=Date.now()){
 await ensureMissedCallSchema(db);
 if(!sid(callSid,"CA"))return false;
 const r=await run(db,"UPDATE practice_inbound_calls SET handled_at=? WHERE call_sid=? AND status='missed' AND handled_at IS NULL",now,callSid);
 return Number(r.meta?.changes)===1;
}

export async function missedCallApi(req,db,origin=new URL(req.url).origin){
 if(!["GET","POST"].includes(req.method))return json({error:"Method not allowed"},405);
 if(!db)return json({error:"Missed calls unavailable"},503);
 await ensureMissedCallSchema(db);
 if(req.method==="GET"){
  const rows=await all(db,`SELECT call_sid,caller_phone,kind,contact_id,status,created_at,duration_seconds,call_seconds,recording_sid,recording_seconds,
   transcript,transcription_status,spam_label,spam_reason,handled_at,classified_at,textback_status,textback_reason,stir_verstat,caller_name,line_type,miss_reason
   FROM practice_inbound_calls WHERE status='missed' ORDER BY created_at DESC LIMIT 100`);
  const items=[];
  for(const row of rows){
   items.push({
    callSid:row.call_sid,callerPhone:row.caller_phone,contactKind:row.kind,contactId:row.contact_id,
    contactName:await contactName(db,row),createdAt:row.created_at,durationSeconds:row.call_seconds??row.duration_seconds,
    voicemail:Boolean(row.recording_sid),recordingSeconds:row.recording_seconds,recordingUrl:row.recording_sid?MEDIA+"?call="+row.call_sid:null,
    transcript:row.transcript,transcriptionStatus:row.transcription_status,spamLabel:row.spam_label,spamReason:row.spam_reason,
    handled:Boolean(row.handled_at),handledAt:row.handled_at,needsAction:Boolean(row.classified_at&&!row.handled_at&&row.spam_label!=="likely_spam"),
    textbackStatus:row.textback_status,textbackReason:row.textback_reason,stirVerstat:row.stir_verstat,callerName:row.caller_name,
    lineType:row.line_type,missReason:row.miss_reason
   });
  }
  return json({asOf:Date.now(),textbackMessage:await missedCallTextbackMessage(db),items});
 }
 if(req.headers.get("Origin")!==origin||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")))return json({error:"Forbidden"},403);
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))return json({error:"Invalid request"},400);
 const raw=await req.text();if(raw.length>1024)return json({error:"Invalid request"},400);
 let body;try{body=JSON.parse(raw);}catch{return json({error:"Invalid request"},400);}
 if(body?.handled===true&&sid(body.callSid,"CA")){
  const ok=await markCallHandled(db,body.callSid);
  return json({handled:ok,callSid:body.callSid});
 }
 if(typeof body?.textbackMessage==="string"){
  if(!await saveMissedCallTextbackMessage(db,body.textbackMessage))return json({error:"Enter a text-back message of 1 to 480 characters."},400);
  return json({saved:true,textbackMessage:await missedCallTextbackMessage(db)});
 }
 return json({error:"Invalid request"},400);
}

export function renderMissedCallBits(c){
 const bits=[];
 if(c.spam_label==="likely_spam")bits.push('<strong>Likely spam</strong>'+(c.spam_reason?' · '+escape(c.spam_reason):""));
 else if(c.status==="missed"&&!c.handled_at&&c.classified_at)bits.push("<strong>Needs action</strong>");
 else if(c.handled_at)bits.push("Handled");
 if(c.transcript)bits.push("Transcript: "+escape(c.transcript));
 else if(c.recording_sid&&c.transcription_status&&c.transcription_status!=="completed")bits.push("Transcript "+escape(c.transcription_status));
 if(c.caller_name)bits.push("Caller ID: "+escape(c.caller_name));
 if(c.line_type)bits.push("Line type: "+escape(c.line_type));
 if(c.textback_status)bits.push("Text-back: "+escape(c.textback_status)+(c.textback_reason?" · "+escape(c.textback_reason):""));
 return bits.length?"<p>"+bits.join("<br>")+"</p>":"";
}
