// Owner-only priority feed and notification archives. No outreach or revenue credits.
import {readPracticeEvents} from "./practice-events.mjs";
import {readUnhandledCallAlerts,readSpamCallNotes} from "./admin-missed-call.mjs";
export const leadPriorityPath="/admin/api/lead-priorities";
const DAY=86_400_000;
const KINDS=["b2b","b2c","instagram","client"];
const ID=/^[A-Za-z0-9._-]{1,128}$/;
const ARCHIVE_REASONS=new Set(["Email reply","Text reply","Missed call","Marked replied","Checkout started","Follow-up due","Warm outreach"]);
const ARCHIVE_TABLE="practice_lead_priority_archives";
// The same table holds one private row for when the owner last opened the bell.
const SEEN={kind:"bell",id:"owner",reason:"seen"};
const ARCHIVE_SCHEMA="CREATE TABLE IF NOT EXISTS "+ARCHIVE_TABLE+" (kind TEXT NOT NULL, lead_id TEXT NOT NULL, reason TEXT NOT NULL, signal_at INTEGER NOT NULL, PRIMARY KEY(kind,lead_id,reason))";
const digits=field=>"replace(replace(replace(replace(replace(replace(trim("+field+"),'+',''),'(',''),')',''),' ',''),'-',''),'.','')";
const canonicalPhone=field=>"(CASE WHEN length("+digits(field)+")=10 THEN '+1'||"+digits(field)+" ELSE '+'||"+digits(field)+" END)";
const json=(obj,status=200)=>Response.json(obj,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});

export async function readLeadPrioritySignals(db,now=Date.now()){
 const wanted=["practice_communications","practice_lead_touches","practice_lead_social_receipts","practice_inbound_calls","practice_contact_sms_consent","practice_business_leads","practice_checkout_leads","practice_instagram_leads","practice_instagram_inbound_sms","clients",ARCHIVE_TABLE];
 const available=await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ("+wanted.map(()=>"?").join(",")+")").bind(...wanted).all();
 const tables=new Set((available.results||[]).map(row=>row.name));
 const since=now-30*DAY,sinceIso=new Date(since).toISOString(), queries=[];
 const query=(sql,...params)=>queries.push(db.prepare(sql).bind(...params));
 if(tables.has("practice_communications")){
  // User-initiated sends use UUID IDs. Automated reminders, feedback and
  // inbound provider receipts don't clear outreach work.
  const outbound="length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND provider_id IS NOT NULL AND provider_id<>'' AND ((channel IN ('sms','email') AND status IN ('accepted','delivered','sent')) OR (channel='call' AND status IN ('initiated','ringing','in-progress','completed','busy','no-answer','canceled')))";
  const received="status='received' AND ((channel='email' AND id LIKE 'gmail-%') OR (channel='sms' AND id LIKE 'inbound-%'))";
  const commKinds=tables.has("clients")?"('b2b','b2c','client')":"('b2b','b2c')";
  query("SELECT kind,contact_id AS id,MAX(CASE WHEN "+outbound+" THEN created_at END) AS outboundAt,"+
    "MAX(CASE WHEN "+received+" AND channel='email' THEN created_at END) AS emailAt,"+
    "MAX(CASE WHEN "+received+" AND channel='sms' AND lower(trim(coalesce(body,''))) NOT IN ('stop','stopall','unsubscribe','cancel','end','quit','optout','revoke') THEN created_at END) AS smsAt "+
    "FROM practice_communications WHERE kind IN "+commKinds+" AND created_at BETWEEN ? AND ? GROUP BY kind,contact_id",since,now);
  // Exact latest received row per channel; never expose outbound text, full
  // bodies, destinations or provider IDs in the notification response.
  const allowedReceived=received+" AND (channel<>'sms' OR lower(trim(coalesce(body,''))) NOT IN ('stop','stopall','unsubscribe','cancel','end','quit','optout','revoke'))";
  query("WITH recent AS (SELECT kind,contact_id,channel,created_at,substr(COALESCE(subject,''),1,150) AS subject,substr(COALESCE(body,''),1,360) AS preview,ROW_NUMBER() OVER(PARTITION BY kind,contact_id,channel ORDER BY created_at DESC,id DESC) AS rn FROM practice_communications WHERE kind IN "+commKinds+" AND created_at BETWEEN ? AND ? AND "+allowedReceived+") SELECT kind,contact_id AS id,channel,created_at AS previewAt,subject,preview FROM recent WHERE rn=1",since,now);
  if(tables.has("clients"))query("SELECT DISTINCT 'client' AS kind,c.id,c.name FROM clients c JOIN practice_communications m ON m.kind='client' AND m.contact_id=c.id WHERE m.status='received' AND m.created_at BETWEEN ? AND ?",since,now);

 }
 if(tables.has("practice_instagram_inbound_sms")){
  query("WITH latest AS (SELECT handle,received_at,substr(body,1,360) AS preview,ROW_NUMBER() OVER(PARTITION BY handle ORDER BY received_at DESC,sid DESC) AS rn FROM practice_instagram_inbound_sms WHERE received_at BETWEEN ? AND ?) SELECT 'instagram' AS kind,handle AS id,'sms' AS channel,received_at AS smsAt,received_at AS previewAt,preview FROM latest WHERE rn=1",since,now);
 }
 if(tables.has("practice_lead_touches")){
  query("SELECT kind,lead_id AS id,MAX(unixepoch(at)*1000) AS outboundAt FROM practice_lead_touches WHERE channel IN ('dm','call','text','email') AND at>=? GROUP BY kind,lead_id",sinceIso);
 }
 if(tables.has("practice_lead_social_receipts")){
  query("SELECT kind,lead_id AS id,MAX(unixepoch(at)*1000) AS outboundAt FROM practice_lead_social_receipts WHERE (task IN ('dm','followup','reply') OR task LIKE 'slot-%') AND at>=? GROUP BY kind,lead_id",sinceIso);
 }
 if(tables.has("practice_inbound_calls")){
  query("SELECT kind,contact_id AS id,MAX(CASE WHEN status='missed' THEN created_at END) AS callAt,MAX(CASE WHEN status='answered' THEN created_at END) AS outboundAt FROM practice_inbound_calls WHERE kind IN ('b2b','b2c') AND status IN ('missed','answered') AND created_at BETWEEN ? AND ? GROUP BY kind,contact_id",since,now);
 }
 if(tables.has("practice_contact_sms_consent")){
  const sources=[["b2b","practice_business_leads","id"],["b2c","practice_checkout_leads","id"],["instagram","practice_instagram_leads","handle"]].filter(([,table])=>tables.has(table));
  for(const [kind,table,id] of sources){
   query("SELECT '"+kind+"' AS kind,l."+id+" AS id,1 AS blocked FROM "+table+" l JOIN practice_contact_sms_consent x ON x.phone="+canonicalPhone("l.phone")+" WHERE x.revoked_at IS NOT NULL AND length(l.phone)>=10");
  }
 }
 const parts=queries.length?await db.batch(queries):[];
 const merged=new Map();
 for(const part of parts)for(const row of part.results||[]){
  if(!KINDS.includes(row.kind)||typeof row.id!=="string"||!ID.test(row.id))continue;
  const key=row.kind+":"+row.id, item=merged.get(key)||{kind:row.kind,id:row.id};
  for(const field of ["outboundAt","emailAt","smsAt","callAt"]){
   const t=Number(row[field]);if(Number.isSafeInteger(t)&&t>0&&t<=now)item[field]=Math.max(item[field]||0,t);
  }
  if(row.blocked)item.blocked=true;
  if(row.name&&row.kind==="client")item.name=String(row.name).slice(0,100);
  if(["email","sms"].includes(row.channel)&&Number.isSafeInteger(row.previewAt)){
   const clean=v=>String(v||"").replace(/\s+/g," ").trim();
   item[row.channel+"Preview"]={at:row.previewAt,subject:clean(row.subject).slice(0,150),body:clean(row.preview).slice(0,240)};
  }
  if(Object.keys(item).length>2)merged.set(key,item);
 }
 const archives=tables.has(ARCHIVE_TABLE)?(await db.prepare("SELECT kind,lead_id AS id,reason,signal_at AS at FROM "+ARCHIVE_TABLE).all()).results||[]:[];
 const seenAt=Number(archives.find(x=>x.kind===SEEN.kind)?.at)||0;
 return {asOf:now,signals:Array.from(merged.values()),archives:archives.filter(x=>x.kind!==SEEN.kind),seenAt};
}

