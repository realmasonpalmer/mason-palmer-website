// /admin/course, the Course portal. Two sides of one course: the owner's view for uploading and
// building it, and a preview of what a member sees. Owner sign-in only; nothing reaches a client.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {PROGRAMS,PILLARS,humanize,lessonTitle,curriculumConfig} from "./content-curriculum.mjs";
import {ensureRecordTables,loadEvery,readRecord,writeRecord} from "./job-record-store.mjs";
import {RHYTHM,ROLES,WEEKS,WEEK_TEXT,placeOf,weekItems,filmNext,progress,hasSession,hasAssessment} from "./course-plan.mjs";
import {ITEM,WEEK,isId,startVideo,uploadDone,addPhoto,readPhoto,advance,playUrl} from "./course-media.mjs";
import {askCourse,undoAsk,QUESTION_LIMIT} from "./course-ask.mjs";
import {weekView,memberWeek,memberLibrary,weeklyEmail,memberCss} from "./course-member.mjs";
import {contentBoardCss} from "./content-board-ui.mjs";
import {courseCss,courseScript,courseUploadScript} from "./course-ui.mjs";
import {scriptStage} from "./job-records.mjs";

export const coursePath="/admin/course";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const json=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const says=(status,message)=>json(status,{ok:false,message});
const proofFor=req=>signAdminForm(req,{action:"course"});
const url=(change={})=>coursePath+"?"+new URLSearchParams(Object.entries(change).filter(([,v])=>v));
const live=x=>x.state!=="removed";
const WAIT={uploading:"Preparing video",transcribing:"Listening to it",filing:"Finding its place"};
// What the page needs to know about one upload. Never the transcript or the storage id.
const publicItem=x=>({id:x.key,state:x.state,label:WAIT[x.state]||"",title:x.title||x.file_name||"Upload",description:x.description||"",media:x.media,role:x.role||"lesson",program_id:x.program_id||"",week_number:x.week_number||"",sub_pillar:x.sub_pillar||"",reason:x.reason||"",problem:x.problem||"",unsure:x.unsure===true,where:x.slot_id?`${PROGRAMS[x.program_id].label} · Week ${x.week_number} · ${humanize(x.sub_pillar)}`:""});

async function load(db){
 const [items,weeks]=await Promise.all([loadEvery(db,ITEM),loadEvery(db,WEEK)]);
 return {items:items.filter(live),texts:new Map(weeks.map(w=>[w.key,w]))};
}
const seg=(label,list)=>`<nav class="cb-seg" aria-label="${e(label)}">${list.map(([l,href,on])=>`<a ${on?'aria-current="true" ':""}href="${e(href)}">${e(l)}</a>`).join("")}</nav>`;

