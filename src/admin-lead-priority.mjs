// Owner-only priority feed and notification archives. No outreach or revenue credits.
export const leadPriorityPath="/admin/api/lead-priorities";
const DAY=86_400_000;
const KINDS=["b2b","b2c","instagram","client"];
const ID=/^[A-Za-z0-9._-]{1,128}$/;
const ARCHIVE_REASONS=new Set(["Email reply","Text reply","Missed call","Marked replied","Checkout started","Follow-up due","Warm outreach"]);
const ARCHIVE_TABLE="practice_lead_priority_archives";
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
 return {asOf:now,signals:Array.from(merged.values()),archives};
}

// Install only below the existing adminIdentity guard in adminPageVerified.
export async function leadPriorityApi(req,db,origin=new URL(req.url).origin){
 if(!["GET","POST"].includes(req.method))return json({error:"Method not allowed"},405);
 if(!db)return json({error:"Priority feed unavailable"},503);
 if(req.method==="GET"){
  try{return json(await readLeadPrioritySignals(db));}
  catch{return json({error:"Priority feed unavailable"},503);}
 }
 if(req.headers.get("Origin")!==origin||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")))return json({error:"Forbidden"},403);
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))return json({error:"Invalid request"},400);
 try{
  const raw=await req.text();
  if(raw.length>1024)return json({error:"Invalid request"},400);
  let item;try{item=JSON.parse(raw);}catch{return json({error:"Invalid request"},400);}
  if(!item||!KINDS.includes(item.kind)||typeof item.id!=="string"||!ID.test(item.id)||!ARCHIVE_REASONS.has(item.reason)||!Number.isSafeInteger(item.at)||item.at<=0||item.at>Date.now())return json({error:"Invalid notification"},400);
  await db.prepare(ARCHIVE_SCHEMA).run();
  await db.prepare("INSERT INTO "+ARCHIVE_TABLE+" (kind,lead_id,reason,signal_at) VALUES (?,?,?,?) ON CONFLICT(kind,lead_id,reason) DO UPDATE SET signal_at=MAX(signal_at,excluded.signal_at)").bind(item.kind,item.id,item.reason,item.at).run();
  return json({archived:true});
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
  if(lead.stage==="replied"&&(stageAt||added)>out){push(0,"Marked replied","Review reply",stageAt||added);continue;}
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
  if(["engaged","liked","commented"].includes(lead.stage)||lead.stage==="new"&&lead.warm){
   const at=stageAt||added;
   if(at&&out<at)push(3,"Warm outreach","Review lead",at);
  }
 }
 return list.sort((a,b)=>a.rank-b.rank||
  (a.rank===2?a.at-b.at:b.at-a.at)||a.key.localeCompare(b.key));
}

export const leadPriorityMarkup='<div class="lead-priority"><button type="button" class="lead-priority-bell" data-lead-priority-open aria-label="Priority follow-ups" aria-haspopup="dialog" aria-controls="lead-priority-dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="lead-priority-count" data-lead-priority-count hidden></span></button></div>'+
 '<dialog id="lead-priority-dialog" class="lead-priority-dialog" aria-labelledby="lead-priority-title"><div class="lead-priority-head"><h2 id="lead-priority-title">Notifications</h2><button type="button" data-lead-priority-close aria-label="Close priority follow-ups">×</button></div><p data-lead-priority-status role="status">Loading priorities…</p><ol data-lead-priority-items></ol><button type="button" data-lead-priority-more hidden>Show more</button></dialog>';

export const leadPriorityMobileMarkup='<nav class="lead-mobile-controls" data-lead-mobile-controls aria-label="Kanban columns and follow-ups"><div class="lead-stage-nav"><button type="button" data-lead-stage-prev aria-label="Previous Kanban column">‹</button><span data-lead-stage-label aria-live="polite">To Contact</span><button type="button" data-lead-stage-next aria-label="Next Kanban column">›</button></div><button type="button" class="lead-priority-mobile-button" data-lead-priority-open aria-label="Priority follow-ups" aria-haspopup="dialog" aria-controls="lead-priority-dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>Follow-ups</span><span class="lead-priority-mobile-count" data-lead-priority-count>…</span></button></nav>';

