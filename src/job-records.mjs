// Everything the scheduled jobs used to print to Google Sheets: content research,
// scripts, Facebook outreach and daily counts. Jobs write through /api/leads
// (segment=records); the owner reads it on /admin/content and
// /admin/leads/facebook/messages. Owner pages sit behind adminIdentity.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {pipelineStyles,pipelineScript,typeTabs,facebookUrl} from "./admin-lead-pipelines.mjs";
import {kanbanCard} from "./kanban-inline.mjs";
import {ensureRecordTables,pageRecords,publicRow,decodeCursor,writeRecord,splitJobFields} from "./job-record-store.mjs";
import {CURRICULUM_FIELDS,normalizeCurriculum,curriculumConfig} from "./content-curriculum.mjs";
import {contentBoardOn,boardGet,boardPost,boardReturn,boardNote,boardNoteCss,boardNav,boardSub} from "./content-board.mjs";
export {ensureRecordTables};

export const KINDS=Object.freeze(["script","hook","video","creator","performance","run","brief","config","outreach","engaged","volume","ig_source"]);
export const SCRIPT_STAGES=[["DRAFT","Draft"],["NEEDS REVISION","Needs revision"],["READY TO FILM","Ready to film"],["FILMED","Filmed"],["PUBLISHED","Published"],["ARCHIVED","Archived"]];
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const json=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});

async function load(db,kind){
 const {results=[]}=await db.prepare("SELECT key,data,created_at,updated_at FROM practice_job_records WHERE kind=? ORDER BY created_at DESC,key DESC LIMIT 2000").bind(kind).all();
 return results.map(r=>({...JSON.parse(r.data),key:r.key,created_at:r.created_at,updated_at:r.updated_at}));
}
// Returns {key,fields} or null. Field names are lowercase_with_underscores.
function parseItem(x){
 if(!x||typeof x!=="object"||Array.isArray(x))return null;
 // record_revision is ours; a job that sends back what it read must not store it.
 const {key,created_at,updated_at,record_revision,if_revision,...fields}=x;
 if(if_revision!==undefined&&!/^(?:new|[a-f0-9]{24})$/.test(if_revision))return null;
 if(typeof key!=="string"||!key.trim()||key.length>200)return null;
 const entries=Object.entries(fields);
 if(entries.length>60)return null;
 for(const [name,v] of entries){
  if(!/^[a-z0-9_]{1,60}$/.test(name))return null;
  if(!["string","number","boolean"].includes(typeof v)||String(v).length>8000)return null;
 }
 return {key:key.trim(),fields,revision:if_revision};
}
// New fields merge over old ones, so a job can update just a status.
const save=(db,kind,{key,fields})=>writeRecord(db,kind,key,fields);
export async function recordsList(db,params){
 const kind=params.get("kind");
 if(!KINDS.includes(kind))return json(400,{error:"kind must be one of "+KINDS.join(", ")});
 const cursor=params.get("cursor")?decodeCursor(params.get("cursor")):null;
 if(params.get("cursor")&&!cursor)return json(400,{error:"Unknown cursor"});
 await ensureRecordTables(db);
 const limit=Math.min(500,Math.max(1,Math.floor(Number(params.get("limit"))||100))),offset=Math.max(0,Math.floor(Number(params.get("offset"))||0));
 const page=await pageRecords(db,kind,{key:params.get("key"),status:params.get("status"),limit,offset,cursor});
 return json(200,{items:await Promise.all(page.rows.map(publicRow)),total:page.total,next_cursor:page.next});
}
export async function recordsUpsert(db,{kind,action,items}){
 if(!KINDS.includes(kind))return json(400,{error:"kind must be one of "+KINDS.join(", ")});
 if(action!=="upsert"||!Array.isArray(items)||!items.length||items.length>25)return json(400,{error:"Send action upsert with 1-25 items"});
 const parsed=items.map(parseItem);
 const bad=parsed.flatMap((x,i)=>x?[]:[i+1]);
 if(bad.length)return json(400,{error:"Invalid fields",rows:bad});
 const tagged=x=>CURRICULUM_FIELDS.some(k=>k in x.fields);
 const wrong=[];
 for(const [i,x] of parsed.entries())if(tagged(x)){
  const {fields,error}=normalizeCurriculum(x.fields);
  if(error)wrong.push({row:i+1,error});else x.fields={...Object.fromEntries(Object.entries(x.fields).filter(([k])=>!CURRICULUM_FIELDS.includes(k))),...fields};
 }
 if(wrong.length)return json(400,{error:"Invalid curriculum fields",rows:wrong.map(x=>x.row),reasons:wrong});
 await ensureRecordTables(db);
 // Classification fields save unless the owner turned them off (or to report only) in Settings.
 let config=null;
 if(parsed.some(tagged)){
  const keys=["curriculum_mode","curriculum_backfill"];
  const {results=[]}=await db.prepare("SELECT key,data FROM practice_job_records WHERE kind='config' AND key IN (?,?)").bind(...keys).all();
  config=curriculumConfig(results.map(r=>({...JSON.parse(r.data),key:r.key})));
 }
 let saved=0;const conflicts=[],skipped=[];
 for(const item of parsed){
  const {kept,dropped}=splitJobFields(item.fields,config?.curriculum_mode==="live");
  if(dropped.length&&!Object.keys(kept).length){skipped.push({key:item.key,fields:dropped});continue;}
  const done=await writeRecord(db,kind,item.key,kept,{revision:item.revision,job:true,backfill:config?.curriculum_backfill==="on"});
  if(!done.ok){conflicts.push(item.key);continue;}
  saved++;
  const refused=[...dropped,...CURRICULUM_FIELDS.filter(k=>k in kept&&done.data[k]!==kept[k])];
  if(refused.length)skipped.push({key:item.key,fields:refused});
 }
 return json(conflicts.length?409:200,{ok:!conflicts.length,saved,...(conflicts.length?{error:"Changed since it was read",conflicts}:{}),...(skipped.length?{skipped}:{})});
}