function nextCard(n,big){
 const kind=n.role==="practice"?"Movement":n.role==="lesson"?"Lesson":"Extra video",title=n.card?.title||n.role==="lesson"&&lessonTitle(n.program_id,n.week_number)||`${humanize(n.sub_pillar)} ${n.role==="practice"?"movement":"video"}`;
 const filmed=["FILMED","PUBLISHED"].includes(n.card?.stage);
 const where=`${PROGRAMS[n.program_id].label} · Week ${n.week_number} · ${kind} · ${humanize(n.sub_pillar)}`;
 const action=filmed?`<label class="cb-primary cp-file">Upload the video<input type="file" accept="video/*" data-upload data-card="${e(n.card.key)}"></label>`
  :n.card?`<a class="cb-primary" href="/admin/content?${e(new URLSearchParams({tab:"scripts",program:"all",q:n.card.key}))}">Open script</a>`
  :`<button type="button" class="cb-primary" data-ask="${e(`Write a draft script for ${PROGRAMS[n.program_id].label}, week ${n.week_number}: a ${n.role==="practice"?"movement practice":n.role==="lesson"?"lesson":"video"} using ${humanize(n.sub_pillar).toLowerCase()}. Use the closest match in my library if there is one.`)}">Write the script</button>`;
 return big?`<section class="cb-hero cp-next"><p class="cb-eyebrow">${filmed?"Already filmed. Upload this next":"Make this video next"}</p><h2>${e(title)}</h2><p class="cb-meta">${e(where)}</p><p>${e(n.why)}</p>${action}</section>`
  :`<li><div><b>${e(title)}</b><small>${e(where)}${filmed?" · Filmed, not uploaded":n.card?"":" · No script yet"}</small></div>${action.replace("cb-primary","cp-small")}</li>`;
}
function attention(x){
 const p=publicItem(x),busy=Boolean(p.label);
 return `<li data-item="${e(JSON.stringify(p))}"${busy?" data-busy":""}><button type="button" data-open><b>${e(p.title)}</b><small>${e(busy?p.label+"…":p.state==="placed"?`Best guess: ${p.where}. Tap to check.`:p.problem||"Choose where this goes.")}</small></button></li>`;
}
const itemRow=x=>`<li data-item="${e(JSON.stringify(publicItem(x)))}"><button type="button" data-open><b>${e(x.title||"Untitled")}</b><small>${e([x.media==="photo"?"Photo":ROLES[x.role],humanize(x.sub_pillar)].join(" · "))}</small></button></li>`;
function weekRow(w,items,texts){
 const list=weekItems(items,w.id),t=texts.get(w.id)||{},lessons=list.filter(x=>x.role==="lesson"&&x.media==="video").length,moves=list.filter(x=>x.role==="practice"&&x.media==="video").length;
 const label=PROGRAMS[w.program].label;
 const add=(role,words)=>`<label class="cp-add cp-file">${e(words)}<input type="file" accept="video/*" data-upload data-note="${e(`This is a ${role==="practice"?"movement practice":"lesson"} for ${label}, week ${w.week}. Put it there.`)}"></label>`;
 const often=id=>e(RHYTHM.find(r=>r.id===id).often);
 const box=(k,rows,title,hint)=>`<label>${e(title||WEEK_TEXT[k][0])}${hint?` <small>${hint}</small>`:""}${rows===1?`<input name="${k}" maxlength="${WEEK_TEXT[k][1]}" value="${e(t[k]||(k==="title"?w.title:""))}">`:`<textarea name="${k}" rows="${rows}" maxlength="${WEEK_TEXT[k][1]}">${e(t[k]||"")}</textarea>`}</label>`;
 return `<details class="cp-week" id="${w.id}"><summary><span><b>Week ${w.week}</b> ${e(t.title||w.title)}</span><span class="cb-state"${lessons&&moves?' data-state="filmed"':""}>${lessons&&moves?"Ready":lessons?"Needs a movement":moves?"Needs a lesson":"Empty"}</span></summary><div class="cp-body">
${list.length?`<ul class="cp-list">${list.map(itemRow).join("")}</ul>`:""}<div class="cp-adds">${add("lesson","Add a lesson")}${add("practice","Add a movement")}</div>
<form data-week="${w.id}">${box("title",1)}${box("overview",3)}${box("practice",3,"How to practice",often("practice"))}${box("checkin",2,"Check-in message",often("checkin"))}${hasAssessment(w.week)?box("assessment",3,"Progress assessment",often("assessment")):""}${hasSession(w.week)?`<p class="cb-meta">This is a massage and movement session week.</p>`:""}<div class="cp-row"><button class="cp-small" data-save hidden>Save</button><a href="${e(url({view:"member",program:w.program,week:String(w.week)}))}">See it as a member</a></div></form></div></details>`;
}
async function ownerView(db,program){
 const [{items,texts},scripts,config]=await Promise.all([load(db),loadEvery(db,"script"),loadEvery(db,"config")]);
 const focus=curriculumConfig(config).curriculum_focus,cards=scripts.map(record=>({record,stage:scriptStage(record)}));
 const next=filmNext(items,cards,{focus:PROGRAMS[focus]?focus:"",count:5}),p=progress(items,program);
 const waiting=items.filter(x=>x.state!=="placed"||x.unsure);
 return `<section class="cp-post" aria-label="Post to your course"><textarea id="cp-text" rows="3" maxlength="${QUESTION_LIMIT}" placeholder="What’s on your mind? Add a video, or ask Claude to build something." aria-label="Ask Claude, or describe what you’re uploading"></textarea><ul class="cp-files" hidden></ul><div class="cp-row"><label class="cp-small cp-file">Photo or video<input type="file" accept="video/*,image/*" multiple data-pick></label><button type="button" class="cb-primary" data-send>Send</button></div></section>
<div class="cp-answer" role="status" aria-live="polite" hidden></div>
<div data-live><ul class="cp-list cp-attention" data-attention${waiting.length?"":" hidden"}>${waiting.map(attention).join("")}</ul>
${next[0]?nextCard(next[0],true):""}${next.length>1?`<details class="cp-later"><summary>After that</summary><ol class="cp-list">${next.slice(1).map(n=>nextCard(n)).join("")}</ol></details>`:""}
<div class="cp-course"><h2>Your course</h2>${seg("Program",Object.entries(PROGRAMS).map(([k,x])=>[x.label,url({program:k}),k===program]))}<p class="cb-meta">${p.lessons} of 12 weeks have a lesson. ${p.practices} of 12 have a movement.</p>
${Object.values(PILLARS).map(x=>`<h3>${e(x.label)}</h3>${WEEKS.filter(w=>w.program===program&&x.weeks.includes(w.week)).map(w=>weekRow(w,items,texts)).join("")}`).join("")}</div></div>`;
}
async function memberSide(db,program,week,screen){
 const {items,texts}=await load(db),link={photo:x=>`${coursePath}?photo=${x.key}`},v=weekView({program,week,items,texts});
 const go=(s,w=week)=>url({view:"member",program,week:String(w),...(s==="week"?{}:{screen:s})});
 const nav=`<nav class="mp-nav" aria-label="Member pages">${[["week","This week"],["library","Library"],["email","Weekly email"]].map(([k,l])=>`<a ${k===screen?'aria-current="page" ':""}href="${e(go(k))}">${l}</a>`).join("")}</nav>`;
 let body;
 if(screen==="library")body=memberLibrary(items,program,link);
 else if(screen==="email"){const m=weeklyEmail(v);body=`<p class="mp-eyebrow">Subject</p><h2 class="mp-title">${e(m.subject)}</h2>${m.html}<div class="mp-note"><b>Weekly check-in, by text and email</b><p>${e(m.checkin||"No check-in written yet.")}</p></div>`;}
 else body=memberWeek(v,link);
 const weeks=screen==="library"?"":`<nav class="cp-weeks" aria-label="Week">${week>1?`<a href="${e(go(screen,week-1))}">‹ Week ${week-1}</a>`:"<span></span>"}${week<12?`<a href="${e(go(screen,week+1))}">Week ${week+1} ›</a>`:""}</nav>`;
 return `<div class="cp-preview">${seg("Program",Object.entries(PROGRAMS).map(([k,x])=>[x.label,url({view:"member",program:k,week:String(week),...(screen==="week"?{}:{screen})}),k===program]))}<p class="cb-meta">Preview only. Members can’t sign in yet, and no emails or texts are sent.</p></div><div class="mp" data-member>${nav}${body}</div>${weeks}`;
}

