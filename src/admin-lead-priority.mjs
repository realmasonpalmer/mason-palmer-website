// Owner-only priority feed. No writes, outreach, or revenue credits.
export const leadPriorityPath="/admin/api/lead-priorities";
const DAY=86_400_000;
const KINDS=["b2b","b2c","instagram"];
const ID=/^[A-Za-z0-9._-]{1,128}$/;
const digits=field=>"replace(replace(replace(replace(replace(replace(trim("+field+"),'+',''),'(',''),')',''),' ',''),'-',''),'.','')";
const canonicalPhone=field=>"(CASE WHEN length("+digits(field)+")=10 THEN '+1'||"+digits(field)+" ELSE '+'||"+digits(field)+" END)";
const json=(obj,status=200)=>Response.json(obj,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});

export async function readLeadPrioritySignals(db,now=Date.now()){
 const wanted=["practice_communications","practice_lead_touches","practice_lead_social_receipts","practice_inbound_calls","practice_contact_sms_consent","practice_business_leads","practice_checkout_leads","practice_instagram_leads"];
 const available=await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ("+wanted.map(()=>"?").join(",")+")").bind(...wanted).all();
 const tables=new Set((available.results||[]).map(row=>row.name));
 const since=now-30*DAY,sinceIso=new Date(since).toISOString(), queries=[];
 const query=(sql,...params)=>queries.push(db.prepare(sql).bind(...params));
 if(tables.has("practice_communications")){
  // User-initiated sends use UUID IDs. Automated reminders, feedback and
  // inbound provider receipts don't clear outreach work.
  const outbound="length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND provider_id IS NOT NULL AND provider_id<>'' AND ((channel IN ('sms','email') AND status IN ('accepted','delivered','sent')) OR (channel='call' AND status IN ('initiated','ringing','in-progress','completed','busy','no-answer','canceled')))";
  const received="status='received' AND ((channel='email' AND id LIKE 'gmail-%') OR (channel='sms' AND id LIKE 'inbound-%'))";
  query("SELECT kind,contact_id AS id,MAX(CASE WHEN "+outbound+" THEN created_at END) AS outboundAt,"+
    "MAX(CASE WHEN "+received+" AND channel='email' THEN created_at END) AS emailAt,"+
    "MAX(CASE WHEN "+received+" AND channel='sms' AND lower(trim(coalesce(body,''))) NOT IN ('stop','stopall','unsubscribe','cancel','end','quit','optout','revoke') THEN created_at END) AS smsAt "+
    "FROM practice_communications WHERE kind IN ('b2b','b2c') AND created_at BETWEEN ? AND ? GROUP BY kind,contact_id",since,now);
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
  if(Object.keys(item).length>2)merged.set(key,item);
 }
 return {asOf:now,signals:Array.from(merged.values())};
}

// Install only below the existing adminIdentity guard in adminPageVerified.
export async function leadPriorityApi(req,db){
 if(req.method!=="GET")return json({error:"Method not allowed"},405);
 if(!db)return json({error:"Priority feed unavailable"},503);
 try{return json(await readLeadPrioritySignals(db));}
 catch{return json({error:"Priority feed unavailable"},503);}
}

