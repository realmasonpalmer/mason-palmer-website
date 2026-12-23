// The filtered Content board: programs, weeks, Film today and lesson coverage.
// Off unless PRACTICE_CONTENT_CURRICULUM is "enabled". With it off, /admin/content
// renders exactly as before from the same records. Everything here is owner-only;
// nothing on this page reaches a client.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {pipelineScript} from "./admin-lead-pipelines.mjs";
import {loadEvery,readRecord,revisionOf,writeRecord} from "./job-record-store.mjs";
import {PROGRAMS,PILLARS,SUB_PILLARS,ASSET_ROLES,CLASSIFICATION_STATES,CURRICULUM_FIELDS,OWNER_FIELDS,PLACEMENT_FIELDS,CONFIG,
 humanize,pillarOf,pillarForWeek,lessonId,lessonTitle,normalizeCurriculum,readCurriculum,programBucket,coverage,slotMissing,pickToFilm,configField,curriculumConfig} from "./content-curriculum.mjs";
import {contentBoardCss,contentBoardScript} from "./content-board-ui.mjs";

export const contentBoardOn=env=>env.PRACTICE_CONTENT_CURRICULUM==="enabled";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const json=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const FILTERED={scripts:"script",hooks:"hook",videos:"video"};
const PROGRAM_CHOICES=[["all","All"],...Object.entries(PROGRAMS).map(([k,p])=>[k,p.label]),["universal","Universal hooks"],["unassigned","Unassigned"]];
const VIEWS=["board","film","coverage"],LANE_SIZE=60,COOKIE="content_view";
const STATE_KEYS=["program","area","week","pillar","sub","role","status","q","view"];

// ---------- view state: the address wins, then what this browser last used ----------
function readState(params,tab,stages=[]){
 const pick=(k,allowed)=>allowed.includes(params.get(k))?params.get(k):"";
 const s={tab,program:pick("program",PROGRAM_CHOICES.map(([k])=>k))||"all",week:pick("week",Array.from({length:12},(_,i)=>String(i+1))),
  pillar:pick("pillar",Object.keys(PILLARS)),sub:pick("sub",SUB_PILLARS),role:pick("role",ASSET_ROLES),status:pick("status",stages.map(([k])=>k)),
  q:(params.get("q")||"").trim().slice(0,100),view:tab==="scripts"?pick("view",VIEWS)||"board":"board"};
 s.area=s.program==="neck_shoulders"?pick("area",["neck","shoulder"]):"";
 return s;
}
function stateUrl(s,change={}){
 const next={...s,...change},p=new URLSearchParams({tab:next.tab,program:next.program});
 for(const k of STATE_KEYS.slice(1))if(next[k]&&!(k==="view"&&next[k]==="board")&&!(k==="area"&&next.program!=="neck_shoulders"))p.set(k,next[k]);
 if(next.show)p.set("show",next.show);
 return "/admin/content?"+p;
}
const hasState=params=>STATE_KEYS.some(k=>params.has(k));
const cookieParams=req=>{
 const raw=(req.headers.get("Cookie")||"").split(/;\s*/).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||"";
 try{return new URLSearchParams(decodeURIComponent(raw));}catch{return new URLSearchParams();}
};
// After a plain form save, go back to the same filtered view.
export function boardReturn(u){
 const tab=u.searchParams.get("tab");
 if(!hasState(u.searchParams)||!FILTERED[tab])return "";
 const p=new URLSearchParams();
 for(const k of ["tab",...STATE_KEYS,"show"])if(u.searchParams.get(k))p.set(k,u.searchParams.get(k).slice(0,100));
 return "/admin/content?"+p;
}

// ---------- filters ----------
const AREA={neck:/\bneck|\bcervical/i,shoulder:/\bshoulder|\bscapula/i};
const words=r=>Object.entries(r).filter(([k])=>!CURRICULUM_FIELDS.includes(k)).map(([,v])=>v).join(" ");
const labels=m=>[PROGRAMS[m.program_id]?.label,m.pillar&&PILLARS[m.pillar].label,m.sub_pillar&&humanize(m.sub_pillar),m.week_number&&"week "+m.week_number,m.lesson_id,m.slot_id,m.program_id&&m.week_number&&lessonTitle(m.program_id,m.week_number),m.asset_role&&humanize(m.asset_role),humanize(m.classification_state||"unassigned")].filter(Boolean).join(" ");
export function matches(r,s,stage){
 const m=readCurriculum(r);
 return (s.program==="all"||programBucket(m)===s.program)&&(!s.area||AREA[s.area].test(words(r)))
  &&(!s.week||m.week_number===Number(s.week))&&(!s.pillar||m.pillar===s.pillar)&&(!s.sub||m.sub_pillar===s.sub)
  &&(!s.role||m.asset_role===s.role)&&(!s.status||stage===s.status)
  &&(!s.q||s.q.toLowerCase().split(/\s+/).every(w=>(words(r)+" "+labels(m)).toLowerCase().includes(w)));
}

