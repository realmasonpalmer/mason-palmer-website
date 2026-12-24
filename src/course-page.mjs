// /admin/course, the Course portal. The owner builds the course as drafts, previews it as a made-up
// client, and manages who has access. Clients use /portal/, and only ever see published copies.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {PROGRAMS,PILLARS,humanize,lessonTitle,curriculumConfig} from "./content-curriculum.mjs";
import {ensureRecordTables,loadEvery,readRecord,writeRecord} from "./job-record-store.mjs";
import {RHYTHM,ROLES,WEEKS,WEEK_TEXT,placeOf,weekItems,filmNext,progress,hasAssessment} from "./course-plan.mjs";
import {ITEM,WEEK,isId,startVideo,uploadDone,addPhoto,addYoutube,addGuide,addFile,orderFiles,readFile,fileReply,readPhoto,advance,playerFor} from "./course-media.mjs";
import {askCourse,undoAsk,QUESTION_LIMIT} from "./course-ask.mjs";
import {weekView,weeklyEmail,clientScreen,clientFrame,portalPage,shotCss,playScript} from "./portal-view.mjs";
import {itemState,filesOf,liveItems,liveWeeks,weekStatus,publishWeek,hideWeek,weekVersions,restoreWeek} from "./course-publish.mjs";
import {accessFor,usualDay,weekOfDay,niceDay,localDay,HOME_ZONE,TRIAL_LESSONS,LESSONS,PROGRAM_WEEKS} from "./portal-rules.mjs";
import {ensurePortalTables,listClients,readSettings,log} from "./portal-store.mjs";
import {clientsView,clientOp,opensFrom,sampleClient,sampleMarks,PREVIEWS,portalAdminScript} from "./portal-admin.mjs";
import {checkinDue,didMark} from "./portal-coach.mjs";
import {flowNav} from "./content-flow.mjs";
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
const publicItem=x=>({id:x.key,state:x.state,label:WAIT[x.state]||"",title:x.title||x.file_name||"Upload",description:x.description||"",media:x.media,role:x.role||"lesson",program_id:x.program_id||"",week_number:x.week_number||"",sub_pillar:x.sub_pillar||"",reason:x.reason||"",problem:x.problem||"",unsure:x.unsure===true,youtube:Boolean(x.youtube),published:itemState(x),files:filesOf(x).map(f=>({id:f.id,name:f.name})),where:x.slot_id?`${PROGRAMS[x.program_id].label} · Lesson ${x.week_number} · ${humanize(x.sub_pillar)}`:""});

async function load(db){
 const [items,weeks]=await Promise.all([loadEvery(db,ITEM),loadEvery(db,WEEK)]);
 return {items:items.filter(live),texts:new Map(weeks.map(w=>[w.key,w]))};
}
const seg=(label,list)=>`<nav class="cb-seg" aria-label="${e(label)}">${list.map(([l,href,on])=>`<a ${on?'aria-current="true" ':""}href="${e(href)}">${e(l)}</a>`).join("")}</nav>`;