export const leadPriorityStyles=".pipe-head:has(.lead-priority){display:flex;justify-content:space-between;align-items:flex-start;gap:1rem}.lead-priority{margin-left:auto}.lead-priority-bell{position:relative;display:grid;place-items:center;width:44px;height:44px;background:#fffdf8;color:#292723;border:1px solid #d9d0c2;border-radius:50%;cursor:pointer}.lead-priority-bell svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.lead-priority-count{position:absolute;right:-6px;top:-5px;min-width:20px;padding:2px 5px;border-radius:999px;background:#a94830;color:#fff;font-size:.72rem;line-height:1.3;text-align:center}.lead-priority-dialog{box-sizing:border-box;position:fixed;inset:0 0 0 auto;margin:0;width:min(100vw,440px);height:100dvh;max-height:100dvh;max-width:100vw;padding:1.2rem;background:#fffdf8;color:#292723;border:0;border-left:1px solid #ded5c9}.lead-priority-dialog::backdrop{background:#25242355}.lead-priority-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}.lead-priority-head h2{margin:0}.lead-priority-head button{min-width:44px;min-height:44px}.lead-priority-dialog ol{margin:1rem 0;padding:0;list-style:none}.lead-priority-dialog li{border-top:1px solid #ded5c9;padding:.8rem 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.3rem .8rem;align-items:center}.lead-priority-dialog li small,.lead-priority-dialog li strong{display:block;overflow-wrap:anywhere}.lead-priority-dialog li small{color:#745842}.lead-priority-dialog li button,[data-lead-priority-more]{min-height:44px}.lead-priority-actions{display:flex;flex-direction:column;gap:4px;align-items:stretch}.lead-priority-actions .lead-priority-archive{background:transparent;color:#745842;border:1px solid #d9d0c2;border-radius:7px;font-size:.76rem;padding:4px 8px;cursor:pointer}.lead-priority-actions .lead-priority-archive:disabled{opacity:.55;cursor:wait}.lead-priority-preview{display:block;color:#292723;font-size:.88rem;line-height:1.4;margin:.35rem 0 0;overflow-wrap:anywhere;white-space:normal}.lead-priority-time{font-size:.75rem;color:#746e64!important;margin-top:.15rem}.lead-priority-error{color:#a94830;font-size:.8rem;margin:.3rem 0 0}.lead-mobile-controls{display:none}.lead-priority-mobile-button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.lead-priority-mobile-count{border-radius:999px;background:#a94830;color:white;min-width:20px;padding:1px 5px;text-align:center;font-size:.75rem;font-weight:700}.lead-stage-nav{display:flex;align-items:center;min-width:0;flex:1;gap:2px}.lead-stage-nav button{min-width:44px;min-height:44px;padding:0;color:#503827;background:transparent;border:0;font-size:1.65rem;cursor:pointer}.lead-stage-nav button:disabled{opacity:.3;cursor:default}.lead-stage-nav [data-lead-stage-label]{flex:1;min-width:0;font-size:.82rem;font-weight:650;text-align:center;line-height:1.2;overflow-wrap:anywhere}.lead-priority-mobile-button{display:flex;align-items:center;justify-content:center;gap:5px;background:#292723;color:#fffdf8;border:0;border-radius:8px;min-height:44px;padding:5px 8px;font-size:.78rem;font-weight:650;white-space:nowrap;cursor:pointer}.lead-priority-dialog{overflow-y:auto;overscroll-behavior:contain}@media(max-width:680px){.pipe-head .lead-priority{display:none}.lead-mobile-controls{position:sticky;top:0;z-index:12;display:flex;align-items:center;gap:5px;padding:6px 0;background:#f8f5ef;box-shadow:0 2px 0 #ded7ca;margin:0 0 .65rem;min-width:0;max-width:100%}.lead-priority-mobile-button{flex:none}.lead-priority-dialog{width:100vw;padding:1rem;padding-top:max(1rem,env(safe-area-inset-top));padding-bottom:max(1rem,env(safe-area-inset-bottom))}}";

