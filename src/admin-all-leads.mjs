import {defineRead} from "./db-reads.mjs";
import {readPromoFits,promoFitLevel} from "./promo-fit.mjs";
import {clickTrail} from "./lead-clicks.mjs";
import {archiveLeadLink,leadArchiveBoard,leadMoveRef} from "./admin-lead-archive.mjs";
import {kanbanCard} from "./kanban-inline.mjs";
import {leadTableStyles,mobileLeadSummary} from "./lead-table.mjs";
// Every lead type on one page. Each lead stays in its own table; this is a view.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {contactLink} from "./admin-communications.mjs";
import {pipelineRows,movePipelineLead,groupConsumerLeads,businessLeads,isFacebookLead,isInstagramLead,typeTabs,pipelineStyles,leadDmDraft,leadFacebookProfile,leadFinder} from "./admin-lead-pipelines.mjs";
import {ensureInstagramTables,setInstagramStage,IG_STAGES,commentPairs} from "./instagram-leads.mjs";
import {taskAttr,taskName} from "./next-task.mjs";
import {leadPriorityMobileMarkup} from "./admin-lead-priority.mjs";

// The combined board maps Instagram DMed to Contacted and Not now to Closed.
export const ALL_STAGES=Object.freeze([
 ["new","New"],["past","Past clients"],["engaged","Engaged"],["liked","Liked + followed"],["commented","Commented"],["contacted","Contacted"],
 ["followed_up","Followed up"],["replied","Replied"],["conversation","In conversation"],
 ["checkout","Checkout started"],["booked","Booked"],["won","Won"],["paid","Paid"],["client","Client"],["closed","Not moving forward"]]);