// ---------- one record as the drawer sees it ----------
const text=v=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const firstField=(r,keys)=>keys.find(k=>text(r?.[k]));
const mineFields=(type,kit)=>type==="script"?[
 ["title","Title",["title","video_title"]],["spoken_hook","Spoken hook",["spoken_hook"]],["on_screen_hook","On-screen hook",["on_screen_hook","on_screen_text"]],
 ["script","Script",kit.SCRIPT_FIELDS],["visual_direction","Visual direction",["visual_direction","visual_directions"]],["setup","Setup",["setup","filming_setup"]],
 ["runtime","Runtime",["runtime","runtime_seconds","estimated_runtime","duration","duration_seconds","estimated_duration","target_duration"]],
 ["cta","CTA",["cta","call_to_action"]],["caption","Caption",["caption"]],
]:type==="hook"?[["adapted_hook","Adapted hook",["adapted_hook"]]]:[];
const MEDIA_HOSTS=["youtube.com","youtu.be","instagram.com","tiktok.com","facebook.com","fb.watch"];
export function trustedMedia(value){
 try{
  const u=new URL(value),host=u.hostname.toLowerCase();
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&MEDIA_HOSTS.some(h=>host===h||host.endsWith("."+h));
 }catch{return false;}
}
function runtimeText(v){
 const s=text(v);
 return !s?"":/^\d+(\.\d+)?$/.test(s)?s+" sec":s;
}
const badge=m=>m.classification_state==="universal"?"Universal":m.classification_state==="review"?"Needs review":m.classification_state==="proposed"?"Proposed":m.classification_state==="confirmed"?"":m.program_id?"Not confirmed":"Unassigned";
const placeText=m=>[m.lesson_id||(m.week_number?"Week "+m.week_number:""),m.sub_pillar?humanize(m.sub_pillar):m.pillar?PILLARS[m.pillar].label:""].filter(Boolean).join(" · ")||(PROGRAMS[m.program_id]?.label||"");

