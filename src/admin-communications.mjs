import {feedbackSmsAllowed, saveFeedbackSmsConsent} from "./visit-feedback-sms-consent.mjs";
import {attachBookingEmailCopies} from "./booking-email-preview.mjs";
import {exactPhoneGroupContact} from "./contact-phone-group.mjs";
import {inboundVoiceHistory,inboundVoiceReady,inboundOwnerIdentity} from "./admin-inbound-voice.mjs";
import {crmReplyAddress} from "./gmail-sync.mjs";
import {clientPhoneOverride,hasClientPhones} from "./admin-client-phone.mjs";
const ROOT="/admin/contact";
const schema=[
 `CREATE TABLE IF NOT EXISTS practice_communications (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('client','b2b','b2c')),
  contact_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('call','sms','email')),
  destination TEXT NOT NULL,
  subject TEXT,
  body TEXT,
  status TEXT NOT NULL,
  provider_id TEXT,
  duration_seconds INTEGER,
  created_at INTEGER NOT NULL
)`,
 `CREATE INDEX IF NOT EXISTS practice_communications_contact ON practice_communications(kind,contact_id,created_at DESC)`,
 `CREATE TABLE IF NOT EXISTS practice_contact_sms_consent (
  phone TEXT PRIMARY KEY, evidence TEXT NOT NULL, consented_at INTEGER NOT NULL,
  revoked_at INTEGER
)`
];
export async function ensureCommunicationSchema(db){
 const installed=await all(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('practice_communications','practice_contact_sms_consent')");
 if(installed.length<2)await db.batch(schema.map(sql=>db.prepare(sql)));
}

const ID=/^[A-Za-z0-9_-]{1,128}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const kinds=["client","b2b","b2c"];
const enc=new TextEncoder();
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const run=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const first=async(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const j=(o,status=200)=>Response.json(o,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const sid=(value,prefix)=>new RegExp("^"+prefix+"[A-Fa-f0-9]{32}$").test(value||"");
const emailOk=e=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e||"");
export function dialPhone(raw){
 const input=String(raw||"").trim();if(!/^[0-9+(). -]{10,30}$/.test(input))return null;
 const digits=input.replace(/\D/g,""), n=digits.length===10&&!input.startsWith("+")?"1"+digits:digits;
 return /^1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(n)&&!/^1(?:900|976|[2-9]11)/.test(n) ? "+"+n : null;
}
export function contactLink(kind,id,value,mode="phone",label=value){
 const enabled=mode==="email"?emailOk(value):dialPhone(value);
 return enabled&&kinds.includes(kind)&&ID.test(id||"")?'<a href="'+ROOT+'?kind='+kind+'&amp;id='+encodeURIComponent(id)+(mode==="email"?'&amp;tab=email':"")+'">'+escape(label)+'</a>':escape(label||"—");
}
export async function loadContact(db,kind,id){
 if(!kinds.includes(kind)||!ID.test(id||""))return null;
 let row;
 if(kind==="client"){
  row=await first(db,"SELECT id,name,email FROM clients WHERE id=?",id);
  if(row){
   const override=await clientPhoneOverride(db,id);
   if(override)return {...row,kind,phone:dialPhone(override.phone),phoneRevision:override.revision,email:emailOk(row.email)?row.email:null};
   const phones=await Promise.all([
    first(db,"SELECT phone_e164 AS phone FROM practice_manual_visits WHERE client_id=? AND phone_e164 IS NOT NULL ORDER BY starts_at DESC LIMIT 1",id).catch(()=>null),
    first(db,"SELECT s.phone_e164 AS phone FROM practice_booking_sms_consent s JOIN practice_bookings b ON b.id=s.booking_id WHERE b.client_id=? ORDER BY s.consented_at DESC LIMIT 1",id).catch(()=>null),
    first(db,"SELECT l.phone FROM practice_checkout_leads l JOIN purchases p ON l.stripe_session_id=p.stripe_session_id WHERE p.client_id=? ORDER BY l.created_at DESC LIMIT 1",id).catch(()=>null)
   ]);
   row.phone=phones.map(p=>dialPhone(p?.phone)).find(Boolean);
  }
 }else row=await first(db,"SELECT id,name,email,phone FROM "+(kind==="b2b"?"practice_business_leads":"practice_checkout_leads")+" WHERE id=?",id);
 if(!row)return null;
 return {...row,kind,phone:dialPhone(row.phone),email:emailOk(row.email)?row.email:null};
}
const voiceReady=e=>e.PRACTICE_TWILIO_VOICE==="enabled"&&sid(e.TWILIO_ACCOUNT_SID,"AC")&&sid(e.TWILIO_API_KEY_SID,"SK")&&sid(e.TWILIO_VOICE_APP_SID,"AP")&&Boolean(e.TWILIO_API_KEY_SECRET&&e.TWILIO_AUTH_TOKEN&&dialPhone(e.TWILIO_FROM_NUMBER));
export const smsReady=e=>e.PRACTICE_TWILIO_SMS==="enabled"&&sid(e.TWILIO_ACCOUNT_SID,"AC")&&sid(e.TWILIO_MESSAGING_SERVICE_SID,"MG")&&Boolean(e.TWILIO_AUTH_TOKEN);
const b64=b=>btoa(String.fromCharCode(...b));
const url64=b=>b64(b).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
async function hmac(hash,key,value){
 const k=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash},false,["sign"]);
 return new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(value)));
}
// Same placeholder ID inbound texts use, so a missed call and a later text land on one lead.
export async function incomingUnknownLeadId(secret,phone){
 const key=Array.from(await hmac("SHA-256",secret,"incoming-sms-lead:"+phone),v=>v.toString(16).padStart(2,"0")).join("");
 return key.slice(0,8)+"-"+key.slice(8,12)+"-4"+key.slice(13,16)+"-8"+key.slice(17,20)+"-"+key.slice(20,32);
}
export async function twilioToken(e,id,now=Math.floor(Date.now()/1000)){
 const encode=x=>url64(enc.encode(JSON.stringify(x)));
 const payload=encode({typ:"JWT",alg:"HS256",cty:"twilio-fpa;v=1"})+"."+encode({
   iss:e.TWILIO_API_KEY_SID,sub:e.TWILIO_ACCOUNT_SID,jti:e.TWILIO_API_KEY_SID+"-"+id,iat:now,nbf:now,exp:now+180,
   grants:{identity:"practice_"+id.replaceAll("-",""),voice:{outgoing:{application_sid:e.TWILIO_VOICE_APP_SID}}}});
 return payload+"."+url64(await hmac("SHA-256",e.TWILIO_API_KEY_SECRET,payload));
}
export async function twilioIncomingToken(e,now=Math.floor(Date.now()/1000)){
 const encode=x=>url64(enc.encode(JSON.stringify(x)));
 const payload=encode({typ:"JWT",alg:"HS256",cty:"twilio-fpa;v=1"})+"."+encode({
  iss:e.TWILIO_API_KEY_SID,sub:e.TWILIO_ACCOUNT_SID,jti:e.TWILIO_API_KEY_SID+"-"+crypto.randomUUID(),iat:now,nbf:now,exp:now+900,
  grants:{identity:inboundOwnerIdentity,voice:{incoming:{allow:true}}}
 });
 return payload+"."+url64(await hmac("SHA-256",e.TWILIO_API_KEY_SECRET,payload));
}
export async function verifyTwilio(req,form,secret){
 const supplied=req.headers.get("X-Twilio-Signature");
 if(!secret||!supplied)return false;
 const pairs=[...new Set(form.keys())].sort().map(k=>[...new Set(form.getAll(k))].sort().map(v=>k+v).join("")).join("");
 const expected=b64(await hmac("SHA-1",secret,req.url+pairs));
 if(supplied.length!==expected.length)return false;
 let diff=0;for(let i=0;i<expected.length;i++)diff|=supplied.charCodeAt(i)^expected.charCodeAt(i);
 return diff===0;
}
export async function communicationHistory(db,c,cap=40){
 const limit=Math.max(1,Math.min(100,Number(cap)||40));
 if(c.kind==="b2c"&&c.email&&c.phone)return all(db,`SELECT * FROM practice_communications WHERE kind='b2c' AND (contact_id=? OR contact_id IN (SELECT id FROM practice_checkout_leads WHERE lower(email)=lower(?) AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),'(',''),')',''),' ',''),'-','') IN (?,?))) ORDER BY created_at DESC,id DESC LIMIT ?`,c.id,c.email,c.phone.slice(1),c.phone.slice(2),limit);
 if(c.kind==="client"&&c.phone&&c.email)return all(db,`SELECT * FROM practice_communications WHERE (kind='client' AND contact_id=?) OR (kind='b2c' AND contact_id IN (SELECT id FROM practice_checkout_leads WHERE lower(email)=lower(?) AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),'(',''),')',''),' ',''),'-','') IN (?,?))) ORDER BY created_at DESC,id DESC LIMIT ?`,c.id,c.email,c.phone.slice(1),c.phone.slice(2),limit);
 return all(db,"SELECT * FROM practice_communications WHERE kind=? AND contact_id=? ORDER BY created_at DESC,id DESC LIMIT ?",c.kind,c.id,limit);
}
const callOutcomes=Object.freeze({"no-answer":"No answer",answered:"Answered",voicemail:"Left voicemail"});
const labels={received:"Received",draft:"Draft",queued:"Queued",dispatching:"Sending",accepted:"Accepted by provider",sent:"Sent",delivered:"Delivered",undelivered:"Not delivered",failed:"Failed",initiated:"Started",ringing:"Ringing","in-progress":"Connected",completed:"Completed",busy:"Busy","no-answer":"No answer",canceled:"Canceled",review:"Needs verification"};
export function renderCommunications(rows,when){
 const label={call:"Call",sms:"Text",email:"Email"};
 return '<h2>Communication activity</h2>'+(rows.length?'<ol class="record-list">'+rows.map(r=>'<li><strong>'+label[r.channel]+'</strong> · '+escape(labels[r.status]||r.status)+' · '+escape(when(new Date(r.created_at).toISOString()))+(r.duration_seconds!=null?' · '+r.duration_seconds+' sec':'')+(r.body?(r.channel==="email"?'<details><summary>'+escape(r.subject||"View message")+'</summary><p style="white-space:pre-wrap">'+escape(r.body)+'</p></details>':'<p style="white-space:pre-wrap">'+escape(r.body)+'</p>'):"")+'</li>').join("")+'</ol>':'<p>No communication activity yet.</p>');
}
// Merge activity recorded for the same owner-authorized contact. Never guess across contacts.
const liveIncoming=r=>r.status==="received"&&(r.channel==="sms"||(r.channel==="email"&&String(r.id).startsWith("gmail-")));
export async function incomingActivity(db,c,when,gmailOnly=false){
 const entries=(await communicationHistory(db,c,50)).filter(r=>liveIncoming(r)&&(!gmailOnly||r.channel==="email"));
 return j({items:entries.map(r=>({id:r.id,channel:r.channel,at:r.created_at,when:when(new Date(r.created_at).toISOString()),subject:r.subject,body:r.body}))});
}
// Automatic booking email has separate ledgers. Read them directly so
// historical confirmations appear without writing or resending messages.
async function bookingEmailEntries(db,c,entries){
 if(c.kind!=="client")return [];
 const tables=new Set((await all(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('email_attempts','practice_bookings','practice_manual_visits')")).map(r=>r.name));
 const sources=[];
 if(tables.has("email_attempts")&&tables.has("practice_bookings"))sources.push(all(db,
  `SELECT 'booking-email:'||e.id AS id,e.status,e.provider_message_id AS provider_id,unixepoch(e.created_at)*1000 AS created_at
   FROM practice_bookings b JOIN email_attempts e ON e.booking_id=b.id
   WHERE b.client_id=? AND e.template_id='booking_confirmation' AND e.status IN ('accepted','pending','failed')
   ORDER BY e.created_at DESC LIMIT 100`,c.id));
 if(tables.has("practice_manual_visits"))sources.push(all(db,
  `SELECT 'visit-email:'||id AS id,
     CASE mail_state WHEN 'accepted' THEN 'accepted' WHEN 'pending' THEN 'queued' ELSE 'review' END AS status,
     COALESCE(mail_attempted_at,unixepoch(booked_at)*1000) AS created_at
   FROM practice_manual_visits WHERE client_id=? AND mail_state IN ('accepted','pending','needs_review')
   ORDER BY created_at DESC LIMIT 100`,c.id));
 const providers=new Set(entries.filter(x=>x.channel==="email"&&x.direction==="outbound"&&x.provider_id).map(x=>x.provider_id));
 return attachBookingEmailCopies(db,(await Promise.all(sources)).flat().filter(x=>Number.isFinite(x.created_at)&&!providers.has(x.provider_id)).map(x=>({
  ...x,status:x.status==="pending"?"queued":x.status,channel:"email",direction:"outbound",subject:"Booking confirmation",bookingEmail:true
 })));
}
export async function conversationEntries(db,c,env=null){
 const entries=(await communicationHistory(db,c,100)).map(row=>({...row,direction:row.status==="received"?"inbound":"outbound"}));
 entries.push(...await bookingEmailEntries(db,c,entries));
 if(env&&inboundVoiceReady(env))entries.push(...await inboundVoiceHistory(db,c,true).catch(()=>[]));
 if(c.kind==="b2b"||c.kind==="b2c"){
  if(await first(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name='practice_lead_touches'")){
   const touches=await all(db,"SELECT id,channel,note,at FROM practice_lead_touches WHERE kind=? AND lead_id=? ORDER BY at DESC,id DESC LIMIT 100",c.kind,c.id);
   for(const r of touches){const at=Date.parse(r.at);if(!Number.isNaN(at))entries.push({id:"manual-"+r.id,channel:r.channel,created_at:at,body:r.note,status:"Logged manually",direction:"manual"});}
  }
 }
 return entries.sort((a,b)=>Number(a.created_at)-Number(b.created_at)||String(a.id).localeCompare(String(b.id))).slice(-100);
}
export function renderConversation(entries,when){
 const channel={call:"Call",sms:"Text",text:"Text",email:"Email",dm:"Social DM"};
 return '<section id="contact-activity" class="conversation" aria-labelledby="conversation-title"><header><h2 id="conversation-title">Communication activity</h2><span>All channels</span></header>'+
  (entries.length>12?'<button type="button" data-thread-older aria-controls="conversation-scroll">Show older messages</button>':"")+
  '<div id="conversation-scroll" class="conversation-scroll'+(entries.length?'':' conversation-empty')+'" tabindex="0" role="log" aria-live="polite">'+
  '<ol class="conversation-list"'+(!entries.length?' hidden':'')+'>'+entries.map((r,i)=>{
   const label=channel[r.channel]||"Activity", state=(r.channel==="call"&&Object.hasOwn(callOutcomes,r.subject)?callOutcomes[r.subject]:null)||labels[r.status]||r.status, direction=r.direction==="outbound"?(r.channel==="call"?"Outgoing":"To contact"):r.direction==="inbound"?"Incoming":"";
   const stamp=new Date(r.created_at);const time=Number.isNaN(stamp.getTime())?"":when(stamp.toISOString());
   const meta=[label,direction,state,time].filter(Boolean).map(escape).join(" · ");
   const body=String(r.body||"");
   const playback=/^\/admin\/communications\/voicemail\?call=CA[0-9a-f]{32}$/i.test(r.voicemail_url||"")?'<audio controls preload="none" aria-label="Play voicemail" src="'+escape(r.voicemail_url)+'"></audio>':"";
   const original=r.bookingEmail&&r.status==="accepted", fetchOriginal=original&&r.provider_id&&!body;
   const content=original?'<details'+(fetchOriginal?' data-booking-email-entry="'+escape(r.id)+'"':'')+'><summary>Booking confirmation'+(body&&r.subject!=="Booking confirmation"?' · '+escape(r.subject):'')+'</summary><p data-booking-email-body>'+escape(body||(fetchOriginal?"Open to load the original email.":"The original email body wasn’t archived for this booking."))+'</p></details>'
    :body?(r.channel==="email"?'<details><summary>'+escape(r.subject||"View full message")+'</summary><p>'+escape(body)+'</p></details>':'<p>'+escape(body)+'</p>'):(r.channel==="email"&&r.subject?'<p>'+escape(r.subject)+'</p>':"");
   return '<li class="conversation-entry'+(r.direction==="outbound"?' conversation-outbound':'')+'" data-thread-entry'+(i<entries.length-12?' hidden':'')+' data-message-at="'+escape(r.created_at)+'"'+(liveIncoming(r)?' data-inbound-id="'+escape(r.id)+'"':"")+'><p class="conversation-meta">'+meta+(r.duration_seconds!=null?' · '+escape(r.duration_seconds)+' sec':'')+'</p>'+content+playback+'</li>';
  }).join("")+'</ol>'+(!entries.length?'<p data-thread-empty>No communication activity yet.</p>':"")+'</div></section>';
}
export async function sendPracticeSms(e,{destination,body,origin,id}){
 const p=new URLSearchParams({To:destination,MessagingServiceSid:e.TWILIO_MESSAGING_SERVICE_SID,Body:body,StatusCallback:origin+"/api/twilio/sms-result?id="+id});
 const r=await fetch("https://api.twilio.com/2010-04-01/Accounts/"+e.TWILIO_ACCOUNT_SID+"/Messages.json",
  {method:"POST",headers:{Authorization:"Basic "+btoa(e.TWILIO_ACCOUNT_SID+":"+e.TWILIO_AUTH_TOKEN)},body:p,signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("sms_provider_rejected");
 const provider=(await r.json()).sid;
 if(!sid(provider,"SM"))throw Error("sms_receipt_missing");
 return provider;
}
export async function communicationAction(req,e,c,sendMail,origin){
 const db=e.PRACTICE_DB, n=Number(req.headers.get("Content-Length")||0);
 if(n>20000||!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))return j({error:"Invalid request."},400);
 const raw=await req.text();if(raw.length>20000)return j({error:"Message is too long."},400);
 let a;try{a=JSON.parse(raw);}catch{return j({error:"Invalid request."},400);}
 if(!a||!UUID.test(a.id||"")||!["call","sms","email","consent","appointment-text-consent","call-outcome"].includes(a.action))return j({error:"Invalid request."},400);
 const now=Date.now(), channel=a.action;
 if(channel==="call-outcome"){
  if(!Object.hasOwn(callOutcomes,a.outcome))return j({error:"Choose a call outcome."},400);
  // Outbound calls reserve subject for the owner outcome. Preserve provider result, duration and identity.
  const match="id=? AND kind=? AND contact_id=? AND channel='call' AND provider_id GLOB 'CA*'";
  const terminal="status IN ('completed','busy','no-answer','canceled')";
  const saved=await run(db,`UPDATE practice_communications SET subject=? WHERE ${match} AND ${terminal} AND subject IS NULL`,a.outcome,a.id,c.kind,c.id);
  if(saved.meta?.changes===1)return j({ok:true,completed:true,outcome:a.outcome});
  const call=await first(db,`SELECT subject,status FROM practice_communications WHERE ${match}`,a.id,c.kind,c.id);
  if(!call)return j({error:"No finished call to log yet."},409);
  if(call.subject===a.outcome)return j({ok:true,completed:false,outcome:a.outcome});
  if(call.subject)return j({error:"This call already has a different outcome."},409);
  if(call.status==="failed")return j({error:"This call failed. Start a new call before logging an outcome."},409);
  return j({error:"The call hasn’t finished processing. Try again in a moment."},409);
 }
 if(c.kind==="client"&&["call","sms","consent"].includes(channel)&&(c.phoneRevision||a.recipient!==undefined)&&a.recipient!==c.phone)
  return j({error:"The client’s number changed. Reopen their contact before calling or texting."},409);
 if(channel==="appointment-text-consent"){
  const evidence=typeof a.evidence==="string"?a.evidence.trim().replace(/\s+/g," "):"";
  if(c.kind!=="client"||!c.phone||a.recipient!==c.phone||a.phoneRevision!==(c.phoneRevision||0))return j({error:"Client or phone changed. Reopen the profile."},409);
  if(a.confirmed!==true||evidence.length<12||evidence.length>220)return j({error:"Confirm the client agreed, and record when and how."},400);
  const result=await run(db,`INSERT INTO practice_contact_sms_consent(phone,evidence,consented_at) VALUES(?,?,?)
    ON CONFLICT(phone) DO UPDATE SET evidence=excluded.evidence,consented_at=excluded.consented_at
    WHERE revoked_at IS NULL AND lower(practice_contact_sms_consent.evidence) NOT LIKE 'appointment messaging opt-in:%'`,c.phone,"Appointment messaging opt-in: "+evidence,now);
  if(!result.meta?.changes&&!await first(db,"SELECT phone FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NULL",c.phone))return j({error:"This number opted out. Texting remains blocked."},409);
  if(a.feedbackConsent===true&&!await saveFeedbackSmsConsent(db,c,evidence,now))return j({error:"Feedback opt-in was not recorded. Reopen the client profile."},409);
  return j({ok:true});
 }
 if(channel==="consent"){
  const evidence=typeof a.evidence==="string"?a.evidence.trim():"";
  if(a.confirmed!==true||!c.phone||!smsReady(e)||evidence.length<12||evidence.length>260)return j({error:"Enter where and when this person agreed to receive texts."},400);
  const r=await run(db,"INSERT INTO practice_contact_sms_consent(phone,evidence,consented_at) VALUES(?,?,?) ON CONFLICT(phone) DO NOTHING",c.phone,evidence,now);
  if(!r.meta?.changes&&!await first(db,"SELECT phone FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NULL",c.phone))return j({error:"This number opted out. Texting remains blocked."},409);
  return j({ok:true});
 }
 const destination=channel==="email"?c.email:c.phone;
 if(!destination)return j({error:"This contact does not have a usable "+(channel==="email"?"email address.":"phone number.")},400);
 if(channel==="call"&&!voiceReady(e))return j({error:"Calling is not configured."},409);
 if(channel==="sms"&&(!smsReady(e)||await first(db,"SELECT phone FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NOT NULL",destination)))return j({error:"Texting is not ready or this number opted out."},409);
 if(channel==="email"&&!e.RESEND_API_KEY)return j({error:"Email sending is not configured."},409);
 const body=channel==="call"?null:typeof a.body==="string"?a.body.trim():"";
 const subject=channel==="email"&&typeof a.subject==="string"?a.subject.trim():null;
 if(channel!=="call"&&(a.confirmed!==true||!body||body.length>(channel==="sms"?480:5000)||channel==="email"&&(!subject||subject.length>160||/[\r\n]/.test(subject))))return j({error:"Review the recipient and enter a valid message before sending."},400);
 const state=channel==="call"?"queued":"dispatching";
 const r=await run(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,a.id,c.kind,c.id,channel,destination,subject,body,state,now);
 if(!r.meta?.changes)return j({error:"This attempt already exists. Check Activity before retrying."},409);
 if(channel==="call")return j({id:a.id,token:await twilioToken(e,a.id)});
 try{
  let provider;
  if(channel==="email")provider=await sendMail(e,"practice-contact/"+a.id,{to:destination,subject,text:body,replyTo:crmReplyAddress(a.id.toLowerCase())});
  else{
   provider=await sendPracticeSms(e,{destination,body,origin,id:a.id});
  }
  if(typeof provider!=="string"||!provider)throw Error();
  await run(db,"UPDATE practice_communications SET provider_id=? WHERE id=?",provider,a.id);
  await run(db,"UPDATE practice_communications SET status='accepted' WHERE id=? AND status='dispatching'",a.id);
  let stageChanged=false,stagePending=false;
  if(channel==="email"&&(c.kind==="b2b"||c.kind==="b2c"&&a.advance===true)){
   try{
    const table=c.kind==="b2b"?"practice_business_leads":"practice_checkout_leads";
    const notCheckout=c.kind==="b2c"?" AND NULLIF(l.stripe_session_id,'') IS NULL":"";
    // The accepted email already counts as one revenue action. Don't also
    // create a manual stage-move receipt, or rewind an advanced lead.
    const updated=await run(db,`INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision)
     SELECT ?,l.id,'contacted',1 FROM ${table} l WHERE l.id=?${notCheckout}
     ON CONFLICT(segment,lead_id) DO UPDATE SET stage='contacted',revision=practice_lead_pipeline_stages.revision+1,updated_at=CURRENT_TIMESTAMP
     WHERE practice_lead_pipeline_stages.stage IN ('cold','new')`,c.kind,c.id);
    stageChanged=Number(updated.meta?.changes)===1;
   }catch{stagePending=a.advance===true;}
  }
  if(channel==="sms"&&c.kind==="b2c"){
   // Only a provider-accepted direct text advances a past-client lead.
   // Preserve newer/closed/booking stages and don't add a second revenue action.
   try{
    const updated=await run(db,"UPDATE practice_lead_pipeline_stages SET stage='contacted',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE segment='b2c' AND lead_id=? AND stage='past' AND EXISTS(SELECT 1 FROM practice_checkout_leads WHERE id=?)",c.id,c.id);
    stageChanged=Number(updated.meta?.changes)===1;
   }catch{stagePending=true;}
  }
  return j({id:a.id,ok:true,...(a.advance===true&&channel==="email"||channel==="sms"&&c.kind==="b2c"?{stageChanged,stagePending}:{})});
 }catch{await run(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",a.id);return j({error:"Delivery could not be confirmed. Check Activity before trying again."},503);}
}
// Resolve current numbers, including a number saved on the client profile.
// The shared selector keeps genuinely ambiguous numbers unassigned.
async function inboundTextContact(db,phone){
 const digits=phone.slice(1), local=phone.startsWith('+1')&&phone.length===12?phone.slice(2):digits;
 const normalized=field=>`REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${field},'+',''),'(',''),')',''),' ',''),'-',''),'.','')`;
 const override=await hasClientPhones(db);
 const query=`SELECT 'b2b' kind,id,email,phone,NULL linked_client,0 placeholder FROM practice_business_leads WHERE ${normalized('phone')} IN (?,?)
 UNION ALL SELECT 'b2c',l.id,l.email,l.phone,p.client_id,
 CASE WHEN l.plan='browse' AND l.starts_at='' AND l.name='Unnamed lead' AND COALESCE(l.email,'')='' AND COALESCE(l.stripe_session_id,'')='' THEN 1 ELSE 0 END FROM practice_checkout_leads l LEFT JOIN purchases p ON l.stripe_session_id=p.stripe_session_id WHERE ${normalized('l.phone')} IN (?,?)
 UNION ALL SELECT 'client',c.id,c.email,NULL,NULL,0 FROM clients c WHERE
   EXISTS(SELECT 1 FROM practice_manual_visits v WHERE v.client_id=c.id AND v.phone_e164=?)
   OR EXISTS(SELECT 1 FROM practice_booking_sms_consent s JOIN practice_bookings b ON b.id=s.booking_id WHERE b.client_id=c.id AND s.phone_e164=?)
   OR EXISTS(SELECT 1 FROM practice_checkout_leads l JOIN purchases p ON l.stripe_session_id=p.stripe_session_id
       WHERE p.client_id=c.id AND ${normalized('l.phone')} IN (?,?))
 ${override?"OR EXISTS(SELECT 1 FROM practice_client_phones cp WHERE cp.client_id=c.id AND cp.phone=?)":""}
 LIMIT 101`;
 const candidates=await all(db,query,digits,local,digits,local,phone,phone,digits,local,...(override?[phone]:[]));
 // Instagram phone numbers are real lead identities, not unknown senders.
 // Older installations may not yet have the optional phone/email columns.
 if(await first(db,"SELECT 1 FROM sqlite_schema WHERE type='table' AND name='practice_instagram_leads'")){
  const cols=await all(db,"PRAGMA table_info(practice_instagram_leads)");
  if(cols.some(c=>c.name==="phone")){
   const email=cols.some(c=>c.name==="email")?"email":"'' AS email";
   candidates.push(...await all(db,`SELECT 'instagram' AS kind,handle AS id,${email},phone,NULL linked_client,0 placeholder FROM practice_instagram_leads WHERE ${normalized('phone')} IN (?,?) LIMIT 101`,digits,local));
  }
 }
 if(candidates.length>100)return {reason:"shared"};
 const matches=[];
 for(const c of candidates)if((c.kind==="client"? (await loadContact(db,c.kind,c.id))?.phone : dialPhone(c.phone))===phone)matches.push(c);
 const contact=exactPhoneGroupContact(matches);
 return contact?{contact}:{reason:candidates.length?"shared":"unmatched"};
}
export async function unassignedInboundSmsView(db,when){
 const records=await all(db,`SELECT sid,sender_suffix,received_at,state FROM practice_inbound_sms_receipts
   WHERE state IN ('unmatched','shared') ORDER BY received_at DESC,sid DESC LIMIT 50`);
 const rows=records.map(r=>'<li><strong>Number ending '+escape(r.sender_suffix)+'</strong> · '+escape(r.state==="shared"?"Shared number":"No matching contact")+' · '+escape(when(new Date(r.received_at).toISOString()))+'<br><small>Twilio message '+escape(r.sid)+'</small></li>').join("");
 return '<h1>Unassigned texts</h1><p>Incoming texts that could not be matched safely. They were not added to any contact. To review the original, look up the message ID in Twilio.</p>'+
 (rows?'<ol class="record-list">'+rows+'</ol>':'<p>No unassigned texts.</p>');
}
const twiml=body=>new Response('<?xml version="1.0" encoding="UTF-8"?><Response>'+body+'</Response>',{headers:{"Content-Type":"application/xml","Cache-Control":"no-store"}});
const callProgress=["initiated","ringing","in-progress"];
const callDone=["completed","busy","no-answer","failed","canceled"];
export async function twilioCallback(req,e,origin){
 const u=new URL(req.url),db=e.PRACTICE_DB;
 if(req.method!=="POST"||!db||u.origin!==origin||!e.TWILIO_AUTH_TOKEN||Number(req.headers.get("Content-Length")||0)>12000)return j({error:"Not found."},404);
 const raw=await req.text();if(raw.length>12000)return j({error:"Invalid request."},400);
 const p=new URLSearchParams(raw);
 if(!await verifyTwilio(req,p,e.TWILIO_AUTH_TOKEN)||!sid(e.TWILIO_ACCOUNT_SID,"AC")||p.get("AccountSid")!==e.TWILIO_ACCOUNT_SID)return j({error:"Forbidden."},403);
 const route=u.pathname;
 if(route==="/api/twilio/inbound-sms"){
  const phone=dialPhone(p.get("From")), optOut=p.get("OptOutType")==="STOP"||/^(stop|stopall|unsubscribe|cancel|end|quit|revoke|optout)$/i.test(p.get("Body")?.trim()||"");
  const business=dialPhone(e.TWILIO_FROM_NUMBER), service=p.get("MessagingServiceSid");
  const addressed=Boolean(business&&dialPhone(p.get("To"))===business);
  const approved=smsReady(e)&&addressed&&service===e.TWILIO_MESSAGING_SERVICE_SID;
  const approvedStop=addressed&&(!service||service===e.TWILIO_MESSAGING_SERVICE_SID);
  if(phone&&optOut&&(approvedStop||e.PRACTICE_TWILIO_INBOUND_SMS!=="enabled"))await run(db,`INSERT INTO practice_contact_sms_consent(phone,evidence,consented_at,revoked_at) VALUES(?,'Twilio opt-out',0,?) ON CONFLICT(phone) DO UPDATE SET revoked_at=excluded.revoked_at`,phone,Date.now());
  if(!phone||optOut||p.get("OptOutType")||e.PRACTICE_TWILIO_INBOUND_SMS!=="enabled"||!approved)return twiml("");
  const rawSid=p.get("MessageSid"), body=p.get("Body");
  if(!sid(rawSid,"SM")||!body?.trim()||body.length>1600)return twiml("");
  const msg="SM"+rawSid.slice(2).toLowerCase();
  if(await first(db,"SELECT sid FROM practice_inbound_sms_receipts WHERE sid=?",msg))return twiml("");
  if(await first(db,"SELECT 1 FROM sqlite_schema WHERE type='table' AND name='practice_instagram_inbound_sms'")&&await first(db,"SELECT sid FROM practice_instagram_inbound_sms WHERE sid=?",msg))return twiml("");
  let {contact,reason}=await inboundTextContact(db,phone);
  const now=Date.now();
  const batch=[];
  if(contact?.kind==="instagram"){
   // Store incoming texts separately from manual outreach/touches, so they
   // never count as revenue actions or create another lead.
   await run(db,"CREATE TABLE IF NOT EXISTS practice_instagram_inbound_sms (sid TEXT PRIMARY KEY,handle TEXT NOT NULL,body TEXT NOT NULL,received_at INTEGER NOT NULL)");
   await run(db,"INSERT INTO practice_instagram_inbound_sms(sid,handle,body,received_at) VALUES(?,?,?,?) ON CONFLICT(sid) DO NOTHING",msg,contact.id,body,now);
   return twiml("");
  }
  if(!contact&&reason==="unmatched"){
   // The same previously unseen sender may text twice at once. A keyed,
   // non-phone ID and atomic batch keep those messages on one lead.
   contact={kind:"b2c",id:await incomingUnknownLeadId(e.TWILIO_AUTH_TOKEN,phone)};
   batch.push(db.prepare(`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone)
    VALUES(?,'browse','','Unnamed lead','',?) ON CONFLICT(id) DO NOTHING`).bind(contact.id,phone));
  }
  const receipt=db.prepare(`INSERT INTO practice_inbound_sms_receipts(sid,sender_suffix,received_at,state,kind,contact_id)
   VALUES(?,?,?,?,?,?) ON CONFLICT(sid) DO NOTHING`).bind(msg,phone.slice(-4),now,contact?"assigned":reason,contact?.kind??null,contact?.id??null);
  if(!contact)await receipt.run(); // Shared numbers are never assigned to an arbitrary contact.
  else await db.batch([...batch,receipt,db.prepare(`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,body,status,provider_id,created_at)
   SELECT ?,kind,contact_id,'sms',?,?,'received',sid,received_at FROM practice_inbound_sms_receipts
   WHERE sid=? AND state='assigned' AND kind=? AND contact_id=? ON CONFLICT(id) DO NOTHING`).bind("inbound-"+msg,phone,body,msg,contact.kind,contact.id)]);
  return twiml("");
 }
 const id=route==="/api/twilio/voice"?p.get("intent"):u.searchParams.get("id");
 if(!UUID.test(id||""))return j({error:"Not found."},404);
 if(route==="/api/twilio/voice"&&voiceReady(e)){
   const callSid=p.get("CallSid"), from=p.get("From");
   if(!sid(callSid,"CA")||from!=="client:practice_"+id.replaceAll("-",""))return twiml("<Hangup/>");
   const row=await first(db,`UPDATE practice_communications SET status='initiated',provider_id=?
      WHERE id=? AND channel='call' AND status='queued' AND created_at>? RETURNING destination`,callSid,id,Date.now()-180000);
   if(!row?.destination||!dialPhone(row.destination))return twiml("<Hangup/>");
   const result=origin+"/api/twilio/voice-result?id="+id, progress=origin+"/api/twilio/voice-progress?id="+id;
   return twiml('<Dial answerOnBridge="true" callerId="'+escape(e.TWILIO_FROM_NUMBER)+'" timeout="24" timeLimit="1800" action="'+result+'" method="POST"><Number statusCallback="'+progress+'" statusCallbackMethod="POST" statusCallbackEvent="initiated ringing answered completed">'+escape(row.destination)+'</Number></Dial>');
 }
 if(route==="/api/twilio/voice-progress"||route==="/api/twilio/voice-result"){
  const progress=route.endsWith("-progress"), parent=p.get(progress?"ParentCallSid":"CallSid");
  const status=p.get(progress?"CallStatus":"DialCallStatus");
  if(sid(parent,"CA")&&[...callProgress,...callDone].includes(status)){
   const value=p.get(progress?"CallDuration":"DialCallDuration");
   const duration=/^\d{1,5}$/.test(value||"")?Number(value):null;
   if(!progress||callDone.includes(status))await run(db,`UPDATE practice_communications SET status=?,duration_seconds=COALESCE(?,duration_seconds) WHERE id=? AND channel='call' AND provider_id=?`,status,duration,id,parent);
   else await run(db,`UPDATE practice_communications SET status=? WHERE id=? AND channel='call' AND provider_id=? AND status IN ('initiated','ringing','in-progress') AND (status!='in-progress' OR ?='in-progress')`,status,id,parent,status);
  }
  return progress?new Response(null,{status:204}):twiml("<Hangup/>");
 }
 if(route==="/api/twilio/sms-result"){
  const status=p.get("MessageStatus"),msg=p.get("MessageSid");
  if(sid(msg,"SM")&&["sent","delivered","undelivered","failed"].includes(status))await run(db,`UPDATE practice_communications SET status=?,provider_id=? WHERE id=? AND channel='sms' AND (provider_id IS NULL OR provider_id=?) AND status NOT IN ('delivered','undelivered','failed')`,status,msg,id,msg);
  return new Response(null,{status:204});
 }
 return j({error:"Not found."},404);
}
export async function clientAppointmentTextConsent(db,c){
 if(!c?.phone)return "<p>Add a phone number before recording SMS opt-in.</p>";
 const status=await first(db,"SELECT evidence,revoked_at FROM practice_contact_sms_consent WHERE phone=?",c.phone);
 if(status?.revoked_at)return "<p>This number opted out. You can’t opt it back in here.</p>";
 if(await feedbackSmsAllowed(db,c))return "<p>Opt-in recorded for appointment texts and post-visit feedback texts.</p>";
 const existing=/^appointment messaging opt-in:/i.test(status?.evidence||"")?"<p>Appointment text opt-in is already recorded. Only use this form again to record consent for feedback texts.</p>":"";
 const url=ROOT+"?"+new URLSearchParams({kind:"client",id:c.id});
 return existing+'<form data-appointment-text-consent action="'+escape(url)+'" data-recipient="'+escape(c.phone)+'" data-revision="'+(c.phoneRevision||0)+'"><p>'+escape(c.phone)+'</p><label><input type="checkbox" name="confirmed" required> Client agreed to receive booking confirmations and appointment reminders by text.</label><p><label><input type="checkbox" name="feedbackConsent"> Client also agreed to a text asking for feedback after their visit.</label></p><p><label>When and how they agreed <input name="evidence" required minlength="12" maxlength="220" placeholder="e.g. Dec 15, agreed in person"></label></p><button type="submit">Save SMS opt-in</button><p role="status" aria-live="polite"></p></form>';
}
export const appointmentTextConsentScript=`
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches?.("[data-appointment-text-consent]"))return;
 event.preventDefault();if(form.dataset.saving)return;
 const button=form.querySelector("button"),status=form.querySelector("[role=status]");
 form.dataset.saving="yes";button.disabled=true;
 try{
  const r=await fetch(form.action,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json",Accept:"application/json"},
   body:JSON.stringify({id:crypto.randomUUID(),action:"appointment-text-consent",recipient:form.dataset.recipient,phoneRevision:Number(form.dataset.revision),
    confirmed:form.elements.confirmed.checked,feedbackConsent:form.elements.feedbackConsent.checked,evidence:form.elements.evidence.value})});
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d?.ok){status.textContent=d?.error||"Could not verify the save. Reopen the profile.";return;}
  status.textContent="SMS opt-in saved.";form.elements.confirmed.disabled=true;form.elements.feedbackConsent.disabled=true;form.elements.evidence.disabled=true;
 }catch{status.textContent="Could not verify the save. Reopen the profile.";}
 finally{delete form.dataset.saving;button.disabled=form.elements.confirmed.disabled;}
});
`;
export async function contactView(db,e,c,mode,when,sender="",draft=null){
 const q=new URLSearchParams({kind:c.kind,id:c.id}),url=ROOT+"?"+q;
 const consent=c.phone?await first(db,"SELECT evidence,revoked_at FROM practice_contact_sms_consent WHERE phone=?",c.phone):null;
 const voice=c.phone&&voiceReady(e), sms=c.phone&&smsReady(e), email=c.email&&Boolean(e.RESEND_API_KEY);
 const back=c.kind==="client"?"/admin/clients/"+encodeURIComponent(c.id)+"?tab=activity":"/admin/leads?segment="+c.kind;
 const tab=mode==="email"?"email":mode==="text"?"text":"call";
 const direct=c.kind==="b2c", firstName=/@|^[+(]?\d|^unnamed lead$/i.test(String(c.name||"").trim())?"":String(c.name||"").trim().split(/\s+/)[0];
 const emailDraft=draft||(direct?{subject:"A note from Mason Palmer",body:(firstName?"Hi "+firstName+",":"Hi,")+"\n\nI wanted to check in and see if you have any questions about booking a massage. Happy to help.\n\nMason"}:null);
 const textDraft=direct?(firstName?"Hi "+firstName+", ":"Hi, ")+"it’s Mason. Just checking in to see if you have any questions about booking a massage. Happy to help.":"";
 const directAttrs=direct?' data-send-direct="true"':'';
 const compose=email?'<form id="contact-email" data-recipient="'+escape(c.email)+'"'+directAttrs+'>'+
   (sender?'<div class="compose-row"><span>From</span><div>'+escape(sender)+'</div></div>':"")+
   '<div class="compose-row"><span>To</span><div class="compose-recipient">'+escape(c.email)+'</div></div>'+
   '<label class="compose-row"><span>Subject</span><input name="subject" type="text" required maxlength="160" placeholder="Add a subject"'+(emailDraft?' value="'+escape(emailDraft.subject)+'"':"")+'></label>'+
   '<label class="compose-message"><span>Message</span><textarea name="body" required maxlength="5000" rows="9" placeholder="Write your email">'+escape(emailDraft?.body||"")+'</textarea></label>'+
   '<div class="compose-actions"><button type="submit">'+(direct?'Send email':'Review email')+'</button></div></form>':"<p>Email sending is unavailable for this contact.</p>";
 const call='<p>'+escape(c.phone||"No callable number")+'</p><p><button id="dial-call" type="button" data-recipient="'+escape(c.phone||"")+'"'+(voice?'':' disabled')+'>Call</button> <button id="dial-mute" type="button" aria-pressed="false" disabled>Mute</button> <button id="dial-end" type="button" disabled>Hang up</button></p>'+
   (voice?'<form id="call-outcome" hidden><fieldset><legend>Call outcome</legend><div class="call-outcome-choices">'+Object.entries(callOutcomes).map(([key,label])=>'<label><input type="radio" name="outcome" value="'+key+'" required> '+label+'</label>').join("")+'</div><button type="submit" disabled>Complete &amp; Next</button></fieldset></form>':'<p>Browser calling isn’t connected yet.</p>');
 const text=sms&&!consent?.revoked_at?'<form id="contact-sms" data-recipient="'+escape(c.phone)+'"'+directAttrs+'><div class="compose-row"><span>To</span><div class="compose-recipient">'+escape(c.phone)+'</div></div><label class="compose-message"><span>Message</span><textarea name="body" required maxlength="480" rows="6" placeholder="Write your text">'+escape(textDraft)+'</textarea></label>'+
   '<div class="compose-actions"><button type="submit">'+(direct?'Send text':'Review text')+'</button></div></form>':
   '<p>'+(consent?.revoked_at?'This number opted out of texts.':'Texting isn’t connected yet.')+'</p>';
 const tabs=[["call","Call",""],["text","Text","&amp;tab=text"],["email","Email","&amp;tab=email"]].map(([key,title,suffix])=>'<a href="'+escape(url)+suffix+'"'+(tab===key?' aria-current="page"':'')+'>'+title+'</a>').join("");
 const body='<p><a href="'+escape(back)+'">← Back to record</a></p><h1>'+escape(c.name)+'</h1><nav class="profile-nav contact-tabs" aria-label="Contact methods">'+tabs+'</nav>'+renderConversation(await conversationEntries(db,c,e),when)+'<section class="contact-pane contact-pane-'+tab+'">'+(tab==="email"?compose:tab==="text"?text:call)+'<p id="contact-status" role="status" aria-live="polite"></p><dialog id="contact-confirm"><h2>Review message</h2><p id="send-to"></p><p id="send-subject"></p><p id="send-body" style="white-space:pre-wrap"></p><div class="confirm-actions"><button id="contact-send" type="button">Send</button> <button id="contact-cancel" type="button">Keep editing</button></div></dialog></section>';
 return {body,voice:tab==="call"&&voice,sms,email};
}