// Group only the All Leads presentation. Original stages remain authoritative.
export const ALL_BOARD_GROUPS=Object.freeze([
 ["to_contact","To Contact",["new","past","engaged","liked","commented"],["new"]],
 ["contacted_group","Contacted",["contacted","followed_up"],["contacted"]],
 ["engaged_group","Engaged",["replied","conversation","checkout","booked","won","client"],["conversation","replied"]],
 ["free_group","Free 30-Minute Massage",[],[]],
 ["paid_group","Paid Bookings & Clients",["paid"],[]],
 ["packages_group","Packages",[],[]],
 ["closed","Not moving forward",["closed"],[]]
]);
export const allBoardGroup=lead=>{
 const stage=typeof lead==="string"?lead:lead.stage;
 if(typeof lead==="object"&&lead.manualBoardGroup)return lead.manualBoardGroup;
 if(stage==="closed")return "closed";
 if(typeof lead==="object"&&lead.bookingGroup)return lead.bookingGroup;
 return ALL_BOARD_GROUPS.find(([, ,stages])=>stages.includes(stage))?.[0]||"to_contact";
};
// Derive booking lanes from records, without writing or changing lead stages.
export async function readClientBookingGroups(db){
 const tables=new Set((await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('practice_manual_visits','practice_bookings','practice_payments','purchases','practice_appointment_checkouts','practice_manual_visit_type_origin','practice_credit_topups')").all()).results.map(r=>r.name));
 const parts=[];
 if(tables.has("practice_manual_visits")){
  const paid=tables.has("practice_appointment_checkouts")?"EXISTS(SELECT 1 FROM practice_appointment_checkouts a WHERE a.visit_id=v.id AND a.status='paid' AND a.amount_cents>COALESCE(a.refunded_cents,0))":"0";
  const originalFree=tables.has("practice_manual_visit_type_origin")?"EXISTS(SELECT 1 FROM practice_manual_visit_type_origin o WHERE o.visit_id=v.id AND o.original_minutes=30)":"0";
  parts.push(`SELECT v.client_id,CASE WHEN v.package_id IS NOT NULL THEN 3 WHEN ${paid} THEN 2 WHEN v.duration_minutes=30 OR ${originalFree} THEN 1 ELSE 2 END AS rank,CASE WHEN ${paid} THEN 1 ELSE 0 END AS paid,v.starts_at,v.phone_e164 AS phone,v.id AS manual_id FROM practice_manual_visits v WHERE v.state='confirmed' AND v.cancelled_at IS NULL`);
 }
 if(["practice_bookings","practice_payments","purchases"].every(t=>tables.has(t))){
  const paid="EXISTS(SELECT 1 FROM practice_payments q WHERE q.booking_id=b.id AND q.amount_cents>0)";
  parts.push(`SELECT b.client_id,CASE WHEN p.sessions>1 AND ${paid} THEN 3 ELSE 2 END AS rank,CASE WHEN ${paid} THEN 1 ELSE 0 END AS paid,b.starts_at,'' AS phone,NULL AS manual_id FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id WHERE (p.sessions>1 AND ${paid}) OR (b.calendar_status='confirmed' AND b.cancelled_at IS NULL)`);
 }
 if(tables.has("purchases"))parts.push(`SELECT p.client_id,3 AS rank,0 AS paid,p.created_at AS starts_at,'' AS phone,NULL AS manual_id FROM purchases p WHERE p.plan='legacy-90' AND p.stripe_session_id='legacy-import:'||p.id`);
 if(tables.has("practice_credit_topups"))parts.push("SELECT t.client_id,3 AS rank,1 AS paid,t.paid_at AS starts_at,'' AS phone,NULL AS manual_id FROM practice_credit_topups t WHERE t.state='active'");
 if(!parts.length)return [];
 const {results=[]}=await db.prepare(`WITH outcomes AS (${parts.join(" UNION ALL ")}) SELECT c.id,c.name,c.email,MAX(o.rank) AS rank,MAX(o.paid) AS paid,SUM(CASE WHEN o.rank=2 AND o.paid=0 THEN 1 ELSE 0 END) AS unpaid_count,GROUP_CONCAT(CASE WHEN o.rank=2 AND o.paid=0 THEN o.manual_id END) AS unpaid_manual_ids,MAX(o.starts_at) AS starts_at,MAX(COALESCE(o.phone,'')) AS phone,(SELECT COUNT(*) FROM clients other WHERE LOWER(TRIM(other.name))=LOWER(TRIM(c.name))) AS nameCount FROM outcomes o JOIN clients c ON c.id=o.client_id WHERE o.rank>0 GROUP BY c.id,c.name,c.email`).all();
 // Public free promos retain their original deterministic appointment ID after a type edit.
 // Only unpaid manual visits qualify; a successful payment or package outranks free.
 return Promise.all(results.map(async row=>{
  if(Number(row.rank)!==2||Number(row.paid)!==0||Number(row.unpaid_count)!==1||!row.unpaid_manual_ids)return row;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('promo-visit-v1:'+String(row.email||'').trim().toLowerCase()));
  const promoId=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('').slice(0,32);
  return row.unpaid_manual_ids===promoId?{...row,rank:1}:row;
 }));
}
const exactEmail=v=>String(v||"").trim().toLowerCase();
const exactName=v=>{const s=String(v||"").normalize("NFKC").toLowerCase().trim().replace(/\s+/g," ");return /^[\p{L}\p{M}][\p{L}\p{M} .’'-]+ [\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(s)?s:"";};
const digits=v=>String(v||"").replace(/\D/g,"").replace(/^1(?=\d{10}$)/,"");
const contactCompatible=(r,c)=>!(r.email&&c.email&&exactEmail(r.email)!==exactEmail(c.email))&&!(digits(r.phone)&&digits(c.phone)&&digits(r.phone)!==digits(c.phone));
const bookingLane=rank=>({1:"free_group",2:"paid_group",3:"packages_group"})[Number(rank)]||"";
// An explicit board placement is independent of the true booking outcome.
// A later change in actual booking outcome naturally replaces the override.
const BOOKED_MOVES={new:"to_contact",contacted:"contacted_group",conversation:"engaged_group",closed:"closed",auto:"auto"};
const BOOKED_LABELS={new:"To Contact",contacted:"Contacted",conversation:"Engaged",closed:"Not moving forward",auto:"Automatic booking lane"};
const BOOKED_POSITIONS="practice_booked_card_positions";
const BOOKED_SCHEMA="CREATE TABLE IF NOT EXISTS "+BOOKED_POSITIONS+"(client_id TEXT PRIMARY KEY,booking_group TEXT NOT NULL,board_group TEXT NOT NULL,revision INTEGER NOT NULL)";
export async function readBookedPositions(db){
 try{return new Map((await db.prepare("SELECT client_id,booking_group,board_group,revision FROM "+BOOKED_POSITIONS).all()).results.map(r=>[r.client_id,r]));}
 catch(err){if(/no such table/i.test(String(err)))return new Map();throw err;}
}
export function applyBookedPosition(row,positions){
 if(!row.bookingGroup||!row.clientId)return row;
 const prior=positions.get(row.clientId);
 return {...row,bookedRevision:Number(prior?.revision||0),manualBoardGroup:prior?.booking_group===row.bookingGroup&&Object.values(BOOKED_MOVES).includes(prior.board_group)&&prior.board_group!=="auto"?prior.board_group:""};
}
export async function moveBookedCard(db,proof,stage){
 if(!Object.hasOwn(BOOKED_MOVES,stage)||!proof?.id||!Number.isSafeInteger(proof.revision)||proof.revision<0)return false;
 const client=(await readClientBookingGroups(db)).find(c=>c.id===proof.id);
 if(!client||bookingLane(client.rank)!==proof.bookingGroup)return false;
 const positions=await readBookedPositions(db),prior=positions.get(proof.id);
 if(Number(prior?.revision||0)!==proof.revision)return false;
 await db.prepare(BOOKED_SCHEMA).run();
 const result=await db.prepare("INSERT INTO "+BOOKED_POSITIONS+" (client_id,booking_group,board_group,revision) VALUES (?,?,?,?) ON CONFLICT(client_id) DO UPDATE SET booking_group=excluded.booking_group,board_group=excluded.board_group,revision=excluded.revision WHERE "+BOOKED_POSITIONS+".revision=?").bind(proof.id,proof.bookingGroup,BOOKED_MOVES[stage],proof.revision+1,proof.revision).run();
 return Number(result.meta?.changes||0)===1;
}

export function applyClientBookingGroups(rows,clients){
 const result=rows.map(r=>({...r}));
 for(const c of clients){
  const group=bookingLane(c.rank),email=exactEmail(c.email);
  if(!group||!email)continue;
  const matches=result.filter(r=>r.kind!=="client"&&exactEmail(r.email)===email);
  const consumer=matches.filter(r=>r.kind==="b2c");
  let matched=consumer.length===1?consumer[0]:matches.length===1?matches[0]:null;
  const name=exactName(c.name);
  // A conservative display-only match for social leads with no saved contact
  // details. Require one exact full name on both sides, no conflicting email
  // or phone, and an existing contacted lead. Do not mutate identities or stages.
  const nameRows=name?result.filter(r=>r.kind!=="client"&&exactName(r.name)===name):[];
  const uniqueClient=name&&Number(c.nameCount||1)===1&&clients.filter(k=>exactName(k.name)===name).length===1;
  const isContacted=r=>["b2c","instagram"].includes(r.kind)&&["contacted","followed_up"].includes(r.stage);
  if(uniqueClient&&matched&&nameRows.length===2&&nameRows.includes(matched)){
   const other=nameRows.find(r=>r!==matched);
   if(isContacted(other)&&contactCompatible(other,c)&&contactCompatible(other,matched)){other.visualDuplicateOf=matched.kind+":"+matched.id;matched.matchedByName=true;}
  }
  if(!matched&&uniqueClient&&nameRows.length>=1&&nameRows.length<=3&&nameRows.every(r=>isContacted(r)&&contactCompatible(r,c))&&new Set(nameRows.map(r=>r.type||r.kind)).size===nameRows.length&&nameRows.every(r=>nameRows.every(other=>contactCompatible(r,other)))){
   // One exact client, at most one lead per channel. Preserve the original lead records.
   matched=nameRows.find(r=>r.kind==="b2c")||nameRows[0];matched.matchedByName=true;
   for(const other of nameRows)if(other!==matched)other.visualDuplicateOf=matched.kind+":"+matched.id;
  }
  if(matched){matched.bookingGroup=group;matched.clientId=c.id;matched.paymentRecorded=c.paid;for(const r of nameRows)if(r!==matched&&isContacted(r)&&!r.visualDuplicateOf)r.bookingMatchReview=true;continue;}
  if(nameRows.some(isContacted))for(const r of nameRows.filter(isContacted))r.bookingMatchReview=true;
  if(matches.some(r=>r.stage==="closed"))continue;
  // Promo/staff bookings need not originate from a checkout lead.
  result.push({kind:"client",type:"Client",id:c.id,clientId:c.id,name:c.name,email:c.email,phone:c.phone,detail:"Confirmed client",stage:"booked",bookingGroup:group,paymentRecorded:c.paid,added:c.starts_at});
 }
 return result;
}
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

const instagramRead=defineRead("instagram-leads",["practice_instagram_leads"]);
const bookingsRead=defineRead("client-booking-groups",["clients","practice_manual_visits","practice_bookings","practice_payments","purchases","practice_appointment_checkouts","practice_manual_visit_type_origin","practice_credit_topups"]);
const fitsRead=defineRead("promo-fits",["practice_promo_fit","practice_manual_visits"]);
async function loadAll(db,{consumers,pretty}){
 const b2b=await pipelineRows(db,"b2b",await businessLeads(db,1000));
 const b2c=groupConsumerLeads(await pipelineRows(db,"b2c",consumers)).filter(r=>!r.activity.some(isInstagramLead));
 await ensureInstagramTables(db);
 const ig=await instagramRead(db,async()=>(await db.prepare("SELECT handle,display_name,niche,stage,warm,phone,email,dm_draft,followup_draft,reply_draft,their_reply,comment_1,comment_1_post,comment_2,comment_2_post,notes,created_at,updated_at,last_touch_at FROM practice_instagram_leads ORDER BY created_at DESC,handle LIMIT 1000").bind().all()).results||[]);
 return [
  ...b2b.map(r=>({kind:"b2b",type:"B2B",id:r.id,revision:r.revision,name:r.name,detail:r.company,company:r.company,email:r.email,phone:r.phone,facebook_url:r.facebook_url,instagram_url:r.instagram_url,stage:r.stage,added:r.created_at,priorityAddedAt:r.created_at,priorityStageAt:r.stageUpdated})),
  ...b2c.map(r=>({kind:"b2c",type:r.activity.some(isFacebookLead)?"Facebook":r.activity.some(x=>String(x.entry_cta||"").startsWith("admin-instagram"))?"Instagram":"B2C",
    id:r.id,socialId:r.activity.find(isFacebookLead)?.id,revision:r.revision,name:r.name,detail:visibleLeadFacts([pretty?.product(r)||r.plan,r.status]),email:r.email,phone:r.phone,facebook_url:leadFacebookProfile(r),instagram_url:r.instagram_url,dm_draft:leadDmDraft(r),history:r.activity?.slice(0,12).map(a=>visibleLeadFacts([pretty?.product(a)||a.plan,a.status,a.starts_at&&pretty?.time(a),pretty?.source(a),clickTrail(a)])),stage:r.stage,added:r.created_at,priorityAddedAt:r.created_at,priorityStageAt:r.activity.find(a=>a.id===r.id)?.stageUpdated||r.stageUpdated,priorityCheckoutAt:r.activity.filter(a=>a.status==="Checkout created").map(a=>a.created_at).filter(Boolean).sort().at(-1)||"",priorityIds:r.activity.map(a=>a.id)})),
  ...ig.map(r=>({kind:"instagram",type:"Instagram",id:r.handle,name:r.display_name||"@"+r.handle,handle:r.handle,warm:r.warm,comments:commentPairs(r,true),phone:r.phone,email:r.email,dm_draft:r.dm_draft,followup_draft:r.followup_draft,reply_draft:r.reply_draft,their_reply:r.their_reply,detail:r.niche,niche:r.niche,stage:allInstagramStage(r.stage),added:r.created_at,priorityAddedAt:r.created_at,priorityStageAt:r.updated_at,priorityTouchAt:r.last_touch_at})),
 ].sort((a,b)=>String(b.added).localeCompare(String(a.added)));
}

export async function allLeadsPage(req,{db,origin,consumers,pretty,communication,render}){
 const view=new URL(req.url).searchParams.get("view")==="list"?"list":"kanban";
 const fail=(msg,status)=>render('<h1>All leads</h1><p>'+e(msg)+'</p><a href="'+allUrl(view)+'">Back to all leads</a>',status);
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>8192)return fail("Form not available.",403);
  const f=new URLSearchParams(await req.text()),p=await verifyAdminForm(req,f.get("proof"),"lead-all-move"),stage=f.get("stage");
  if(p?.kind==="client"){
   const ok=await moveBookedCard(db,p,stage);
   return ok?new Response(null,{status:303,headers:{Location:allUrl(view),"Cache-Control":"no-store"}}):fail("That booked card changed. Reopen the view and try again.",409);
  }
  if(!p||!Object.hasOwn(MOVES,p.kind))return fail("This form expired. Reopen the view and try again.",403);
  if(!MOVES[p.kind].includes(stage))return fail("That stage isn’t used for this kind of lead.",409);
  const ok=p.kind==="instagram"
   ?await setInstagramStage(db,p.id,storedInstagramStage(stage),{owner:view==="kanban",from:storedInstagramStage(p.from)})
   :await movePipelineLead(db,{segment:p.kind,id:p.id,stage,revision:p.revision,creditFrom:view==="kanban"?p.from:undefined});
  return ok?new Response(null,{status:303,headers:{Location:allUrl(view),"Cache-Control":"no-store"}}):fail("That stage can’t be changed or the lead was updated. Reopen the view.",409);
 }
 if(!["GET","HEAD"].includes(req.method))return fail("Method not allowed.",405);
 const rawRows=await loadAll(db,{consumers,pretty});
 let rows=rawRows,bookingUnavailable=false,visualDuplicates=0;
 try{
  const enriched=applyClientBookingGroups(rawRows,await bookingsRead(db,()=>readClientBookingGroups(db))),positions=await readBookedPositions(db);
  // Match before archiving so a hidden representative cannot be recreated as
  // a synthetic client card or reappear as a second social lead.
  const activeKeys=new Set(enriched.map(r=>r.kind+":"+r.id));
  rows=enriched.filter(r=>{if(r.visualDuplicateOf&&activeKeys.has(r.visualDuplicateOf)){visualDuplicates++;return false;}return true;}).map(r=>applyBookedPosition(r,positions));
 }catch{bookingUnavailable=true;}
 const fits=new Map(await fitsRead(db,async()=>[...await readPromoFits(db)]));
 rows=rows.map(r=>fits.has(r.clientId)?{...r,detail:[r.detail,"Promo: "+promoFitLevel(fits.get(r.clientId))].filter(Boolean).join(" · ")}:r);
 const archived=await leadArchiveBoard(req,db,rows,r=>r.bookingGroup&&r.clientId?{...r,kind:"client",id:r.clientId,source:"Client",stage:ALL_BOARD_GROUPS.find(([key])=>key===allBoardGroup(r))?.[1]||label(r.stage),back:allUrl(view)}:{...r,source:r.type,stage:label(r.stage),back:allUrl(view)});
 const {archive}=archived;rows=archived.rows;
 const move=async r=>{
  if(r.bookingGroup&&r.clientId){
   const current=Object.keys(BOOKED_MOVES).find(k=>BOOKED_MOVES[k]===r.manualBoardGroup)||"auto";
   const proof=await signAdminForm(req,{action:"lead-all-move",kind:"client",id:r.clientId,bookingGroup:r.bookingGroup,from:current,revision:r.bookedRevision??0});
   return '<form class="pipe-move" data-lead-move-ref="'+e(leadMoveRef("client",r.clientId,current,r.bookedRevision??0))+'" method="post" action="'+allUrl(view)+'"><input type="hidden" name="proof" value="'+e(proof)+'"><label><span class="pipe-sr">Board placement for '+e(r.name)+'</span><select name="stage">'+Object.keys(BOOKED_MOVES).map(k=>'<option value="'+k+'"'+(k===current?" selected":"")+'>'+e(BOOKED_LABELS[k])+'</option>').join("")+'</select></label><button type="submit">Move</button><small>Board only · appointment and payment unchanged.</small></form>';
  }
  if(r.stage==="paid")return '<span class="pipe-tag">Paid</span>';
  const proof=await signAdminForm(req,{action:"lead-all-move",kind:r.kind,id:r.id,revision:r.revision??0,from:r.stage});
  const current=MOVES[r.kind].includes(r.stage)?"":'<option value="" selected disabled>'+e(label(r.stage))+'</option>';
  return '<form class="pipe-move" data-lead-move-ref="'+e(leadMoveRef(r.kind,r.id,r.stage,r.revision??0))+'" method="post" action="'+allUrl(view)+'"><input type="hidden" name="proof" value="'+e(proof)+'"><label><span class="pipe-sr">Stage for '+e(r.name)+'</span><select name="stage">'+current+MOVES[r.kind].map(k=>'<option value="'+k+'"'+(k===r.stage?" selected":"")+'>'+e(label(k))+'</option>').join("")+'</select></label><button>Move</button></form>';
 };
 const task=r=>taskAttr({...r,communication,facebook:r.type==="Facebook",boardGroup:allBoardGroup(r),filterStage:r.bookingGroup&&r.stage!=="closed"?"booked":r.stage,stage:r.bookingGroup&&r.stage!=="closed"?"booked":r.kind==="instagram"?storedInstagramStage(r.stage):r.stage});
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
   if(key==="stage"){const title=r.bookingGroup?ALL_BOARD_GROUPS.find(([key])=>key===allBoardGroup(r))?.[1]||label(r.stage):label(r.stage);return [title,'<span class="pipe-tag">'+e(title)+'</span>'];}
   if(key==="added"){
    const added=r.added||"",d=new Date(/^\d{4}-\d\d-\d\d \d/.test(added)?added.replace(" ","T")+"Z":added);
    return [Number.isFinite(d.getTime())?d.toISOString():"",Number.isFinite(d.getTime())?formatAdded.format(d):""];
   }
   const value=r[key]||"";
   return [value,value&&communication&&r.kind!=="instagram"&&(key==="email"||key==="phone")?contactLink(r.kind,r.id,value,key,value):e(value)];
  };
  const lines=await Promise.all(rows.map(async r=>{
   const actions=r.bookingGroup||r.stage!=="paid"?await move(r)+(r.archiveMarkup||""):"";
   return '<tr'+task(r)+'>'+columns.map(([k])=>{
   const [value,html]=field(r,k);
   return '<td'+colAttr(k)+' data-sort-value="'+e(value)+'">'+(k==="stage"&&(r.bookingGroup||r.stage!=="paid")?'<details class="lead-stage-control"><summary>'+html+'</summary>'+actions+'</details>':html||'<span aria-label="Not recorded">—</span>')+(k==="name"?mobileLeadSummary(label(r.stage),actions):"")+'</td>';
   }).join("")+'</tr>';
  }));
  const count=columns.length;
  const picker='<details class="lead-columns" data-lead-columns><summary>Columns</summary><div class="lead-columns-options"><strong>Show columns</strong>'+columns.map(([k,title])=>'<label><input type="checkbox" '+(k==="name"?"disabled":"data-lead-col-choice="+k)+(shown.has(k)?" checked":"")+'> '+e(title)+(k==="name"?" (always shown)":"")+'</label>').join("")+'</div></details>';
  body='<style>'+leadTableStyles+'</style>'+picker+'<div class="table-scroll lead-table-wrap" tabindex="0" aria-label="All leads list"><table data-all-lead-table><thead><tr>'+columns.map(([k,title])=>'<th scope="col"'+colAttr(k)+'><button type="button" data-lead-sort="'+k+'">'+e(title)+' <span aria-hidden="true">↕</span></button></th>').join("")+'</tr></thead><tbody>'+(lines.join("")||'<tr><td colspan="'+count+'">No leads yet.</td></tr>')+'</tbody></table></div>';
 }else{
  const lanes=await Promise.all(ALL_BOARD_GROUPS.map(async([key,title,stages,dropStages])=>{
   const column=rows.filter(r=>allBoardGroup(r)===key);
   const cards=await Promise.all(column.map(async r=>{
    const name=r.kind==="b2b"&&r.company&&/^general business contact$/i.test(r.name||"")?r.company:r.name;
    const detail=[r.type,name===r.company?"General business contact":r.detail].filter(Boolean).join(" · ");
    const facts=[r.email,r.phone].filter(Boolean);
    const extra=facts.length?'<details><summary>Contact details</summary><p class="pipe-contact">'+facts.map(e).join("<br>")+'</p></details>':"";
    const history=r.history?.length?'<details data-kanban-booking><summary>Booking details</summary><ul class="kanban-timeline">'+r.history.map(x=>'<li>'+e(x)+'</li>').join("")+'</ul></details>':"";
    const stage=r.bookingGroup&&r.clientId?'<a href="/admin/clients/'+e(r.clientId)+'" data-client-name="'+e(r.name)+'">Open client profile</a>'+await move(r):r.stage==="paid"?await move(r):'<details><summary>Move to…</summary>'+await move(r)+'</details>';
    return '<article class="pipe-card" data-lead-card data-kanban-inline'+task({...r,name})+(r.stage==="paid"&&!r.bookingGroup?"":' draggable="true"')+'>'+kanbanCard({key:r.kind+"-"+r.id,name,detail:[detail,r.bookingGroup?ALL_BOARD_GROUPS.find(([key])=>key===r.bookingGroup)?.[1]+(r.bookingGroup==="paid_group"&&Number(r.paymentRecorded)===0?" · Confirmed, no payment recorded":"")+(r.matchedByName?" · Name matched":"")+(r.manualBoardGroup?" · Board placement set manually":""):r.bookingMatchReview?"Possible booking match · verify contact":["engaged","liked","commented"].includes(r.stage)?"Warm activity: "+label(r.stage):label(r.stage)].filter(Boolean).join(" · "),content:history+extra+stage+(r.archiveMarkup||"")})+'</article>';
   }));
   return '<section class="pipe-lane" data-board-group="'+e(key)+'" aria-label="'+e(title)+'"'+(key==="closed"?" hidden":"")+(dropStages.length?' data-drop-stages="'+e(dropStages.join(","))+'"':"")+'><h2>'+e(title)+' <span class="pipe-count">'+column.length+'</span></h2>'+(cards.join("")||'<p class="pipe-empty">No leads</p>')+'</section>';
  }));
  body=(bookingUnavailable?'<p role="status">Booking classifications temporarily unavailable. Existing lead stages are unchanged.</p>':"")+'<p class="pipe-help">Drag to a supported lane, or use Move in the card drawer for exact stages. Booking lanes follow actual bookings and payments unless you choose a manual board placement.</p>'+leadPriorityMobileMarkup+'<div class="pipe-board all-board" data-crm-lead-board data-consolidated-board tabindex="0" aria-label="All leads Kanban board">'+lanes.join("")+'</div>';
 }
 const activeCount=rows.filter(r=>allBoardGroup(r)!=="closed").length,closedCount=rows.length-activeCount;
 const views='<nav aria-label="Lead view" class="pipe-tabs">'+["list","kanban"].map(v=>'<a '+(v===view?'aria-current="page" ':"")+'href="'+allUrl(v)+'">'+(v==="list"?"List":"Kanban")+'</a>').join("")+'</nav>';
 return render('<style>'+pipelineStyles+'.all-board{grid-template-columns:repeat(6,minmax(202px,1fr))}.all-board[data-closed-view]{grid-template-columns:minmax(202px,1fr)}.all-board [data-board-group][hidden]{display:none!important}</style><header class="pipe-head"><div><h1>All leads</h1><p>'+(view==="kanban"?activeCount+' active cards · '+closedCount+' not moving forward'+(visualDuplicates?' · '+visualDuplicates+' matching lead combined in view':''):rows.length+' leads · every type')+'</p></div>'+'</header><div class="pipe-toolbar">'+typeTabs("all",view)+views+archiveLeadLink(archive,req)+'</div>'+leadFinder(view==="kanban"?ALL_BOARD_GROUPS.map(([id,title])=>[id,title]):ALL_STAGES)+body,200);
}
