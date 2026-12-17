import {archiveLeadLink,leadArchiveBoard,leadMoveRef} from "./admin-lead-archive.mjs";
import {kanbanCard} from "./kanban-inline.mjs";
import {leadTableStyles,mobileLeadSummary} from "./lead-table.mjs";
// Every lead type on one page. Each lead stays in its own table; this is a view.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {contactLink} from "./admin-communications.mjs";
import {pipelineRows,movePipelineLead,groupConsumerLeads,businessLeads,isFacebookLead,isInstagramLead,typeTabs,pipelineStyles,leadDmDraft,leadFacebookProfile,leadFinder} from "./admin-lead-pipelines.mjs";
import {ensureInstagramTables,setInstagramStage,IG_STAGES,commentPairs} from "./instagram-leads.mjs";
import {taskAttr,taskName} from "./next-task.mjs";
import {leadPriorityMarkup,leadPriorityStyles} from "./admin-lead-priority.mjs";

// The combined board maps Instagram DMed to Contacted and Not now to Closed.
export const ALL_STAGES=Object.freeze([
 ["new","New"],["past","Past clients"],["engaged","Engaged"],["liked","Liked + followed"],["commented","Commented"],["contacted","Contacted"],
 ["followed_up","Followed up"],["replied","Replied"],["conversation","In conversation"],
 ["checkout","Checkout started"],["booked","Booked"],["won","Won"],["paid","Paid"],["client","Client"],["closed","Not moving forward"]]);
// Group only the All Leads presentation. Original stages remain authoritative.
export const ALL_BOARD_GROUPS=Object.freeze([
 ["to_contact","To Contact",["new","past","engaged","liked","commented"],["new"]],
 ["contacted_group","Contacted",["contacted","followed_up"],["contacted"]],
 ["engaged_group","Engaged",["replied","conversation"],["conversation","replied"]],
 ["booking_group","Bookings & Clients",["checkout","booked","won","paid","client"],[]],
 ["closed","Not moving forward",["closed"],[]]
]);
export const allBoardGroup=stage=>ALL_BOARD_GROUPS.find(([, ,stages])=>stages.includes(stage))?.[0]||"to_contact";
const allInstagramStage=key=>key==="not_now"?"closed":key==="dmed"?"contacted":key;
const storedInstagramStage=key=>key==="closed"?"not_now":key==="contacted"?"dmed":key;
const label=key=>ALL_STAGES.find(x=>x[0]===key)?.[1]||key;
// The stages each kind of lead can be moved to by hand.
const MOVES={
 b2b:["new","contacted","conversation","won","closed"],
 b2c:["new","past","contacted","checkout","closed"],
 instagram:IG_STAGES.map(([k])=>allInstagramStage(k)),
};
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const visibleLeadFacts=values=>values.filter(value=>value&&!/^(?:undecided|details submitted)$/i.test(String(value).trim())).join(" · ");
export const allUrl=(view="kanban")=>"/admin/leads"+(view==="list"?"?view=list":"");