// Self-contained so the existing practiceHtml script wrapper can inline it.
export function rankLeadPriorities(cards,signals,now){
 const day=86400000, thirtyMinutes=1800000;
 const byKey=new Map(signals.map(s=>[s.kind+":"+s.id,s]));
 const timestamp=v=>{
  if(typeof v==="number")return Number.isFinite(v)&&v>0&&v<=now?v:0;
  const raw=String(v||"").trim(),iso=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?$/.test(raw)?raw.replace(" ","T")+"Z":raw;
  const t=Date.parse(iso);return Number.isFinite(t)&&t>0&&t<=now?t:0;
 };
 const list=[], seen=new Set();
 for(const lead of cards){
  if(!["b2b","b2c","instagram"].includes(lead.kind)||!lead.id||["closed","not_now","unsubscribed","archived"].includes(lead.stage)||lead.archived||lead.priorityExcluded)continue;
  const key=lead.kind+":"+lead.id;
  if(seen.has(key))continue;
  seen.add(key);
  const ids=[lead.id,...(lead.kind==="b2c"&&Array.isArray(lead.priorityIds)?lead.priorityIds:[])];
  const exact=ids.map(id=>byKey.get(lead.kind+":"+id)).filter(Boolean);
  if(lead.optedOut||exact.some(x=>x.blocked))continue;
  const touchAt=timestamp(lead.priorityTouchAt);
  const out=Math.max(0,...exact.map(x=>timestamp(x.outboundAt)));
  const email=Math.max(0,...exact.map(x=>timestamp(x.emailAt)));
  const sms=Math.max(0,...exact.map(x=>timestamp(x.smsAt)));
  const call=Math.max(0,...exact.map(x=>timestamp(x.callAt)));
  const stageAt=timestamp(lead.priorityStageAt),added=timestamp(lead.priorityAddedAt);
  const contactable=Boolean(lead.phoneDial||lead.email||lead.profiles?.facebook||lead.profiles?.instagram);
  const push=(rank,reason,action,at,tab=null)=>list.push({key,rank,reason,action,at,tab,name:lead.name||"Lead"});
  const incoming=Math.max(email,sms,call);
  if(incoming>out){
   if(incoming===email)push(0,"Email reply","Review reply",email,"email");
   else if(incoming===sms)push(0,"Text reply","Review reply",sms,"text");
   else push(0,"Missed call","Review call",call,"call");
   continue;
  }
  if(!contactable)continue;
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
 '<dialog id="lead-priority-dialog" class="lead-priority-dialog" aria-labelledby="lead-priority-title"><div class="lead-priority-head"><h2 id="lead-priority-title">Priority follow-ups</h2><button type="button" data-lead-priority-close aria-label="Close priority follow-ups">×</button></div><p data-lead-priority-status role="status">Loading priorities…</p><ol data-lead-priority-items></ol><button type="button" data-lead-priority-more hidden>Show more</button></dialog>';

export const leadPriorityStyles=".pipe-head:has(.lead-priority){display:flex;justify-content:space-between;align-items:flex-start;gap:1rem}.lead-priority{margin-left:auto}.lead-priority-bell{position:relative;display:grid;place-items:center;width:44px;height:44px;background:#fffdf8;color:#292723;border:1px solid #d9d0c2;border-radius:50%;cursor:pointer}.lead-priority-bell svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.lead-priority-count{position:absolute;right:-6px;top:-5px;min-width:20px;padding:2px 5px;border-radius:999px;background:#a94830;color:#fff;font-size:.72rem;line-height:1.3;text-align:center}.lead-priority-dialog{box-sizing:border-box;position:fixed;inset:0 0 0 auto;margin:0;width:min(100vw,440px);height:100dvh;max-height:100dvh;max-width:100vw;padding:1.2rem;background:#fffdf8;color:#292723;border:0;border-left:1px solid #ded5c9}.lead-priority-dialog::backdrop{background:#25242355}.lead-priority-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}.lead-priority-head h2{margin:0}.lead-priority-head button{min-width:44px;min-height:44px}.lead-priority-dialog ol{margin:1rem 0;padding:0;list-style:none}.lead-priority-dialog li{border-top:1px solid #ded5c9;padding:.8rem 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.3rem .8rem;align-items:center}.lead-priority-dialog li small,.lead-priority-dialog li strong{display:block;overflow-wrap:anywhere}.lead-priority-dialog li small{color:#745842}.lead-priority-dialog li button,[data-lead-priority-more]{min-height:44px}";

export const leadPriorityScript="(()=>{const __name=(fn)=>fn;const rank="+rankLeadPriorities.toString()+";const endpoint="+JSON.stringify(leadPriorityPath)+";"+String.raw`
 const bell=document.querySelector("[data-lead-priority-open]"), modal=document.getElementById("lead-priority-dialog"), board=document.querySelector(".all-board[data-crm-lead-board]");
 if(!bell||!modal||!board)return;
 const badge=bell.querySelector("[data-lead-priority-count]"), status=modal.querySelector("[data-lead-priority-status]"), list=modal.querySelector("[data-lead-priority-items]"), more=modal.querySelector("[data-lead-priority-more]");
 const cardNodes=new Map(), cards=[];
 for(const node of board.querySelectorAll("[data-kanban-inline][data-task]")){
  try{const info=JSON.parse(node.dataset.task), key=info.kind+":"+info.id;if(!cardNodes.has(key)){cards.push(info);cardNodes.set(key,node);}}catch{}
 }
 let pending=null, queue=[], shown=12;
 function openCard(item){
  const node=cardNodes.get(item.key), toggle=node?.querySelector("[data-kanban-toggle]");
  if(!toggle)return;
  modal.close();
  // Open the matching channel if the card has verified CRM tools; otherwise
  // reuse the card's regular drawer (for Instagram and off-platform actions).
  if(["call","text","email"].includes(item.tab)){
   let info;try{info=JSON.parse(node.dataset.task);}catch{}
   if(info?.tools&&["b2b","b2c"].includes(info.kind)){
    const link=document.createElement("a");
    link.className="kanban-priority-contact";
    link.href="/admin/contact?kind="+encodeURIComponent(info.kind)+"&id="+encodeURIComponent(info.id)+"&tab="+encodeURIComponent(item.tab);
    link.hidden=true;node.append(link);link.click();link.remove();return;
   }
  }
  toggle.click();
 }
 function render(){
  const n=queue.length;
  badge.textContent=n>99?"99+":String(n);
  badge.hidden=!n;
  bell.setAttribute("aria-label",n?"Priority follow-ups: "+n:"Priority follow-ups");
  status.textContent=n===0?"No follow-ups due.":n+(n===1?" lead needs attention.":" leads need attention.");
  if(!modal.open)return;
  list.replaceChildren();
  for(const item of queue.slice(0,shown)){
   const row=document.createElement("li"), detail=document.createElement("div"), name=document.createElement("strong"), reason=document.createElement("small"), action=document.createElement("button");
   name.textContent=item.name; reason.textContent=item.reason;
   action.textContent=item.action; action.type="button";
   action.setAttribute("aria-label",item.action+" for "+item.name);
   action.addEventListener("click",()=>openCard(item));
   detail.append(name,reason);row.append(detail,action);list.append(row);
  }
  more.hidden=n<=shown;
 }
 function refresh(){
  if(pending)return pending;
  pending=fetch(endpoint,{cache:"no-store",credentials:"same-origin"}).then(async response=>{
   if(!response.ok)throw Error("unavailable");
   const data=await response.json();
   if(!Array.isArray(data.signals)||!Number.isFinite(data.asOf))throw Error("bad response");
   queue=rank(cards,data.signals,data.asOf);render();
  }).catch(()=>{
   badge.hidden=true;bell.setAttribute("aria-label","Priority follow-ups");
   list.replaceChildren();more.hidden=true;status.textContent="Couldn’t load priorities. Reopen the bell to retry.";
  }).finally(()=>{pending=null;});
  return pending;
 }
 bell.addEventListener("click",()=>{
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
 refresh();
})();`;