// Install only below the existing adminIdentity guard in adminPageVerified.
// loadCards supplies the All leads cards to pages that do not show the board.
export async function leadPriorityApi(req,db,origin=new URL(req.url).origin,loadCards){
 if(!["GET","POST"].includes(req.method))return json({error:"Method not allowed"},405);
 if(!db)return json({error:"Priority feed unavailable"},503);
 if(req.method==="GET"){
  try{
   if(new URL(req.url).searchParams.has("cards"))return json({cards:loadCards?await loadCards():[]});
   const now=Date.now(),[feed,events,callAlerts,spamCalls]=await Promise.all([readLeadPrioritySignals(db,now),readPracticeEvents(db,now).catch(()=>{console.error("Booking notifications unavailable");return null;}),readUnhandledCallAlerts(db,now).catch(()=>[]),readSpamCallNotes(db,now).catch(()=>[])]);
   return json({...feed,events:events||[],eventsUnavailable:events===null,callAlerts:callAlerts||[],spamCalls:spamCalls||[]});
  }
  catch{return json({error:"Priority feed unavailable"},503);}
 }
 if(req.headers.get("Origin")!==origin||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")))return json({error:"Forbidden"},403);
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))return json({error:"Invalid request"},400);
 try{
  const raw=await req.text();
  if(raw.length>1024)return json({error:"Invalid request"},400);
  let item;try{item=JSON.parse(raw);}catch{return json({error:"Invalid request"},400);}
  if(item&&Object.keys(item).length===1&&Number.isSafeInteger(item.seen)&&item.seen>0&&item.seen<=Date.now())item={...SEEN,at:item.seen};
  else if(!item||!KINDS.includes(item.kind)||typeof item.id!=="string"||!ID.test(item.id)||!ARCHIVE_REASONS.has(item.reason)||!Number.isSafeInteger(item.at)||item.at<=0||item.at>Date.now())return json({error:"Invalid notification"},400);
  await db.prepare(ARCHIVE_SCHEMA).run();
  await db.prepare("INSERT INTO "+ARCHIVE_TABLE+" (kind,lead_id,reason,signal_at) VALUES (?,?,?,?) ON CONFLICT(kind,lead_id,reason) DO UPDATE SET signal_at=MAX(signal_at,excluded.signal_at)").bind(item.kind,item.id,item.reason,item.at).run();
  return json(item.kind===SEEN.kind?{seen:true}:{archived:true});
 }catch{return json({error:"Couldn’t archive notification. Try again."},503);}
}