async function boardTask(req,r,raw,type,sources,kit){
 const cfg=kit.BOARDS[type],stage=kit.stageOf(r,cfg),m=readCurriculum(r);
 const hook=type==="script"?sources.hooks.get(kit.linkKey(r.source_hook_id)):type==="hook"?r:null;
 const videoKey=type==="video"?r.key:kit.linkKey(hook?.source_video_id)||kit.linkKey(hook?.video_id)||kit.linkKey(r.source_video_id);
 const video=type==="video"?r:sources.videos.get(videoKey);
 // A linked source always shows, whatever program it is filed under.
 const own=type==="script"?Object.fromEntries(Object.entries(r).filter(([k])=>/^(original_|source_|visual_opening$)/.test(k))):r;
 const orig=(...keys)=>{for(const from of [own,hook,video]){const k=firstField(from,keys);if(k)return text(from[k]);}return "";};
 const clip=kit.sourceClip(r,type,sources)||(video?kit.sourceClip(video,"video",sources):null);
 const source=clip?{...clip,trusted:trustedMedia(clip.url)}:null;
 const sections=kit.drawerSections(r,type,cfg,sources);
 const fields=mineFields(type,kit);
 const shown=new Set(["key","created_at","updated_at","script_id","source_hook_id","source_video_id","revision_note","quality_score","created_date","published_url","source_url","original_script","original_hook",cfg.field,cfg.url,...CURRICULUM_FIELDS,...OWNER_FIELDS]);
 const mine={};
 for(const [name,,keys] of fields){const k=firstField(r,keys);mine[name]=k?text(r[k]):"";shown.add(k||keys[0]);}
 const original=[
  ["Creator",orig("creator","creator_handle","original_creator")],
  ["Visual opening",orig("visual_opening","original_visual_opening")],
  ["Spoken line",orig("original_spoken_hook","original_hook")],
  ["Spoken line check",orig("hook_verification_method","verification_method","verification_state","verification_status","original_verification")||"Not recorded as verified"],
  ["On-screen text",orig("original_on_screen_hook")],
  ["Beats",orig("beats","story_beats","original_beats","source_beats")],
  ["Source notes",orig("source_notes","psychological_mechanism",...(type==="script"?[]:["notes","rejection_reason"]))],
  ["Full original script",sections.find(([k])=>k==="Original script")?.[1]||""],
 ];
 if(type!=="script")for(const k of ["creator","creator_handle","visual_opening","original_spoken_hook","original_on_screen_hook","hook_verification_method","source_notes","notes","psychological_mechanism","beats","views","outlier_ratio","source_url"])shown.add(k);
 const title=cfg.title(r);
 return {kind:"record",record:type,id:r.key,name:title,detail:"",stage,next:"Open",url:/^https:\/\/[^\s]+$/.test(r[cfg.url]||"")?r[cfg.url]:"",source,sections,board:{
  revision:await revisionOf(raw),proof:await signAdminForm(req,{action:"record-script",key:r.key,rec:type}),
  stages:cfg.stages,original,mine,fields:fields.map(([k,l])=>[k,l]),place:placeText(m),badge:badge(m),
  map:{...Object.fromEntries([...PLACEMENT_FIELDS,"asset_role","classification_state","classification_reason"].map(k=>[k,m[k]??""])),locked:m.mapping_locked===true,invalid:m.invalid||""},
  pattern:orig("hook_pattern","hook_formula","hook_type","hook_category"),pinned:r.film_pinned===true,
  client:{url:text(r.client_asset_url),reviewed:r.client_asset_reviewed===true},
  links:[hook&&type!=="hook"?"Hook "+kit.linkKey(r.source_hook_id):"",video&&type!=="video"?"Video "+videoKey:""].filter(Boolean),
  extra:Object.entries(r).filter(([k,v])=>!shown.has(k)&&text(v)).map(([k,v])=>[humanize(k),text(v)]),
 }};
}
async function linkedSources(db,rows,type,kit){
 const [hooks,scripts]=await Promise.all([
  kit.linkedContent(db,"hook",rows.map(r=>type==="script"?kit.linkKey(r.source_hook_id):"")).catch(()=>new Map()),
  kit.linkedContent(db,"script",rows.map(r=>r.script_id!==r.key?kit.linkKey(r.script_id):"")).catch(()=>new Map()),
 ]);
 const from=type==="hook"?rows:[...hooks.values(),...rows];
 const videos=type==="video"?new Map():await kit.linkedContent(db,"video",from.flatMap(h=>[kit.linkKey(h.source_video_id),kit.linkKey(h.video_id)])).catch(()=>new Map());
 return {hooks,scripts,videos};
}
async function oneTask(req,db,row,type,kit){
 const {raw,...r}=row;
 return boardTask(req,r,raw,type,await linkedSources(db,[r],type,kit),kit);
}
async function card(req,row,type,sources,kit,here,{film=false}={}){
 const {raw,...r}=row,t=await boardTask(req,r,raw,type,sources,kit),b=t.board;
 const opening=type==="script"?b.mine.spoken_hook||b.mine.script.split("\n")[0]:type==="hook"?b.original[2][1]:t.source?.facts||"";
 const meta=[...(type==="script"?[runtimeText(b.mine.runtime)||"Runtime unavailable"]:[]),b.place].filter(Boolean).join(" · ");
 const forms=kit.cardForms(r,type,sources,b.proof,here);
 return `<article class="pipe-card rec-card cb-card" data-lead-card data-kanban-inline${film?" data-film":""} data-task="${e(JSON.stringify(t))}"><h3 class="kanban-card-heading">${film?"":'<span class="kanban-grip" data-drag-grip draggable="true" title="Drag to move" aria-hidden="true">⠿</span>'}<span class="kanban-card-title">${e(t.name)}</span><button type="button" class="kanban-card-toggle kanban-card-open" data-kanban-toggle aria-haspopup="dialog" aria-label="Open ${e(t.name)}"><span class="kanban-chevron" aria-hidden="true">›</span></button></h3><p class="cb-opening">${e(opening.slice(0,180)||"No opening line yet")}</p><p class="cb-meta">${e(meta)}${b.pinned?' <span class="pipe-tag">Pinned</span>':""}${b.badge?` <span class="pipe-tag">${e(b.badge)}</span>`:""}</p><template data-kanban-content>${forms}</template></article>`;
}

