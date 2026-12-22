import {defineRead} from "./db-reads.mjs";
import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";

export const leadMoveRef=(kind,id,stage,revision=0)=>[kind,id,stage,revision].map(x=>encodeURIComponent(String(x??""))).join(":");
export const leadArchivePath="/admin/leads/archived";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const keyPattern=/^[a-f0-9]{64}$/;
const originKinds=new Set(["b2b","b2c","instagram","client"]);
const sources=new Set(["B2B","B2C","Instagram","Facebook","Client"]);
const archivedTableMissing=err=>/no such table: (?:\w+\.)?practice_lead_archive\b/i.test(String(err));
const maxPageSize=40;
const listPath=n=>leadArchivePath+(n>1?"?page="+n:"");

function safeReturn(path){
 if(typeof path!=="string"||!/^\/admin\/leads(?:\/(?:facebook|instagram))?(?:\?(?:segment=b2[bc](?:&view=(?:list|kanban))?|view=(?:list|kanban)))?$/.test(path))return "/admin/leads";
 return path;
}
function returnNotice(path){
 const url=safeReturn(path);
 return url+(url.includes("?")?"&":"?")+"archived=1";
}

// Align with groupConsumerLeads. Moving between exact checkout rows never
// changes this key, and different persons sharing only one field stay distinct.
async function identity({kind,id,email,phone}){
 if(!originKinds.has(kind)||!id)return null;
 const addr=String(email||"").trim().toLowerCase(),digits=String(phone||"").replace(/[^0-9]/g,"");
 const dial=digits.length===10?"1"+digits:digits;
 const value=kind==="b2c"&&addr&&dial.length>=7?[kind,"group",addr,dial]:[kind,"record",String(id)];
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)));
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
}
function form(proof,label,mode,reference){
 const drop=mode==="archive"?' data-lead-archive-form':'';
 return '<form class="pipe-move lead-archive-form" method="post" action="'+leadArchivePath+'"'+drop+' data-archive-ref="'+e(reference)+'"><input type="hidden" name="proof" value="'+e(proof)+'"><input type="hidden" name="mode" value="'+mode+'"><button type="submit">'+label+'</button></form>';
}

const archiveRead=defineRead("lead-archive-keys",["practice_lead_archive"]);
export async function leadArchiveBoard(req,db,rows,info){
 const keyed=await Promise.all(rows.map(async row=>{const fields=info(row);return {row,fields,key:await identity(fields)};}));
 const allKeys=[...new Set(keyed.map(item=>item.key).filter(Boolean))],archived=new Set();
 try{
  if(allKeys.length>70){
   const saved=await archiveRead(db,async()=>((await db.prepare("SELECT archive_key FROM practice_lead_archive").bind().all()).results||[]).map(r=>r.archive_key));
   for(const key of saved)archived.add(key);
  }else for(let i=0;i<Math.max(1,allKeys.length);i+=70){
   const keys=allKeys.slice(i,i+70);
   const q="SELECT archive_key FROM practice_lead_archive "+(keys.length?"WHERE archive_key IN ("+keys.map(()=>"?").join(",")+")":"LIMIT 0");
   const {results=[]}=await db.prepare(q).bind(...keys).all();
   for(const row of results)archived.add(row.archive_key);
  }
 }catch(err){
  if(!archivedTableMissing(err))throw err;
  // Until the additive migration is present, do not break existing lead views.
  return {rows,archive:false};
 }
 const mapped=await Promise.all(keyed.map(async ({row,fields,key})=>{
  // Paid client rows stay visible, even if an earlier lead was archived.
  if(row.stage==="paid"&&fields.kind!=="client")return row;
  if(archived.has(key))return null;
  const token=key&&await signAdminForm(req,{action:"lead-archive",key,name:String(fields.name||"Unnamed lead").slice(0,120),source:fields.source,stage:String(fields.stage||"").slice(0,80),back:safeReturn(fields.back)});
  return {...row,archiveMarkup:token?form(token,"Archive","archive","archive-"+key):""};
 }));
 return {rows:mapped.filter(Boolean),archive:true};
}

export function archiveLeadLink(enabled,req){
 if(!enabled)return "";
 const notice=req&&new URL(req.url).searchParams.get("archived")==="1"?'<p role="status">Lead archived. You can restore it from Archived leads.</p>':"";
 return '<a class="lead-archive-link" href="'+leadArchivePath+'">Archived leads</a>'+notice;
}