async function loadAll(db,{consumers,pretty}){
 const b2b=await pipelineRows(db,"b2b",await businessLeads(db,1000));
 const b2c=groupConsumerLeads(await pipelineRows(db,"b2c",consumers)).filter(r=>!r.activity.some(isInstagramLead));
 await ensureInstagramTables(db);
 const {results:ig=[]}=await db.prepare("SELECT handle,display_name,niche,stage,warm,phone,email,dm_draft,followup_draft,reply_draft,their_reply,comment_1,comment_1_post,comment_2,comment_2_post,notes,created_at,updated_at,last_touch_at FROM practice_instagram_leads ORDER BY created_at DESC,handle LIMIT 1000").bind().all();
 return [
  ...b2b.map(r=>({kind:"b2b",type:"B2B",id:r.id,revision:r.revision,name:r.name,detail:r.company,company:r.company,email:r.email,phone:r.phone,facebook_url:r.facebook_url,instagram_url:r.instagram_url,stage:r.stage,added:r.created_at,priorityAddedAt:r.created_at,priorityStageAt:r.stageUpdated})),
  ...b2c.map(r=>({kind:"b2c",type:r.activity.some(isFacebookLead)?"Facebook":r.activity.some(x=>String(x.entry_cta||"").startsWith("admin-instagram"))?"Instagram":"B2C",
    id:r.id,socialId:r.activity.find(isFacebookLead)?.id,revision:r.revision,name:r.name,detail:visibleLeadFacts([pretty?.product(r)||r.plan,r.status]),email:r.email,phone:r.phone,facebook_url:leadFacebookProfile(r),instagram_url:r.instagram_url,dm_draft:leadDmDraft(r),history:r.activity?.slice(0,12).map(a=>visibleLeadFacts([pretty?.product(a)||a.plan,a.status,a.starts_at&&pretty?.time(a),pretty?.source(a)])),stage:r.stage,added:r.created_at,priorityAddedAt:r.created_at,priorityStageAt:r.activity.find(a=>a.id===r.id)?.stageUpdated||r.stageUpdated,priorityCheckoutAt:r.activity.filter(a=>a.status==="Checkout created").map(a=>a.created_at).filter(Boolean).sort().at(-1)||"",priorityIds:r.activity.map(a=>a.id)})),
  ...ig.map(r=>({kind:"instagram",type:"Instagram",id:r.handle,name:r.display_name||"@"+r.handle,handle:r.handle,warm:r.warm,comments:commentPairs(r,true),phone:r.phone,email:r.email,dm_draft:r.dm_draft,followup_draft:r.followup_draft,reply_draft:r.reply_draft,their_reply:r.their_reply,detail:r.niche,niche:r.niche,stage:allInstagramStage(r.stage),added:r.created_at,priorityAddedAt:r.created_at,priorityStageAt:r.updated_at,priorityTouchAt:r.last_touch_at})),
 ].sort((a,b)=>String(b.added).localeCompare(String(a.added)));
}