// Self-contained so the existing practiceHtml script wrapper can inline it.
export function rankLeadPriorities(cards,signals,now,archives=[]){
 const day=86400000, thirtyMinutes=1800000;
 const byKey=new Map(signals.map(s=>[s.kind+":"+s.id,s]));
 const timestamp=v=>{
  if(typeof v==="number")return Number.isFinite(v)&&v>0&&v<=now?v:0;
  const raw=String(v||"").trim(),iso=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?$/.test(raw)?raw.replace(" ","T")+"Z":raw;
  const t=Date.parse(iso);return Number.isFinite(t)&&t>0&&t<=now?t:0;
 };
 const archivedThrough=new Map();
 for(const entry of archives){const k=entry.kind+":"+entry.id+":"+entry.reason;archivedThrough.set(k,Math.max(archivedThrough.get(k)||0,timestamp(entry.at)));}
 const list=[], seen=new Set();
 const linkedClients=new Set(cards.map(c=>c.clientId||(c.kind==="client"?c.id:null)).filter(Boolean));
 const candidates=cards.concat(signals.filter(s=>s.kind==="client"&&s.name&&!linkedClients.has(s.id)).map(s=>({kind:"client",id:s.id,name:s.name,stage:"booked"})));
 for(const lead of candidates){
  if(!["b2b","b2c","instagram","client"].includes(lead.kind)||!lead.id||["closed","not_now","unsubscribed","archived"].includes(lead.stage)||lead.archived||lead.priorityExcluded)continue;
  const key=lead.kind+":"+lead.id;
  if(seen.has(key))continue;
  seen.add(key);
  const ids=[lead.id,...(lead.kind==="b2c"&&Array.isArray(lead.priorityIds)?lead.priorityIds:[])];
  const exact=ids.map(id=>byKey.get(lead.kind+":"+id)).filter(Boolean);
  if(lead.clientId&&lead.kind!=="client"){const clientSignal=byKey.get("client:"+lead.clientId);if(clientSignal)exact.push(clientSignal);}
  const blocked=lead.optedOut||exact.some(x=>x.blocked);
  const touchAt=timestamp(lead.priorityTouchAt);
  const out=Math.max(0,...exact.map(x=>timestamp(x.outboundAt)));
  const email=Math.max(0,...exact.map(x=>timestamp(x.emailAt)));
  const sms=Math.max(0,...exact.map(x=>timestamp(x.smsAt)));
  const call=Math.max(0,...exact.map(x=>timestamp(x.callAt)));
  const stageAt=timestamp(lead.priorityStageAt),added=timestamp(lead.priorityAddedAt);
  const contactable=Boolean(lead.phoneDial||lead.email||lead.profiles?.facebook||lead.profiles?.instagram);
  const push=(rank,reason,action,at,tab=null,source=null,preview=null)=>{if(at>(archivedThrough.get(key+":"+reason)||0))list.push({key,rank,reason,action,at,tab,name:lead.name||"Lead",...(source?{contactKind:source.kind,contactId:source.id}:{}),...(preview?{preview}: {})});};
  const incoming=Math.max(email,sms,call);
  if(incoming>out){
   for(const [channel,at,reason,tab] of [["email",email,"Email reply","email"],["sms",sms,"Text reply","text"],["call",call,"Missed call","call"]]){
    if(at<=out)continue;
    const source=exact.find(s=>timestamp(s[channel+"At"])===at);
    const preview=source?.[channel+"Preview"];push(0,reason,channel==="call"?"Review call":"Review reply",at,tab,source,preview?.at===at?preview:null);
   }
   continue;
  }
  if(blocked||!contactable)continue;
  if((lead.stage==="replied"||lead.stage==="engaged")&&(stageAt||added)>out){push(0,"Marked replied","Review reply",stageAt||added);continue;}
  if(lead.stage==="checkout"){
   const at=timestamp(lead.priorityCheckoutAt)||stageAt||added;
   if(at&&now-at>=thirtyMinutes&&(out<at||now-out>=2*day))push(1,"Checkout started","Follow up",at);
   continue;
  }
  if(["contacted","dmed","followed_up","conversation"].includes(lead.stage)){
   const at=Math.max(out,stageAt,touchAt)||added;
   const delay=lead.stage==="followed_up"?7*day:2*day;
   if(at&&now-at>=delay)push(2,"Follow-up due","Review lead",at);
   continue;
  }
  if(["social","liked","commented"].includes(lead.stage)||lead.stage==="new"&&lead.warm){
   const at=stageAt||added;
   if(at&&out<at)push(3,"Warm outreach","Review lead",at);
  }
 }
 return list.sort((a,b)=>a.rank-b.rank||
  (a.rank===2?a.at-b.at:b.at-a.at)||a.key.localeCompare(b.key));
}

// The bell sits in the admin header on every page; the dialog is rendered once beside it.
export const leadPriorityMarkup='<button type="button" class="lead-priority-bell" data-lead-priority-open aria-label="Notifications" aria-haspopup="dialog" aria-controls="lead-priority-dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="lead-priority-count" data-lead-priority-count hidden></span></button>';
export const leadPriorityDialogMarkup='<dialog id="lead-priority-dialog" class="lead-priority-dialog" aria-labelledby="lead-priority-title"><div class="lead-priority-head"><h2 id="lead-priority-title">Notifications</h2><button type="button" data-lead-priority-close aria-label="Close notifications">×</button></div><div class="lead-priority-tabs" role="group" aria-label="Show"><button type="button" data-lead-priority-tab-activity aria-pressed="true">Activity</button><button type="button" data-lead-priority-tab-followups aria-pressed="false">Follow-ups <span data-lead-priority-due></span></button></div><p data-lead-priority-status role="status">Loading…</p><ol data-lead-priority-items></ol><button type="button" data-lead-priority-more hidden>See previous notifications</button></dialog><button type="button" class="lead-priority-toast" data-lead-priority-toast aria-live="polite" hidden></button>';