// Paste a link and it goes straight to this place. place: what Mason already decided by where he pasted it.
const linkForm=(place,buttons)=>`<form class="cp-link-form" data-link="${e(JSON.stringify(place))}"><label>YouTube link<input type="url" name="url" inputmode="url" placeholder="https://youtu.be/…" required></label><div class="cp-adds">${buttons.map(([role,l],i)=>`<button class="${i?"cp-small":"cb-primary"}" value="${role}">${e(l)}</button>`).join("")}</div></form>`;
function nextCard(n,big){
 const kind=n.role==="practice"?"Movement":n.role==="lesson"?"Lesson":"Extra video",title=n.card?.title||n.role==="lesson"&&lessonTitle(n.program_id,n.week_number)||`${humanize(n.sub_pillar)} ${n.role==="practice"?"movement":"video"}`;
 const filmed=["FILMED","PUBLISHED"].includes(n.card?.stage);
 const where=`${PROGRAMS[n.program_id].label} · Lesson ${n.week_number} · ${kind} · ${humanize(n.sub_pillar)}`;
 const place={program:n.program_id,week:n.week_number,sub:n.sub_pillar,role:n.role,card:filmed?n.card.key:""};
 const action=filmed?""
  :n.card?`<a class="cb-primary" href="/admin/content?${e(new URLSearchParams({tab:"scripts",program:"all",q:n.card.key}))}">Open script</a>`
  :`<button type="button" class="cb-primary" data-ask="${e(`Write a draft script for ${PROGRAMS[n.program_id].label}, lesson ${n.week_number}: a ${n.role==="practice"?"movement practice":n.role==="lesson"?"lesson":"video"} using ${humanize(n.sub_pillar).toLowerCase()}. Use the closest match in my library if there is one.`)}">Write the script</button>`;
 const form=linkForm(place,[[n.role,"Add to lesson "+n.week_number]]);
 const link=filmed?`${form}<label class="cp-link cp-file">Upload a file instead<input type="file" accept="video/*" data-upload data-card="${e(n.card.key)}"></label>`:`<details class="cp-have"><summary>I already have this video</summary>${form}</details>`;
 return big?`<section class="cb-hero cp-next"><p class="cb-eyebrow">${filmed?"Filmed. Add its link next":n.card?["READY TO FILM"].includes(n.card.stage)?"Film this next":"Finish this script next":"Next gap in your course"}</p><h2>${e(title)}</h2><p class="cb-meta">${e(where)}</p><p>${e(n.why)}</p>${action}${link}</section>`
  :`<li><div><b>${e(title)}</b><small>${e(where)}${filmed?" · Filmed, needs its link":n.card?"":" · No script yet"}</small>${filmed?link:""}</div>${action.replace("cb-primary","cp-small")}</li>`;
}
function attention(x){
 const p=publicItem(x),busy=Boolean(p.label);
 return `<li data-item="${e(JSON.stringify(p))}"${busy?" data-busy":""}><button type="button" data-open><b>${e(p.title)}</b><small>${e(busy?p.label+"…":p.state==="placed"?`Best guess: ${p.where}. Tap to check.`:p.problem||"Choose where this goes.")}</small></button></li>`;
}
const itemRow=(x,i,credit)=>`<li data-item="${e(JSON.stringify({...publicItem(x),...(credit?{credit}:{})}))}"><button type="button" data-open><b>${e(x.title||"Untitled")}</b><small>${e([x.media==="photo"?"Photo":ROLES[x.role]+(x.media==="text"?" guide":""),humanize(x.sub_pillar),{draft:"Draft",changed:"Changes not published"}[itemState(x)]].filter(Boolean).join(" · "))}</small></button>${i?`<button type="button" class="cp-up" data-up aria-label="Move ${e(x.title||"this")} up">↑</button>`:""}</li>`;
// Which week of the 24-week program this lesson opens in. A day set by hand before stays as an extra choice.
function opensField(w,day){
 if(w.week===1&&day===1)return `<p class="cb-meta">Opens on day one, the day a client starts.</p>`;
 const list=Array.from({length:PROGRAM_WEEKS},(_,i)=>[i*7+1,i?"Week "+(i+1):"Day one"]);
 if(!list.some(([d])=>d===day))list.push([day,"Day "+day]);
 return `<label>Opens <small>Everything in it opens then. Applies to clients you add later.</small><select name="opens_day">${list.sort((a,b)=>a[0]-b[0]).map(([d,l])=>`<option value="${d}"${d===day?" selected":""}>${l}</option>`).join("")}</select></label>`;
}
function weekRow(w,items,texts,active,credits){
 const list=weekItems(items,w.id),t=texts.get(w.id)||{},lessons=list.filter(x=>x.role==="lesson"&&x.media==="video").length,moves=list.filter(x=>x.role==="practice"&&x.media==="video").length;
 const opensIn=Math.min(PROGRAM_WEEKS,weekOfDay(t.opens_day||usualDay(w.week))),label=PROGRAMS[w.program].label,st=weekStatus(items,texts.get(w.id),w.id),any=st.count||Object.keys(WEEK_TEXT).some(k=>t[k]);
 const state=st.live?st.changed?"Changes not published":"Published":lessons&&moves?"Ready to publish":lessons?"Needs a movement":moves?"Needs a lesson":"Empty";
 const add=(role,words)=>`<label class="cp-add cp-file">${e(words)}<input type="file" accept="video/*" data-upload data-note="${e(`This is a ${role==="practice"?"movement practice":"lesson"} for ${label}, lesson ${w.week}. Put it there.`)}"></label>`;
 const often=id=>e(RHYTHM.find(r=>r.id===id).often);
 const box=(k,rows,title,hint)=>`<label>${e(title||WEEK_TEXT[k][0])}${hint?` <small>${hint}</small>`:""}${rows===1?`<input name="${k}" maxlength="${WEEK_TEXT[k][1]}" value="${e(t[k]||(k==="title"?w.title:""))}">`:`<textarea name="${k}" rows="${rows}" maxlength="${WEEK_TEXT[k][1]}">${e(t[k]||"")}</textarea>`}</label>`;
 return `<details class="cp-week" id="${w.id}" data-as="w${opensIn}"><summary><span><b>Lesson ${w.week}</b> ${e(t.title||w.title)} <small class="cb-meta">Week ${opensIn}</small></span><span class="cb-state"${st.live&&!st.changed?' data-state="filmed"':""}>${state}</span></summary><div class="cp-body">
${list.length?`<ul class="cp-list">${list.map((x,i)=>itemRow(x,i,credits.get(x.script_id))).join("")}</ul>`:""}${linkForm({program:w.program,week:w.week},[["lesson","Add as lesson"],["practice","Add as movement"]])}<details class="cp-have"><summary>Write a guide or upload a file</summary><div class="cp-adds"><button type="button" class="cp-add" data-guide="${w.id}">Write a guide</button>${add("lesson","Upload a lesson")}${add("practice","Upload a movement")}</div></details>
<form data-week="${w.id}">${box("title",1)}${box("overview",3)}${box("practice",3,"How to practice",often("practice"))}${box("checkin",2,"Check-in message",often("checkin"))}${hasAssessment(w.week)?box("assessment",3,"Progress assessment",often("assessment")):""}${opensField(w,t.opens_day||usualDay(w.week))}<div class="cp-row"><button class="cp-small" data-save hidden>Save</button>${any&&st.changed?`<button type="button" class="cb-primary" data-publish="${st.pending}" data-active="${active}">${st.live?"Approve and publish changes":"Approve and publish"}</button>`:""}<a href="${e(url({view:"client",program:w.program,as:"w"+opensIn}))}">See it as a client</a>${st.live?'<button type="button" class="cp-link" data-hide>Hide from clients</button>':""}</div></form><details class="cp-have" data-versions="${w.id}"><summary>Earlier versions</summary><div role="status">Loading…</div></details></div></details>`;
}
async function ownerView(db,program,now){
 const [{items,texts},scripts,config]=await Promise.all([load(db),loadEvery(db,"script"),loadEvery(db,"config")]);
 const focus=curriculumConfig(config).curriculum_focus,cards=scripts.map(record=>({record,stage:scriptStage(record)}));
 const next=filmNext(items,cards,{focus:PROGRAMS[focus]?focus:"",count:5}),p=progress(items,program);
 await ensurePortalTables(db);const active=(await listClients(db)).filter(c=>c.program_id===program&&accessFor(c,now).state==="open").length;
 const waiting=items.filter(x=>x.state!=="placed"||x.unsure),credits=await creditsFor(db,items,scripts);
 const linked=new Set(items.map(x=>x.script_id).filter(Boolean)),toFilm=cards.filter(c=>c.stage==="READY TO FILM").length,toLink=cards.filter(c=>c.stage==="FILMED"&&!linked.has(c.record.key)).length;
 const mine=WEEKS.filter(w=>w.program===program),unsent=mine.filter(w=>{const st=weekStatus(items,texts.get(w.id),w.id);return st.changed&&(st.live||st.count);}).length;
 const trial=mine.filter(w=>w.week<=TRIAL_LESSONS),lacks=role=>trial.filter(w=>!items.some(x=>x.state==="placed"&&x.lesson_id===w.id&&x.role===role&&x.media==="video")).map(w=>w.week),noLesson=lacks("lesson"),noMove=lacks("practice"),out=trial.filter(w=>texts.get(w.id)?.live).length;
 const weeks=l=>(l.length===1?"lesson ":"lessons ")+l.join(", ");
 const strip=[toFilm&&`<a href="/admin/content?tab=scripts&view=film&program=all">${toFilm} ready to film</a>`,toLink&&`<a href="/admin/content?tab=scripts&program=all&status=FILMED">${toLink} filmed, ${toLink===1?"needs its":"need their"} link</a>`,unsent&&`<span>${unsent} ${unsent===1?"lesson has":"lessons have"} changes to publish</span>`].filter(Boolean);
 return `<section class="cp-post" aria-label="Post to your course"><textarea id="cp-text" rows="3" maxlength="${QUESTION_LIMIT}" placeholder="What’s on your mind? Add a video, paste a YouTube link, or ask Claude to build something." aria-label="Ask Claude, paste a YouTube link, or describe what you’re uploading"></textarea><ul class="cp-files" hidden></ul><div class="cp-row"><label class="cp-small cp-file">Photo or video<input type="file" accept="video/*,image/*" multiple data-pick></label><button type="button" class="cb-primary" data-send>Send</button></div></section>
<div class="cp-answer" role="status" aria-live="polite" hidden></div>
<div data-live><ul class="cp-list cp-attention" data-attention${waiting.length?"":" hidden"}>${waiting.map(attention).join("")}</ul>
${strip.length?`<p class="cp-strip">${strip.join("")}</p>`:""}${next[0]?nextCard(next[0],true):""}${next.length>1?`<details class="cp-later"><summary>After that</summary><ol class="cp-list">${next.slice(1).map(n=>nextCard(n)).join("")}</ol></details>`:""}
<div class="cp-course"><h2>Your course</h2>${seg("Program",Object.entries(PROGRAMS).map(([k,x])=>[x.label,url({program:k}),k===program]))}<p class="cp-trial"><b>For a four-week trial: ${out} of ${TRIAL_LESSONS} lessons published.</b> ${noLesson.length||noMove.length?e([noLesson.length?"Still needs a video in "+weeks(noLesson):"",noMove.length?(noLesson.length?"a":"Still needs a")+" movement in "+weeks(noMove):""].filter(Boolean).join(", and "))+".":out<TRIAL_LESSONS?"Every trial lesson has its videos. Publish the rest when you’re happy with them.":"Ready for a trial client."}</p><p class="cb-meta">All 12 lessons, spread over 24 weeks: ${p.lessons} have their video, ${p.practices} have a movement.</p>
${Object.values(PILLARS).map(x=>`<h3>${e(x.label)}</h3>${WEEKS.filter(w=>w.program===program&&x.weeks.includes(w.week)).map(w=>weekRow(w,items,texts,active,credits)).join("")}`).join("")}</div></div>`;
}
// Which script a course video came from, and whose idea started it. Owner only: clients never get this.
async function creditsFor(db,items,scripts){
 const ids=new Set(items.map(x=>x.script_id).filter(Boolean)),out=new Map();if(!ids.size)return out;
 const [hooks,videos]=(await Promise.all([loadEvery(db,"hook"),loadEvery(db,"video")])).map(l=>new Map(l.map(r=>[r.key,r])));
 for(const r of scripts)if(ids.has(r.key)){
  const h=hooks.get(r.source_hook_id),v=videos.get(h?.source_video_id||h?.video_id||r.source_video_id);
  out.set(r.key,{script:r.key,title:String(r.title||r.key).slice(0,120),from:String(h?.creator||h?.creator_handle||v?.creator_handle||v?.creator||r.creator||"").slice(0,80)});
 }
 return out;
}
// The real client page, drawn for a made-up client, on its own full page like the real one.
// Nothing is stored, sent or marked, and no real client's record is read.
async function previewPage(req,db,program,q,now){
 await ensurePortalTables(db);
 const [{items,texts},settings]=await Promise.all([load(db),readSettings(db)]),as=PREVIEWS.some(([k])=>k===q.get("as"))?q.get("as"):"w1",liveOnly=q.get("show")==="live",client=sampleClient(as,program,opensFrom(texts)(program),now);
 // Buttons pressed in the preview live only in its address.
 const did=[...new Set((q.get("did")||"").split(","))].filter(x=>/^(done:[\w-]{36}|did:\d{4}-\d{2}-\d{2}:[12]:[\w-]{36})$/.test(x)).slice(0,40),keep={view:"client",program,as,...(liveOnly?{show:"live"}:{}),...(did.length?{did:did.join(",")}:{})};
 const a=accessFor(client,now),drafts=items.filter(x=>x.state==="placed"&&x.slot_id).map(x=>({...x,draft:itemState(x)!=="published"}));
 const shownItems=liveOnly?liveItems(items):drafts,marks=sampleMarks(client,a,shownItems),flip=(set,x)=>set.has(x)?[...set].filter(y=>y!==x):[...set,x];
 for(const x of did)if(marks.has(x))marks.delete(x);else marks.set(x,now);
 const to=params=>url({...keep,...params}),toggle=f=>{const u=new URL(f.back,"https://x"),next=flip(new Set(did),f.op==="did"?didMark(a.today,f.slot,f.id):"done:"+f.id).join(",");if(next)u.searchParams.set("did",next);else u.searchParams.delete("did");return u.pathname+u.search+"#i-"+f.id;};
 const m={client,a,items:shownItems,texts:liveOnly?liveWeeks([...texts.values()]):new Map(WEEKS.map(w=>[w.id,texts.get(w.id)||{}])),marks,visits:settings.appointments==="on"?[Math.ceil(now/86400000)*86400000+2*86400000+18*3600000]:null,plan:null,check:checkinDue(client,a.today)?{sunday:checkinDue(client,a.today),answers:null}:null,preview:true,to,toggle,
  photo:x=>`${coursePath}?photo=${x.media_id}`,file:(x,f)=>`${coursePath}?item=${x.key}&file=${f.id}`};
 // The email always belongs to the client being shown, whichever week they were looking at.
 const email=q.get("screen")==="email",mail=email&&a.current&&weeklyEmail(weekView({program,week:a.current,items:m.items,texts:m.texts}),client.name);
 const shown=email?{screen:"",main:mail?`<div class="mp-letter"><p class="mp-eyebrow">New lesson email for lesson ${a.current}. Not sent.</p><h1 class="mp-title">${e(mail.subject)}</h1>${mail.html}</div><div class="mp-letter"><p class="mp-eyebrow">Your words above the Sunday check-in, lesson ${a.current}</p><p>${e(mail.checkin||"No check-in written yet.")}</p></div>`:`<div class="mp-letter"><h1 class="mp-title">No email</h1><p>This client has no open lesson, so there would be nothing to send.</p></div>`}:clientScreen(m,q);
 // Back to exactly what is on screen: the item, the week being looked at, or the client's current week.
 const x=!email&&shown.item,looking=/^([1-9]|1[0-2])$/.test(q.get("week")||"")&&!email?Number(q.get("week")):0,at=(program==="lower_back"?"B":"N")+String(x?x.week_number:looking||a.current||1).padStart(2,"0");
 const back=url({program,...(x?{edit:x.key}:{})})+"#"+at,same=()=>Object.fromEntries(["screen","item","from","week","q","pillar"].filter(k=>q.get(k)).map(k=>[k,q.get(k)]));
 const bar=`<aside class="ap" aria-label="Admin preview"><div><p><b>ADMIN PREVIEW</b> A made-up client. Nothing here is saved or sent.</p><a class="ap-back" href="${e(back)}">${x?"Edit this video":"Back to editing"}</a></div><div><label>Show as <select data-go>${PREVIEWS.map(([k,l])=>`<option value="${e(url({view:"client",program,as:k,...(liveOnly?{show:"live"}:{}),...(email?{screen:"email"}:{})}))}"${k===as?" selected":""}>${e(l)}</option>`).join("")}</select></label><label>Program <select data-go>${Object.entries(PROGRAMS).map(([k,p])=>`<option value="${e(url({view:"client",program:k,as,...(liveOnly?{show:"live"}:{})}))}"${k===program?" selected":""}>${e(p.label)}</option>`).join("")}</select></label><a href="${e(url({...keep,...same(),show:liveOnly?"":"live"}))}">${liveOnly?"Include drafts":"Published only"}</a><a href="${e(to(email?{}:{screen:"email"}))}">${email?"Back to the portal":"New lesson email"}</a></div></aside>`;
 return portalPage(req,"Preview",bar+clientFrame(m,shown),{status:shown.status===404?404:200,css:previewCss,script:playScript(coursePath)+'\nfor(const s of document.querySelectorAll("[data-go]"))s.addEventListener("change",()=>{location.href=s.value;});'});
}
const previewCss=`
.ap{position:sticky;top:0;z-index:8;padding:.5rem clamp(1rem,3vw,2rem);background:#fff3d6;border-bottom:2px solid #b0683f;color:#29251f;font-size:.92rem;line-height:1.4}.ap>div{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.2rem 1.4rem}.ap>div+div{justify-content:flex-start}.ap p{margin:0}.ap a{display:inline-flex;align-items:center;min-height:44px;color:#4e3124;font-weight:600}.ap .ap-back{padding:0 1.1rem;border-radius:4px;background:#29251f;color:#fff;text-decoration:none}.ap select{min-height:44px;max-width:13rem;margin-left:.3rem;padding:.3rem .5rem;border:1px solid #b9a27a;border-radius:4px;background:#fff;color:inherit;font:inherit;font-size:16px}.ap :focus-visible{outline:3px solid #b0683f;outline-offset:2px}
.mp-letter+.mp-letter{margin-top:1.4rem}@media(max-width:44rem){.ap{position:static}.ap select{max-width:9.5rem}}
`;

