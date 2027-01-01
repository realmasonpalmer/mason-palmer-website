import {hasClientPhones} from "./admin-client-phone.mjs";
import {exactPhoneGroupContact} from "./contact-phone-group.mjs";
// Inbound telephony is separate from the existing outbound dialer.
const START="/api/twilio/inbound-voice";
const RESULT=START+"-result", STATUS=START+"-status", RECORDING=START+"-recording", END=START+"-end", TRANSCRIBE=START+"-transcription";
const MEDIA="/admin/communications/voicemail";
export const inboundVoicePaths=new Set([START,RESULT,STATUS,RECORDING,END,TRANSCRIBE]);
export const inboundVoiceMediaPath=MEDIA;
export const inboundVoiceLogPath="/admin/communications/incoming";
export const inboundVoiceTokenPath="/admin/communications/incoming-token";
export const inboundOwnerIdentity="mason_crm_owner_inbound";
const phone=s=>/^\+[1-9]\d{7,14}$/.test(s||"")?s:null;
const sid=(s,p)=>new RegExp("^"+p+"[0-9a-f]{32}$","i").test(s||"")?s:null;
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const first=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const all=async(db,sql,...v)=>(await db.prepare(sql).bind(...v).all()).results||[];
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const reply=(status)=>new Response(null,{status,headers});
const xml=(body)=>new Response('<?xml version="1.0" encoding="UTF-8"?><Response>'+body+'</Response>',{headers:{...headers,"Content-Type":"application/xml"}});
const hangup=()=>xml("<Hangup/>");
const callerDisplayName=value=>Array.from(String(value??"").replace(/[\x00-\x1f\x7f]/g," ").trim()).slice(0,80).join("");
const xmlAttribute=value=>value.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const seconds=(s,max)=>/^\d{1,5}$/.test(s||"")&&Number(s)<=max?Number(s):null;
const normalizePhone=raw=>{
 const str=String(raw??"").trim();
 if(!/^[0-9+(). -]+$/.test(str))return null;
 const digits=str.replace(/\D/g,"");
 return phone(str.startsWith("+")?"+"+digits:digits.length===10?"+1"+digits:digits.length===11&&digits.startsWith("1")?"+"+digits:"");
};
const normSql=col=>`replace(replace(replace(replace(replace(${col},'+',''),'-',''),' ',''),'(',''),')','')`;
const alias=(caller)=>[caller.slice(1),caller.startsWith("+1")&&caller.length===12?caller.slice(2):caller.slice(1)];
async function inboundContact(db,caller,loadContact){
 if(!caller)return null;
 const [int,local]=alias(caller);
 const override=await hasClientPhones(db);
 const rows=await all(db,`SELECT 'b2b' kind,id,email,phone,NULL linked_client,0 placeholder FROM practice_business_leads WHERE ${normSql("phone")} IN (?,?)
 UNION ALL SELECT 'b2c',l.id,l.email,l.phone,p.client_id,
 CASE WHEN l.plan='browse' AND l.starts_at='' AND l.name='Unnamed lead' AND COALESCE(l.email,'')='' AND COALESCE(l.stripe_session_id,'')='' THEN 1 ELSE 0 END FROM practice_checkout_leads l
 LEFT JOIN purchases p ON p.stripe_session_id=l.stripe_session_id WHERE ${normSql("l.phone")} IN (?,?)
 UNION ALL SELECT 'client',c.id,c.email,NULL,NULL,0 FROM clients c WHERE
 EXISTS(SELECT 1 FROM practice_manual_visits WHERE client_id=c.id AND phone_e164=?)
 OR EXISTS(SELECT 1 FROM practice_booking_sms_consent s JOIN practice_bookings b ON b.id=s.booking_id WHERE b.client_id=c.id AND s.phone_e164=?)
 OR EXISTS(SELECT 1 FROM practice_checkout_leads l JOIN purchases p ON p.stripe_session_id=l.stripe_session_id
   WHERE p.client_id=c.id AND ${normSql("l.phone")} IN (?,?))
 ${override?"OR EXISTS(SELECT 1 FROM practice_client_phones cp WHERE cp.client_id=c.id AND cp.phone=?)":""}
 LIMIT 101`,int,local,int,local,caller,caller,int,local,...(override?[caller]:[]));
 if(rows.length>100)return null;
 const current=(await Promise.all(rows.map(async r=>{
  const value=r.kind==="client"?(await loadContact(db,r.kind,r.id))?.phone:r.phone;
  return normalizePhone(value)===caller?r:null;
 }))).filter(Boolean);
 return exactPhoneGroupContact(current);
}
export function inboundVoiceReady(e){
 const business=phone(e.TWILIO_FROM_NUMBER);
 const mode=e.TWILIO_INBOUND_VOICE_MODE;
 return e.PRACTICE_TWILIO_INBOUND_VOICE==="enabled"&&!!business&&(mode==="voicemail"||mode==="crm"&&!!sid(e.TWILIO_API_KEY_SID,"SK")&&!!e.TWILIO_API_KEY_SECRET)&&
  !!sid(e.TWILIO_ACCOUNT_SID,"AC")&&!!e.TWILIO_AUTH_TOKEN&&!!e.PRACTICE_DB;
}
const voicemail=(origin,call)=>xml('<Say>You reached Mason Palmer Massage. Please leave a message after the tone.</Say>'+
 '<Record maxLength="90" timeout="5" finishOnKey="#" playBeep="true" trim="trim-silence" transcribe="true" transcribeCallback="'+origin+TRANSCRIBE+
 '?call='+call+'" action="'+origin+END+
 '?call='+call+'" method="POST" recordingStatusCallback="'+origin+RECORDING+'?call='+call+
 '" recordingStatusCallbackMethod="POST" recordingStatusCallbackEvent="completed absent"/><Hangup/>');