export const leadPriorityMobileMarkup='<nav class="lead-mobile-controls" data-lead-mobile-controls aria-label="Kanban columns and follow-ups"><div class="lead-stage-nav"><button type="button" data-lead-stage-prev aria-label="Previous Kanban column">‹</button><span data-lead-stage-label aria-live="polite">To Contact</span><button type="button" data-lead-stage-next aria-label="Next Kanban column">›</button></div><button type="button" class="lead-priority-mobile-button" data-lead-priority-open aria-label="Priority follow-ups" aria-haspopup="dialog" aria-controls="lead-priority-dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>Follow-ups</span><span class="lead-priority-mobile-count" data-lead-priority-count>…</span></button></nav>';

export const leadPriorityStyles=`
.side-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.lead-priority-bell{position:relative;flex:none;display:grid;place-items:center;width:44px;height:44px;padding:0;background:#fffdf8;color:#292723;border:0;border-radius:50%;box-shadow:0 1px 3px #2927232e;cursor:pointer}
.lead-priority-bell svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;transform-origin:50% 10%}
.lead-priority-count{position:absolute;right:-5px;top:-5px;min-width:21px;height:21px;padding:0 5px;border:2px solid #f0ebe2;box-sizing:content-box;border-radius:999px;background:#e41e3f;color:#fff;font:700 12.5px/21px system-ui;text-align:center}
.lead-priority-count[hidden],.lead-priority-toast[hidden]{display:none}
.lead-priority-dialog{box-sizing:border-box;position:fixed;inset:0 0 0 auto;margin:0;width:min(100vw,420px);height:100dvh;max-height:100dvh;max-width:100vw;padding:0 0 max(1rem,env(safe-area-inset-bottom));background:#fff;color:#1c1e21;border:0;box-shadow:-8px 0 40px #0003;overflow-y:auto;overscroll-behavior:contain}
.lead-priority-dialog::backdrop{background:#25242366}
.lead-priority-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;background:#fff;padding:max(12px,env(safe-area-inset-top)) 12px 4px 16px}
.lead-priority-head h2{margin:0;font:750 1.6rem/1.2 system-ui;letter-spacing:-.02em}
.lead-priority-head button{width:40px;height:40px;padding:0;border:0;border-radius:50%;background:#eceef1;color:#1c1e21;font-size:1.4rem;line-height:1;cursor:pointer}
.lead-priority-tabs{display:flex;gap:6px;padding:4px 16px 10px}
.lead-priority-tabs button{min-height:40px;padding:0 15px;border:0;border-radius:999px;background:transparent;color:#1c1e21;font:650 .95rem system-ui;cursor:pointer}
.lead-priority-tabs button[aria-pressed=true]{background:#e2efff;color:#0b63ce}
[data-lead-priority-status]{margin:0;padding:0 16px 8px;color:#62666c;font-size:.88rem}
[data-lead-priority-status]:empty{display:none}
.lead-priority-dialog ol{margin:0;padding:0 8px;list-style:none}
.lead-priority-dialog li{position:relative;display:grid;grid-template-columns:60px minmax(0,1fr) auto;gap:0 12px;align-items:center;padding:9px 8px;border-radius:12px}
.lead-priority-dialog li:hover{background:#f2f3f5}
.lead-priority-dialog li.is-new{background:#e9f3ff}
.lead-priority-dialog li.is-new:hover{background:#dcebfd}
.lead-priority-dialog li.lead-priority-section{display:block;padding:12px 8px 4px;font:700 1.05rem system-ui;background:none}
.lead-priority-face{grid-column:1;grid-row:1;position:relative;width:56px;height:56px;border-radius:50%;display:grid;place-items:center;color:#fff;font:650 1.2rem system-ui;align-self:start}
.lead-priority-face i{position:absolute;right:-5px;bottom:-3px;width:27px;height:27px;border-radius:50%;display:grid;place-items:center;background:#fff;box-shadow:0 0 0 1px #0001,0 1px 3px #0003;font-size:14px;font-style:normal}
.lead-priority-copy{grid-column:2;grid-row:1;min-width:0;font-size:.95rem;line-height:1.32;overflow-wrap:anywhere}
.lead-priority-copy small{display:block;color:#62666c;font-size:.84rem}
.lead-priority-copy .lead-priority-time{margin-top:2px}
.is-new .lead-priority-time{color:#0b63ce;font-weight:700}
.lead-priority-preview{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:#3d4147}
.lead-priority-copy .lead-priority-error{color:#b3261e}
.lead-priority-error:empty{display:none!important}
.lead-priority-actions{grid-column:3;grid-row:1;display:flex;align-items:center}
.lead-priority-go{border:0;background:none;padding:0;width:12px;height:12px;font-size:0;cursor:pointer}
.lead-priority-go::after{content:"";position:absolute;inset:0;border-radius:12px}
.lead-priority-go:focus-visible{outline:0}.lead-priority-go:focus-visible::after{outline:2px solid #0b63ce;outline-offset:-2px}
.is-new .lead-priority-go::before{content:"";display:block;width:12px;height:12px;border-radius:50%;background:#0866ff}
.lead-priority-archive{position:relative;z-index:1;width:40px;height:44px;margin-right:-6px;padding:0;border:0;border-radius:50%;background:none;color:#62666c;font-size:0;cursor:pointer}
.lead-priority-archive::before{content:"×";font-size:1.25rem}
.lead-priority-archive:hover{background:#0000000f}
.lead-priority-archive:disabled{opacity:.5;cursor:wait}
[data-lead-priority-more]{display:block;width:calc(100% - 32px);min-height:44px;margin:10px 16px;border:0;border-radius:9px;background:#e4e6eb;color:#1c1e21;font:650 .95rem system-ui;cursor:pointer}
[data-lead-priority-more][hidden]{display:none}
.lead-priority-toast{position:fixed;z-index:60;top:max(12px,env(safe-area-inset-top));right:14px;max-width:min(380px,calc(100vw - 28px));padding:13px 16px;border:0;border-radius:14px;background:#242526;color:#fff;font:600 .95rem/1.35 system-ui;text-align:left;box-shadow:0 10px 34px #0005;cursor:pointer}
.lead-mobile-controls{display:none}.lead-priority-mobile-button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.lead-priority-mobile-count{border-radius:999px;background:#a94830;color:white;min-width:20px;padding:1px 5px;text-align:center;font-size:.75rem;font-weight:700}.lead-stage-nav{display:flex;align-items:center;min-width:0;flex:1;gap:2px}.lead-stage-nav button{min-width:44px;min-height:44px;padding:0;color:#503827;background:transparent;border:0;font-size:1.65rem;cursor:pointer}.lead-stage-nav button:disabled{opacity:.3;cursor:default}.lead-stage-nav [data-lead-stage-label]{flex:1;min-width:0;font-size:.82rem;font-weight:650;text-align:center;line-height:1.2;overflow-wrap:anywhere}.lead-priority-mobile-button{display:flex;align-items:center;justify-content:center;gap:5px;background:#292723;color:#fffdf8;border:0;border-radius:8px;min-height:44px;padding:5px 8px;font-size:.78rem;font-weight:650;white-space:nowrap;cursor:pointer}
@media(prefers-reduced-motion:no-preference){
.lead-priority-dialog[open]{animation:bell-slide .22s cubic-bezier(.2,.8,.3,1)}
.lead-priority-bell.has-news svg{animation:bell-ring .9s ease 1}
.lead-priority-bell.has-news .lead-priority-count{animation:bell-pop .45s cubic-bezier(.2,1.8,.4,1) 1}
.lead-priority-toast{animation:bell-drop .35s cubic-bezier(.2,1.5,.4,1)}
@keyframes bell-slide{from{transform:translateX(40px);opacity:0}}
@keyframes bell-pop{from{transform:scale(0)}}
@keyframes bell-drop{from{transform:translateY(-30px);opacity:0}}
@keyframes bell-ring{15%{transform:rotate(16deg)}30%{transform:rotate(-14deg)}45%{transform:rotate(10deg)}60%{transform:rotate(-7deg)}80%{transform:rotate(3deg)}}
}
@media(max-width:680px){
.side{display:contents}
.side-head{position:sticky;top:0;z-index:20;align-items:center;background:#f0ebe2;border-bottom:1px solid #ded7ca;padding:max(5px,env(safe-area-inset-top)) 14px 5px}
.side .side-head strong{display:flex;align-items:center;gap:8px;padding:0}.side .side-head small{margin:0}
.side .mobile-nav{background:#f0ebe2;border-bottom:1px solid #ded7ca;padding:0 14px}
.lead-mobile-controls{position:sticky;top:55px;z-index:12;display:flex;align-items:center;gap:5px;padding:6px 0;background:#f8f5ef;box-shadow:0 2px 0 #ded7ca;margin:0 0 .65rem;min-width:0;max-width:100%}
.lead-priority-mobile-button{flex:none}
.lead-priority-dialog{width:100vw}
.lead-priority-toast{top:calc(62px + env(safe-area-inset-top))}
}`;

