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
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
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
const smsReady=e=>e.PRACTICE_TWILIO_SMS==="enabled"&&sid(e.TWILIO_ACCOUNT_SID,"AC")&&sid(e.TWILIO_MESSAGING_SERVICE_SID,"MG")&&Boolean(e.TWILIO_AUTH_TOKEN);
const b64=b=>btoa(String.fromCharCode(...b));
const url64=b=>b64(b).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
async function hmac(hash,key,value){
 const k=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash},false,["sign"]);
 return new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(value)));
}
export async function twilioToken(e,id,now=Math.floor(Date.now()/1000)){
 const encode=x=>url64(enc.encode(JSON.stringify(x)));
 const payload=encode({typ:"JWT",alg:"HS256",cty:"twilio-fpa;v=1"})+"."+encode({
   iss:e.TWILIO_API_KEY_SID,sub:e.TWILIO_ACCOUNT_SID,jti:e.TWILIO_API_KEY_SID+"-"+id,iat:now,nbf:now,exp:now+180,
   grants:{identity:"practice_"+id.replaceAll("-",""),voice:{outgoing:{application_sid:e.TWILIO_VOICE_APP_SID}}}});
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
export async function communicationHistory(db,c){
 if(c.kind==="b2c")return all(db,`SELECT * FROM practice_communications WHERE kind='b2c' AND (contact_id=? OR contact_id IN (SELECT id FROM practice_checkout_leads WHERE lower(email)=lower(?) AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),'(',''),')',''),' ',''),'-','') IN (?,?))) ORDER BY created_at DESC LIMIT 40`,c.id,c.email||"",c.phone?.slice(1)||"",c.phone?.slice(2)||"");
 if(c.kind==="client"&&c.phone&&c.email)return all(db,`SELECT * FROM practice_communications WHERE (kind='client' AND contact_id=?) OR (kind='b2c' AND contact_id IN (SELECT id FROM practice_checkout_leads WHERE lower(email)=lower(?) AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),'(',''),')',''),' ',''),'-','') IN (?,?))) ORDER BY created_at DESC LIMIT 40`,c.id,c.email,c.phone.slice(1),c.phone.slice(2));
 return all(db,"SELECT * FROM practice_communications WHERE kind=? AND contact_id=? ORDER BY created_at DESC LIMIT 40",c.kind,c.id);
}
const labels={draft:"Draft",queued:"Queued",dispatching:"Sending",accepted:"Accepted by provider",sent:"Sent",delivered:"Delivered",undelivered:"Not delivered",failed:"Failed",initiated:"Started",ringing:"Ringing","in-progress":"Connected",completed:"Completed",busy:"Busy","no-answer":"No answer",canceled:"Canceled",review:"Needs verification"};
export function renderCommunications(rows,when){
 const label={call:"Call",sms:"Text",email:"Email"};
 return '<h2>Communication activity</h2>'+(rows.length?'<ol class="record-list">'+rows.map(r=>'<li><strong>'+label[r.channel]+'</strong> · '+escape(labels[r.status]||r.status)+' · '+escape(when(new Date(r.created_at).toISOString()))+(r.duration_seconds!=null?' · '+r.duration_seconds+' sec':'')+(r.body?'<details><summary>'+escape(r.subject||"View message")+'</summary><p style="white-space:pre-wrap">'+escape(r.body)+'</p></details>':"")+'</li>').join("")+'</ol>':'<p>No communication activity yet.</p>');
}
export async function communicationAction(req,e,c,sendMail,origin){
 const db=e.PRACTICE_DB, n=Number(req.headers.get("Content-Length")||0);
 if(n>20000||!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))return j({error:"Invalid request."},400);
 const raw=await req.text();if(raw.length>20000)return j({error:"Message is too long."},400);
 let a;try{a=JSON.parse(raw);}catch{return j({error:"Invalid request."},400);}
 if(!a||!UUID.test(a.id||"")||!["call","sms","email","consent"].includes(a.action))return j({error:"Invalid request."},400);
 const now=Date.now(), channel=a.action;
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
 if(channel==="sms"&&(!smsReady(e)||!await first(db,"SELECT phone FROM practice_contact_sms_consent WHERE phone=? AND revoked_at IS NULL",destination)))return j({error:"Texting is not ready or this number has not opted in."},409);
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
  if(channel==="email")provider=await sendMail(e,"practice-contact/"+a.id,{to:destination,subject,text:body});
  else{
   const p=new URLSearchParams({To:destination,MessagingServiceSid:e.TWILIO_MESSAGING_SERVICE_SID,Body:body,StatusCallback:origin+"/api/twilio/sms-result?id="+a.id});
   const r=await fetch("https://api.twilio.com/2010-04-01/Accounts/"+e.TWILIO_ACCOUNT_SID+"/Messages.json",
    {method:"POST",headers:{Authorization:"Basic "+btoa(e.TWILIO_ACCOUNT_SID+":"+e.TWILIO_AUTH_TOKEN)},body:p,signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error();provider=(await r.json()).sid;
  }
  if(typeof provider!=="string"||!provider)throw Error();
  await run(db,"UPDATE practice_communications SET provider_id=? WHERE id=?",provider,a.id);
  await run(db,"UPDATE practice_communications SET status='accepted' WHERE id=? AND status='dispatching'",a.id);
  if(channel==="email"&&c.kind==="b2b")await run(db,`INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision)
   SELECT 'b2b',l.id,'contacted',1 FROM practice_business_leads l WHERE l.id=?
   ON CONFLICT(segment,lead_id) DO UPDATE SET stage='contacted',revision=practice_lead_pipeline_stages.revision+1,updated_at=CURRENT_TIMESTAMP
   WHERE practice_lead_pipeline_stages.stage='new'`,c.id).catch(()=>{});
  return j({id:a.id,ok:true});
 }catch{await run(db,"UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'",a.id);return j({error:"Delivery could not be confirmed. Check Activity before trying again."},503);}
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
  if(phone&&optOut)await run(db,`INSERT INTO practice_contact_sms_consent(phone,evidence,consented_at,revoked_at) VALUES(?,'Twilio opt-out',0,?) ON CONFLICT(phone) DO UPDATE SET revoked_at=excluded.revoked_at`,phone,Date.now());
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
export async function contactView(db,e,c,mode,when,sender="",draft=null){
 const q=new URLSearchParams({kind:c.kind,id:c.id}),url=ROOT+"?"+q;
 const consent=c.phone?await first(db,"SELECT evidence,revoked_at FROM practice_contact_sms_consent WHERE phone=?",c.phone):null;
 const voice=c.phone&&voiceReady(e), sms=c.phone&&smsReady(e), email=c.email&&Boolean(e.RESEND_API_KEY);
 const back=c.kind==="client"?"/admin/clients/"+encodeURIComponent(c.id)+"?tab=activity":"/admin/leads?segment="+c.kind;
 const tab=mode==="email"?"email":mode==="text"?"text":"call";
 const compose=email?'<form id="contact-email" data-recipient="'+escape(c.email)+'">'+
   (sender?'<div class="compose-row"><span>From</span><div>'+escape(sender)+'</div></div>':"")+
   '<div class="compose-row"><span>To</span><div class="compose-recipient">'+escape(c.email)+'</div></div>'+
   '<label class="compose-row"><span>Subject</span><input name="subject" type="text" required maxlength="160" placeholder="Add a subject"'+(draft?' value="'+escape(draft.subject)+'"':"")+'></label>'+
   '<label class="compose-message"><span>Message</span><textarea name="body" required maxlength="5000" rows="9" placeholder="Write your email">'+escape(draft?.body||"")+'</textarea></label>'+
   '<div class="compose-actions"><button type="submit">Review email</button></div></form>':"<p>Email sending is unavailable for this contact.</p>";
 const call='<p>'+escape(c.phone||"No callable number")+'</p><p><button id="dial-call" type="button"'+(voice?'':' disabled')+'>Call</button> <button id="dial-mute" type="button" aria-pressed="false" disabled>Mute</button> <button id="dial-end" type="button" disabled>Hang up</button></p>'+
   (!voice?'<p>Browser calling isn’t connected yet.</p>':"");
 const text=sms&&consent&&!consent.revoked_at?'<form id="contact-sms" data-recipient="'+escape(c.phone)+'"><div class="compose-row"><span>To</span><div class="compose-recipient">'+escape(c.phone)+'</div></div><label class="compose-message"><span>Message</span><textarea name="body" required maxlength="480" rows="6" placeholder="Write your text"></textarea></label><div class="compose-actions"><button type="submit">Review text</button></div></form>':
   sms&&!consent?'<details><summary>Record permission to text</summary><form id="contact-consent"><p>Record only consent this person actually gave. Appointment-only permission is not enough for other messages.</p><label>Where and when they opted in <input name="evidence" required minlength="12" maxlength="260"></label><label><input name="confirm" type="checkbox" required> They agreed to receive one-to-one texts from this practice.</label><button>Save permission</button></form></details>':
   '<p>'+(consent?.revoked_at?'This number opted out of texts.':'Texting isn’t connected yet.')+'</p>';
 const tabs=[["call","Call",""],["text","Text","&amp;tab=text"],["email","Email","&amp;tab=email"]].map(([key,title,suffix])=>'<a href="'+escape(url)+suffix+'"'+(tab===key?' aria-current="page"':'')+'>'+title+'</a>').join("");
 const body='<p><a href="'+escape(back)+'">← Back to record</a></p><h1>'+escape(c.name)+'</h1><nav class="profile-nav contact-tabs" aria-label="Contact methods">'+tabs+'</nav><section class="contact-pane contact-pane-'+tab+'">'+(tab==="email"?compose:tab==="text"?text:call)+'<p id="contact-status" role="status" aria-live="polite"></p><dialog id="contact-confirm"><h2>Review message</h2><p id="send-to"></p><p id="send-subject"></p><p id="send-body" style="white-space:pre-wrap"></p><button id="contact-send" type="button">Send</button> <button id="contact-cancel" type="button">Keep editing</button></dialog></section><section>'+renderCommunications(await communicationHistory(db,c),when)+'</section>';
 return {body,voice:tab==="call"&&voice,sms,email};
}