export async function coursePage(req,env,ctx,origin,render){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Course portal</h1><p>Temporarily unavailable.</p>",503);
 await ensureRecordTables(db);
 if(req.method==="POST")return post(req,env,ctx,db,origin);
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 const q=new URL(req.url).searchParams;
 if(q.has("proof"))return json(200,{ok:true,proof:await proofFor(req)});
 if(q.has("photo")){
  const bytes=isId(q.get("photo"))?await readPhoto(db,q.get("photo")):null;
  return bytes?new Response(bytes,{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, max-age=86400","X-Content-Type-Options":"nosniff"}}):says(404,"No photo");
 }
 if(q.has("play")){
  const item=isId(q.get("play"))?await readRecord(db,ITEM,q.get("play")):null;
  if(!item||item.media!=="video"||!live(item)||!env.STREAM)return says(404,"That video isn’t available.");
  try{const {player,poster}=await playUrl(env,item);return json(200,{ok:true,player,poster});}catch{return says(502,"That video can’t play right now.");}
 }
 const program=PROGRAMS[q.get("program")]?q.get("program"):"neck_shoulders",member=q.get("view")==="member";
 const week=Math.min(12,Math.max(1,Math.floor(Number(q.get("week")))||1)),screen=["library","email"].includes(q.get("screen"))?q.get("screen"):"week";
 const main=member?await memberSide(db,program,week,screen):await ownerView(db,program);
 const data={programs:PROGRAMS,pillars:PILLARS,roles:ROLES};
 return render(`<style>${contentBoardCss}${courseCss}${memberCss}</style><div class="cp" data-course="${e(JSON.stringify(data))}"><div class="cb-bar"><h1>Course portal</h1>${seg("View",[["My view",url({program}),!member],["Member view",url({view:"member",program}),member]])}</div>${main}</div>`,200,{script:courseUploadScript+"\n"+courseScript,stream:true});
}

async function post(req,env,ctx,db,origin){
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>3000000)return says(403,"This form isn’t available.");
 const f=new URLSearchParams(await req.text()),op=f.get("op"),id=f.get("id")||"";
 if(!await verifyAdminForm(req,f.get("proof"),"course"))return json(403,{ok:false,error:"expired",message:"This page expired. Reload it."});
 const done=x=>x.error?says(x.error.status,x.error.message):json(200,{ok:true,...x,...(x.item?{item:publicItem(x.item)}:{})});
 if(op==="start")return done(await startVideo(db,env,{id,name:f.get("name"),size:Number(f.get("size")),note:f.get("note"),card:f.get("card")||""}));
 if(op==="photo")return done(await addPhoto(db,env,{id,name:f.get("name"),data:f.get("data"),note:f.get("note"),card:f.get("card")||""}));
 if(op==="uploaded")return done(await uploadDone(db,env,id));
 if(op==="status"){
  const ids=(f.get("ids")||"").split(",").filter(isId).slice(0,12);
  const items=await Promise.all(ids.map(x=>advance(db,env,x).catch(()=>readRecord(db,ITEM,x))));
  return json(200,{ok:true,items:items.filter(Boolean).map(publicItem)});
 }
 if(op==="item"){
  const row=isId(id)?await readRecord(db,ITEM,id):null;
  if(!row||!live(row))return says(404,"That upload no longer exists.");
  const title=(f.get("title")||"").trim(),description=(f.get("description")||"").replace(/\r\n/g,"\n").trim(),to=placeOf(f.get("program_id"),f.get("week_number"),f.get("sub_pillar"));
  if(!title||title.length>200||description.length>2000)return says(400,"Add a title under 200 characters and a description under 2,000.");
  if(to.error)return says(400,"Choose a program, week and method.");
  if(!ROLES[f.get("role")])return says(400,"Choose a type.");
  if(["uploading","transcribing"].includes(row.state))return says(409,"This video is still being prepared. Try again in a minute.");
  await writeRecord(db,ITEM,id,{title,description:description||null,role:f.get("role"),...to.place,state:"placed",unsure:null,problem:null,claimed_ms:null});
  return done({item:await readRecord(db,ITEM,id)});
 }
 if(op==="remove"){
  if(!isId(id)||!await readRecord(db,ITEM,id))return says(404,"That upload no longer exists.");
  await writeRecord(db,ITEM,id,{state:"removed"});return json(200,{ok:true});
 }
 if(op==="week"){
  const w=WEEKS.find(w=>w.id===id);if(!w)return says(400,"Unknown week.");
  const fields={};
  for(const [k,[label,max]] of Object.entries(WEEK_TEXT))if(f.has(k)){
   const v=f.get(k).replace(/\r\n/g,"\n").trim();if(v.length>max)return says(400,label+" is too long.");
   fields[k]=v||null;
  }
  await writeRecord(db,WEEK,w.id,fields);return json(200,{ok:true});
 }
 if(op==="undo")return isId(id)?done(await undoAsk(db,id)):says(400,"There’s nothing to undo.");
 if(op!=="ask")return says(400,"Unknown action.");
 const question=(f.get("question")||"").trim();
 if(!isId(id)||!question||question.length>QUESTION_LIMIT)return says(400,"Write what you want Claude to do.");
 if(!env.ANTHROPIC_API_KEY)return says(503,"AI isn’t connected yet. Add ANTHROPIC_API_KEY as a secret in Cloudflare.");
 let earlier=[];try{const x=JSON.parse(f.get("earlier")||"[]");if(Array.isArray(x))earlier=x.filter(t=>typeof t?.q==="string"&&typeof t?.a==="string").slice(-4);}catch{/* A bad history is no history. */}
 const focus=curriculumConfig(await loadEvery(db,"config")).curriculum_focus;
 // One line of JSON per step, so the page can show progress and the connection stays open.
 const {readable,writable}=new TransformStream(),out=writable.getWriter(),enc=new TextEncoder();
 const say=x=>out.write(enc.encode(JSON.stringify(x)+"\n")).catch(()=>{});
 const work=(async()=>{
  const beat=setInterval(()=>say({wait:true}),15000);
  try{await askCourse(db,env,{id,question,earlier,stageOf:scriptStage,focus:PROGRAMS[focus]?focus:""},say);}
  catch(err){console.error("course ask stopped",err?.name||"");await say({done:true,partial:true,answer:"Something went wrong partway. Reload to see what was saved.",changed:[],undo:""});}
  finally{clearInterval(beat);await out.close().catch(()=>{});}
 })();
 ctx?.waitUntil?.(work);
 return new Response(readable,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
