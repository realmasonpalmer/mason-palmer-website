// The filtered Content board: programs, weeks, Film today and lesson coverage.
// Off unless PRACTICE_CONTENT_CURRICULUM is "enabled". With it off, /admin/content
// renders exactly as before from the same records. Everything here is owner-only;
// nothing on this page reaches a client.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {pipelineScript} from "./admin-lead-pipelines.mjs";
import {loadEvery,readRecord,revisionOf,writeRecord} from "./job-record-store.mjs";
import {PROGRAMS,PILLARS,SUB_PILLARS,ASSET_ROLES,CLASSIFICATION_STATES,CURRICULUM_FIELDS,OWNER_FIELDS,PLACEMENT_FIELDS,CONFIG,
 humanize,pillarOf,pillarForWeek,lessonId,lessonTitle,normalizeCurriculum,readCurriculum,programBucket,coverage,slotMissing,pickToFilm,configField,curriculumConfig} from "./content-curriculum.mjs";
import {spinScript,IDEA_LIMIT,splitBeats} from "./content-spin.mjs";
import {CAPTURE_LIMIT,originals,shortlist,matchIdea} from "./content-match.mjs";
import {MISSING_TRANSCRIPT,resolveTranscript,transcriptState} from "./content-transcript.mjs";
import {contentBoardCss,contentBoardScript} from "./content-board-ui.mjs";
import {flowNav,flowNote,RESEARCH} from "./content-flow.mjs";
import {courseUploadScript} from "./course-ui.mjs";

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
 if(s.sub)s.pillar=pillarOf(s.sub);
 if(s.pillar&&s.week&&!PILLARS[s.pillar].weeks.includes(Number(s.week)))s.week="";
 return s;
}
function stateUrl(s,change={}){
 const next={...s,...change},p=new URLSearchParams({tab:next.tab,program:next.program});
 for(const k of STATE_KEYS.slice(1))if(next[k]&&!(k==="view"&&next[k]==="board")&&!(k==="area"&&next.program!=="neck_shoulders"))p.set(k,next[k]);
 if(next.show)p.set("show",next.show);
 return "/admin/content?"+p;
}
const hasState=params=>STATE_KEYS.some(k=>k!=="view"&&params.has(k));
// What carries from screen to screen: the program, the sub-pillar and the method. Nothing hidden follows along.
const base=s=>({tab:s.tab,program:s.program,pillar:s.pillar,sub:s.sub,view:s.view});
const cookieParams=req=>{
 const raw=(req.headers.get("Cookie")||"").split(/;\s*/).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||"";
 try{return new URLSearchParams(decodeURIComponent(raw));}catch{return new URLSearchParams();}
};
// After a plain form save, go back to the same filtered view.
export function boardReturn(u){
 const tab=u.searchParams.get("tab");
 if(!hasState(u.searchParams)&&!u.searchParams.has("view")||!FILTERED[tab])return "";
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
const placeText=m=>[m.week_number?"Lesson "+m.week_number:"",m.sub_pillar?humanize(m.sub_pillar):m.pillar?PILLARS[m.pillar].label:""].filter(Boolean).join(" · ")||(PROGRAMS[m.program_id]?.label||"");

async function boardTask(req,r,raw,type,sources,kit){
 const cfg=kit.BOARDS[type],stage=kit.stageOf(r,cfg),m=readCurriculum(r);
 const hook=type==="script"?sources.hooks.get(kit.linkKey(r.source_hook_id)):type==="hook"?r:null;
 const videoKey=type==="video"?r.key:kit.linkKey(hook?.source_video_id)||kit.linkKey(hook?.video_id)||kit.linkKey(r.source_video_id);
 const video=type==="video"?r:sources.videos.get(videoKey);
 // A linked source always shows, whatever program it is filed under.
 const own=type==="script"?Object.fromEntries(Object.entries(r).filter(([k])=>/^(original_|source_|visual_opening$)/.test(k))):r;
 const orig=(...keys)=>{for(const from of [own,hook,video]){const k=firstField(from,keys);if(k)return text(from[k]);}return "";};
 const heard=transcriptState(own,hook,video,r);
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
  ["Full original script",heard.state==="full"?heard.text:sections.find(([k])=>k==="Original script")?.[1]||heard.text],
  ["Transcript note",heard.state==="full"?"":heard.state==="summary"?"Only a summary was saved, not the full spoken script. Paste the transcript before making a new version.":"No transcript was saved. Paste the original script before making a new version."],
 ];
 if(type!=="script")for(const k of ["creator","creator_handle","visual_opening","original_spoken_hook","original_on_screen_hook","hook_verification_method","source_notes","notes","psychological_mechanism","beats","views","outlier_ratio","source_url"])shown.add(k);
 const title=cfg.title(r);
 return {kind:"record",record:type,id:r.key,name:title,detail:"",stage,next:"Open",url:/^https:\/\/[^\s]+$/.test(r[cfg.url]||"")?r[cfg.url]:"",source,sections,board:{
  revision:await revisionOf(raw),proof:await signAdminForm(req,{action:"record-script",key:r.key,rec:type}),
  stages:cfg.stages,original,mine,fields:fields.map(([k,l])=>[k,l]),place:placeText(m),badge:badge(m),
  map:{...Object.fromEntries([...PLACEMENT_FIELDS,"asset_role","classification_state","classification_reason"].map(k=>[k,m[k]??""])),locked:m.mapping_locked===true,invalid:m.invalid||""},
  pattern:orig("hook_pattern","hook_formula","hook_type","hook_category"),pinned:r.film_pinned===true,transcript:heard.state,
  client:{url:text(r.client_asset_url),reviewed:r.client_asset_reviewed===true},
  links:[hook&&type!=="hook"?"Hook "+kit.linkKey(r.source_hook_id):"",video&&type!=="video"?"Video “"+kit.BOARDS.video.title({...video,key:videoKey})+"”":""].filter(Boolean),
  extra:[...Object.entries(r).filter(([k,v])=>!shown.has(k)&&text(v)).map(([k,v])=>[humanize(k),text(v)]),...(type==="video"?[["Video ID",r.key]]:[])],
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
 const opening=film?b.mine.spoken_hook||b.mine.script.split("\n")[0]:type==="video"?t.source?.facts||"":"";
 const meta=[type==="script"?runtimeText(b.mine.runtime):"",b.place].filter(Boolean).join(" · "),review=b.badge==="Needs review";
 const forms=kit.cardForms(r,type,sources,b.proof,here);
 const open=film==="next"?`<button type="button" class="kanban-card-toggle cb-primary" data-kanban-toggle aria-haspopup="dialog">Open script</button>`:"";
 const arrow=open?"":`<button type="button" class="kanban-card-toggle kanban-card-open" data-kanban-toggle aria-haspopup="dialog" aria-label="Open ${e(t.name)}"><span class="kanban-chevron" aria-hidden="true">›</span></button>`;
 return `<article class="pipe-card rec-card cb-card" data-lead-card data-kanban-inline${film?` data-film="${film}"`:' draggable="true"'} data-task="${e(JSON.stringify(t))}"><h3 class="kanban-card-heading"><span class="kanban-card-title">${e(t.name)}</span>${arrow}</h3>${opening?`<p class="cb-opening">${e(opening.slice(0,180))}</p>`:""}${meta||b.pinned||review?`<p class="cb-meta">${e(meta)}${b.pinned?' <span class="pipe-tag">Pinned</span>':""}${review?' <span class="pipe-tag">Needs review</span>':""}</p>`:""}${open}<template data-kanban-content>${forms}</template></article>`;
}

// ---------- page ----------
const option=(v,l,on)=>`<option value="${e(v)}"${on?" selected":""}>${e(l)}</option>`;
const select=(name,label,options,value,empty)=>`<label>${e(label)}<select name="${name}">${empty?option("",empty,!value):""}${options.map(([k,l])=>option(k,l,k===value)).join("")}</select></label>`;
// The shared menu, keeping the program and pillar in view.
const stepOf=(tab,s)=>RESEARCH.some(([k])=>k===tab)?"research":tab!=="scripts"?tab:s?.view==="film"?"film":"scripts";
export function boardNav(tab,s=null){
 const at=s&&((t,view)=>stateUrl(base(s),{tab:t,view:view||"board"}));
 return flowNav(stepOf(tab,s),{program:s?.program||"",...(at?{at}:{})});
}
export const boardSub=(tab,s=null)=>flowNote(tab,s?.view,s?(t,view)=>stateUrl(base(s),{tab:t,view:view||"board"}):undefined);
// Two quick choices on every screen: which program, then which sub-pillar.
// On screen: Program > Sub-pillar > Method. The saved fields keep the names the jobs use: program_id, pillar, sub_pillar.
const lessonProgram=s=>PROGRAMS[s.program]?s.program:Object.keys(PROGRAMS)[0];
function programPick(s){
 const lessons=s.view==="coverage",now=lessons?lessonProgram(s):s.program;
 return `<nav class="cb-seg" aria-label="Program">${[...(lessons?[]:[["all","All"]]),...Object.entries(PROGRAMS).map(([k,p])=>[k,p.label]),...(lessons?[]:[["unassigned","Unassigned"]])].map(([k,l])=>`<a ${k===now?'aria-current="true" ':""}href="${e(stateUrl(base(s),{program:k,...(k==="unassigned"?{pillar:"",sub:""}:{})}))}">${e(l)}</a>`).join("")}</nav>`;
}
const pillarTabs=(s,now,list,note=()=>"")=>`<nav class="cb-tabs" aria-label="Sub-pillar" data-count="${list.length}">${list.map(([k,l])=>`<a ${k===now?'aria-current="true" ':""}href="${e(stateUrl(base(s),{pillar:k,sub:""}))}"><b>${e(l)}</b>${note(k)}</a>`).join("")}</nav>`;
// Every method, or just the ones in the chosen sub-pillar.
const methodPick=s=>`<nav class="cb-methods" aria-label="Method">${[["","All methods"],...(s.pillar?PILLARS[s.pillar].subs:SUB_PILLARS).map(k=>[k,humanize(k)])].map(([k,l])=>`<a ${k===s.sub?'aria-current="true" ':""}href="${e(stateUrl(base(s),{sub:k}))}">${e(l)}</a>`).join("")}</nav>`;
const pillarList=Object.entries(PILLARS).map(([k,p])=>[k,p.label]);
// Only a link from a lesson, or a search, narrows further. It always says so and clears in one tap.
function narrowed(s,stages){
 const names=[s.area&&humanize(s.area),s.week&&"Lesson "+s.week,s.role&&humanize(s.role),s.status&&stages.find(([k])=>k===s.status)?.[1],s.q&&"“"+s.q+"”"].filter(Boolean);
 if(s.program==="universal")names.unshift("Works for both programs");
 return names.length?`<p class="cb-narrowed">Showing ${names.map(e).join(", ")} <a href="${e(stateUrl(base(s),s.program==="universal"?{program:"all"}:{}))}">Clear</a></p>`:"";
}
const searchBox=s=>`<form method="get" action="/admin/content" class="cb-search" role="search"><input type="hidden" name="tab" value="${e(s.tab)}"><input type="hidden" name="program" value="${e(s.program)}">${s.pillar?`<input type="hidden" name="pillar" value="${e(s.pillar)}">`:""}${s.sub?`<input type="hidden" name="sub" value="${e(s.sub)}">`:""}<input type="search" name="q" value="${e(s.q)}" maxlength="100" placeholder="Search ${e(s.tab)}" aria-label="Search ${e(s.tab)}"></form>`;
const counts=(slots,program)=>{
 const mine=[...slots.values()].filter(x=>!PROGRAMS[program]||x.program_id===program);
 return {mine,filmed:mine.filter(x=>x.state==="filmed").length,ready:mine.filter(x=>x.clientReady).length,next:mine.filter(slotMissing).sort((a,b)=>a.week_number-b.week_number)[0]};
};
const STATE_LABEL={empty:"Not started",draft:"Draft",approved:"Ready to film",filmed:"Filmed"};
// Sub-pillar tabs, then the methods in it, then its weeks.
function lessonsPage(slots,s){
 const program=lessonProgram(s),mine=[...slots.values()].filter(x=>x.program_id===program);
 const next=counts(slots,program).next,pillar=s.pillar||(s.week?pillarForWeek(Number(s.week)):next?next.pillar:"listen");
 const done=list=>list.filter(x=>x.state==="filmed").length;
 const tabs=pillarTabs(s,pillar,pillarList,k=>{const list=mine.filter(x=>x.pillar===k);return `<span>${done(list)} of ${list.length} filmed</span>`;});
 const week=x=>{
  const extra=x.proposed?x.proposed+" suggested, not counted":"";
  return `<li data-slot="${x.slot_id}" data-state="${x.state}"><a href="${e(stateUrl({tab:"scripts",program:x.program_id},{week:String(x.week_number),sub:x.sub_pillar}))}"><span><b>${e(x.title||lessonTitle(x.program_id,x.week_number))}</b><small>Lesson ${x.week_number}${extra?" · "+extra:""}</small></span><span class="cb-state" data-state="${x.state}">${x.clientReady?"Client-ready":STATE_LABEL[x.state]}</span></a>${x.sources?`<a class="cb-hooks" href="${e(stateUrl({tab:"hooks",program:x.program_id},{week:String(x.week_number),sub:x.sub_pillar}))}">${x.sources} source${x.sources===1?"":"s"}</a>`:""}</li>`;
 };
 return `${tabs}<section class="cb-lessons" aria-label="${e(PROGRAMS[program].label)} lessons">${PILLARS[pillar].subs.map(sub=>{
  const list=mine.filter(x=>x.sub_pillar===sub).sort((a,b)=>a.week_number-b.week_number);
  return `<details${sub===s.sub?" open":""}><summary><b>${e(humanize(sub))}</b><span>${done(list)} of ${list.length}</span></summary><ul>${list.map(week).join("")}</ul></details>`;
 }).join("")}</section>`;
}
// Say it, get a card. It sits first on Film and Scripts, so it is there the moment Content opens.
const captureProof=req=>signAdminForm(req,{action:"content-capture"});
const captureBox=proof=>`<form class="cb-capture" data-capture data-proof="${e(proof)}"><label for="cb-capture-idea">What do you want to film?</label><textarea id="cb-capture-idea" rows="3" maxlength="${CAPTURE_LIMIT}" placeholder="Talk it out: the video style, the move, and who it’s for."></textarea><div class="cb-capture-row"><button type="button" data-capture-talk hidden>Talk</button><button class="cb-primary" data-capture-go>Make my card</button></div><p role="status"></p></form>`;
export async function boardGet(req,db,render,kit){
 const u=new URL(req.url),wanted=u.searchParams.get("card");
 // Signed forms last ten minutes, and this box can sit open far longer.
 if(u.searchParams.has("capture"))return json(200,{ok:true,proof:await captureProof(req)});
 if(wanted!==null){
  const at=wanted.indexOf(":"),type=wanted.slice(0,at),row=Object.values(FILTERED).includes(type)?await readRecord(db,type,wanted.slice(at+1)):null;
  return row?json(200,{ok:true,task:await oneTask(req,db,row,type,kit)}):json(404,{error:"missing"});
 }
 // The program and pillar are remembered; the screen is not. Opening Content always starts on Film.
 const explicit=hasState(u.searchParams),params=explicit?u.searchParams:new URLSearchParams([...cookieParams(req)].filter(([k])=>["program","pillar"].includes(k)));
 if(!explicit)params.set("view",u.searchParams.get("view")||(u.searchParams.has("tab")?"board":"film"));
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
 if(s.view==="coverage")main=lessonsPage(slots,s);
 else{
  const clean=({raw,...r})=>r,inScope=rows.filter(r=>matches(clean(r),s,stageOf(r)));
  let picks=[],drafts=[];
  if(s.view==="film"){
   const scope=s.status?rows.filter(r=>matches(clean(r),{...s,status:""},"")):inScope,at=(...st)=>scope.filter(r=>st.includes(stageOf(r))).map(record=>({record}));
   picks=pickToFilm(at("READY TO FILM"),slots,4);
   if(!picks.length)drafts=pickToFilm(at("DRAFT","NEEDS REVISION"),slots,4);
  }
  const lanes=s.view==="film"?[]:cfg.stages.map(([key,label])=>{const all=inScope.filter(r=>stageOf(r)===key);return {key,label,all,shown:all.slice(0,show)};});
  const visible=[...new Set([...lanes.flatMap(l=>l.shown),...picks.map(p=>p.record),...drafts.map(p=>p.record)])];
  const sources=await linkedSources(db,visible.map(clean),type,kit);
  const cards=(list,opts)=>Promise.all(list.map(r=>card(req,r,type,sources,kit,here,opts)));
  if(s.view==="film"){
   const [first,...later]=(picks.length?picks:drafts).map(p=>p.record),c=counts(slots,s.program),ready=inScope.filter(r=>stageOf(r)==="READY TO FILM").length;
   const row=async(list,film)=>(await cards(list,{film})).join("");
   main+=first?`<div class="cb-hero"${picks.length?"":" data-drafts"}><p class="cb-eyebrow">${picks.length?"Film next":"Nothing is ready to film. This draft is closest."}</p>${await row([first],"next")}</div>${later.length?`<h2 class="cb-later">${picks.length?"After that":"Other drafts"}</h2><div class="cb-rows">${await row(later,"later")}</div>`:""}`:`<div class="cb-hero"><p class="cb-eyebrow">Nothing to film</p><p>No ready or draft scripts here yet.</p></div>`;
   main+=`<p class="cb-quiet"><a href="${e(stateUrl(s,{view:"",status:""}))}">${ready>1?`See all ${ready} ready scripts`:"See all scripts"}</a> · <a href="${e(stateUrl(s,{view:"coverage",area:""}))}">${c.filmed} of ${c.mine.length} lessons filmed</a></p>`;
  }
  if(s.view!=="film"){
   const hidden=lanes.some(l=>l.shown.length<l.all.length);
   const exports=!inScope.length?"":hidden?`<p class="rec-export"><a href="${e(stateUrl(s,{show:"all"}))}">Show all ${inScope.length} to copy or download them</a></p>`:`<div class="rec-export"><button type="button" data-records-export="copy">Copy all</button><button type="button" data-records-export="csv" data-file="${e(s.tab)}">Download CSV</button></div>`;
   const cols=await Promise.all(lanes.map(async l=>`<section class="pipe-lane" aria-label="${e(l.label)}" data-drop-stage="${e(l.key)}"><h2>${e(l.label)} <span class="pipe-count">${l.all.length}</span></h2>${(await cards(l.shown)).join("")||'<p class="pipe-empty">None</p>'}${l.shown.length<l.all.length?`<a href="${e(stateUrl(s,{show:String(show+LANE_SIZE)}))}">Show more</a>`:""}</section>`));
   main+=`<div class="pipe-board rec-board" style="grid-template-columns:repeat(${cfg.stages.length},minmax(230px,1fr))" tabindex="0" aria-label="${e(cfg.label)} board">${cols.join("")}</div>${exports}`;
  }
 }
 const top=`<h1>Content</h1>${s.tab==="scripts"&&s.view!=="coverage"?captureBox(await captureProof(req)):""}<div class="cb-bar">${boardNav(s.tab,s)}${programPick(s)}</div>${boardSub(s.tab,s)}${s.view==="coverage"||s.program==="unassigned"?"":pillarTabs(s,s.pillar,[["","All"],...pillarList])+methodPick(s)}${s.view==="coverage"?"":narrowed(s,cfg.stages)}${s.tab==="scripts"?"":searchBox(s)}`;
 const contract={programs:PROGRAMS,pillars:PILLARS,roles:ASSET_ROLES,states:CLASSIFICATION_STATES,target:{program:PROGRAMS[s.program]?s.program:"",pillar:s.pillar,week:s.week,sub:s.sub}};
 const page=render(`${kit.css}<style>${contentBoardCss}</style><div class="cb-page" data-content-board="${e(JSON.stringify(contract))}">${top}${main}</div>`,200,{script:pipelineScript+"\n"+courseUploadScript+"\n"+contentBoardScript,youtube:true,stream:true});
 // Remembered in this owner's browser only. Looking around never writes a record or a job setting.
 if(explicit)page.headers.append("Set-Cookie",`${COOKIE}=${encodeURIComponent(new URL(stateUrl(base(s)),"https://x").search.slice(1))}; Path=/admin/content; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax`);
 return page;
}
// Creators, results, logs, the brief and settings are not tied to a program.
const ABOUT={brief:"Notes the content jobs write for each other. You don’t need to read or approve anything here.",runs:"What each scheduled job did. Look here only if something seems off."};
export async function boardNote(req,db,tab,rows){
 if(ABOUT[tab])return `<p class="cb-meta">${ABOUT[tab]}</p>`;
 if(tab!=="settings")return "";
 const now=curriculumConfig(rows),has=k=>rows.some(r=>r.key===k),proof=await signAdminForm(req,{action:"curriculum-settings"});
 return `<form method="post" action="/admin/content?tab=settings" class="cb-settings"><h2>Scheduled job controls</h2><p>These change what the content jobs do. Browsing the board never does.</p><input type="hidden" name="op" value="settings"><input type="hidden" name="proof" value="${e(proof)}">${Object.entries(CONFIG).map(([k,c])=>select(k,c.label,c.options,has(k)?now[k]:"",has(k)?"":"Not set")).join("")}<button>Save job controls</button></form>`;
}
export const boardNoteCss=`<style>${contentBoardCss}</style>`;

// ---------- saves ----------
const contained=(patch,row)=>Object.entries(patch).every(([k,v])=>v===null?row[k]===undefined:row[k]===v);
function mappingPatch(f){
 const get=k=>(f.get(k)||"").trim(),state=get("m_state"),universal=state==="universal";
 const {fields,error}=normalizeCurriculum({program_id:universal?"":get("m_program"),pillar:universal?"":get("m_pillar"),week_number:!universal&&get("m_week")?Number(get("m_week")):"",sub_pillar:universal?"":get("m_sub"),asset_role:get("m_role"),classification_state:state});
 if(error)return {error};
 if(state==="confirmed"&&!fields.program_id)return {error:"Choose a program before confirming"};
 const patch=Object.fromEntries(CURRICULUM_FIELDS.filter(k=>k!=="classification_reason").map(k=>[k,fields[k]??null]));
 patch.mapping_locked=get("m_lock")==="1"?true:null;
 return {patch};
}
export async function boardPost(req,db,origin,kit,env={}){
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
 if(op==="capture"){
  if(!await verifyAdminForm(req,f.get("proof"),"content-capture"))return json(403,{error:"expired"});
  return capture(req,f,db,kit,env);
 }
 const p=await verifyAdminForm(req,f.get("proof"),"record-script"),type=p?.rec;
 if(!p||!Object.values(FILTERED).includes(type))return json(403,{error:"expired"});
 const row=await readRecord(db,type,p.key);
 if(!row)return json(404,{error:"missing",message:"This card no longer exists."});
 const reply=async(record,kind=type)=>json(200,{ok:true,task:await oneTask(req,db,record,kind,kit)});
 if(op==="repackage")return repackage(f,db,row,type,kit,reply);
 if(op==="spin")return spin(f,db,row,type,kit,reply,await oneTask(req,db,row,type,kit),env);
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
// A new card points back at what it came from, so its original clip still shows.
const linksTo=(source,type,kit)=>type==="hook"?{source_hook_id:source.key}:type==="video"?{source_video_id:source.key,source_url:text(source.direct_video_url)}:{source_hook_id:kit.linkKey(source.source_hook_id),script_id:source.key};
async function repackage(f,db,source,type,kit,reply){
 const id=f.get("draft_id")||"";
 if(!DRAFT_ID.test(id))return json(400,{error:"invalid",message:"Start the draft again."});
 const get=k=>(f.get(k)||"").replace(/\r\n/g,"\n").trim();
 const words={title:get("title"),spoken_hook:get("opening"),on_screen_hook:get("on_screen"),hook_pattern:get("pattern"),adaptation_note:get("note")};
 if(!words.title||!words.spoken_hook)return json(400,{error:"invalid",message:"Add a title and an opening line."});
 if(Object.values(words).some(v=>v.length>2000))return json(400,{error:"invalid",message:"Keep each field under 2,000 characters."});
 const m=f.get("m_program")?mappingPatch(f):{patch:{}};
 if(m.error)return json(400,{error:"invalid",message:m.error+"."});
 const from=type+":"+source.key;
 const links=linksTo(source,type,kit);
 const fields=Object.fromEntries(Object.entries({...words,...links,...m.patch,status:"DRAFT",repackaged_from:from}).filter(([,v])=>v!==null&&v!==""));
 // The draft's key comes from the form it was started in, so a second tap or a retry finds the first draft.
 const key="REPACK-"+id,done=await writeRecord(db,"script",key,fields,{revision:"new"});
 const row=await readRecord(db,"script",key);
 if(!done.ok&&row?.repackaged_from!==from)return json(409,{error:"invalid",message:"Start the draft again."});
 return reply(row,"script");
}

const DRAFT_ID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const NO_KEY="AI isn’t connected yet. Add ANTHROPIC_API_KEY as a secret in Cloudflare.";
// What Claude is told about an original. Its creator is never named.
const originalWords=(task,type,transcript="")=>{
 const b=task.board;
 return [...b.original.filter(([k,v])=>v&&!["Creator","Spoken line check","Full original script","Transcript note"].includes(k)),...(transcript?[["Full original script",transcript]]:[]),...(b.pattern?[["Hook pattern",b.pattern]]:[]),...(type==="script"?[]:[["Title",task.name]])];
};
async function sourceBundle(db,row,type,kit){
 const hook=type==="hook"?row:type==="script"&&kit.linkKey(row.source_hook_id)?await readRecord(db,"hook",kit.linkKey(row.source_hook_id)):null;
 const videoKey=type==="video"?row.key:kit.linkKey(hook?.source_video_id)||kit.linkKey(hook?.video_id)||kit.linkKey(row.source_video_id)||kit.linkKey(row.video_id);
 const video=type==="video"?row:videoKey?await readRecord(db,"video",videoKey):null;
 return {rows:[row,hook,video].filter(Boolean),urls:[row.source_url,row.direct_video_url,hook?.source_url,video?.direct_video_url,video?.source_url].filter(Boolean)};
}
async function originalForSpin(db,row,type,kit,fetcher=fetch){
 const bundle=await sourceBundle(db,row,type,kit);
 return resolveTranscript({...bundle,fetcher});
}
// A dictated idea becomes a filed draft: match it to a saved original, then remake that original.
async function capture(req,f,db,kit,env){
 const id=f.get("draft_id")||"",idea=(f.get("idea")||"").replace(/\r\n/g,"\n").trim();
 if(!DRAFT_ID.test(id))return json(400,{error:"invalid",message:"Reload the page and try again."});
 if(!idea)return json(400,{error:"invalid",message:"Say or type your idea first."});
 if(idea.length>CAPTURE_LIMIT)return json(400,{error:"invalid",message:"That’s a lot. Keep it under 4,000 characters."});
 const key="SPIN-"+id;
 const reply=async row=>json(200,{ok:true,task:await oneTask(req,db,row,"script",kit),note:text(row.match_note)});
 // A retry after a lost reply finds the finished card instead of paying for another.
 const made=await readRecord(db,"script",key);
 if(made)return made.spin_idea===idea?reply(made):json(409,{error:"invalid",message:"Reload the page and try again."});
 if(!env.ANTHROPIC_API_KEY)return json(503,{error:"setup",message:NO_KEY});
 const [scripts,hooks,videos]=await Promise.all(["script","hook","video"].map(k=>loadEvery(db,k)));
 const list=shortlist(originals({scripts,hooks,videos},{linkKey:kit.linkKey,stageOf:(r,type)=>kit.stageOf(r,kit.BOARDS[type])}),idea);
 if(!list.length)return json(409,{error:"empty",message:"No saved video has its hook or script yet. Add one under Research first."});
 const match=await matchIdea(env.ANTHROPIC_API_KEY,list,idea);
 if(match.error)return json(match.error.status,{error:"ai",message:match.error.message});
 const {type,row}=match.pick,task=await oneTask(req,db,row,type,kit);
 const heard=await originalForSpin(db,row,type,kit);
 if(heard.missing)return json(409,{error:"transcript",message:heard.message||MISSING_TRANSCRIPT});
 // Only the original goes along. An older script made from it is about something else.
 const {fields,error}=await spinScript(env.ANTHROPIC_API_KEY,{original:originalWords(task,type,heard.text),current:[],idea,matched:true,transcript:heard.text,beats:splitBeats(heard.text)});
 if(error)return json(error.status,{error:"ai",message:error.message});
 const note=`${match.fit==="close"?"Matched":"Closest match"}: ${match.reason||"the best fit in your saved videos."} Filed in ${match.where}.`;
 const record=Object.fromEntries(Object.entries({...fields,...linksTo(row,type,kit),...match.place,spin_idea:idea,match_note:note,original_script:heard.text,status:"DRAFT",repackaged_from:type+":"+row.key}).filter(([,v])=>v!==null&&v!==""));
 await writeRecord(db,"script",key,record,{revision:"new"});
 return reply(await readRecord(db,"script",key));
}
async function spin(f,db,source,type,kit,reply,task,env){
 const id=f.get("draft_id")||"",idea=(f.get("idea")||"").replace(/\r\n/g,"\n").trim(),from=type+":"+source.key;
 if(!DRAFT_ID.test(id))return json(400,{error:"invalid",message:"Start again from the card."});
 if(idea.length>IDEA_LIMIT)return json(400,{error:"invalid",message:"Keep your idea under 2,000 characters."});
 // A retry after a lost reply finds the finished card instead of paying for another.
 const key="SPIN-"+id,made=await readRecord(db,"script",key);
 if(made)return made.repackaged_from===from?reply(made,"script"):json(409,{error:"invalid",message:"Start again from the card."});
 if(!env.ANTHROPIC_API_KEY)return json(503,{error:"setup",message:NO_KEY});
 const b=task.board;
 const heard=await originalForSpin(db,source,type,kit);
 if(heard.missing)return json(409,{error:"transcript",message:heard.message||MISSING_TRANSCRIPT});
 const original=originalWords(task,type,heard.text);
 const current=type==="script"?b.fields.map(([k,l])=>[l,b.mine[k]]).filter(([,v])=>v):[];
 const {fields,error}=await spinScript(env.ANTHROPIC_API_KEY,{original,current,idea,transcript:heard.text,beats:splitBeats(heard.text)});
 if(error)return json(error.status,{error:"ai",message:error.message});
 // Filed where the owner already filed the source, or where the owner is looking now.
 const at=readCurriculum(source),sorted=at.classification_state==="confirmed"&&at.program_id;
 const place=sorted?Object.fromEntries(CURRICULUM_FIELDS.filter(k=>k!=="classification_reason"&&at[k]!==undefined).map(k=>[k,at[k]])):mappingPatch(f).patch||{};
 const filed=sorted||place.program_id?{...place,asset_role:"client_lesson",mapping_locked:true}:{};
 const record=Object.fromEntries(Object.entries({...fields,...linksTo(source,type,kit),...filed,...(idea?{spin_idea:idea}:{}),original_script:heard.text,status:"DRAFT",repackaged_from:from}).filter(([,v])=>v!==null&&v!==""));
 await writeRecord(db,"script",key,record,{revision:"new"});
 return reply(await readRecord(db,"script",key),"script");
}