// ---------- owner pages ----------
const TABS=[["scripts","Scripts","script"],["hooks","Hooks","hook"],["videos","Videos","video"],["creators","Creators","creator"],["results","Results","performance"],["runs","Job log","run"],["brief","Brief","brief"],["settings","Settings","config"]];
const css=`<style>${pipelineStyles}

.rec-table td{font-size:.84rem;max-width:22rem}.rec-text{white-space:pre-wrap;font-size:.84rem}
.rec-card summary{cursor:pointer;font-weight:650;font-size:.85rem}.rec-card dt{font-weight:650;font-size:.75rem;margin-top:.5rem}.rec-card dd{margin:0}
.rec-link input{width:100%;font-size:.75rem}.rec-link button{font-size:.75rem;padding:.26rem .4rem}
 .rec-empty-action{padding:1rem;border:1px solid #e1d7ca;border-radius:12px;background:#fffcf7}
.rec-empty-action h2{margin:0 0 .4rem;font-size:1.15rem}.rec-empty-action p{margin:0 0 .8rem;color:#60554b}
.rec-empty-action a{display:inline-block;padding:.5rem .85rem;border-radius:7px;background:#312821;color:#fff;border:none;text-decoration:none;font-weight:650}
.rec-runs{margin:0;padding:0;list-style:none}.rec-run,.rec-run-head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.65fr) minmax(0,1.6fr) minmax(0,1fr);align-items:start;gap:.55rem 1rem;padding:.8rem .65rem;border-bottom:1px solid #e3dacd;overflow-wrap:anywhere}
.rec-run-head{font-weight:650;color:#4c4035;font-size:.85rem}.rec-run{font-size:.87rem}
.rec-export{display:flex;gap:.45rem;align-items:center;flex-wrap:wrap;margin:0 0 .7rem}.rec-export button{font-size:.82rem;padding:.4rem .7rem;margin:0}
.rec-board .rec-card,.rec-board .rec-card .pipe-detail{cursor:auto;user-select:text;-webkit-user-select:text}
.rec-run-time{display:block;color:#625951;margin-top:.15rem}.rec-run-outcome{white-space:pre-wrap}
.rec-run summary{cursor:pointer;font-weight:650}.rec-run dl{margin:.5rem 0 0}.rec-run dt{font-weight:650;margin-top:.45rem}.rec-run dd{margin:0;white-space:pre-wrap}
@media(max-width:760px){.rec-run-head{display:none}.rec-run{grid-template-columns:minmax(0,1fr) minmax(0,38%);gap:.45rem .75rem}.rec-run-outcome,.rec-run details{grid-column:1/-1}}</style>`;
const label=name=>name.replace(/_/g," ").replace(/^./,c=>c.toUpperCase());
function show(v){
 const s=String(v??"");
 if(/^https:\/\/[^\s]+$/.test(s))return `<a href="${e(s)}" target="_blank" rel="noopener">Open</a>`;
 return e(s);
}
function table(rows,name,empty){
 if(!rows.length)return `<p class="pipe-empty">${e(empty)}</p>`;
 const cols=[...new Set(rows.flatMap(r=>Object.keys(r)))].filter(c=>!["key","created_at","updated_at"].includes(c));
 return `<div class="table-scroll" tabindex="0" aria-label="${e(name)}"><table class="rec-table"><thead><tr>${cols.map(c=>`<th scope="col">${e(label(c))}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${show(r[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function resultsPage(rows){
 if(rows.length)return table(rows,"Results","");
 return '<section class="rec-empty-action" aria-label="Results empty state"><h2>No performance results yet</h2><p>Published scripts with tracked metrics will show here.</p><a href="/admin/content?tab=scripts">See scripts</a></section>';
}
const recorded=(...values)=>values.find(v=>v!=null&&String(v).trim()!=="");
function shortOutcome(value){
 if(value==null)return "No outcome recorded.";
 const plain=String(value).replace(/\s+/g," ").trim();
 return plain.length>160?plain.slice(0,157).replace(/\s+$/,"")+"…":plain;
}
function jobLog(rows){
 if(!rows.length)return '<p class="pipe-empty">No job runs yet.</p>';
 return '<section aria-label="Job log"><div class="rec-run-head" aria-hidden="true"><span>Run</span><span>Status</span><span>Outcome</span><span>Details</span></div><ul class="rec-runs">'+rows.map(r=>{
  const job=recorded(r.job_name,r.job_label,r.job);
  const id=recorded(r.job_id);
  const title=job??(id!=null?'Job '+id:r.key);
  const when=recorded(r.started_at,r.run_date,r.created_at);
  const status=recorded(r.status)??"Not recorded";
  const outcome=shortOutcome(recorded(r.outcome,r.result,r.summary,r.records_processed));
  const details=Object.entries(r).filter(([,v])=>v!=null&&String(v).trim()!=="").map(([k,v])=>'<dt>'+e(label(k))+'</dt><dd>'+show(v)+'</dd>').join("");
  return '<li class="rec-run"><div><span class="pipe-sr">Run: </span><b>'+e(title)+'</b>'+(when==null?'':'<span class="rec-run-time">'+e(when)+'</span>')+'</div><span><span class="pipe-sr">Status: </span>'+e(status)+'</span><span class="rec-run-outcome"><span class="pipe-sr">Outcome: </span>'+e(outcome)+'</span><details><summary>View details<span class="pipe-sr"> for '+e(title+(when==null?'':' '+when))+'</span></summary><dl>'+details+'</dl></details></li>';
 }).join("")+'</ul></section>';
}
// Jobs write free-form statuses ("Ready to Film", "ready_to_film", "Route A (outside 14d window)"),
// so match loosely instead of dropping everything not exactly right into the first column.
const ALIASES={"READY":"READY TO FILM","APPROVED":"READY TO FILM","TO FILM":"READY TO FILM","REVISION":"NEEDS REVISION","NEEDS REVISIONS":"NEEDS REVISION","REVISE":"NEEDS REVISION","REVISIONS":"NEEDS REVISION","FILMING":"FILMED","SHOT":"FILMED","POSTED":"PUBLISHED","LIVE":"PUBLISHED"};
// Jobs have saved a video's name under different fields. The saved ID is never shown as its name.
const VIDEO_TITLES=["video_title","title","source_title","original_title","youtube_title","video_name"];
export function videoTitle(r){
 const clean=k=>["string","number"].includes(typeof r[k])?String(r[k]).trim():"";
 const usable=v=>v&&v!==r.key&&!/^V-[A-Z]{2,}-\S+$/.test(v)&&!/^https?:\/\/\S+$/i.test(v);
 const found=VIDEO_TITLES.map(clean).find(usable);
 if(found)return found;
 const words=["original_on_screen_hook","original_spoken_hook","visual_opening"].map(clean).find(usable);
 if(words)return words.length>120?words.slice(0,117).trimEnd()+"…":words;
 const by=clean("creator_handle")||clean("creator")||clean("creator_name");
 return by?"Untitled video by "+by:"Untitled video";
}
const BOARDS={
 script:{label:"Script",field:"status",stages:SCRIPT_STAGES,title:r=>r.title||r.video_title||r.key,detail:r=>r.spoken_hook,lead:[["Spoken hook","spoken_hook"],["On-screen hook","on_screen_hook"]],hide:["title","video_title","spoken_hook","on_screen_hook","status","published_url"],url:"published_url",next:{"DRAFT":"Review script","NEEDS REVISION":"Review script","READY TO FILM":"Open script to film","FILMED":"Add posted link","PUBLISHED":"Open script","ARCHIVED":"Open script"},empty:"No scripts",help:"Drag a card by its ⠿ handle, or open it to choose a status and select Move."},
 hook:{label:"Hook",field:"status",stages:[["NEW","New"],["SHORTLISTED","Shortlisted"],["USED","Used in a script"],["REJECTED","Rejected"]],title:r=>r.adapted_hook||r.original_on_screen_hook||r.original_spoken_hook||r.key,detail:r=>[r.creator,r.platform,r.total_score&&"score "+r.total_score].filter(Boolean).join(" · "),lead:[["Adapted hook","adapted_hook"],["Original on-screen hook","original_on_screen_hook"],["Original spoken hook","original_spoken_hook"]],hide:["adapted_hook","original_on_screen_hook","original_spoken_hook","status","source_url"],url:"source_url",urlLabel:"Source video",next:"Review hook",empty:"No hooks",help:"Drag a hook by its ⠿ handle to change its status."},
 video:{label:"Video",field:"qualification_status",stages:[["ROUTE A","Route A"],["ROUTE B","Route B"],["ROUTE C","Route C"],["REJECTED","Rejected"]],title:videoTitle,detail:r=>[r.creator_handle,r.views&&Number(r.views).toLocaleString("en-US")+" views",r.outlier_ratio&&r.outlier_ratio+"x median"].filter(Boolean).join(" · "),lead:[["Title","video_title"],["Rejection reason","rejection_reason"]],hide:["video_title","qualification_status","direct_video_url"],url:"direct_video_url",urlLabel:"Open video",next:"Review video",empty:"No videos",help:"Drag a video by its ⠿ handle to change its route."},
 creator:{label:"Creator",field:"priority",stages:[["HIGH","High priority"],["MEDIUM","Medium priority"],["LOW","Low priority"],["ARCHIVED","Archived"]],title:r=>r.creator_name||r.handle||r.key,detail:r=>[r.handle,r.niche].filter(Boolean).join(" · "),lead:[["Notes","notes"]],hide:["creator_name","priority","profile_url","notes"],url:"profile_url",urlLabel:"Open profile",next:"Review creator",empty:"No creators",help:"Drag a creator by its ⠿ handle to change their priority."}
};
const stageOf=(r,cfg=BOARDS.script)=>{
 const raw=String(r[cfg.field]??"").toUpperCase().replace(/[_\-\s]+/g," ").trim();
 const norm=ALIASES[raw]||raw;
 const hit=cfg.stages.find(([k])=>k===norm||norm.startsWith(k+" "));
 return hit?hit[0]:cfg.stages[0][0];
};
export const scriptStage=r=>stageOf(r,BOARDS.script);
const DRAWER_METADATA=["script_id","source_hook_id","revision_note","quality_score","created_date"];
const SCRIPT_FIELDS=["script","script_text","full_script","full_spoken_script","script_body","spoken_script","revised_script","draft_script","script_draft"];
const HOOK_FIELDS=[
 ["Original spoken hook","original_spoken_hook"],["Original on-screen hook","original_on_screen_hook"],
 ["Original hook","original_hook"],
];
const savedText=(row,key)=>typeof row?.[key]==="string"?row[key].trim():"";
const linkKey=value=>typeof value==="string"&&value.trim().length<=200?value.trim():"";
const savedField=(row,keys)=>keys.find(key=>savedText(row,key));
// Look up the exact saved keys, including older records no longer in the board’s
// recent-record window. A missing reference never falls back to a name match.
async function linkedContent(db,kind,keys){
 const unique=[...new Set(keys.filter(Boolean))], found=new Map();
 for(let i=0;i<unique.length;i+=90){
  const group=unique.slice(i,i+90);
  const {results=[]}=await db.prepare("SELECT key,data FROM practice_job_records WHERE kind=? AND key IN ("+group.map(()=>"?").join(",")+")").bind(kind,...group).all();
  for(const r of results){try{found.set(r.key,JSON.parse(r.data));}catch{/* No usable source record. */}}
 }
 return found;
}
const httpsUrl=value=>typeof value==="string"&&/^https:\/\/[^\s]+$/.test(value.trim())?value.trim():"";
export function youtubeId(value){
 try{
  const u=new URL(value),host=u.hostname.replace(/^(www|m)\./,"");
  if(u.protocol!=="https:")return "";
  const id=host==="youtu.be"?u.pathname.slice(1):host==="youtube.com"?u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)\/?$/)?.[1]||u.searchParams.get("v"):"";
  return /^[\w-]{11}$/.test(id||"")?id:"";
 }catch{return "";}
}
// The clip a card was adapted from. Scripts reach it through their saved hook.
function sourceClip(r,type,sources){
 const from=type==="script"?sources.hooks.get(linkKey(r.source_hook_id))||r:r;
 const url=type==="creator"?"":httpsUrl(from.source_url)||httpsUrl(from.direct_video_url);
 if(!url)return null;
 const id=youtubeId(url),views=Number(from.views);
 return {url,embed:id?"https://www.youtube-nocookie.com/embed/"+id:"",
  facts:[from.creator||from.creator_handle,views>0&&views.toLocaleString("en-US")+" views",from.outlier_ratio&&String(from.outlier_ratio).replace(/x$/i,"")+"x the creator’s median"].filter(Boolean).join(" · ")};
}
function drawerSections(r,type,cfg,sources){
 const used=new Set(["key","created_at","updated_at",...DRAWER_METADATA,...cfg.hide]);
 const top=[];
 const add=(name,key,from=r)=>{
  const value=savedText(from,key);
  if(!value||top.some(([label,text])=>label===name||text===value))return;
  top.push([name,value]);
 };
 const scriptField=savedField(r,SCRIPT_FIELDS);
 const originalScript=sources.scripts.get(linkKey(r.script_id));
 if(scriptField&&type==="script"){add("Script",scriptField);used.add(scriptField);}
 for(const [name,key] of cfg.lead)add(name,key);
 const sourceHook=sources.hooks.get(linkKey(r.source_hook_id));
 if(type==="script"){
  if(sourceHook)add("Original script","original_script",sourceHook);
  add("Original script","original_script");used.add("original_script");used.add("source_url");
 }
 if(type==="hook"||type==="video"){
  for(const key of ["original_script","transcript","full_transcript","spoken_transcript"])add("Original script",key);
 }
 if(originalScript&&r.script_id!==r.key){
  const key=savedField(originalScript,["original_script",...SCRIPT_FIELDS]);
  if(key)add("Original script",key,originalScript);
 }
 for(const [name,key] of HOOK_FIELDS){
  if(type!=="creator"){
   if(savedText(r,key))add(name,key);
   else if(sourceHook)add(name,key,sourceHook);
   used.add(key);
  }
 }
 if(type==="script"&&sourceHook)add("Original visual opening","visual_opening",sourceHook);
 const extras=Object.entries(r).filter(([k,v])=>!used.has(k)&&v!=="").map(([k,v])=>[label(k),v]);
 return [...top,...extras].map(([k,v])=>[k,String(v??"")]).filter(([,v])=>v);
}
// The signed no-script forms on a card. The filtered board adds its own address so a save returns to the same view.
function cardForms(r,type,sources,proof,action="/admin/content",extra=""){
 const cfg=BOARDS[type],stage=stageOf(r,cfg);
 const hidden=`<input type="hidden" name="proof" value="${e(proof)}">${extra}`;
 const linkForm=type==="script"&&["FILMED","PUBLISHED"].includes(stage)?`<form method="post" action="${e(action)}" class="rec-link" data-script-link>${hidden}<label>Posted video link<input type="url" name="published_url" value="${e(r.published_url||"")}" placeholder="https://"></label><button>Save link</button></form>`:"";
 const original=type==="script"?sources.hooks.get(linkKey(r.source_hook_id))||r:r;
 const originalForm=type==="script"||type==="hook"?`<form method="post" action="${e(action)}" class="rec-original" data-original-form>${hidden}<label>Original spoken hook<textarea name="original_spoken_hook" rows="2" maxlength="1000">${e(savedText(original,"original_spoken_hook"))}</textarea></label><label>Original script<textarea name="original_script" rows="6" maxlength="8000">${e(savedText(original,"original_script"))}</textarea></label><button>Save original</button></form>`:"";
 const move=`<details><summary>Move to…</summary><form method="post" action="${e(action)}" class="pipe-move">${hidden}<label><span class="pipe-sr">${e(cfg.field.replace(/_/g," "))} for ${e(cfg.title(r))}</span><select name="stage">${cfg.stages.map(([k,l])=>`<option value="${k}"${k===stage?" selected":""}>${l}</option>`).join("")}</select></label><button>Move</button></form></details>`;
 return move+linkForm+originalForm;
}
async function recordCard(req,r,type,sources){
 const cfg=BOARDS[type];
 const proof=await signAdminForm(req,{action:"record-script",key:r.key,rec:type});
 const stage=stageOf(r,cfg);
 const sections=drawerSections(r,type,cfg,sources);
 const link=/^https:\/\/[^\s]+$/.test(r[cfg.url]||"")?r[cfg.url]:"";
 const next=typeof cfg.next==="string"?cfg.next:cfg.next[stage];
 const task={kind:"record",record:type,id:r.key,name:cfg.title(r),detail:cfg.detail(r)||"",stage,next,url:link,urlLabel:cfg.urlLabel||"",source:sourceClip(r,type,sources),sections};
 return `<article class="pipe-card rec-card" data-lead-card data-kanban-inline data-task="${e(JSON.stringify(task))}">${kanbanCard({key:type+"-"+r.key,name:cfg.title(r),detail:cfg.detail(r)||"",content:cardForms(r,type,sources,proof),selectable:true})}</article>`;
}
export async function contentPage(req,env,origin,render){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Content</h1><p>Temporarily unavailable.</p>",503);
 await ensureRecordTables(db);
 const u=new URL(req.url);
 const boardOn=contentBoardOn(env);
 const kit={TABS,BOARDS,SCRIPT_FIELDS,css,stageOf,savedText,savedField,linkKey,linkedContent,sourceClip,drawerSections,cardForms,label};
 if(boardOn&&req.method==="POST"){
  const handled=await boardPost(req,db,origin,kit,env);
  if(handled)return handled;
 }
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>60000)return render("<h1>Content</h1><p>Form not available.</p>",403);
  const f=new URLSearchParams(await req.text());
  const p=await verifyAdminForm(req,f.get("proof"),"record-script");
  const type=BOARDS[p?.rec]?p.rec:"script",cfg=BOARDS[type];
  const stage=f.get("stage"),link=f.get("published_url");
  const back=()=>new Response(null,{status:303,headers:{Location:boardOn&&boardReturn(u)||"/admin/content"+(type==="script"?"":"?tab="+TABS.find(t=>t[2]===type)[0]),"Cache-Control":"no-store"}});
  if(p&&["script","hook"].includes(type)&&f.has("original_script")){
   const spoken=(f.get("original_spoken_hook")||"").trim(),script=f.get("original_script").trim();
   if(spoken.length>1000||script.length>8000)return render('<h1>Content</h1><p>That text is too long. Keep the script under 8,000 characters. <a href="/admin/content">Reload</a>.</p>',400);
   // The original belongs to the source hook, so every script made from it shows the same text.
   const row=(await linkedContent(db,type,[p.key])).get(p.key);
   const hookKey=type==="script"?linkKey(row?.source_hook_id):"";
   const linked=hookKey&&(await linkedContent(db,"hook",[hookKey])).has(hookKey);
   await save(db,linked?"hook":type,{key:linked?hookKey:p.key,fields:{original_spoken_hook:spoken,original_script:script}});
   return back();
  }
  const fields=stage!==null&&cfg.stages.some(([k])=>k===stage)?{[cfg.field]:stage}:type==="script"&&link!==null&&(link===""||/^https:\/\/[^\s]{1,500}$/.test(link))?{published_url:link}:null;
  if(!p||!fields)return render('<h1>Content</h1><p>This form expired or was incomplete. <a href="/admin/content">Reload</a>.</p>',403);
  await save(db,type,{key:p.key,fields});
  return back();
 }
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 if(boardOn){
  const page=await boardGet(req,db,render,kit);
  if(page)return page;
 }
 const tab=TABS.find(([k])=>k===u.searchParams.get("tab"))||TABS[0];
 const nav=`<div class="pipe-toolbar"><nav class="pipe-tabs" aria-label="Content section">${TABS.map(([k,l])=>`<a ${k===tab[0]?'aria-current="page" ':""}href="/admin/content?tab=${k}">${l}</a>`).join("")}</nav></div>`;
 const head=boardOn?`${css}${boardNoteCss}<h1>Content</h1><div class="cb-bar">${boardNav(tab[0])}</div>${boardSub(tab[0])}`:`${css}<h1>Content</h1>${nav}`;
 const type=tab[0]==="scripts"?"script":tab[2];
 const cfg=BOARDS[type];
 if(!cfg){
  const rows=await load(db,tab[2]);
  return render(head+(boardOn?await boardNote(req,db,tab[0],rows):"")+(type==="performance"?resultsPage(rows):type==="run"?jobLog(rows):table(rows,tab[1],"Nothing saved yet.")),200);
 }
 const rows=await load(db,type);
 const [hooks,scripts]=await Promise.all([
  linkedContent(db,"hook",rows.map(r=>linkKey(r.source_hook_id))).catch(()=>new Map()),
  linkedContent(db,"script",rows.map(r=>r.script_id!==r.key?linkKey(r.script_id):"")).catch(()=>new Map()),
 ]);
 const sources={hooks,scripts};
 const lanes=await Promise.all(cfg.stages.map(async([key,name])=>{
  const column=rows.filter(r=>stageOf(r,cfg)===key);
  const cards=await Promise.all(column.map(r=>recordCard(req,r,type,sources)));
  return `<section class="pipe-lane" aria-label="${e(name)}" data-drop-stage="${e(key)}"><h2>${e(name)} <span class="pipe-count">${column.length}</span></h2>${cards.join("")||`<p class="pipe-empty">${e(cfg.empty)}</p>`}</section>`;
 }));
 return render(`${head}${boardOn?await boardNote(req,db,tab[0],rows):""}<p class="pipe-help">${e(cfg.help)}</p>${rows.length?`<div class="rec-export"><button type="button" data-records-export="copy">Copy all</button><button type="button" data-records-export="csv" data-file="${e(tab[0])}">Download CSV</button></div>`:""}<div class="pipe-board rec-board" style="grid-template-columns:repeat(${cfg.stages.length},minmax(230px,1fr))" tabindex="0" aria-label="${e(cfg.label)} board">${lanes.join("")}</div>`,200,{script:pipelineScript,youtube:true});
}
export async function messagesPage(req,env,render){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Facebook messages</h1><p>Temporarily unavailable.</p>",503);
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 await ensureRecordTables(db);
 const sections=[["Messages sent","outreach"],["Likes and comments to follow up","engaged"],["Daily counts","volume"]];
 const body=await Promise.all(sections.map(async([name,kind])=>`<h2>${name}</h2>${table(await load(db,kind),name,"Nothing saved yet.")}`));
 const views=`<style>${pipelineStyles}</style><div class="pipe-toolbar">${typeTabs("facebook","kanban")}<nav class="pipe-tabs" aria-label="Facebook view"><a href="${facebookUrl("list")}">List</a><a href="${facebookUrl()}">Kanban</a><a aria-current="page" href="/admin/leads/facebook/messages">Messages</a></nav></div>`;
 return render(`${css}<h1>Leads</h1>${views}${body.join("")}`,200);
}