// ---------- page ----------
const option=(v,l,on)=>`<option value="${e(v)}"${on?" selected":""}>${e(l)}</option>`;
const select=(name,label,options,value,empty)=>`<label>${e(label)}<select name="${name}">${empty?option("",empty,!value):""}${options.map(([k,l])=>option(k,l,k===value)).join("")}</select></label>`;
function toolbar(s,stages,kit){
 const link=(change,label,on)=>`<a href="${e(stateUrl(s,change))}"${on?' aria-current="true"':""}>${e(label)}</a>`;
 const programs=PROGRAM_CHOICES.map(([k,l])=>link({program:k,area:""},l,s.program===k)).join("");
 const area=s.program==="neck_shoulders"&&s.view!=="coverage"?`<nav class="cb-pills cb-area" aria-label="Body area">${[["","Both"],["neck","Neck"],["shoulder","Shoulder"]].map(([k,l])=>link({area:k},l,s.area===k)).join("")}</nav>`:"";
 const views=s.tab==="scripts"?`<nav class="cb-pills" aria-label="View">${[["board","Board"],["film","Film today"],["coverage","Coverage"]].map(([k,l])=>link({view:k},l,s.view===k)).join("")}</nav>`:"";
 // Pillar tabs, then that pillar's methods. A week outside the chosen pillar is dropped so a tap never lands on an empty mix.
 const pillar=s.pillar||pillarOf(s.sub),weekIn=k=>!k||PILLARS[k].weeks.includes(Number(s.week))?s.week:"";
 const pillars=`<nav class="cb-pills cb-pillars" aria-label="Pillar">${[["","All pillars"],...Object.entries(PILLARS).map(([k,p])=>[k,p.label])].map(([k,l])=>link({pillar:k,sub:"",week:weekIn(k)},l,pillar===k)).join("")}</nav>`;
 const subs=pillar?`<nav class="cb-pills cb-area" aria-label="Sub-pillar">${[["","All "+PILLARS[pillar].label],...PILLARS[pillar].subs.map(k=>[k,humanize(k)])].map(([k,l])=>link({pillar,sub:k,week:weekIn(pillar)},l,s.sub===k)).join("")}</nav>`:"";
 const weeks=(pillar?PILLARS[pillar].weeks:Array.from({length:12},(_,i)=>i+1)).map(w=>w-1).map(i=>[String(i+1),PROGRAMS[s.program]?`${lessonId(s.program,i+1)} · ${lessonTitle(s.program,i+1)}`:"Week "+(i+1)]);
 const keep=["tab","program","area","view","pillar","sub"].filter(k=>s[k]&&!(k==="view"&&s[k]==="board")).map(k=>`<input type="hidden" name="${k}" value="${e(s[k])}">`).join("");
 const more=["role","status","q"].filter(k=>s[k]);
 const names={week:s.week&&"Week "+s.week,area:s.area&&humanize(s.area),pillar:s.pillar&&PILLARS[s.pillar].label,sub:s.sub&&humanize(s.sub),role:s.role&&humanize(s.role),status:s.status&&stages.find(([k])=>k===s.status)?.[1],q:s.q&&"“"+s.q+"”"};
 const active=[...(s.program==="all"?[]:[["program",PROGRAM_CHOICES.find(([k])=>k===s.program)[1]]]),...Object.entries(names).filter(([,v])=>v)];
 return `<div class="cb-top"><nav class="cb-pills cb-programs" aria-label="Program">${programs}</nav>${area}${views}</div>
<div class="cb-top cb-tabs">${pillars}${subs}</div>
<form method="get" action="/admin/content" class="cb-filters" data-cb-filters>${keep}${select("week","Week",weeks,s.week,"All weeks")}<details${more.length?" open":""}><summary>More</summary><div>${select("role","Used as",ASSET_ROLES.map(k=>[k,humanize(k)]),s.role,"Any")}${select("status","Status",stages,s.status,"Any")}<label>Search<input type="search" name="q" value="${e(s.q)}" maxlength="100"></label><button>Apply</button></div></details></form>
${active.length?`<p class="cb-active"><span>Showing: ${active.map(([,v])=>e(v)).join(", ")}</span> <a href="${e("/admin/content?"+new URLSearchParams({tab:s.tab,program:"all",...(s.view==="board"?{}:{view:s.view})}))}">Clear</a></p>`:""}`;
}
const counts=(slots,program)=>{
 const mine=[...slots.values()].filter(x=>!PROGRAMS[program]||x.program_id===program);
 return {mine,filmed:mine.filter(x=>x.state==="filmed").length,ready:mine.filter(x=>x.clientReady).length,next:mine.filter(slotMissing).sort((a,b)=>a.week_number-b.week_number)[0]};
};
function missingLine(slots,s){
 const c=counts(slots,s.program);
 return `<p class="cb-missing"><b>${c.filmed} of ${c.mine.length}</b> client lessons filmed, <b>${c.ready}</b> client-ready.${c.next?` Next missing: ${e(c.next.lesson_id+" "+c.next.title+" · "+humanize(c.next.sub_pillar))}.`:""} <a href="${e(stateUrl(s,{view:"coverage",area:""}))}">See what’s missing</a></p>`;
}
const STATE_LABEL={empty:"Empty",draft:"Draft",approved:"Approved for filming",filmed:"Filmed"};
function coveragePage(slots,s){
 const programs=PROGRAMS[s.program]?[s.program]:Object.keys(PROGRAMS);
 const note=["universal","unassigned"].includes(s.program)?'<p class="pipe-empty">Universal and unassigned cards don’t fill a lesson, so both programs are shown.</p>':"";
 const body=programs.map(program=>{
  const all=[...slots.values()].filter(x=>x.program_id===program),c=counts(slots,program);
  const weeks=Array.from({length:12},(_,i)=>i+1).filter(w=>(!s.week||w===Number(s.week))&&(!s.pillar||pillarForWeek(w)===s.pillar)&&(!s.sub||pillarForWeek(w)===pillarOf(s.sub)));
  return `<section class="cb-coverage" aria-label="${e(PROGRAMS[program].label)} coverage"><h2>${e(PROGRAMS[program].label)}</h2><p>${c.filmed} of ${c.mine.length} client lessons filmed · ${c.ready} client-ready</p>${weeks.map(w=>{
   const list=all.filter(x=>x.week_number===w&&(!s.sub||x.sub_pillar===s.sub)),missing=list.filter(slotMissing).length;
   return `<details${s.week||w===c.next?.week_number?" open":""}><summary><b>${lessonId(program,w)} ${e(lessonTitle(program,w))}</b> <span>Week ${w} · ${PILLARS[pillarForWeek(w)].label} · ${missing?missing+" of "+list.length+" missing":"all filmed"}</span></summary><div class="cb-slots">${list.map(x=>`<article class="cb-slot" data-slot="${x.slot_id}" data-state="${x.state}"><h3>${e(humanize(x.sub_pillar))}</h3><p><span class="cb-state" data-state="${x.state}">${STATE_LABEL[x.state]}</span></p><dl><div><dt>Client video</dt><dd>${x.clientReady?"Client-ready":"Not ready"}</dd></div><div><dt>Marketing shorts</dt><dd>${x.shorts?x.shorts+" ("+x.shortsFilmed+" filmed)":"None"}</dd></div><div><dt>Source clips and hooks</dt><dd>${x.sources||"None"}</dd></div>${x.proposed?`<div><dt>Proposed, not counted</dt><dd>${x.proposed}</dd></div>`:""}</dl><a href="${e(stateUrl({tab:"scripts",program},{week:String(w),sub:x.sub_pillar}))}">See scripts<span class="pipe-sr"> for ${e(x.slot_id)}</span></a> <a href="${e(stateUrl({tab:"hooks",program},{week:String(w),sub:x.sub_pillar}))}">See hooks<span class="pipe-sr"> for ${e(x.slot_id)}</span></a></article>`).join("")}</div></details>`;
  }).join("")}</section>`;
 }).join("");
 return `<p class="pipe-help">Only confirmed client lessons count. A marketing short never completes a lesson, and marking a script filmed never gives a client access.</p>${note}${body}`;
}
export async function boardGet(req,db,render,kit){
 const u=new URL(req.url),wanted=u.searchParams.get("card");
 if(wanted!==null){
  const at=wanted.indexOf(":"),type=wanted.slice(0,at),row=Object.values(FILTERED).includes(type)?await readRecord(db,type,wanted.slice(at+1)):null;
  return row?json(200,{ok:true,task:await oneTask(req,db,row,type,kit)}):json(404,{error:"missing"});
 }
 const saved=cookieParams(req),explicit=hasState(u.searchParams);
 const params=explicit?u.searchParams:saved;
 const tab=u.searchParams.has("tab")?u.searchParams.get("tab"):"scripts";
 const name=kit.TABS.some(([k])=>k===tab)?tab:"scripts",type=FILTERED[name];
 if(!type)return null;
 const cfg=kit.BOARDS[type],s=readState(params,name,cfg.stages);
 const show=u.searchParams.get("show")==="all"?Infinity:Math.max(LANE_SIZE,Math.min(100000,Math.floor(Number(u.searchParams.get("show"))||LANE_SIZE)));
 const here=stateUrl(s,{show:u.searchParams.get("show")?String(show===Infinity?"all":show):""});
 const rows=await loadEvery(db,type),stageOf=r=>kit.stageOf(r,cfg);
 let main="",slots=null;
 if(s.tab==="scripts"){
  const [hooks,videos]=s.view==="coverage"?await Promise.all([loadEvery(db,"hook"),loadEvery(db,"video")]):[[],[]];
  slots=coverage(rows.map(record=>({record,stage:stageOf(record)})),[...hooks,...videos]);
 }
 if(s.view==="coverage")main=coveragePage(slots,s);
 else{
  const clean=({raw,...r})=>r,inScope=rows.filter(r=>matches(clean(r),s,stageOf(r)));
  let picks=[],drafts=[];
  if(slots){
   const scope=s.status?rows.filter(r=>matches(clean(r),{...s,status:""},"")):inScope,at=(...st)=>scope.filter(r=>st.includes(stageOf(r))).map(record=>({record}));
   picks=pickToFilm(at("READY TO FILM"),slots);
   if(!picks.length)drafts=pickToFilm(at("DRAFT","NEEDS REVISION"),slots);
  }
  const lanes=s.view==="film"?[]:cfg.stages.map(([key,label])=>{const all=inScope.filter(r=>stageOf(r)===key);return {key,label,all,shown:all.slice(0,show)};});
  const visible=[...new Set([...lanes.flatMap(l=>l.shown),...picks.map(p=>p.record),...drafts.map(p=>p.record)])];
  const sources=await linkedSources(db,visible.map(clean),type,kit);
  const cards=(list,opts)=>Promise.all(list.map(r=>card(req,r,type,sources,kit,here,opts)));
  if(slots){
   const strip=await cards((picks.length?picks:drafts).map(p=>p.record),{film:true});
   main+=missingLine(slots,s)+`<section class="cb-film" aria-label="Film today"><h2>Film today</h2>${picks.length?"":`<p class="pipe-empty">Nothing here is ready to film.${drafts.length?" These drafts are closest.":""}</p>`}<div class="cb-strip"${picks.length?"":" data-drafts"}>${strip.join("")}</div></section>`;
  }
  if(s.view!=="film"){
   const hidden=lanes.some(l=>l.shown.length<l.all.length);
   const exports=!inScope.length?"":hidden?`<p class="rec-export"><a href="${e(stateUrl(s,{show:"all"}))}">Show all ${inScope.length} to copy or download them</a></p>`:`<div class="rec-export"><button type="button" data-records-export="copy">Copy all</button><button type="button" data-records-export="csv" data-file="${e(s.tab)}">Download CSV</button></div>`;
   const cols=await Promise.all(lanes.map(async l=>`<section class="pipe-lane" aria-label="${e(l.label)}" data-drop-stage="${e(l.key)}"><h2>${e(l.label)} <span class="pipe-count">${l.all.length}</span></h2>${(await cards(l.shown)).join("")||`<p class="pipe-empty">${e(cfg.empty)}</p>`}${l.shown.length<l.all.length?`<a href="${e(stateUrl(s,{show:String(show+LANE_SIZE)}))}">Show more</a>`:""}</section>`));
   main+=`<p class="pipe-help">${e(cfg.help.replace(/ handle, or open it.*/," handle, or open it to choose a stage."))}</p>${exports}<div class="pipe-board rec-board" style="grid-template-columns:repeat(${cfg.stages.length},minmax(230px,1fr))" tabindex="0" aria-label="${e(cfg.label)} board">${cols.join("")}</div>`;
  }
 }
 const nav=`<div class="pipe-toolbar"><nav class="pipe-tabs" aria-label="Content section">${kit.TABS.map(([k,l])=>`<a ${k===s.tab?'aria-current="page" ':""}href="${e(FILTERED[k]?stateUrl(s,{tab:k,status:"",view:""}):"/admin/content?tab="+k)}">${l}</a>`).join("")}</nav></div>`;
 const contract={programs:PROGRAMS,pillars:PILLARS,roles:ASSET_ROLES,states:CLASSIFICATION_STATES,target:{program:PROGRAMS[s.program]?s.program:"",week:s.week,sub:s.sub}};
 const page=render(`${kit.css}<style>${contentBoardCss}</style><h1>Content</h1>${nav}<div data-content-board="${e(JSON.stringify(contract))}">${toolbar(s,cfg.stages,kit)}${main}</div>`,200,{script:pipelineScript+"\n"+contentBoardScript,youtube:true});
 // Remembered in this owner's browser only. Looking around never writes a record or a job setting.
 if(explicit)page.headers.append("Set-Cookie",`${COOKIE}=${encodeURIComponent(new URL(stateUrl(s),"https://x").search.slice(1))}; Path=/admin/content; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax`);
 return page;
}
// Creators, results, logs, the brief and settings are not tied to a program.
export async function boardNote(req,db,tab,rows){
 const note='<p class="cb-global"><span class="pipe-tag">Global</span> Covers every program. Filters from Scripts, Hooks and Videos don’t apply here.</p>';
 if(tab!=="settings")return note;
 const now=curriculumConfig(rows),has=k=>rows.some(r=>r.key===k),proof=await signAdminForm(req,{action:"curriculum-settings"});
 return `${note}<form method="post" action="/admin/content?tab=settings" class="cb-settings"><h2>Scheduled job controls</h2><p>These change what the content jobs do. Browsing the board never does.</p><input type="hidden" name="op" value="settings"><input type="hidden" name="proof" value="${e(proof)}">${Object.entries(CONFIG).map(([k,c])=>select(k,c.label,c.options,has(k)?now[k]:"",has(k)?"":"Not set")).join("")}<button>Save job controls</button></form>`;
}
export const boardNoteCss=`<style>${contentBoardCss}</style>`;

