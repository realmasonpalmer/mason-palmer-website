import {clickTrail,leadClicksPath} from "./lead-clicks.mjs";
import {ensureRevenueActions,stageRevenueReceipt} from "./admin-revenue-actions.mjs";
import {leadMoveRef} from "./admin-lead-archive.mjs";
import {approvedProfile,kanbanCard} from "./kanban-inline.mjs";
import {leadTableStyles,mobileLeadSummary} from "./lead-table.mjs";
import {taskAttr,taskName,taskScript,taskStyles} from "./next-task.mjs";
import {contactLink} from "./admin-communications.mjs";
import {coffeeLink} from "./coffee-invite.mjs";
import {socialUrl} from "./social-url.mjs";
export const NEW_LABEL="New - warm website leads";
const STAGES={
 b2b:[["cold","Cold leads"],["new",NEW_LABEL],["contacted","Contacted"],["conversation","In conversation"],["won","Won"],["closed","Not moving forward"]],
 // social is Facebook-only display for likes/comments/shares. engaged means they replied.
 b2c:[["cold","Cold leads"],["new",NEW_LABEL],["past","Past clients"],["social","Liked or commented"],["contacted","Contacted"],["engaged","Engaged"],["checkout","Checkout started"],["paid","Paid"],["closed","Not moving forward"]],
};
// Concrete boards share the stage catalog with draft sequence triggers.
export const pipelineStages = segment => segment==="b2b" ? STAGES.b2b
 : segment==="b2c" ? STAGES.b2c.filter(([key])=>key!=="social")
 : segment==="facebook" ? STAGES.b2c : [];
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export const segmentOf=x=>x==="b2b"?"b2b":"b2c";
export const viewOf=x=>x==="kanban"?"kanban":"list";
export const leadUrl=(segment,view="list")=>"/admin/leads?segment="+segmentOf(segment)+"&view="+viewOf(view);
// Facebook has its own board. It is a view of the same B2C records, picked by
// lead source, so nothing is copied and stages stay in one place.
export const FACEBOOK_SOURCES=Object.freeze(["admin-facebook","admin-facebook-engaged"]);
export const isFacebookLead=row=>FACEBOOK_SOURCES.includes(row.entry_cta);
// Instagram has its own funnel (/admin/leads/instagram). Any record from an
// Instagram source belongs there, never on the B2C board.
export const INSTAGRAM_SOURCES=Object.freeze(["admin-instagram","admin-instagram-engaged"]);
// Only records with a usable profile URL are in the Instagram funnel (migration
// 0035 copied them); an Instagram-source record with no URL stays on B2C.
export const isInstagramLead=row=>INSTAGRAM_SOURCES.includes(row.entry_cta)&&/instagram\.com\/[a-z0-9._]{1,30}\/?(?:\?|$)/i.test(String(row.instagram_url||""));
export const facebookUrl=(view="kanban")=>"/admin/leads/facebook?view="+viewOf(view);
// Paid follows checkout. Liked or commented follows the Facebook engagement source.
// Engaged is a stored stage: the person replied.
const derived=stage=>stage==="paid"||stage==="social";
export const ENGAGED_SOURCES=Object.freeze(["admin-facebook-engaged","admin-instagram-engaged"]);
export const SOCIAL_STAGE_LABEL="Liked or commented";
const allowed=(segment,stage)=>typeof stage==="string"&&!derived(stage)&&STAGES[segment]?.some(x=>x[0]===stage);
const leadId=x=>typeof x==="string"&&/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(x);
const clean=(v,max)=>typeof v==="string"&&!/[\u0000-\u001f\u007f]/u.test(v)&&v.trim().length<=max?v.trim().replace(/\s+/g," "):null;
export function parseBusinessLead(input){
 const name=clean(input.name,80),company=clean(input.company,120),email=clean(input.email??"",120),phone=clean(input.phone??"",30);
 const facebook_url=socialUrl(input.facebook_url,"facebook"),instagram_url=socialUrl(input.instagram_url,"instagram");
 if(!name||!company||email===null||phone===null||facebook_url===null||instagram_url===null||(email&&!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email))||(phone&&!/^[0-9+(). -]{6,30}$/.test(phone)))return null;
 return {name,company,email:email.toLowerCase(),phone,facebook_url,instagram_url};
}
export async function addBusinessLead(db,id,data){
 if(!leadId(id))return false;
 const r=await db.prepare("INSERT INTO practice_business_leads(id,name,company,email,phone,facebook_url,instagram_url) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,data.name,data.company,data.email,data.phone,data.facebook_url||"",data.instagram_url||"").run();
 return Number(r.meta?.changes)===1;
}
export async function businessLeads(db,limit=150){
 const r=await db.prepare("SELECT l.id,l.name,l.company,l.email,l.phone,l.facebook_url,l.instagram_url,l.created_at,COALESCE(NULLIF(s.company_website,''),s.source_url,'') AS website FROM practice_business_leads l LEFT JOIN practice_business_lead_sources s ON s.lead_id=l.id ORDER BY l.created_at DESC,l.id DESC LIMIT "+(Number(limit)||150)).bind().all();
 return r.results||[];
}
function stageFor(segment,row,stored){
 if(segment==="b2c"&&row.status==="Paid")return "paid";
 if(stored&&allowed(segment,stored.stage))return stored.stage;
 if(segment==="b2c"&&row.status==="Checkout created")return "checkout";
 // Likes, comments and shares are not a reply. Keep them findable without marking Engaged.
 return segment==="b2c"&&row.entry_cta==="admin-facebook-engaged"?"social":"new";
}
// Every lead loads, but one page draws at most this many cards. Leads already in
// progress come first and closed ones last, so a big import can't bury active work.
export const LEADS_PER_PAGE=1000;
export function leadPage(rows,req){
 const pages=Math.max(1,Math.ceil(rows.length/LEADS_PER_PAGE));
 if(pages===1)return {rows,nav:""};
 const u=new URL(req.url),page=Math.min(pages,Math.max(1,Number.parseInt(u.searchParams.get("page"),10)||1)),start=(page-1)*LEADS_PER_PAGE;
 const rank=r=>r.stage==="closed"?2:["cold","new"].includes(r.stage)&&!r.bookingGroup?1:0;
 const picked=new Set([...rows].sort((a,b)=>rank(a)-rank(b)).slice(start,start+LEADS_PER_PAGE));
 const link=(n,label)=>{const q=new URLSearchParams();for(const k of ["segment","view"])if(u.searchParams.has(k))q.set(k,u.searchParams.get(k));q.set("page",n);return '<a href="'+e(u.pathname+"?"+q)+'">'+label+'</a>';};
 return {rows:rows.filter(r=>picked.has(r)),nav:'<nav class="pipe-tabs" aria-label="Lead pages">'+(page>1?link(page-1,"Previous"):"")+'<span>Page '+page+' of '+pages+' · '+rows.length+' leads in all. Search covers this page.</span>'+(page<pages?link(page+1,"Next"):"")+'</nav>'};
}
export async function pipelineRows(db,segment,rows){
 if(rows.length===0)return [];
 const states=new Map();
 for(let offset=0;offset<rows.length;offset+=5000){
   const ids=rows.slice(offset,offset+5000).map(r=>r.id);
   const {results=[]}=await db.prepare("SELECT lead_id,stage,revision,updated_at FROM practice_lead_pipeline_stages WHERE segment=? AND lead_id IN (SELECT value FROM json_each(?))").bind(segment,JSON.stringify(ids)).all();
   for(const x of results)states.set(x.lead_id,x);
 }
 return rows.map(row=>({...row,stage:stageFor(segment,row,states.get(row.id)),revision:states.get(row.id)?.revision||0,stageUpdated:states.get(row.id)?.updated_at||""}));
}
export async function movePipelineLead(db,{segment,id,stage,revision,creditFrom}){
 if(!leadId(id)||!allowed(segment,stage)||!Number.isSafeInteger(revision)||revision<0)return false;
 const table=segment==="b2b"?"practice_business_leads":"practice_checkout_leads";
 const paid=segment==="b2c"?` AND NOT EXISTS(SELECT 1 FROM purchases pu LEFT JOIN practice_bookings pb ON pb.purchase_id=pu.id LEFT JOIN practice_payments pay ON pay.booking_id=pb.id WHERE pu.stripe_session_id=l.stripe_session_id AND (pay.booking_id IS NOT NULL OR pu.id LIKE 'topup:%'))`:"";
 // The revision check and lead-existence check are in the same write.
 if(creditFrom===stage)return true;
 const write=db.prepare(`INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision)
   SELECT ?,l.id,?,1 FROM ${table} l WHERE l.id=? ${paid}
     AND (?=0 OR EXISTS(SELECT 1 FROM practice_lead_pipeline_stages ex WHERE ex.segment=? AND ex.lead_id=l.id AND ex.revision=?))
   ON CONFLICT(segment,lead_id) DO UPDATE SET stage=excluded.stage,revision=practice_lead_pipeline_stages.revision+1,updated_at=CURRENT_TIMESTAMP
     WHERE practice_lead_pipeline_stages.revision=?`).bind(segment,stage,id,revision,segment,revision,revision);
 let res;
 if(typeof creditFrom==="string"){
  await ensureRevenueActions(db);
  [res]=await db.batch([write,stageRevenueReceipt(db)]);
 }else res=await write.run();
 return Number(res.meta?.changes)===1;
}
// Group only matching consumer contact details. The source records, IDs and
// payment statuses remain intact; neither partial matches nor names are merged.
export function groupConsumerLeads(rows){
 const groups=new Map(), normalizedPhone=value=>{
   const digits=String(value||"").replace(/[^0-9]/g,"");
   return digits.length===10?"1"+digits:digits;
 };
 for(const row of rows){
   const email=String(row.email||"").trim().toLowerCase(),phone=normalizedPhone(row.phone);
   const key=email&&phone.length>=7?JSON.stringify([email,phone]):row.id;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
 }
 return Array.from(groups.values(),activity=>{
   const best=activity.find(row=>row.status==="Paid")||activity.find(row=>row.status==="Checkout created")||activity[0];
   const staged=activity.filter(row=>row.revision>0).sort((a,b)=>b.stageUpdated.localeCompare(a.stageUpdated)||b.revision-a.revision)[0];
   const representative=best.status==="Paid"?best:(staged||best);
   return {...best,id:representative.id,stage:representative.stage,revision:representative.revision,activity};
 });
}
// Prefer the profile saved alongside the draft, then another Facebook
// activity's profile in the same contact group. Never guess a profile URL.
const leadDraftActivity=row=>row.activity?.find(x=>x.dm_draft);
export const leadDmDraft=row=>leadDraftActivity(row)?.dm_draft||row.dm_draft||"";
export const leadFacebookProfile=row=>[leadDraftActivity(row),row,...(row.activity||[])]
 .map(item=>socialUrl(item?.facebook_url,"facebook")).find(Boolean)||"";
export function dmDraftCard(val,facebookLead){
 if(!val)return "";
 const profile=facebookLead&&approvedProfile(leadFacebookProfile(facebookLead),"Facebook")?.url;
 const url=profile||"";
 const label=profile?"Copy & open profile":"Copy DM";
 const open=url?' data-draft-url="'+e(url)+'"':"";
 return '<details class="pipe-dm"><summary>DM draft</summary><div class="ig-draft"><small>DM</small><textarea readonly rows="3">'+e(val)+'</textarea><button type="button" data-copy-draft'+open+'>'+e(label)+'</button></div></details>';
}
export const draftCopyScript=`document.addEventListener("click",ev=>{
 const b=ev.target.closest("[data-copy-draft]");if(!b)return;
 const t=b.parentElement.querySelector("textarea");if(!t)return;
 const label=b.dataset.copyLabel||(b.dataset.copyLabel=b.textContent);
 const fallback=()=>{t.focus();t.select();try{return document.execCommand("copy");}catch{return false;}};
 const status=ok=>{b.textContent=ok?"Copied":"Select and copy manually";clearTimeout(b.copyTimer);b.copyTimer=setTimeout(()=>b.textContent=label,1800);};
 let copy;
 try{copy=navigator.clipboard?.writeText(t.value);}catch{}
 if(!copy)status(fallback());
 // Open synchronously in the same click; waiting for the clipboard promise
 // can let popup blockers consume the user gesture.
 const url=b.dataset.draftUrl;
 if(url)window.open(url,"_blank","noopener,noreferrer");
 if(copy)copy.then(()=>status(true),()=>status(fallback()));
});`;
export function leadFinder(stages){
 return '<div class="lead-finder" data-lead-finder hidden><label>Search leads <input type="search" data-lead-query placeholder="Name, company, email, or phone"></label><label>Stage <select data-lead-stage><option value="">All stages</option>'+stages.map(([key,label])=>'<option value="'+e(key)+'">'+e(label)+'</option>').join("")+'</select></label><span role="status" data-lead-results></span></div>';
}
// The lead-type switcher shown on every lead page.
export function typeTabs(current,view){
 const list=view==="list";
 const tabs=[["all","All",list?"/admin/leads?view=list":"/admin/leads"],["b2b","B2B",leadUrl("b2b",view)],["b2c","B2C",leadUrl("b2c",view)],
  ["facebook","Facebook",facebookUrl(view)],["instagram","Instagram","/admin/leads/instagram"+("?view="+view)],["clicks","Booking clicks",leadClicksPath]];
 return '<nav aria-label="Lead type" class="pipe-tabs">'+tabs.map(([key,label,url])=>'<a '+(key===current?'aria-current="page" ':"")+'href="'+url+'">'+label+'</a>').join("")+'</nav>';
}
const hidden=(name,value)=>'<input type="hidden" name="'+e(name)+'" value="'+e(value)+'">';
export function renderPipelines({segment,view,rows,auth,pretty,notice="",communication=false,channel="",archiveLink="",prepared=false}){
 const facebook=channel==="facebook";
 // Group first so one person is only ever on one board.
 if(segment==="b2c"&&!prepared)rows=groupConsumerLeads(rows).filter(row=>!row.activity.some(isInstagramLead)&&row.activity.some(isFacebookLead)===facebook);
 const here=facebook?facebookUrl(view):leadUrl(segment,view);
 const stages=pipelineStages(facebook?"facebook":segment), noun=facebook?"Facebook":segment==="b2b"?"business":"consumer", count=rows.length;
 const views='<nav aria-label="Lead view" class="pipe-tabs"><a '+(view==="list"?'aria-current="page" ':"")+'href="'+(facebook?facebookUrl("list"):leadUrl(segment))+'">List</a><a '+(view==="kanban"?'aria-current="page" ':"")+'href="'+(facebook?facebookUrl():leadUrl(segment,"kanban"))+'">Kanban</a>'+'</nav>';
 const choice=typeTabs(facebook?"facebook":segment,view);
 const controls=choice+views+archiveLink;
 const move=row=>{
   const token=auth.get(row.id);if(!token||row.stage==="paid")return '<span class="pipe-tag" aria-label="Stage">'+e(stages.find(x=>x[0]===row.stage)?.[1]||"Paid")+'</span>';
   return '<form class="pipe-move" data-lead-move-ref="'+e(leadMoveRef(segment,row.id,row.stage,row.revision))+'" action="'+here+'" method="post">'+hidden("proof",token)+'<label><span class="pipe-sr">Stage for '+e(row.name)+'</span><select name="stage">'+(row.stage==="social"?'<option value="" selected disabled>'+SOCIAL_STAGE_LABEL+'</option>':"")+stages.filter(x=>!derived(x[0])).map(([key,label])=>'<option value="'+e(key)+'"'+(row.stage===key?" selected":"")+'>'+e(label)+'</option>').join("")+'</select></label><button type="submit">Move</button></form>';
 };
 const b2b=segment==="b2b", facts=row=>b2b?[row.company,row.email,row.phone]:facebook?[row.email,row.phone]:[row.email,row.phone,pretty.product(row),pretty.source(row),pretty.time(row),row.status];
 const contact=(row,mode,label)=>communication?contactLink(segment,row.id,row[mode],mode,label):e(label||"—");
 const site=row=>/^https:\/\//i.test(row.website||"")?'<a href="'+e(row.website)+'" target="_blank" rel="noopener noreferrer">'+e(row.company)+'</a>':e(row.company);
 const cell=(row,x,i)=>b2b&&i===0?site(row):i===(b2b?1:0)?contact(row,"email",x):i===(b2b?2:1)?contact(row,"phone",x):e(x||"—");
 const tags=row=>b2b?'<p class="pipe-detail">'+site(row)+'</p>':'<p class="pipe-detail">'+e(pretty.product(row))+'</p><span class="pipe-tag">'+e(row.status)+'</span>';
 const comm=row=>communication?'<a href="/admin/contact?kind='+segment+'&amp;id='+encodeURIComponent(row.id)+'">Communication activity</a>':"";
 const coffee=row=>b2b&&communication?coffeeLink(row,e):"";
 const countLabel=row=>row.activity.length+" "+(row.activity.length===1?"activity":"activities");
 const history=row=>'<ol class="pipe-activity">'+row.activity.map(item=>'<li><strong>'+e(pretty.product(item)||"Undecided")+'</strong><span class="pipe-tag">'+e(item.status)+'</span><p>'+e(pretty.source(item))+' · '+e(pretty.activity?.(item)||item.created_at||"")+'</p><p>Appointment: '+e(pretty.time(item))+'</p>'+(clickTrail(item)?'<p>'+e(clickTrail(item))+'</p>':"")+'</li>').join("")+'</ol>'+comm(row);
 const task=row=>taskAttr({kind:segment,id:row.id,name:row.name,stage:row.stage,email:row.email,phone:row.phone,facebook,socialId:facebook?(row.activity?.find(isFacebookLead)?.id||row.id):"",facebook_url:leadFacebookProfile(row),instagram_url:row.instagram_url,dm_draft:leadDmDraft(row),company:row.company,communication,coffeeSent:Boolean(row.coffee),history:row.activity?.slice(0,12).map(item=>[pretty.source(item),item.status,pretty.activity?.(item)||item.created_at].filter(Boolean).join(" · "))});
 const card=row=>{
  const name=b2b&&row.company&&/^general business contact$/i.test(row.name||"")?row.company:row.name;
  const detail=b2b?(name===row.company?"General business contact":row.company):facebook?"Facebook lead":[pretty.product(row),row.status].filter(Boolean).join(" · ");
  const context=!b2b&&row.activity?.length?'<details class="pipe-card-history"><summary>'+(facebook?"Lead history":"Booking details")+'</summary>'+history(row)+'</details>':"";
  const fields=[row.email,row.phone].filter(Boolean);
  const basics=fields.length||b2b&&row.website?'<details><summary>Contact details</summary><p class="pipe-contact">'+fields.map(v=>e(v)).join("<br>")+'</p>'+(b2b?site(row):"")+'</details>':"";
  const stage=row.stage!=="paid"?'<details><summary>Move to…</summary>'+move(row)+'</details>':move(row);
  return '<article class="pipe-card" data-lead-card data-kanban-inline'+task({...row,name})+(row.stage!=="paid"?' draggable="true"':"")+'>'+kanbanCard({key:segment+"-"+row.id,name,detail,content:context+basics+stage+(row.archiveMarkup||"")})+'</article>';
 };
 const titles=b2b?["Contact name","Company","Email","Phone number","Stage"]:facebook?["Client name","Email","Phone number","DM draft","Stage"]:["Client name","Email","Phone number","Selected product","Entry point","Selected time","Checkout status","Stage"];
 const listRow=row=>{
   const actions=move(row)+(row.archiveMarkup||''),mobile=mobileLeadSummary(stages.find(x=>x[0]===row.stage)?.[1]||NEW_LABEL,auth.has(row.id)&&row.stage!=="paid"?actions:"");
   if(b2b)return '<tr'+task(row)+'><td>'+taskName(row.name)+(communication?'<span class="lead-desktop-only"><br>'+comm(row)+(coffee(row)?"<br>"+coffee(row):"")+'</span>':"")+mobile+'</td>'+facts(row).map((x,i)=>'<td>'+cell(row,x,i)+'</td>').join("")+'<td>'+actions+'</td></tr>';
   const id="lead-activity-"+e(row.id);
   return '<tr class="pipe-lead-row" data-pipe-expand'+task(row)+'><td>'+taskName(row.name)+'<button class="pipe-expand lead-desktop-only" type="button" aria-expanded="false" aria-controls="'+id+'"><span aria-hidden="true" class="pipe-chevron">›</span><small>'+e(countLabel(row))+'</small></button>'+mobile+'</td>'+facts(row).map((x,i)=>'<td>'+cell(row,x,i)+'</td>').join("")+(facebook?'<td>'+dmDraftCard(leadDmDraft(row),row)+'</td>':"")+'<td>'+actions+'</td></tr>'
    +'<tr class="pipe-activity-row" id="'+id+'" hidden><td colspan="'+titles.length+'">'+history(row)+'</td></tr>';
 };
 const list='<div class="table-scroll lead-table-wrap" tabindex="0" aria-label="'+noun+' lead list"><table><thead><tr>'+titles.map(t=>'<th scope="col">'+t+'</th>').join("")+'</tr></thead><tbody>'+(rows.length?rows.map(listRow).join(""):'<tr><td colspan="'+titles.length+'">No '+noun+' leads yet.</td></tr>')+'</tbody></table></div>';
 const board='<div class="pipe-board" data-crm-lead-board tabindex="0" aria-label="'+noun+' Kanban board">'+stages.map(([key,label])=>{
   const column=rows.filter(r=>r.stage===key);
   return '<section class="pipe-lane" aria-label="'+e(label)+'"'+(derived(key)?"":' data-drop-stage="'+key+'"')+'><h2>'+e(label)+' <span class="pipe-count">'+column.length+'</span></h2>'+(column.length?column.map(card).join(""):'<p class="pipe-empty">No leads</p>')+'</section>';
 }).join("")+'</div>';
 const add=b2b?"/admin/leads/new?segment=b2b&view="+view:facebook?"/admin/leads/new?source=admin-facebook":"/admin/leads/new";
 const body='<style>'+pipelineStyles+leadTableStyles+'</style><header class="pipe-head"><div><h1>Leads</h1><p>'+e(count)+' '+noun+' lead'+(count===1?"":"s")+(b2b?"":facebook?" · People from Facebook":" · Last 30 days")+'</p></div><div class="pipe-actions"><a href="/admin/leads/import?type='+(facebook?"facebook":segment)+'">Import leads</a><a class="primary" href="'+add+'">'+(b2b?"Add B2B lead":facebook?"Add Facebook lead":"Add B2C lead")+'</a></div></header><div class="pipe-toolbar">'+controls+'</div>'+leadFinder(stages)+(notice?'<p role="status">'+e(notice)+'</p>':"")+(view==="kanban"?'<p class="pipe-help">Drag a card, or choose a stage and select Move. '+(b2b?"Stages are for your pipeline only.":facebook?"Paid follows checkout automatically. Liked or commented follows the lead source. Engaged means they replied.":"Paid follows checkout automatically. Engaged means they replied.")+'</p>'+board:list);
 return body;
}
export const pipelineStyles=taskStyles+`.pipe-dm{margin:6px 0}.pipe-dm .ig-draft textarea{width:100%;font:inherit;padding:8px;border:1px solid #ded7ca;border-radius:6px}.pipe-dm .ig-draft button{margin-top:4px}
.lead-finder{display:flex;gap:.75rem;align-items:end;flex-wrap:wrap;margin:.25rem 0 1rem}.lead-finder[hidden],[data-task][hidden]{display:none!important}.lead-finder label{display:grid;gap:.25rem;font-size:.84rem;font-weight:650}.lead-finder input,.lead-finder select{font:inherit;color:inherit;background:#fffdf8;border:1px solid #cabcab;border-radius:6px;padding:.45rem .65rem;min-height:40px}.lead-finder input{width:min(20rem,75vw)}.lead-finder [role=status]{font-size:.82rem;color:#625951;padding-block:.5rem}
 /* Wide lead lists scroll sideways rather than breaking words apart. */
.table-scroll th,.table-scroll td{overflow-wrap:normal;word-break:normal}.table-scroll th{white-space:nowrap}.table-scroll td:first-child{min-width:9rem}
.pipe-lead-row{cursor:pointer}.pipe-lead-row:has(.pipe-expand[aria-expanded=true]){background:#f2ece2}
.pipe-expand{display:flex;gap:.4rem;align-items:flex-start;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:0;cursor:pointer}
.pipe-expand small,.pipe-card-history small{display:block;color:#645a50;font-size:.75rem;font-weight:400}
.pipe-chevron{display:inline-block;font-size:1.25rem;line-height:1.2}
.pipe-expand[aria-expanded=true] .pipe-chevron{transform:rotate(90deg)}
.pipe-activity-row[hidden]{display:none!important}
.pipe-activity-row>td{padding:.35rem .75rem .75rem;background:#f6f0e6}
.pipe-activity{margin:.35rem 0 .35rem .6rem;padding:0 0 0 1rem;border-left:1px solid #cabcab;list-style:none}
.pipe-activity li{padding:.4rem 0;color:#312920}
.pipe-activity li+li{border-top:1px solid #ded3c5}
.pipe-activity li strong{margin-right:.5rem}.pipe-activity li p{margin:.15rem 0;font-size:.84rem;color:#60554a}
.pipe-card-history summary{cursor:pointer;font-weight:650}

.pipe-head,.pipe-toolbar,.pipe-tabs,.pipe-move{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap}
.pipe-actions{display:flex;align-items:center;gap:1rem;flex-wrap:wrap}
.pipe-head,.pipe-toolbar{justify-content:space-between}.pipe-head p{margin:.15rem 0 .7rem}.pipe-toolbar{margin:0 0 1.1rem;justify-content:flex-start;gap:.9rem}
.pipe-tabs{border:1px solid #ded7ca;border-radius:9px;padding:3px;background:#fffdf8}
.pipe-tabs a{padding:.45rem .85rem;text-decoration:none;color:#292723;border-radius:6px;font-size:.9rem;font-weight:600}
.pipe-tabs a[aria-current="page"]{background:#292723;color:white}
.pipe-board{display:grid;grid-template-columns:repeat(5,minmax(202px,1fr));gap:.7rem;overflow:auto;padding:0 .15rem .9rem;align-items:start}
@media(max-width:680px){
 .pipe-board{grid-template-columns:minmax(0,1fr)!important;overflow:visible;padding-inline:0}
 .pipe-board[data-crm-lead-board]{grid-template-columns:none!important;grid-auto-flow:column;grid-auto-columns:calc(100% - 20px);width:100%;max-width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;align-items:stretch;scroll-snap-type:x proximity;scroll-margin-top:76px;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y}
 .pipe-board[data-crm-lead-board] .pipe-lane{min-width:0;min-height:0;height:clamp(300px,65dvh,680px);overflow-y:auto;overscroll-behavior-y:contain;scroll-snap-align:start}
 .pipe-board[data-crm-lead-board] .pipe-lane[hidden]{display:none!important}
 .pipe-board[data-crm-lead-board][data-closed-view]{grid-auto-columns:100%}
 .pipe-board .pipe-card :is(a,button,select,summary){min-height:44px}
 .pipe-board .pipe-card :is(a,summary){align-content:center}
 .pipe-help{display:none}
 main .lead-finder{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.5rem}
 main .lead-finder :is(input,select){width:100%;min-width:0;min-height:44px;font-size:16px}
 main .lead-finder [role=status]{grid-column:1/-1;padding:0}
}

.pipe-board .pipe-lane{background:#eee8de;padding:.7rem;border-radius:10px;margin:0;min-height:160px}
.pipe-lane h2{display:flex;align-items:center;justify-content:space-between;gap:.35rem;font-size:.95rem;margin:.1rem 0 .75rem}
.pipe-count,.pipe-tag{font-size:.72rem;padding:.15rem .4rem;border-radius:9px;background:#e5dac9;color:#4a3b30}
.pipe-board .pipe-card{margin:0 0 .6rem;padding:.72rem;border:1px solid #d6cbbc;background:#fffdf8;border-radius:8px;overflow-wrap:anywhere}
.pipe-trash{position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);z-index:50;display:flex;align-items:center;gap:.6rem;padding:.9rem 1.6rem;border:2px dashed #855a3c;border-radius:14px;background:#fffdf8;color:#503827;font-weight:700;box-shadow:0 6px 24px #2f261d33}.pipe-trash[hidden]{display:none}.pipe-trash[data-over=yes]{background:#855a3c;color:#fffdf8;border-style:solid}.pipe-trash span:first-child{font-size:1.4rem}
.pipe-card[draggable="true"] h3{cursor:grab}.pipe-lane[data-over="yes"]{outline:2px solid #855a3c;outline-offset:-2px}
.pipe-card h3{margin:0 0 .32rem;font-size:.98rem}.pipe-detail,.pipe-contact{font-size:.82rem;margin:.3rem 0}.pipe-empty,.pipe-help{font-size:.88rem;color:#625951}
.pipe-move{gap:.25rem;margin:0}.pipe-move select,.pipe-move button{padding:.26rem .4rem;font-size:.75rem;max-width:100%;margin:0}
.pipe-move label{min-width:0;max-width:100%}.pipe-sr{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap}
`;
export const pipelineScript=taskScript+`
(() => {
const finder=document.querySelector("[data-lead-finder]");
if(finder){
 const q=finder.querySelector("[data-lead-query]"), stage=finder.querySelector("[data-lead-stage]"), count=finder.querySelector("[data-lead-results]");
 const items=Array.from(document.querySelectorAll("main [data-task]")).flatMap(el=>{
  try{return [{el,info:JSON.parse(el.dataset.task)}];}catch{return [];}
 });
 const scope=document.querySelector('nav[aria-label="Lead type"] [aria-current="page"]')?.textContent.trim()||"All";
 const consolidated=document.querySelector("[data-consolidated-board]");
 const navKey="practice.leadFilters.v1."+scope+(consolidated?".grouped":"");
 const restore=()=>{
  try{
   const saved=JSON.parse(sessionStorage.getItem(navKey));
   q.value=typeof saved?.query==="string"?saved.query.slice(0,160):q.value;
   if(typeof saved?.stage==="string"&&Array.from(stage.options).some(o=>o.value===saved.stage))stage.value=saved.stage;
  }catch{}
 };
 const save=()=>{try{sessionStorage.setItem(navKey,JSON.stringify({query:q.value.slice(0,160),stage:stage.value}));}catch{}};
 const laneCounts=Array.from(document.querySelectorAll("main .pipe-board .pipe-lane")).flatMap(lane=>{
  const badge=lane.querySelector(".pipe-count");
  return badge?[{badge,cards:Array.from(lane.querySelectorAll("[data-lead-card]"))}]:[];
 });
 const filter=()=>{
  const query=q.value.trim().toLowerCase(), digits=query.replace(/\D/g,"");let shown=0;
  const closedView=Boolean(consolidated&&stage.value==="closed");
  if(consolidated){consolidated.toggleAttribute("data-closed-view",closedView);for(const lane of consolidated.querySelectorAll("[data-board-group]"))lane.hidden=closedView?lane.dataset.boardGroup!=="closed":lane.dataset.boardGroup==="closed";}
  for(const {el,info} of items){
   const hay=[info.name,info.type,info.detail,info.email,info.phone].filter(Boolean).join(" ").toLowerCase();
   const phoneMatch=/^[+(). 0-9-]+$/.test(query)&&digits.length>=3&&String(info.phone||"").replace(/\D/g,"").includes(digits);
   const show=(!consolidated||info.boardGroup!=="closed"||closedView)&&(!stage.value||info.stage===stage.value||info.boardGroup===stage.value)&&(!query||hay.includes(query)||phoneMatch);
   el.hidden=!show;if(show)shown++;
   if(!show&&el.matches("tr[data-pipe-expand]")){
    const b=el.querySelector(".pipe-expand");const history=b&&document.getElementById(b.getAttribute("aria-controls"));
    if(history){history.hidden=true;b.setAttribute("aria-expanded","false");}
   }
  }
  for(const {badge,cards} of laneCounts)badge.textContent=String(cards.filter(card=>!card.hidden).length);
  count.textContent=shown===items.length?shown+" leads":shown+" of "+items.length+" leads";
 };
 finder.hidden=false;
 const changed=()=>{save();filter();};
 q.addEventListener("input",changed);stage.addEventListener("change",changed);
 restore();filter();
 if(typeof window!=="undefined")window.addEventListener?.("pageshow",ev=>{if(ev.persisted){restore();filter();}});
}
const leadList=document.querySelector(".table-scroll");
if(leadList)leadList.addEventListener("click",ev=>{
 const row=ev.target.closest("tr[data-pipe-expand]");if(!row)return;
 const btn=row.querySelector(".pipe-expand");
 if(!btn||(window.matchMedia?.("(max-width:680px)").matches&&!btn.contains(ev.target))||(ev.target.closest("a,button,select,input,label,form,summary,details")&&!btn.contains(ev.target)))return;
 const child=document.getElementById(btn.getAttribute("aria-controls"));if(!child)return;
 child.hidden=btn.getAttribute("aria-expanded")==="true";
 btn.setAttribute("aria-expanded",String(!child.hidden));
});
const board=document.querySelector(".pipe-board");if(!board)return;
let card=null;
function clear(){board.querySelectorAll("[data-over]").forEach(x=>x.removeAttribute("data-over"));}
// A card's stage form may live in its <template>; clone it so the signed form is submitted unchanged.
const stageSelector="form.pipe-move:not([data-lead-archive-form])";
const stageSource=c=>c?.querySelector("[data-kanban-content]")?.content.querySelector(stageSelector)||c?.querySelector(stageSelector);
const stageOptions=form=>Array.from(form?.querySelector("select")?.options||[]);
const allowsStage=(form,stage)=>stageOptions(form).some(o=>!o.disabled&&o.value===stage);
const dropTarget=(c,lane)=>{
 if(lane.dataset.dropStages!==undefined){
  if(c.closest?.("[data-board-group]")===lane)return "";
  return lane.dataset.dropStages.split(",").find(stage=>allowsStage(stageSource(c),stage))||"";
 }
 return lane.dataset.dropStage||"";
};
function moveCard(c,stage){
 const source=stageSource(c), sourceSelect=source?.querySelector("select");
 if(!sourceSelect||sourceSelect.value===stage||!allowsStage(source,stage))return;
 const form=source.isConnected?source:source.cloneNode(true),select=form.querySelector("select");
 select.value=stage;if(!form.isConnected){form.hidden=true;c.append(form);}form.requestSubmit();
}
// CRM leads use a distinct archive form. Content cards keep their existing end stages.
const ARCHIVE_STAGES=["closed","ARCHIVED","REJECTED","not_now"];
const bin=document.createElement("div");
bin.className="pipe-trash";bin.hidden=true;bin.setAttribute("data-trash","");bin.setAttribute("role","button");bin.setAttribute("aria-label","Archive card: drop here");
bin.innerHTML='<span aria-hidden="true">\u{1F5D1}</span><span data-trash-label>Drop here to archive</span>';
document.body.append(bin);
const archiveStage=c=>{const o=stageOptions(stageSource(c));return ARCHIVE_STAGES.find(v=>o.some(x=>x.value===v))||"";};
const leadBoard=board.hasAttribute?.("data-crm-lead-board");
const leadArchiveForm=c=>c?.querySelector("[data-kanban-content]")?.content.querySelector("[data-lead-archive-form]")?.cloneNode(true);
const canArchive=c=>leadBoard?Boolean(leadArchiveForm(c)):Boolean(archiveStage(c));
function archiveCard(c){
 if(!leadBoard){const stage=archiveStage(c);if(stage)moveCard(c,stage);return;}
 const form=leadArchiveForm(c);if(!form)return;
 form.hidden=true;c.append(form);form.requestSubmit();
}
const hideBin=()=>{bin.hidden=true;bin.removeAttribute("data-over");};
bin.addEventListener("dragover",ev=>{if(!card||!canArchive(card))return;ev.preventDefault();ev.dataTransfer.dropEffect="move";bin.dataset.over="yes";});
bin.addEventListener("dragleave",()=>bin.removeAttribute("data-over"));
bin.addEventListener("drop",ev=>{if(!card||!canArchive(card))return;ev.preventDefault();archiveCard(card);card=null;hideBin();clear();});
board.addEventListener("dragstart",ev=>{card=ev.target.closest?.("article[data-lead-card][draggable=true]")||ev.target.closest?.("[data-drag-grip]")?.closest("article[data-lead-card]")||null;if(card){if(ev.target!==card)ev.dataTransfer.setDragImage?.(card,16,16);ev.dataTransfer.setData("text/plain","lead");ev.dataTransfer.effectAllowed="move";if(canArchive(card))bin.hidden=false;}});
board.addEventListener("dragend",()=>{card=null;clear();hideBin();});
board.addEventListener("dragover",ev=>{const lane=ev.target.closest("[data-drop-stage]")||ev.target.closest("[data-drop-stages]");if(!card||!lane)return;clear();if(!allowsStage(stageSource(card),dropTarget(card,lane))){ev.dataTransfer.dropEffect="none";return;}ev.preventDefault();lane.dataset.over="yes";ev.dataTransfer.dropEffect="move";});
board.addEventListener("drop",ev=>{const lane=ev.target.closest("[data-drop-stage]")||ev.target.closest("[data-drop-stages]");if(!card||!lane)return;const target=dropTarget(card,lane);if(!target)return;ev.preventDefault();moveCard(card,target);card=null;clear();});
})();
`;