export const leadPriorityScript="(()=>{const __name=(fn)=>fn;const rank="+rankLeadPriorities.toString()+";const endpoint="+JSON.stringify(leadPriorityPath)+";"+String.raw`
 const bells=Array.from(document.querySelectorAll?.("[data-lead-priority-open]")||[document.querySelector("[data-lead-priority-open]")]).filter(Boolean), modal=document.getElementById("lead-priority-dialog"), board=document.querySelector(".all-board[data-crm-lead-board]");
 if(!bells.length||!modal)return;
 const status=modal.querySelector("[data-lead-priority-status]"), list=modal.querySelector("[data-lead-priority-items]"), more=modal.querySelector("[data-lead-priority-more]");
 const cardNodes=new Map(), cards=[];
 for(const node of board?board.querySelectorAll("[data-kanban-inline][data-task]"):[]){
  try{const info=JSON.parse(node.dataset.task), key=info.kind+":"+info.id;if(!cardNodes.has(key)){cards.push(info);cardNodes.set(key,node);}}catch{}
 }
 let pending=null, queue=[], shown=12, events=[], callAlerts=[], spamCalls=[], seenAt=0, newSince=0, view="activity", loaded=false, cardsReady=Boolean(board), newest=0, asOf=0;
 const tabs={activity:modal.querySelector("[data-lead-priority-tab-activity]"),followups:modal.querySelector("[data-lead-priority-tab-followups]")}, due=modal.querySelector("[data-lead-priority-due]"), toast=document.querySelector("[data-lead-priority-toast]");
 const isFollowUpButton=bell=>Boolean(bell.classList?.contains("lead-priority-mobile-button"));
 const icons={booking:"📅",package:"💰",payment:"💵",gift:"🎁","Text reply":"💬","Email reply":"✉️","Missed call":"📞",Voicemail:"📞","Likely spam":"🚫"};
 const replyText={"Text reply":"sent you a text","Email reply":"emailed you","Missed call":"called you"};
 // Other pages borrow the board's lead cards, kept for five minutes in this tab.
 let cardsPending=null, eventsDown=false;
 function loadCards(){
  if(cardsReady)return Promise.resolve();
  return cardsPending||=(async()=>{
   let saved=null;try{saved=JSON.parse(sessionStorage.getItem("bell-lead-cards")||"null");}catch{}
   if(!saved||!Array.isArray(saved.cards)||Date.now()-saved.at>300000){
    const response=await fetch(endpoint+"?cards=1",{cache:"no-store",credentials:"same-origin"});
    if(!response.ok)throw Error("cards unavailable");
    saved={at:Date.now(),cards:(await response.json()).cards};
    try{sessionStorage.setItem("bell-lead-cards",JSON.stringify(saved));}catch{}
   }
   cards.push(...saved.cards);cardsReady=true;
  })().finally(()=>{cardsPending=null;});
 }
 const activity=()=>callAlerts.concat(spamCalls).concat(events).concat(queue.filter(x=>replyText[x.reason]).map(x=>({...x,type:x.reason,text:replyText[x.reason],lead:x}))).sort((a,b)=>b.at-a.at);
 const ago=at=>{const m=Math.max(0,Math.floor((asOf-at)/60000));return m<1?"Just now":m<60?m+"m ago":m<1440?Math.floor(m/60)+"h ago":m<10080?Math.floor(m/1440)+"d ago":Math.floor(m/10080)+"w ago";};
 function face(item){
  const el=document.createElement("span"),badge=document.createElement("i");
  const name=String(item.name||"?").replace(/^@/,""),hue=Array.from(name).reduce((n,c)=>(n*31+c.codePointAt(0))%360,7);
  el.className="lead-priority-face";el.setAttribute("aria-hidden","true");el.setAttribute("style","background:hsl("+hue+" 42% 42%)");
  el.textContent=name.split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||"").join("").toUpperCase();
  badge.textContent=icons[item.type||item.reason]||"⏰";el.append(badge);return el;
 }
 function markSeen(){
  if(!asOf||asOf<=seenAt||!cardsReady)return;
  const seen=asOf;seenAt=seen;
  fetch(endpoint,{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({seen})}).catch(()=>{});
 }
 function announce(items){
  const latest=items[0]?.at||0;
  if(loaded&&latest>newest&&!modal.open){
   for(const bell of bells)if(!isFollowUpButton(bell)&&bell.classList){bell.classList.remove("has-news");void bell.offsetWidth;bell.classList.add("has-news");}
   if(toast){const item=items[0];toast.textContent=(icons[item.type]||"🔔")+" "+item.name+" "+item.text;toast.hidden=false;setTimeout(()=>{toast.hidden=true;},7000);}
  }
  newest=Math.max(newest,latest);if(cardsReady)loaded=true;
 }
 function openEvent(item){
  modal.close();
  const link=document.createElement("a");link.href=item.href;link.hidden=true;document.body.append(link);link.click();link.remove();
 }
 function activityRow(item){
  const row=document.createElement("li"), detail=document.createElement("div"), line=document.createElement("span"), name=document.createElement("strong"), when=document.createElement("small"), actions=document.createElement("div"), action=document.createElement("button");
  if(item.at>newSince)row.className="is-new";
  detail.className="lead-priority-copy";name.textContent=item.name;line.append(name," "+item.text);detail.append(line);
  const extra=item.lead?.preview?[item.lead.preview.subject,item.lead.preview.body].filter(Boolean).join(" · "):item.detail;
  if(extra){const more=document.createElement("small");more.className="lead-priority-preview";more.textContent=extra;detail.append(more);}
  when.className="lead-priority-time";when.textContent=ago(item.at);detail.append(when);
  actions.className="lead-priority-actions";action.type="button";action.className="lead-priority-go";action.textContent="Open";
  action.setAttribute("aria-label",(item.at>newSince?"New: ":"")+item.name+" "+item.text+", "+ago(item.at));
  action.addEventListener("click",()=>item.lead?openCard(item.lead):openEvent(item));
  actions.append(action);
  if(item.needsAction&&item.id){
   const handled=document.createElement("button");handled.type="button";handled.className="lead-priority-archive";handled.textContent="Mark handled";
   handled.setAttribute("aria-label","Mark handled for "+item.name);
   handled.addEventListener("click",async event=>{event.stopPropagation();handled.disabled=true;
    try{const response=await fetch("/admin/api/missed-calls",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({callSid:item.id,handled:true})});
     if(!response.ok)throw Error("handle failed");callAlerts=callAlerts.filter(x=>x.id!==item.id);render();}
    catch{handled.disabled=false;}});
   actions.append(handled);
  }
  row.append(detail,actions,face(item));return row;
 }
 const section=title=>{const row=document.createElement("li");row.className="lead-priority-section";row.textContent=title;return row;};
 const savedArchives=new Map(), archiving=new Set();
 const archiveKey=item=>item.kind+":"+item.id+":"+item.reason;
 function rememberArchive(item){
  const key=archiveKey(item),saved=savedArchives.get(key);
  if(!saved||saved.at<item.at)savedArchives.set(key,item);
 }
 async function archiveNotification(item,button,error){
  const split=item.key.indexOf(":"),record={kind:item.key.slice(0,split),id:item.key.slice(split+1),reason:item.reason,at:item.at},key=archiveKey(record);
  if(archiving.has(key))return;
  archiving.add(key);button.disabled=true;error.textContent="";
  try{
   const response=await fetch(endpoint,{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(record)});
   if(!response.ok||!(await response.json()).archived)throw Error("archive failed");
   rememberArchive(record);
   archiving.delete(key);
   queue=queue.filter(x=>!(x.key===item.key&&x.reason===item.reason&&x.at<=item.at));render();
  }catch{error.textContent="Couldn’t archive. Try again.";button.disabled=false;}
  finally{archiving.delete(key);}
 }
 function openCard(item){
  const node=cardNodes.get(item.key), toggle=node?.querySelector("[data-kanban-toggle]");
  const exactUrl=["client","b2b","b2c"].includes(item.contactKind)&&item.contactId&&["call","text","email"].includes(item.tab)?"/admin/contact?kind="+encodeURIComponent(item.contactKind)+"&id="+encodeURIComponent(item.contactId)+"&tab="+encodeURIComponent(item.tab):"";
  if(!toggle){if(typeof location!=="undefined"){modal.close();location.href=exactUrl||"/admin/leads#notification="+encodeURIComponent(item.key);}return;}
  modal.close();
  // Open the matching channel if the card has verified CRM tools; otherwise
  // reuse the card's regular drawer (for Instagram and off-platform actions).
  if(["call","text","email"].includes(item.tab)){
   let info;try{info=JSON.parse(node.dataset.task);}catch{}
   if(exactUrl&&item.contactKind==="client"&&info?.kind!=="client"&&typeof location!=="undefined"){location.href=exactUrl;return;}
   if(info?.tools&&["b2b","b2c","client"].includes(info.kind)){
    const link=document.createElement("a");
    link.className="kanban-priority-contact";
    link.href=exactUrl||"/admin/contact?kind="+encodeURIComponent(info.kind)+"&id="+encodeURIComponent(info.id)+"&tab="+encodeURIComponent(item.tab);
    link.hidden=true;node.append(link);link.click();link.remove();return;
   }
  }
  toggle.click();
 }
 function render(){
  const n=queue.length;
  const items=activity();announce(items);
  if(modal.open&&view==="activity")markSeen();
  const unseen=items.filter(x=>x.needsAction||x.at>seenAt).length;
  for(const bell of bells){
   const badge=bell.querySelector("[data-lead-priority-count]");if(!badge)continue;
   const followUps=isFollowUpButton(bell),count=followUps?n:unseen;
   badge.textContent=count>99?"99+":String(count);badge.hidden=!count&&!followUps;
   bell.setAttribute("aria-label",followUps?"Priority follow-ups: "+n:"Notifications: "+count+" new");
  }
  if(due)due.textContent=cardsReady?String(n):"";
  for(const [key,tab] of Object.entries(tabs))tab?.setAttribute("aria-pressed",String(key===view));
  if(!modal.open)return;
  list.replaceChildren();
  if(view==="activity"){
   status.textContent=eventsDown?"Bookings and purchases couldn’t load. Try again shortly.":items.length?"":cardsReady?"You’re all caught up. New bookings, purchases and replies will show up here.":"Loading…";
   const page=items.slice(0,shown),fresh=page.filter(x=>x.at>newSince),earlier=page.filter(x=>x.at<=newSince);
   if(fresh.length)list.append(section("New"),...fresh.map(activityRow));
   if(earlier.length)list.append(section("Earlier"),...earlier.map(activityRow));
   more.hidden=items.length<=shown;return;
  }
  status.textContent=!cardsReady?"Loading follow-ups…":n===0?"No follow-ups due.":n+(n===1?" person needs a reply or follow-up.":" people need a reply or follow-up.");
  for(const item of queue.slice(0,shown)){
   const row=document.createElement("li"), detail=document.createElement("div"), name=document.createElement("strong"), reason=document.createElement("small"), action=document.createElement("button"), actions=document.createElement("div"), archive=document.createElement("button"), error=document.createElement("small");
   name.textContent=item.name; reason.textContent=item.reason;
   const message=document.createElement("span");message.className="lead-priority-preview";
   if(item.preview){message.textContent=[item.preview.subject,item.preview.body].filter(Boolean).join(" · ");}
   const when=document.createElement("small");when.className="lead-priority-time";
   if(item.rank===0)when.textContent=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(item.at));
   detail.className="lead-priority-copy";action.className="lead-priority-go";
   action.textContent=item.action; action.type="button";
   action.setAttribute("aria-label",item.action+" for "+item.name);
   action.addEventListener("click",()=>openCard(item));
   actions.className="lead-priority-actions";
   archive.className="lead-priority-archive";archive.type="button";archive.textContent="Archive notification";
   archive.setAttribute("aria-label","Archive notification for "+item.name);
   archive.disabled=archiving.has(item.key+":"+item.reason);
   error.className="lead-priority-error";error.setAttribute("role","status");
   archive.addEventListener("click",()=>archiveNotification(item,archive,error));
   actions.append(action,archive);detail.append(name,reason,error);if(item.rank===0){detail.append(when);if(message.textContent)detail.append(message);}row.append(detail,actions,face(item));list.append(row);
  }
  more.hidden=n<=shown;
 }
 function refresh(){
  if(pending)return pending;
  pending=fetch(endpoint,{cache:"no-store",credentials:"same-origin"}).then(async response=>{
   if(!response.ok)throw Error("unavailable");
   const data=await response.json();
   if(!Array.isArray(data.signals)||!Number.isFinite(data.asOf))throw Error("bad response");
   for(const record of data.archives||[])rememberArchive(record);
   asOf=data.asOf;seenAt=Math.max(seenAt,Number(data.seenAt)||0);events=Array.isArray(data.events)?data.events:[];eventsDown=Boolean(data.eventsUnavailable);
   callAlerts=Array.isArray(data.callAlerts)?data.callAlerts:[];spamCalls=Array.isArray(data.spamCalls)?data.spamCalls:[];
   const update=()=>{queue=cardsReady?rank(cards,data.signals,data.asOf,Array.from(savedArchives.values())):[];render();};
   update();
   if(!cardsReady)loadCards().then(update,()=>{if(modal.open)status.textContent="Couldn’t load lead follow-ups. Bookings and purchases are up to date.";});
  }).catch(()=>{
   for(const bell of bells){const badge=bell.querySelector("[data-lead-priority-count]");if(badge){badge.hidden=false;badge.textContent="!";}bell.setAttribute("aria-label","Notifications unavailable; tap to retry");}
   list.replaceChildren();more.hidden=true;status.textContent="Couldn’t load notifications. Reopen the bell to retry.";
  }).finally(()=>{pending=null;});
  return pending;
 }
 for(const bell of bells)bell.addEventListener("click",()=>{
  shown=12;view=isFollowUpButton(bell)?"followups":"activity";newSince=seenAt;
  status.textContent="Loading…";modal.showModal();if(asOf)render();refresh();
 });
 for(const [key,tab] of Object.entries(tabs))tab?.addEventListener("click",()=>{view=key;shown=12;render();});
 toast?.addEventListener("click",()=>{toast.hidden=true;(bells.find(b=>!isFollowUpButton(b))||bells[0]).click();});
 // A follow-up opened from another page lands on its card.
 if(board&&typeof location!=="undefined"&&location.hash.startsWith("#notification=")){
  let key="";try{key=decodeURIComponent(location.hash.slice(14));}catch{}
  history.replaceState(null,"",location.pathname+location.search);
  const toggle=cardNodes.get(key)?.querySelector("[data-kanban-toggle]");
  if(toggle)setTimeout(()=>{toggle.scrollIntoView({block:"center",inline:"center"});toggle.click();},0);
 }
 modal.querySelector("[data-lead-priority-close]").addEventListener("click",()=>modal.close());
 more.addEventListener("click",()=>{shown+=12; render();});
 document.addEventListener("close",event=>{if(event.target!==modal&&event.target.matches?.(".lead-drawer"))refresh();},true);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
 if(typeof window!=="undefined"){
  window.addEventListener("crm-revenue-action",refresh);
  window.addEventListener("focus",refresh);
  window.setInterval(()=>{if(!document.hidden)refresh();},30000);
 }
 const nav=document.querySelector("[data-lead-mobile-controls]");
 if(board&&nav?.querySelector){
  const prev=nav.querySelector("[data-lead-stage-prev]"),next=nav.querySelector("[data-lead-stage-next]"),label=nav.querySelector("[data-lead-stage-label]");
  if(prev&&next&&label){
   const lanes=()=>Array.from(board.querySelectorAll(".pipe-lane:not([hidden])"));
   const current=()=>{const visible=lanes();if(!visible.length)return {visible,index:-1};const left=board.getBoundingClientRect().left;let index=0;for(let i=1;i<visible.length;i++)if(Math.abs(visible[i].getBoundingClientRect().left-left)<Math.abs(visible[index].getBoundingClientRect().left-left))index=i;return {visible,index};};
   const sync=()=>{const {visible,index}=current();if(index<0)return;label.textContent=visible[index].getAttribute("aria-label")+" · "+(index+1)+"/"+visible.length;prev.disabled=index===0;next.disabled=index>=visible.length-1;};
   const go=(lane,scrollPage=true)=>{if(!lane)return;const left=board.scrollLeft+lane.getBoundingClientRect().left-board.getBoundingClientRect().left;board.scrollTo({left,behavior:"smooth"});if(scrollPage&&(board.getBoundingClientRect().top>window.innerHeight-100))board.scrollIntoView({block:"start",inline:"nearest"});};
   prev.addEventListener("click",()=>{const {visible,index}=current();go(visible[index-1]);});
   next.addEventListener("click",()=>{const {visible,index}=current();go(visible[index+1]);});
   board.addEventListener("scroll",sync,{passive:true});window.addEventListener("resize",sync);
   document.querySelector("[data-lead-stage]")?.addEventListener("change",event=>{if(!window.matchMedia("(max-width:680px)").matches)return;const value=event.target.value;const target=lanes().find(x=>x.dataset.boardGroup===value);if(target)go(target,false);sync();});
   if(typeof MutationObserver!=="undefined")new MutationObserver(sync).observe(board,{attributes:true,subtree:true,attributeFilter:["hidden"]});
   sync();
  }
 }
 refresh();
})();`;