export const leadPriorityScript="(()=>{const __name=(fn)=>fn;const rank="+rankLeadPriorities.toString()+";const endpoint="+JSON.stringify(leadPriorityPath)+";"+String.raw`
 const bells=Array.from(document.querySelectorAll?.("[data-lead-priority-open]")||[document.querySelector("[data-lead-priority-open]")]).filter(Boolean), modal=document.getElementById("lead-priority-dialog"), board=document.querySelector(".all-board[data-crm-lead-board]");
 if(!bells.length||!modal||!board)return;
 const status=modal.querySelector("[data-lead-priority-status]"), list=modal.querySelector("[data-lead-priority-items]"), more=modal.querySelector("[data-lead-priority-more]");
 const cardNodes=new Map(), cards=[];
 for(const node of board.querySelectorAll("[data-kanban-inline][data-task]")){
  try{const info=JSON.parse(node.dataset.task), key=info.kind+":"+info.id;if(!cardNodes.has(key)){cards.push(info);cardNodes.set(key,node);}}catch{}
 }
 let pending=null, queue=[], shown=12;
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
  if(!toggle){if(exactUrl&&typeof location!=="undefined"){modal.close();location.href=exactUrl;}return;}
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
  for(const bell of bells){const badge=bell.querySelector("[data-lead-priority-count]");if(!badge)continue;badge.textContent=n>99?"99+":String(n);badge.hidden=!n&&!bell.classList?.contains("lead-priority-mobile-button");bell.setAttribute("aria-label","Priority follow-ups: "+n);}
  status.textContent=n===0?"No follow-ups due.":n+(n===1?" notification needs attention.":" notifications need attention.");
  if(!modal.open)return;
  list.replaceChildren();
  for(const item of queue.slice(0,shown)){
   const row=document.createElement("li"), detail=document.createElement("div"), name=document.createElement("strong"), reason=document.createElement("small"), action=document.createElement("button"), actions=document.createElement("div"), archive=document.createElement("button"), error=document.createElement("small");
   name.textContent=item.name; reason.textContent=item.reason;
   const message=document.createElement("span");message.className="lead-priority-preview";
   if(item.preview){message.textContent=[item.preview.subject,item.preview.body].filter(Boolean).join(" · ");}
   const when=document.createElement("small");when.className="lead-priority-time";
   if(item.rank===0)when.textContent=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(item.at));
   action.textContent=item.action; action.type="button";
   action.setAttribute("aria-label",item.action+" for "+item.name);
   action.addEventListener("click",()=>openCard(item));
   actions.className="lead-priority-actions";
   archive.className="lead-priority-archive";archive.type="button";archive.textContent="Archive notification";
   archive.setAttribute("aria-label","Archive notification for "+item.name);
   archive.disabled=archiving.has(item.key+":"+item.reason);
   error.className="lead-priority-error";error.setAttribute("role","status");
   archive.addEventListener("click",()=>archiveNotification(item,archive,error));
   actions.append(action,archive);detail.append(name,reason,error);if(item.rank===0){detail.append(when);if(message.textContent)detail.append(message);}row.append(detail,actions);list.append(row);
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
   queue=rank(cards,data.signals,data.asOf,Array.from(savedArchives.values()));render();
  }).catch(()=>{
   for(const bell of bells){const badge=bell.querySelector("[data-lead-priority-count]");if(badge){badge.hidden=false;badge.textContent="!";}bell.setAttribute("aria-label","Priority follow-ups unavailable; tap to retry");}
   list.replaceChildren();more.hidden=true;status.textContent="Couldn’t load priorities. Reopen the bell to retry.";
  }).finally(()=>{pending=null;});
  return pending;
 }
 for(const bell of bells)bell.addEventListener("click",()=>{
  shown=12;list.replaceChildren();more.hidden=true;
  status.textContent="Loading priorities…";modal.showModal();refresh();
 });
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
 if(nav?.querySelector){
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