export async function allLeadsPage(req,{db,origin,consumers,pretty,communication,render}){
 const view=new URL(req.url).searchParams.get("view")==="list"?"list":"kanban";
 const fail=(msg,status)=>render('<h1>All leads</h1><p>'+e(msg)+'</p><a href="'+allUrl(view)+'">Back to all leads</a>',status);
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>8192)return fail("Form not available.",403);
  const f=new URLSearchParams(await req.text()),p=await verifyAdminForm(req,f.get("proof"),"lead-all-move"),stage=f.get("stage");
  if(!p||!Object.hasOwn(MOVES,p.kind))return fail("This form expired. Reopen the view and try again.",403);
  if(!MOVES[p.kind].includes(stage))return fail("That stage isn’t used for this kind of lead.",409);
  const ok=p.kind==="instagram"
   ?await setInstagramStage(db,p.id,storedInstagramStage(stage),{owner:view==="kanban",from:storedInstagramStage(p.from)})
   :await movePipelineLead(db,{segment:p.kind,id:p.id,stage,revision:p.revision,creditFrom:view==="kanban"?p.from:undefined});
  return ok?new Response(null,{status:303,headers:{Location:allUrl(view),"Cache-Control":"no-store"}}):fail("That stage can’t be changed or the lead was updated. Reopen the view.",409);
 }
 if(!["GET","HEAD"].includes(req.method))return fail("Method not allowed.",405);
 const rawRows=await loadAll(db,{consumers,pretty});
 const {rows,archive}=await leadArchiveBoard(req,db,rawRows,r=>({...r,source:r.type,stage:label(r.stage),back:allUrl(view)}));
 const move=async r=>{
  if(r.stage==="paid")return '<span class="pipe-tag">Paid</span>';
  const proof=await signAdminForm(req,{action:"lead-all-move",kind:r.kind,id:r.id,revision:r.revision??0,from:r.stage});
  const current=MOVES[r.kind].includes(r.stage)?"":'<option value="" selected disabled>'+e(label(r.stage))+'</option>';
  return '<form class="pipe-move" data-lead-move-ref="'+e(leadMoveRef(r.kind,r.id,r.stage,r.revision??0))+'" method="post" action="'+allUrl(view)+'"><input type="hidden" name="proof" value="'+e(proof)+'"><label><span class="pipe-sr">Stage for '+e(r.name)+'</span><select name="stage">'+current+MOVES[r.kind].map(k=>'<option value="'+k+'"'+(k===r.stage?" selected":"")+'>'+e(label(k))+'</option>').join("")+'</select></label><button>Move</button></form>';
 };
 const task=r=>taskAttr({...r,communication,facebook:r.type==="Facebook",boardGroup:allBoardGroup(r.stage),filterStage:r.stage,stage:r.kind==="instagram"?storedInstagramStage(r.stage):r.stage});
 let body;
 if(view==="list"){
  const columns=[["name","Lead"],["type","Source"],["company","Company"],["niche","Niche"],["stage","Stage"],["added","Added"],["email","Email"],["phone","Phone"],["instagram","Instagram handle"],["facebook","Facebook profile"]];
  const shown=new Set(columns.slice(0,6).map(([k])=>k));
  const colAttr=k=>' data-lead-col="'+k+'"'+(shown.has(k)?"":" hidden");
  const profile=(value,site)=>{
   try{const url=new URL(value);if(url.protocol!=="https:"||!(url.hostname===site||url.hostname==="www."+site))return null;return url;}
   catch{return null;}
  };
  const link=(url,label)=>'<a href="'+e(url.href)+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>';
  const formatAdded=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/Los_Angeles"});
  const field=(r,key)=>{
   if(key==="instagram"){
    const url=profile(r.handle?"https://www.instagram.com/"+encodeURIComponent(r.handle)+"/":r.instagram_url,"instagram.com");
    const handle=r.handle||url?.pathname.match(/^\/([A-Za-z0-9._]+)\/?$/)?.[1];
    return handle&&url?["@"+handle,link(url,"@"+handle)]:["",""];
   }
   if(key==="facebook"){
    const url=profile(r.facebook_url,"facebook.com");
    return url?[url.pathname+url.search,link(url,"Open profile")]:["",""];
   }
   if(key==="name")return [r.name,taskName(r.name)];
   if(key==="stage")return [label(r.stage),'<span class="pipe-tag">'+e(label(r.stage))+'</span>'];
   if(key==="added"){
    const added=r.added||"",d=new Date(/^\d{4}-\d\d-\d\d \d/.test(added)?added.replace(" ","T")+"Z":added);
    return [Number.isFinite(d.getTime())?d.toISOString():"",Number.isFinite(d.getTime())?formatAdded.format(d):""];
   }
   const value=r[key]||"";
   return [value,value&&communication&&r.kind!=="instagram"&&(key==="email"||key==="phone")?contactLink(r.kind,r.id,value,key,value):e(value)];
  };
  const lines=await Promise.all(rows.map(async r=>{
   const actions=r.stage!=="paid"?await move(r)+(r.archiveMarkup||""):"";
   return '<tr'+task(r)+'>'+columns.map(([k])=>{
   const [value,html]=field(r,k);
   return '<td'+colAttr(k)+' data-sort-value="'+e(value)+'">'+(k==="stage"&&r.stage!=="paid"?'<details class="lead-stage-control"><summary>'+html+'</summary>'+actions+'</details>':html||'<span aria-label="Not recorded">—</span>')+(k==="name"?mobileLeadSummary(label(r.stage),actions):"")+'</td>';
   }).join("")+'</tr>';
  }));
  const count=columns.length;
  const picker='<details class="lead-columns" data-lead-columns><summary>Columns</summary><div class="lead-columns-options"><strong>Show columns</strong>'+columns.map(([k,title])=>'<label><input type="checkbox" '+(k==="name"?"disabled":"data-lead-col-choice="+k)+(shown.has(k)?" checked":"")+'> '+e(title)+(k==="name"?" (always shown)":"")+'</label>').join("")+'</div></details>';
  body='<style>'+leadTableStyles+'</style>'+picker+'<div class="table-scroll lead-table-wrap" tabindex="0" aria-label="All leads list"><table data-all-lead-table><thead><tr>'+columns.map(([k,title])=>'<th scope="col"'+colAttr(k)+'><button type="button" data-lead-sort="'+k+'">'+e(title)+' <span aria-hidden="true">↕</span></button></th>').join("")+'</tr></thead><tbody>'+(lines.join("")||'<tr><td colspan="'+count+'">No leads yet.</td></tr>')+'</tbody></table></div>';
 }else{
  const lanes=await Promise.all(ALL_BOARD_GROUPS.map(async([key,title,stages,dropStages])=>{
   const column=rows.filter(r=>stages.includes(r.stage));
   const cards=await Promise.all(column.map(async r=>{
    const name=r.kind==="b2b"&&r.company&&/^general business contact$/i.test(r.name||"")?r.company:r.name;
    const detail=[r.type,name===r.company?"General business contact":r.detail].filter(Boolean).join(" · ");
    const facts=[r.email,r.phone].filter(Boolean);
    const extra=facts.length?'<details><summary>Contact details</summary><p class="pipe-contact">'+facts.map(e).join("<br>")+'</p></details>':"";
    const history=r.history?.length?'<details data-kanban-booking><summary>Booking details</summary><ul class="kanban-timeline">'+r.history.map(x=>'<li>'+e(x)+'</li>').join("")+'</ul></details>':"";
    const stage=r.stage==="paid"?await move(r):'<details><summary>Move to…</summary>'+await move(r)+'</details>';
    return '<article class="pipe-card" data-lead-card data-kanban-inline'+task({...r,name})+(r.stage==="paid"?"":' draggable="true"')+'>'+kanbanCard({key:r.kind+"-"+r.id,name,detail:[detail,["engaged","liked","commented"].includes(r.stage)?"Warm activity: "+label(r.stage):label(r.stage)].filter(Boolean).join(" · "),content:history+extra+stage+(r.archiveMarkup||"")})+'</article>';
   }));
   return '<section class="pipe-lane" data-board-group="'+e(key)+'" aria-label="'+e(title)+'"'+(key==="closed"?" hidden":"")+(dropStages.length?' data-drop-stages="'+e(dropStages.join(","))+'"':"")+'><h2>'+e(title)+' <span class="pipe-count">'+column.length+'</span></h2>'+(cards.join("")||'<p class="pipe-empty">No leads</p>')+'</section>';
  }));
  body='<p class="pipe-help">Drag to a supported lane, or use Move in the card drawer for exact stages. Bookings &amp; Clients keeps checkout and payment status intact.</p><div class="pipe-board all-board" data-consolidated-board data-crm-lead-board tabindex="0" aria-label="All leads Kanban board">'+lanes.join("")+'</div>';
 }
 const views='<nav aria-label="Lead view" class="pipe-tabs">'+["list","kanban"].map(v=>'<a '+(v===view?'aria-current="page" ':"")+'href="'+allUrl(v)+'">'+(v==="list"?"List":"Kanban")+'</a>').join("")+'</nav>';
 return render('<style>'+pipelineStyles+(view==="kanban"?leadPriorityStyles:"")+'.all-board{grid-template-columns:repeat(4,minmax(202px,1fr))}.all-board[data-closed-view]{grid-template-columns:minmax(202px,1fr)}.all-board [data-board-group][hidden]{display:none!important}</style><header class="pipe-head"><div><h1>All leads</h1><p>'+rows.length+' leads · every type</p></div>'+(view==="kanban"?leadPriorityMarkup:"")+'</header><div class="pipe-toolbar">'+typeTabs("all",view)+views+archiveLeadLink(archive,req)+'</div>'+leadFinder(view==="kanban"?ALL_BOARD_GROUPS.map(([id,title])=>[id,title]):ALL_STAGES)+body,200);
}