export async function leadArchivePage(req,{db,origin,render}){
 const u=new URL(req.url);
 const back='<a href="/admin/leads">Back to leads</a>';
 const fail=(msg,status)=>render('<h1>Archived leads</h1><p>'+e(msg)+'</p>'+back,status);
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>8192)return fail("Form not available.",403);
  const raw=await req.text();
  if(raw.length>8192)return fail("Form is too long.",413);
  const fields=new URLSearchParams(raw),mode=fields.get("mode");
  if(mode!=="archive"&&mode!=="restore")return fail("Choose Archive or Restore.",400);
  const proof=await verifyAdminForm(req,fields.get("proof"),"lead-"+mode);
  if(!proof||!keyPattern.test(proof.key||""))return fail("This form expired. Reopen the lead and try again.",403);
  if(mode==="archive"){
   if(!sources.has(proof.source)||typeof proof.name!=="string"||typeof proof.stage!=="string")return fail("Lead could not be archived.",400);
   await db.prepare("INSERT INTO practice_lead_archive (archive_key,lead_name,lead_source,stage_label,archived_at) VALUES(?,?,?,?,?) ON CONFLICT(archive_key) DO NOTHING").bind(proof.key,proof.name,proof.source,proof.stage,Date.now()).run();
  }else{
   if(!Number.isSafeInteger(proof.archivedAt))return fail("Lead could not be restored.",400);
   await db.prepare("DELETE FROM practice_lead_archive WHERE archive_key=? AND archived_at=?").bind(proof.key,proof.archivedAt).run();
  }
  return new Response(null,{status:303,headers:{Location:mode==="archive"?returnNotice(proof.back):leadArchivePath,"Cache-Control":"no-store"}});
 }
 if(req.method!=="GET"&&req.method!=="HEAD")return fail("Method not allowed.",405);
 const page=Math.max(1,Math.min(100000,Number.parseInt(u.searchParams.get("page"),10)||1));
 const {results=[]}=await db.prepare("SELECT archive_key,lead_name,lead_source,stage_label,archived_at FROM practice_lead_archive ORDER BY archived_at DESC,archive_key LIMIT ? OFFSET ?").bind(maxPageSize+1,(page-1)*maxPageSize).all();
 const lines=await Promise.all(results.slice(0,maxPageSize).map(async r=>{
  const proof=await signAdminForm(req,{action:"lead-restore",key:r.archive_key,archivedAt:r.archived_at});
  return '<tr><th scope="row">'+e(r.lead_name)+'</th><td>'+e(r.lead_source)+'</td><td>'+e(r.stage_label||"—")+'</td><td>'+form(proof,"Restore","restore","restore-"+r.archive_key+"-"+r.archived_at)+'</td></tr>';
 }));
 const pages=(page>1?'<a href="'+listPath(page-1)+'">Previous</a> ':"")+(results.length>maxPageSize?'<a href="'+listPath(page+1)+'">Next</a>':"");
 return render(back+'<h1>Archived leads</h1><p>These cards are hidden from the lead board. Restoring a card does not change its stage, appointment, payment or history.</p>'+
  (lines.length?'<div class="table-scroll"><table><thead><tr><th>Lead</th><th>Source</th><th>Stage when archived</th><th>Action</th></tr></thead><tbody>'+lines.join("")+'</tbody></table></div>':'<p>'+(page===1?"No archived leads.":"No more archived leads.")+'</p>')+
  (pages?'<nav aria-label="Archived lead pages">'+pages+'</nav>':""),200);
}

// A board can stay open across the ten-minute proof lifetime or an Access
// session renewal. Read the current view without reloading the open drawer,
// then submit only a fresh proof for this exact lead and state.
export const leadArchiveScript=`
(()=>{
 const pending=new WeakSet();
 document.addEventListener("submit",async event=>{
  const form=event.target,move=form?.dataset?.leadMoveRef,ref=move||form?.dataset?.archiveRef;
  if(move?!/^(?:b2b|b2c|instagram|client):[A-Za-z0-9.%_-]{1,120}:[a-z_]+:[0-9]+$/.test(move):!/^(?:archive-[a-f0-9]{64}|restore-[a-f0-9]{64}-[0-9]+)$/.test(ref||""))return;
  event.preventDefault();
  if(pending.has(form))return;
  pending.add(form);
  const button=form.querySelector("button[type=submit]");
  const proof=form.querySelector('input[name="proof"]');
  let note=form.nextElementSibling;
  if(!note?.hasAttribute("data-archive-status")){
   note=document.createElement("p");
   note.setAttribute("data-archive-status","");
   note.setAttribute("role","status");
   form.after(note);
  }
  note.textContent="";
  if(button)button.disabled=true;
  let submitting=false;
  try{
   const res=await fetch(location.pathname+location.search,{cache:"no-store",credentials:"same-origin",redirect:"error"});
   if(!res.ok)throw Error("Lead view unavailable");
   const view=new DOMParser().parseFromString(await res.text(),"text/html");
   const selector='form['+(move?'data-lead-move-ref':'data-archive-ref')+'="'+ref+'"] input[name="proof"]';
   let fresh=view.querySelector(selector);
   if(!fresh)for(const template of view.querySelectorAll("template[data-kanban-content]")){
    fresh=template.content.querySelector(selector);if(fresh)break;
   }
   if(!fresh?.value||!proof){
    note.textContent="This lead may have changed. Reload this view before trying again.";
    return;
   }
   proof.value=fresh.value;
   if(typeof window!=="undefined"&&window.crmBoard){
    const problem=await window.crmBoard.submit(form);
    if(problem)note.textContent=problem;
    return;
   }
   HTMLFormElement.prototype.submit.call(form);
   submitting=true;
  }catch{
   note.textContent="Couldn’t refresh this form. Reload this view and try again.";
  }finally{
   if(!submitting){pending.delete(form);if(button)button.disabled=false;}
  }
 });
})();
`;