export async function coursePage(req,env,ctx,origin,render,{sendMail,now=Date.now()}={}){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Course portal</h1><p>Temporarily unavailable.</p>",503);
 await ensureRecordTables(db);
 if(req.method==="POST")return post(req,env,ctx,db,origin,{sendMail,now});
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 const q=new URL(req.url).searchParams;
 if(q.has("proof"))return json(200,{ok:true,proof:await proofFor(req)});
 if(q.has("photo")){
  const bytes=isId(q.get("photo"))?await readPhoto(db,q.get("photo")):null;
  return bytes?new Response(bytes,{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, max-age=86400","X-Content-Type-Options":"nosniff"}}):says(404,"No photo");
 }
 if(q.has("play")){
  const item=isId(q.get("play"))?await readRecord(db,ITEM,q.get("play")):null;
  if(!item||item.media!=="video"||!live(item)||!item.youtube&&!env.STREAM)return says(404,"That video isn’t available.");
  try{const {player,poster}=await playerFor(env,item);return json(200,{ok:true,player,poster});}catch{return says(502,"That video can’t play right now.");}
 }
 if(q.has("file")){
  const item=isId(q.get("item"))?await readRecord(db,ITEM,q.get("item")):null,file=filesOf(item).find(f=>f.id===q.get("file")),found=file?await readFile(db,file.id):null;
  return found?fileReply(found,file):says(404,"No file");
 }
 const program=PROGRAMS[q.get("program")]?q.get("program"):"neck_shoulders",view=["client","clients"].includes(q.get("view"))?q.get("view"):"";
 if(view==="client")return previewPage(req,db,program,q,now);
 const main=view==="clients"?await clientsView(db,await load(db),now):await ownerView(db,program,now);
 const data={programs:PROGRAMS,pillars:PILLARS,roles:ROLES};
 const clients=view==="clients",head=clients?'<h1>Clients</h1>':`<h1>Course portal</h1>${seg("View",[["My view",url({program}),true],["Client view",url({view:"client",program}),false]])}`;
 return render(`<style>${contentBoardCss}${courseCss}${shotCss}</style><div class="cp" data-course="${e(JSON.stringify(data))}">${flowNav(clients?"clients":"course",{program})}<div class="cb-bar">${head}</div>${main}</div>`,200,{script:[playScript(coursePath),courseUploadScript,courseScript,portalAdminScript].join("\n"),stream:true,youtube:true});
}

async function post(req,env,ctx,db,origin,{sendMail,now}){
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>3000000)return says(403,"This form isn’t available.");
 const f=new URLSearchParams(await req.text()),op=f.get("op"),id=f.get("id")||"";
 if(!await verifyAdminForm(req,f.get("proof"),"course"))return json(403,{ok:false,error:"expired",message:"This page expired. Reload it."});
 const done=x=>x.error?says(x.error.status,x.error.message):json(200,{ok:true,...x,...(x.item?{item:publicItem(x.item)}:{})});
 if(op==="start")return done(await startVideo(db,env,{id,name:f.get("name"),size:Number(f.get("size")),note:f.get("note"),card:f.get("card")||""}));
 if(op==="photo")return done(await addPhoto(db,env,{id,name:f.get("name"),data:f.get("data"),note:f.get("note"),card:f.get("card")||""}));
 if(op==="youtube")return done(await addYoutube(db,env,{id,url:f.get("url"),note:f.get("note"),card:f.get("card")||"",place:{program:f.get("program"),week:f.get("week"),sub:f.get("sub"),role:f.get("role")}}));
 if(op==="guide")return done(await addGuide(db,{id,week:f.get("week")}));
 if(op==="file")return done(await addFile(db,{id,file:f.get("file"),part:Number(f.get("part")),parts:Number(f.get("parts")),name:f.get("name"),data:f.get("data")}));
 if(op==="files")return done(await orderFiles(db,{id,ids:(f.get("ids")||"").split(",")}));
 if(op==="publish")return done(await publishWeek(db,id,now));
 if(op==="versions"){const shown=WEEKS.some(w=>w.id===id)&&Boolean((await readRecord(db,WEEK,id))?.live);return json(200,{ok:true,versions:(await weekVersions(db,id)).map((v,i)=>({id:v.id,now:shown&&i===0,when:niceDay(localDay(v.at_ms,HOME_ZONE),true),title:v.title,items:v.items}))});}
 if(op==="restore")return done(await restoreWeek(db,id,Number(f.get("version")),now));
 if(op==="hide")return done(await hideWeek(db,id,now));
 if(op?.startsWith("client-"))return done(await clientOp(op,f,{db,env,origin,sendMail,now}));
 if(op==="order"){
  const ids=[...new Set((f.get("ids")||"").split(","))].filter(isId).slice(0,60),here=weekItems((await load(db)).items,id).map(x=>x.key);
  if(ids.length!==here.length||!ids.every(x=>here.includes(x)))return says(409,"This lesson changed. Reload and try again.");
  for(const [i,x] of ids.entries())await writeRecord(db,ITEM,x,{position:i+1});
  return json(200,{ok:true});
 }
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
  const most=row.media==="text"?8000:2000;
  if(!title||title.length>200||description.length>most)return says(400,`Add a title under 200 characters and ${row.media==="text"?"a guide":"a description"} under ${most.toLocaleString("en-US")}.`);
  if(to.error)return says(400,"Choose a program, lesson and method.");
  if(!ROLES[f.get("role")])return says(400,"Choose a type.");
  if(["uploading","transcribing"].includes(row.state))return says(409,"This video is still being prepared. Try again in a minute.");
  await writeRecord(db,ITEM,id,{title,description:description||null,role:f.get("role"),...to.place,state:"placed",unsure:null,problem:null,claimed_ms:null});
  return done({item:await readRecord(db,ITEM,id)});
 }
 if(op==="remove"){
  const row=isId(id)?await readRecord(db,ITEM,id):null;if(!row)return says(404,"That upload no longer exists.");
  if(row.live){await ensurePortalTables(db);await log(db,"item:"+id,"removed",{before:row.live},now).run();}
  await writeRecord(db,ITEM,id,{state:"removed",live:null});return json(200,{ok:true});
 }
 if(op==="week"){
  const w=WEEKS.find(w=>w.id===id);if(!w)return says(400,"Unknown week.");
  const fields={};
  for(const [k,[label,max]] of Object.entries(WEEK_TEXT))if(f.has(k)){
   const v=f.get(k).replace(/\r\n/g,"\n").trim();if(v.length>max)return says(400,label+" is too long.");
   fields[k]=v||null;
  }
  if(f.has("opens_day")){const n=Number(f.get("opens_day"));if(!Number.isInteger(n)||n<1||n>365)return says(400,"Choose a day from 1 to 365.");
   // Lessons open in order. Only a change is checked, so other edits to a week always save.
   const opens=opensFrom((await load(db)).texts)(w.program),dayOf=k=>opens.get(k)||usualDay(k);
   if(n!==dayOf(w.week)){
    if(w.week>1&&n<dayOf(w.week-1))return says(400,`Lesson ${w.week-1} opens after that. Change lesson ${w.week-1} first.`);
    if(w.week<LESSONS&&n>dayOf(w.week+1))return says(400,`Lesson ${w.week+1} opens before that. Change lesson ${w.week+1} first.`);
   }
   fields.opens_day=n===usualDay(w.week)?null:n;}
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