// ---------- saves ----------
const contained=(patch,row)=>Object.entries(patch).every(([k,v])=>v===null?row[k]===undefined:row[k]===v);
function mappingPatch(f){
 const get=k=>(f.get(k)||"").trim(),state=get("m_state"),universal=state==="universal";
 const {fields,error}=normalizeCurriculum({program_id:universal?"":get("m_program"),week_number:!universal&&get("m_week")?Number(get("m_week")):"",sub_pillar:universal?"":get("m_sub"),asset_role:get("m_role"),classification_state:state});
 if(error)return {error};
 if(state==="confirmed"&&!fields.program_id)return {error:"Choose a program before confirming"};
 const patch=Object.fromEntries(CURRICULUM_FIELDS.filter(k=>k!=="classification_reason").map(k=>[k,fields[k]??null]));
 patch.mapping_locked=get("m_lock")==="1"?true:null;
 return {patch};
}
export async function boardPost(req,db,origin,kit){
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>400000)return null;
 const f=new URLSearchParams(await req.clone().text()),op=f.get("op");
 if(!op)return null;
 if(op==="settings"){
  if(!await verifyAdminForm(req,f.get("proof"),"curriculum-settings"))return null;
  for(const [key,c] of Object.entries(CONFIG)){
   const value=f.get(key);
   if(!c.options.some(([o])=>o===value))continue;
   const row=await readRecord(db,"config",key),field=configField(row);
   // A job can treat "not set" and "off" differently, so an explicit choice is always stored.
   if(!row||curriculumConfig([row])[key]!==value)await writeRecord(db,"config",key,{[field]:value});
  }
  return new Response(null,{status:303,headers:{Location:"/admin/content?tab=settings","Cache-Control":"no-store"}});
 }
 const p=await verifyAdminForm(req,f.get("proof"),"record-script"),type=p?.rec;
 if(!p||!Object.values(FILTERED).includes(type))return json(403,{error:"expired"});
 const row=await readRecord(db,type,p.key);
 if(!row)return json(404,{error:"missing",message:"This card no longer exists."});
 const reply=async(record,kind=type)=>json(200,{ok:true,task:await oneTask(req,db,record,kind,kit)});
 if(op==="repackage")return repackage(f,db,row,type,kit,reply);
 if(op!=="save")return json(400,{error:"invalid",message:"Unknown action."});
 const patch={},cfg=kit.BOARDS[type];
 for(const [name,label,keys] of mineFields(type,kit))if(f.has("f_"+name)){
  const value=f.get("f_"+name).replace(/\r\n/g,"\n").trim(),field=firstField(row,keys)||keys[0];
  if(value.length>8000)return json(400,{error:"invalid",message:label+" is over 8,000 characters."});
  if(value!==text(row[field]))patch[field]=typeof row[field]==="number"&&value!==""&&Number.isFinite(Number(value))?Number(value):value;
 }
 if(f.has("stage")){
  if(!cfg.stages.some(([k])=>k===f.get("stage")))return json(400,{error:"invalid",message:"Unknown stage."});
  patch[cfg.field]=f.get("stage");
 }
 if(f.has("m_state")){const m=mappingPatch(f);if(m.error)return json(400,{error:"invalid",message:m.error+"."});Object.assign(patch,m.patch);}
 if(f.has("pinned"))patch.film_pinned=f.get("pinned")==="1"?true:null;
 if(f.has("client_url")){
  const url=f.get("client_url").trim();
  if(url&&!/^https:\/\/[^\s]{1,500}$/.test(url))return json(400,{error:"invalid",message:"Use a full https link for the client video."});
  patch.client_asset_url=url||null;patch.client_asset_reviewed=url&&f.get("client_reviewed")==="1"?true:null;
 }
 if(!/^[a-f0-9]{24}$/.test(f.get("revision")||""))return json(400,{error:"invalid",message:"Reload this card and try again."});
 // Every word sent is already what is saved, for example a retry after a lost reply.
 if(contained(patch,row))return reply(row);
 const done=await writeRecord(db,type,p.key,patch,{revision:f.get("revision")});
 const now=await readRecord(db,type,p.key);
 if(done.ok||(now&&contained(patch,now)))return reply(now);
 return json(409,{error:"conflict",...(now?{task:await oneTask(req,db,now,type,kit)}:{})});
}
async function repackage(f,db,source,type,kit,reply){
 const id=f.get("draft_id")||"";
 if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))return json(400,{error:"invalid",message:"Start the draft again."});
 const get=k=>(f.get(k)||"").replace(/\r\n/g,"\n").trim();
 const words={title:get("title"),spoken_hook:get("opening"),on_screen_hook:get("on_screen"),hook_pattern:get("pattern"),adaptation_note:get("note")};
 if(!words.title||!words.spoken_hook)return json(400,{error:"invalid",message:"Add a title and an opening line."});
 if(Object.values(words).some(v=>v.length>2000))return json(400,{error:"invalid",message:"Keep each field under 2,000 characters."});
 const m=f.get("m_program")?mappingPatch(f):{patch:{}};
 if(m.error)return json(400,{error:"invalid",message:m.error+"."});
 const from=type+":"+source.key;
 const links=type==="hook"?{source_hook_id:source.key}:type==="video"?{source_video_id:source.key,source_url:text(source.direct_video_url)}:{source_hook_id:kit.linkKey(source.source_hook_id),script_id:source.key};
 const fields=Object.fromEntries(Object.entries({...words,...links,...m.patch,status:"DRAFT",repackaged_from:from}).filter(([,v])=>v!==null&&v!==""));
 // The draft's key comes from the form it was started in, so a second tap or a retry finds the first draft.
 const key="REPACK-"+id,done=await writeRecord(db,"script",key,fields,{revision:"new"});
 const row=await readRecord(db,"script",key);
 if(!done.ok&&row?.repackaged_from!==from)return json(409,{error:"invalid",message:"Start the draft again."});
 return reply(row,"script");
}