async function afterMissed(e,call,origin,waitUntil){
 const {finishMissedCall}=await import("./admin-missed-call.mjs");
 const work=finishMissedCall(e,call,{origin}).catch(()=>{});
 if(typeof waitUntil==="function")waitUntil(work);else await work;
}
export async function inboundVoiceCallback(req,e,origin,{verifyTwilio,loadContact,waitUntil}={}){
 const u=new URL(req.url),{pathname}=u;
 if(req.method!=="POST"||u.origin!==origin||!inboundVoicePaths.has(pathname)||!inboundVoiceReady(e))return reply(404);
 if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||"")||Number(req.headers.get("Content-Length")||0)>64000)return reply(400);
 const raw=await req.text();if(raw.length>64000)return reply(400);
 const p=new URLSearchParams(raw);
 if(!await verifyTwilio(req,p,e.TWILIO_AUTH_TOKEN)||p.get("AccountSid")!==e.TWILIO_ACCOUNT_SID)return reply(403);
 const call=sid(p.get("CallSid"),"CA"),db=e.PRACTICE_DB;
 if(!call)return reply(400);
 const {ensureMissedCallSchema}=await import("./admin-missed-call.mjs");
 await ensureMissedCallSchema(db);
 if(pathname===START){
  if(p.get("Direction")!=="inbound"||p.get("To")!==e.TWILIO_FROM_NUMBER)return reply(403);
  const caller=phone(p.get("From"));
  // Keep unrecognized callers unassigned; never guess which contact should see the record.
  const contact=await inboundContact(db,caller,loadContact).catch(()=>null);
  const {noteInboundSignals}=await import("./admin-missed-call.mjs");
  const row=await first(db,`INSERT INTO practice_inbound_calls(call_sid,caller_phone,kind,contact_id,created_at)
    VALUES(?,?,?,?,?) ON CONFLICT(call_sid) DO UPDATE SET call_sid=excluded.call_sid RETURNING status,kind,contact_id`,call,caller,contact?.kind??null,contact?.id??null,Date.now());
  await noteInboundSignals(db,call,p);
  if(row?.status!=="ringing")return hangup();
  if(e.TWILIO_INBOUND_VOICE_MODE==="voicemail"){
   const opened=await first(db,"UPDATE practice_inbound_calls SET status='missed',voicemail_attempt=1,miss_reason='voicemail' WHERE call_sid=? AND voicemail_attempt=0 RETURNING call_sid",call);
   return opened?voicemail(origin,call):hangup();
  }
  const matched=row.kind&&row.contact_id?await loadContact(db,row.kind,row.contact_id).catch(()=>null):null;
  const display=matched&&normalizePhone(matched.phone)===caller?callerDisplayName(matched.name):"";
  const client=display?'<Identity>'+inboundOwnerIdentity+'</Identity><Parameter name="crmCallerName" value="'+xmlAttribute(display)+'"/>':inboundOwnerIdentity;
  return xml('<Dial answerOnBridge="true" timeout="24" timeLimit="1800" action="'+origin+RESULT+
    '" method="POST"><Client>'+client+'</Client></Dial>');
 }
 if(pathname===STATUS){
  // Twilio number-level callback covers the caller hanging up during ringing.
  if(!["completed","busy","failed","no-answer","canceled"].includes(p.get("CallStatus")))return reply(204);
  const end=p.get("CallStatus");
  const {noteCallEnded}=await import("./admin-missed-call.mjs");
  if(end==="completed"&&seconds(p.get("CallDuration"),3600)>0){
   await noteCallEnded(db,call,p);
   await afterMissed(e,call,origin,waitUntil);
   return reply(204);
  }
  await run(db,"UPDATE practice_inbound_calls SET status='missed' WHERE call_sid=? AND status='ringing'",call);
  await noteCallEnded(db,call,p);
  await afterMissed(e,call,origin,waitUntil);
  return reply(204);
 }
 if(pathname===RESULT){
  const outcome=p.get("DialCallStatus");
  if(outcome==="completed"||p.get("DialBridged")==="true"){
   await run(db,`UPDATE practice_inbound_calls SET status='answered',duration_seconds=COALESCE(?,duration_seconds)
    WHERE call_sid=? AND voicemail_attempt=0`,seconds(p.get("DialCallDuration"),3600),call);
   return hangup();
  }
  if(!["busy","failed","no-answer","canceled"].includes(outcome))return hangup();
  const eligible=outcome!=="canceled";
  const row=await first(db,`UPDATE practice_inbound_calls SET status='missed',voicemail_attempt=?,miss_reason=?
   WHERE call_sid=? AND status<>'answered' AND voicemail_attempt=0 RETURNING call_sid`,eligible?1:0,outcome,call);
  if(row&&!eligible){
   const {noteCallEnded,noteVoicemailOutcome}=await import("./admin-missed-call.mjs");
   await noteVoicemailOutcome(db,call,"none");
   await noteCallEnded(db,call,p);
   await afterMissed(e,call,origin,waitUntil);
  }
  return row&&eligible?voicemail(origin,call):hangup();
 }
 if(u.searchParams.get("call")!==call)return reply(403);
 if(pathname===END){
  const {noteCallEnded}=await import("./admin-missed-call.mjs");
  await noteCallEnded(db,call,p);
  await afterMissed(e,call,origin,waitUntil);
  return hangup();
 }
 if(pathname===TRANSCRIBE){
  const {storeTranscript}=await import("./admin-missed-call.mjs");
  const status=p.get("TranscriptionStatus"), text=String(p.get("TranscriptionText")||"").slice(0,4000);
  const tsid=sid(p.get("TranscriptionSid"),"TR");
  if(status==="completed"||status==="failed"){
   await storeTranscript(db,call,{sid:tsid,status,text:status==="completed"?text:null});
   await afterMissed(e,call,origin,waitUntil);
  }
  return reply(204);
 }
 const recording=sid(p.get("RecordingSid"),"RE"),duration=seconds(p.get("RecordingDuration"),95);
 const {noteVoicemailOutcome}=await import("./admin-missed-call.mjs");
 if(p.get("RecordingStatus")==="absent"){
  await noteVoicemailOutcome(db,call,"absent");
  await afterMissed(e,call,origin,waitUntil);
 }
 if(p.get("RecordingStatus")==="completed"&&recording&&duration>0&&(!p.get("RecordingSource")||p.get("RecordingSource")==="RecordVerb")){
  await run(db,`UPDATE OR IGNORE practice_inbound_calls SET recording_sid=?,recording_seconds=?
    WHERE call_sid=? AND voicemail_attempt=1 AND status='missed' AND recording_sid IS NULL`,recording,duration,call);
  await noteVoicemailOutcome(db,call,"completed");
  await afterMissed(e,call,origin,waitUntil);
 }
 return reply(204);
}
export async function inboundVoiceHistory(db,c,enabled){
 if(!enabled||!c?.kind||!c.id)return [];
 const currentPhone=normalizePhone(c.phone);
 const {ensureMissedCallSchema}=await import("./admin-missed-call.mjs");
 await ensureMissedCallSchema(db);
 const query=`SELECT call_sid,status,duration_seconds,recording_seconds,created_at,recording_sid,transcript,spam_label,spam_reason,handled_at,classified_at FROM practice_inbound_calls`;
 const sameGroup=currentPhone&&c.email&&["client","b2c"].includes(c.kind);
 const calls=sameGroup?await all(db,query+` WHERE (kind=? AND contact_id=?) OR
   (kind='b2c' AND caller_phone=? AND contact_id IN (SELECT id FROM practice_checkout_leads WHERE lower(email)=lower(?) AND ${normSql("phone")} IN (?,?)))
   ORDER BY created_at DESC LIMIT 50`,c.kind,c.id,currentPhone,c.email,...alias(currentPhone)):
   await all(db,query+" WHERE kind=? AND contact_id=? ORDER BY created_at DESC LIMIT 50",c.kind,c.id);
 return calls.flatMap(call=>[
  {id:"incoming-"+call.call_sid,channel:"call",direction:"inbound",status:call.status==="answered"?"Answered":call.status==="missed"?"Missed call":"Ringing",created_at:call.created_at,duration_seconds:call.duration_seconds},
  ...(call.recording_sid?[{id:"voicemail-"+call.call_sid,channel:"call",direction:"inbound",status:"Voicemail",created_at:call.created_at+1,duration_seconds:call.recording_seconds,voicemail_url:MEDIA+"?call="+call.call_sid,body:[call.spam_label==="likely_spam"?"Likely spam"+(call.spam_reason?": "+call.spam_reason:""):"",call.transcript||""].filter(Boolean).join("\n")||null}]:[])
 ]);
}
// This covers unassigned callers without displaying their calls on any contact.
export async function renderInboundVoiceLog(db,when,escape){
 const {ensureMissedCallSchema,renderMissedCallBits,missedCallTextbackMessage}=await import("./admin-missed-call.mjs");
 await ensureMissedCallSchema(db);
 const calls=await all(db,"SELECT call_sid,caller_phone,kind,contact_id,status,created_at,duration_seconds,call_seconds,recording_sid,recording_seconds,transcript,transcription_status,spam_label,spam_reason,handled_at,classified_at,caller_name,line_type,textback_status,textback_reason FROM practice_inbound_calls ORDER BY created_at DESC LIMIT 50");
 const message=await missedCallTextbackMessage(db);
 return '<h1>Incoming calls</h1><p>Recent calls to the business number.</p>'+
 '<form method="POST" action="/admin/communications/incoming"><p><label>Missed-call text-back <textarea name="textback" maxlength="480" rows="3">'+escape(message)+'</textarea></label></p><button type="submit" name="save_textback" value="1">Save text-back message</button></form>'+
 (calls.length?'<ol class="record-list">'+calls.map(c=>{
  const call=sid(c.call_sid,"CA");
  const contact=c.contact_id&&["b2b","b2c","client"].includes(c.kind)?' · <a href="/admin/contact?kind='+c.kind+'&amp;id='+escape(encodeURIComponent(c.contact_id))+'">Open contact</a>':' · Unassigned';
  const player=call&&sid(c.recording_sid,"RE")?'<p><audio controls preload="none" aria-label="Play voicemail" src="'+MEDIA+'?call='+call+'"></audio></p>':"";
  const handle=c.status==="missed"&&c.classified_at&&!c.handled_at&&c.spam_label!=="likely_spam"?'<form method="POST" action="/admin/communications/incoming"><input type="hidden" name="handled" value="'+escape(call)+'"><button type="submit">Mark handled</button></form>':"";
  const label=c.spam_label==="likely_spam"?"Likely spam":c.status==="missed"?"Missed call":c.status==="answered"?"Answered":"Ringing";
  return '<li><strong>'+escape(phone(c.caller_phone)||"Unknown caller")+'</strong> · '+escape(label)+' · '+escape(when(new Date(c.created_at).toISOString()))+(c.recording_seconds?' · '+escape(c.recording_seconds)+' sec voicemail':c.call_seconds?' · '+escape(c.call_seconds)+' sec':"")+contact+player+renderMissedCallBits(c)+handle+'</li>';
 }).join("")+'</ol>':'<p>No incoming calls yet.</p>');
}
// Call only from the owner-verified admin router. Resolve the provider SID from D1;
// never fetch a user/whitelisted callback URL or accept redirects.
export async function inboundVoiceMedia(req,e,fetcher=(...args)=>globalThis.fetch(...args)){
 if(req.method!=="GET"&&req.method!=="HEAD")return reply(405);
 const u=new URL(req.url),call=sid(u.searchParams.get("call"),"CA");
 if(!call||!inboundVoiceReady(e))return reply(404);
 const row=await first(e.PRACTICE_DB,"SELECT recording_sid FROM practice_inbound_calls WHERE call_sid=? AND voicemail_attempt=1 AND status='missed'",call);
 const record=sid(row?.recording_sid,"RE");
 if(!record)return reply(404);
 const user=sid(e.TWILIO_API_KEY_SID,"SK")&&e.TWILIO_API_KEY_SECRET?e.TWILIO_API_KEY_SID:e.TWILIO_ACCOUNT_SID;
 const secret=user===e.TWILIO_ACCOUNT_SID?e.TWILIO_AUTH_TOKEN:e.TWILIO_API_KEY_SECRET;
 const h={Authorization:"Basic "+btoa(user+":"+secret)};
 const range=req.headers.get("Range");
 if(range&&/^bytes=\d{0,8}-\d{0,8}$/.test(range))h.Range=range;
 const url="https://api.twilio.com/2010-04-01/Accounts/"+e.TWILIO_ACCOUNT_SID+"/Recordings/"+record+".mp3";
 const method=req.method, problem=(code)=>Response.json({error:"Voicemail is temporarily unavailable.",code},{status:502,headers});
 let source;
 try{
  source=await fetcher(url,{method,headers:h,redirect:"manual",signal:AbortSignal.timeout(8000)});
 }catch{return problem("recording-network");}
 if([301,302,303,307,308].includes(source.status)){
  const location=source.headers.get("Location");
  let media;try{media=location&&new URL(location,url);}catch{}
  // Follow at most one redirect to a Twilio-operated HTTPS host. Never forward Basic credentials.
  if(!media||media.protocol!=="https:"||media.port||media.username||media.password||
     !(media.hostname==="twilio.com"||media.hostname.endsWith(".twilio.com")||media.hostname==="twiliocdn.com"||media.hostname.endsWith(".twiliocdn.com")))
   return problem("recording-redirect");
  try{source=await fetcher(media.href,{method,headers:h.Range?{Range:h.Range}:{},redirect:"manual",signal:AbortSignal.timeout(8000)});}
  catch{return problem("recording-media-network");}
 }
 if(source.status===404)return reply(404);
 if(source.status===401||source.status===403)return problem("recording-provider-access");
 if(![200,206].includes(source.status))return problem("recording-provider-response");
 if(!/^audio\/(mpeg|mp3)(?:;|$)/i.test(source.headers.get("Content-Type")||""))return problem("recording-content-type");
 const responseHeaders=new Headers({...headers,"Content-Type":"audio/mpeg","Cross-Origin-Resource-Policy":"same-origin"});
 for(const n of ["Accept-Ranges","Content-Length","Content-Range"]){const v=source.headers.get(n);if(v)responseHeaders.set(n,v);}
 return new Response(req.method==="HEAD"?null:source.body,{status:source.status,headers:responseHeaders});
}
