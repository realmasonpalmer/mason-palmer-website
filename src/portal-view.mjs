// Every client screen. The signed-in portal and the owner's preview both draw from here, so the
// preview can't drift from the real thing. It only receives course text and media for one client.
//
// m: {client,a,items,texts,marks,preview,to(params),photo(x),file(x,f)}
//   a      accessFor(client,now)
//   items  what may be shown, already limited to placed work
//   to     builds a link to another screen
import {PROGRAMS,PILLARS,humanize} from "./content-curriculum.mjs";
import {WEEKS,weekItems,weekMovements,hasSession,hasAssessment} from "./course-plan.mjs";
import {filesOf} from "./course-publish.mjs";
import {niceDay,practiceDays,PRACTICE_GOAL,PROGRAM_WEEKS} from "./portal-rules.mjs";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const paras=x=>String(x||"").split(/\n{2,}/).filter(Boolean).map(p=>`<p>${e(p).replace(/\n/g,"<br>")}</p>`).join("");
const minutes=s=>s>0?s<60?s+" sec":Math.round(s/60)+" min":"";
const size=n=>n>=1e6?(n/1e6).toFixed(1)+" MB":Math.max(1,Math.round(n/1000))+" KB";
export const SCREENS=Object.freeze({week:"This week",program:"Program",library:"Library",help:"Help"});
export const HELP_EMAIL="hello@masonpalmer.co";

export function weekView({program,week,items,texts}){
 const w=WEEKS.find(w=>w.program===program&&w.week===week),t=texts.get(w.id)||{},list=weekItems(items,w.id);
 return {...w,title:t.title||w.title,overview:t.overview||"",practice:t.practice||"",checkin:t.checkin||"",assessment:hasAssessment(week)?t.assessment||"":"",ready:texts.has(w.id),
  lessons:list.filter(x=>x.role==="lesson"&&x.media!=="photo"),movements:weekMovements(items,program,week),extras:list.filter(x=>x.role==="extra"||x.media==="photo"||x.role==="practice"&&x.media==="text"),session:hasSession(week),assess:hasAssessment(week)};
}
// A written guide opens with its week. Videos and photos are the library, which is open from day one.
export const canOpen=(m,x)=>m.a.state==="open"&&(x.media!=="text"||x.program_id===m.client.program_id&&m.a.isOpen(x.week_number));
const isDone=(m,x)=>m.marks.has("done:"+x.key);
function weekState(m,v){
 if(!v.lessons.length)return "";
 if(v.lessons.every(x=>isDone(m,x)))return "Complete";
 return v.lessons.some(x=>isDone(m,x)||m.marks.has("seen:"+x.key))||practiceDays(m.marks,m.client,v.week)?"In progress":"Not started";
}
const viewOf=(m,week)=>weekView({program:m.client.program_id,week,items:m.items,texts:m.texts});

const tag=x=>x.draft?'<span class="mp-draft">Draft</span>':"";
const media=(m,x)=>x.media==="text"?"":x.media==="photo"?`<img class="mp-shot" src="${e(m.photo(x))}" alt="${e(x.title)}" loading="lazy">`:`<button type="button" class="mp-shot" data-play="${e(x.key)}" aria-label="Play ${e(x.title)}"><span class="mp-play" aria-hidden="true"></span></button>`;
const itemLink=(m,x,from)=>e(m.to({item:x.key,...from}));
const tile=(m,x,from)=>`<a class="mp-tile" href="${itemLink(m,x,from)}">${x.media==="photo"?`<img class="mp-shot" src="${e(m.photo(x))}" alt="" loading="lazy">`:x.media==="text"?'<span class="mp-shot mp-text" aria-hidden="true">Read</span>':`<span class="mp-shot" data-poster="${e(x.key)}" aria-hidden="true"><span class="mp-play"></span></span>`}<b>${e(x.title)}</b>${tag(x)}<small>${e([humanize(x.sub_pillar),minutes(x.duration),isDone(m,x)?"Done":""].filter(Boolean).join(" · "))}</small></a>`;
// In the preview a button is drawn but can't be pressed, so nothing there can ever be saved.
const button=(m,fields,label,look="mp-button")=>m.preview?`<button type="button" class="${look}" disabled>${e(label)}</button>`
 :`<form method="post">${Object.entries(fields).map(([k,v])=>`<input type="hidden" name="${k}" value="${e(v)}">`).join("")}<button class="${look}">${e(label)}</button></form>`;
const doneButton=(m,x,back)=>isDone(m,x)?`<div class="mp-row"><span class="mp-done">Done</span>${button(m,{op:"done",id:x.key,on:"",back},"Mark as not done","mp-quiet")}</div>`:button(m,{op:"done",id:x.key,on:"1",back},"Mark as done");
const files=(m,x)=>{const list=filesOf(x);return list.length?`<h3 class="mp-head">Files</h3><ul class="mp-list">${list.map(f=>`<li><a href="${e(m.file(x,f))}"><b>${e(f.name)}</b><small>${size(f.size)}</small></a></li>`).join("")}</ul>`:"";};

function weekScreen(m,week){
 const v=viewOf(m,week),{a,client}=m,now=week===a.current,from={from:"week",...(now?{}:{week})},back=m.to(now?{}:{week});
 const days=practiceDays(m.marks,client,week),today=m.marks.has("day:"+a.today);
 const eyebrow=`<p class="mp-eyebrow">${e(PROGRAMS[client.program_id].label)} · Week ${week} of ${a.weeks}</p><h1 class="mp-title">${e(v.title)}</h1>`;
 const other=now?"":`<a class="mp-back" href="${e(m.to({screen:"program"}))}">‹ Program</a>`;
 if(!v.ready)return `${other}${eyebrow}<p class="mp-soon">Mason is finishing this week for you. Your library is open in the meantime.</p>`;
 const todo=v.lessons.find(x=>!isDone(m,x)),behind=now?Array.from({length:week-1},(_,i)=>viewOf(m,i+1)).find(w=>w.ready&&w.lessons.some(x=>!isDone(m,x))):null;
 let next="";
 if(now)next=todo?`<p class="mp-eyebrow">Next</p><h2>${e(todo.title)}</h2><p>Start with this week’s lesson.</p><a class="mp-button" href="${itemLink(m,todo,from)}">Open lesson</a>`
  :v.movements.length&&!today&&days<5?`<p class="mp-eyebrow">Next</p><h2>Pick one movement for today</h2><p>${days?`You’ve practiced ${days} ${days===1?"day":"days"} this week.`:"A few minutes is plenty."}</p><a class="mp-button" href="#movements">See movements</a>`
  :`<h2>You’re all set for today</h2><p>${week<a.weeks?`Week ${week+1} opens ${e(niceDay(a.opensOn(week+1)))}.`:"Revisit anything you like in your library."}</p>`;
 const fresh=now&&!m.marks.size?`<p class="mp-welcome"><b>Welcome${client.name?", "+e(client.name.split(/\s+/)[0]):""}.</b> New weeks open on a schedule, and your whole library is open now. ${client.ends_on?`You have access through ${e(niceDay(client.ends_on))}.`:""} Stuck? Tap Help.</p>`:"";
 return `${other}${eyebrow}${fresh}${paras(v.overview)}${next?`<section class="mp-next">${next}</section>`:""}
${behind?`<p class="mp-catch">Fell behind? No rush. <a href="${e(m.to({week:behind.week}))}">Pick up week ${behind.week}</a> when you like.</p>`:""}
<h2 class="mp-head">This week’s lesson</h2>${v.lessons.map(x=>`<article class="mp-lesson">${media(m,x)}<h3><a href="${itemLink(m,x,from)}">${e(x.title)}</a>${tag(x)}</h3>${x.media==="text"?`<p>${e(x.description?.split("\n")[0]?.slice(0,200))}</p>`:paras(x.description)}${doneButton(m,x,back)}</article>`).join("")||'<p class="mp-soon">Your lesson is on its way.</p>'}
<h2 class="mp-head" id="movements">Your movements <span>3 to 5 times this week</span></h2>${paras(v.practice)}
${v.movements.map(x=>`<article class="mp-move">${media(m,x)}<div><h3><a href="${itemLink(m,x,from)}">${e(x.title)}</a>${tag(x)}</h3>${x.description?`<p>${e(x.description)}</p>`:""}${x.repeat?`<small>From week ${x.week_number}</small>`:""}</div></article>`).join("")||'<p class="mp-soon">Your movements are on their way.</p>'}
${v.movements.length?`<div class="mp-row mp-practice"><span>${days} of ${PRACTICE_GOAL} to 5 days this week</span>${now?today?button(m,{op:"day",on:"",back},"Practiced today. Undo","mp-quiet"):button(m,{op:"day",on:"1",back},"I practiced today"):""}</div>`:""}
${v.extras.length?`<h2 class="mp-head">Also this week</h2><div class="mp-grid">${v.extras.map(x=>tile(m,x,from)).join("")}</div>`:""}
${v.session?'<div class="mp-note"><b>Massage and movement session</b><p>This is a session week. Mason will confirm the time with you.</p></div>':""}
${v.assess?`<div class="mp-note"><b>Monthly progress check</b>${paras(v.assessment)||"<p>Look at what has changed this month.</p>"}</div>`:""}`;
}
function programScreen(m){
 const {a,client}=m,views=Array.from({length:a.weeks},(_,i)=>viewOf(m,i+1)),lessons=views.filter(v=>a.isOpen(v.week)).flatMap(v=>v.lessons),done=lessons.filter(x=>isDone(m,x)).length;
 return `<h1 class="mp-title">${e(PROGRAMS[client.program_id].label)}</h1><p>${lessons.length?`${done} of ${lessons.length} ${lessons.length===1?"lesson":"lessons"} done so far.`:""}${client.ends_on?` You have access through ${e(niceDay(client.ends_on))}.`:""}</p>
<ol class="mp-list">${views.map(v=>a.isOpen(v.week)?`<li><a href="${e(m.to(v.week===a.current?{}:{week:v.week}))}"><b>Week ${v.week}. ${e(v.title)}</b><small>${v.week===a.current?"This week":"Open"}${v.ready&&weekState(m,v)?" · "+weekState(m,v):""}</small></a></li>`
  :`<li class="mp-locked"><b>Week ${v.week}. ${e(v.title)}</b><small>Opens ${e(niceDay(a.opensOn(v.week)))}</small></li>`).join("")}</ol>${a.weeks<PROGRAM_WEEKS?`<p class="mp-soon">Your trial covers weeks 1 to ${a.weeks}. If you’d like to keep going after that, talk with Mason.</p>`:""}`;
}
function libraryScreen(m,q){
 const words=q.toLowerCase().split(/\s+/).filter(Boolean),from={from:"library",...(q?{q}:{})};
 const all=m.items.filter(x=>canOpen(m,x)),hit=all.filter(x=>{const t=[x.title,x.description,humanize(x.sub_pillar),PILLARS[x.pillar].label].join(" ").toLowerCase();return words.every(w=>t.includes(w));});
 const order=Object.keys(PROGRAMS).sort((a,b)=>(a===m.client.program_id?0:1)-(b===m.client.program_id?0:1));
 const body=order.map(p=>{
  const groups=Object.entries(PILLARS).map(([k,x])=>{const list=hit.filter(i=>i.program_id===p&&i.pillar===k).sort((a,b)=>a.week_number-b.week_number||(a.position??99)-(b.position??99));return list.length?`<h3 class="mp-group">${e(x.label)}</h3><div class="mp-grid">${list.map(i=>tile(m,i,from)).join("")}</div>`:"";}).join("");
  return groups&&`<h2 class="mp-head">${e(PROGRAMS[p].label)}</h2>${groups}`;
 }).join("");
 return `<h1 class="mp-title">Library</h1><form class="mp-search" role="search" method="get" action="${e(m.to({}).split("?")[0])}">${[...new URLSearchParams(m.to({screen:"library"}).split("?")[1])].map(([k,v])=>`<input type="hidden" name="${e(k)}" value="${e(v)}">`).join("")}<input type="search" name="q" value="${e(q)}" maxlength="80" aria-label="Search your library" placeholder="Search your library"><button class="mp-quiet">Search</button></form>${body||`<p class="mp-soon">${q?`Nothing matches “${e(q)}”. Try fewer words.`:"Videos show here as they are added."}</p>`}`;
}
function itemScreen(m,x,from){
 const back=from.from==="library"?{screen:"library",...(from.q?{q:from.q}:{})}:from.week?{week:from.week}:{};
 const label=from.from==="library"?"Library":from.week?"Week "+from.week:"This week";
 return `<a class="mp-back" href="${e(m.to(back))}">‹ ${label}</a><h1 class="mp-title">${e(x.title)}</h1>${tag(x)}<p class="mp-meta">${e([PROGRAMS[x.program_id].label,humanize(x.sub_pillar),minutes(x.duration)].filter(Boolean).join(" · "))}</p>${media(m,x)}<div class="mp-words">${paras(x.description)}</div>${files(m,x)}<div class="mp-after">${doneButton(m,x,m.to({item:x.key,...from}))}</div>`;
}
const helpScreen=m=>`<h1 class="mp-title">Help</h1><p>Questions about a movement, your schedule or getting in? Email Mason and he’ll get back to you.</p><p><a class="mp-button" href="mailto:${HELP_EMAIL}">Email Mason</a></p><p class="mp-soon">If something hurts, stop and tell Mason before you try it again.</p>${m.preview?"":`<div class="mp-after">${button(m,{op:"signout"},"Sign out","mp-quiet")}</div>`}`;
const message=(title,text)=>`<h1 class="mp-title">${e(title)}</h1><p>${e(text)}</p><p><a class="mp-button" href="mailto:${HELP_EMAIL}">Email Mason</a></p>`;

// Returns {body,screen,status}. This is the one place that decides what a client may open.
export function clientScreen(m,q){
 const {a,client}=m,ask=q.get("screen"),item=q.get("item"),week=q.get("week");
 if(ask==="help")return {screen:"help",status:200,body:helpScreen(m)};
 if(a.state==="soon")return {screen:"week",status:200,body:message("Almost time",`Your program opens ${niceDay(client.starts_on)}. Come back then and week 1 will be here.`)};
 if(a.state==="ended")return {screen:"week",status:200,body:message("Your access has ended",`It ran through ${niceDay(client.ends_on)}. Your progress is saved. To keep going, talk with Mason.`)};
 if(a.state!=="open")return {screen:"week",status:200,body:message("Your access is paused","Your progress is saved. Email Mason and he’ll sort it out.")};
 if(item!==null){
  const x=m.items.find(x=>x.key===item),from={from:q.get("from")==="library"?"library":"week",...(q.get("q")?{q:q.get("q").slice(0,80)}:{}),...(/^([1-9]|1[0-2])$/.test(week||"")?{week:Number(week)}:{})};
  if(x&&canOpen(m,x))return {screen:from.from,status:200,item:x,body:itemScreen(m,x,from)};
  const later=x?.media==="text"&&x.program_id===client.program_id&&x.week_number<=a.weeks;
  return {screen:"week",status:404,body:later?`<h1 class="mp-title">Not open yet</h1><p>This opens with week ${x.week_number}, on ${e(niceDay(a.opensOn(x.week_number)))}.</p>`:'<h1 class="mp-title">Not available</h1><p>This isn’t part of what’s open for you right now.</p>'};
 }
 if(ask==="program")return {screen:"program",status:200,body:programScreen(m)};
 if(ask==="library")return {screen:"library",status:200,body:libraryScreen(m,(q.get("q")||"").trim().slice(0,80))};
 if(week!==null){
  const w=Number(week);
  if(a.isOpen(w)&&Number.isInteger(w))return {screen:w===a.current?"week":"program",status:200,body:weekScreen(m,w)};
  return {screen:"program",status:404,body:`<h1 class="mp-title">Not open yet</h1><p>${Number.isInteger(w)&&w>=1&&w<=a.weeks?`Week ${w} opens ${e(niceDay(a.opensOn(w)))}.`:"That week isn’t part of what’s open for you right now."}</p><p><a class="mp-button" href="${e(m.to({}))}">Go to this week</a></p>`};
 }
 if(!a.current)return {screen:"week",status:200,body:message("Almost time",`Week 1 opens ${niceDay(a.opensOn(1))}.`)};
 return {screen:"week",status:200,body:weekScreen(m,a.current)};
}
export const clientFrame=(m,{screen,body})=>`<div class="mp"><header class="mp-bar"><a href="${e(m.to({}))}">Mason Palmer</a></header><nav class="mp-nav" aria-label="Your program">${Object.entries(SCREENS).map(([k,l])=>`<a ${k===screen?'aria-current="page" ':""}href="${e(m.to(k==="week"?{}:{screen:k}))}">${l}</a>`).join("")}</nav><div class="mp-main">${body}</div></div>`;

// The weekly email, for the owner to read. Nothing sends it yet.
export function weeklyEmail(v){
 const lesson=v.lessons[0];
 return {subject:`Week ${v.week}: ${v.title}`,html:`<p>Hi there,</p>${paras(v.overview)||`<p>Here is your week.</p>`}<p><b>This week’s lesson</b><br>${lesson?e(lesson.title):"Not filmed yet"}</p><p><b>Your movements, 3 to 5 times this week</b></p>${v.movements.length?`<ul>${v.movements.map(x=>`<li>${e(x.title)}</li>`).join("")}</ul>`:"<p>Not filmed yet</p>"}<p><span class="mp-button">Open week ${v.week}</span></p><p>Mason</p>`,checkin:v.checkin};
}
// Tiles fetch a playable link only when they are on screen or tapped.
export const playScript=page=>String.raw`
(()=>{
const links=new Map(),link=id=>{if(!links.has(id))links.set(id,fetch("${page}?play="+encodeURIComponent(id),{redirect:"error"}).then(r=>r.json()).then(x=>x.ok?x:null).catch(()=>null).then(x=>{if(!x)links.delete(id);return x;}));return links.get(id);};
const seen=new IntersectionObserver(list=>{for(const x of list)if(x.isIntersecting){seen.unobserve(x.target);link(x.target.dataset.play||x.target.dataset.poster).then(v=>{if(v)x.target.style.backgroundImage='url("'+v.poster+'")';});}});
window.watchTiles=(from=document)=>from.querySelectorAll("[data-play],[data-poster]").forEach(x=>seen.observe(x));
document.addEventListener("click",async ev=>{
 const b=ev.target.closest("[data-play]");if(!b)return;
 b.setAttribute("aria-busy","true");const v=await link(b.dataset.play);b.removeAttribute("aria-busy");
 if(!v){const p=document.createElement("span");p.className="mp-fail";p.textContent="This video didn’t load. Tap to try again.";b.replaceChildren(p);return;}
 // YouTube refuses to play for a page that hides where it is.
 const f=document.createElement("iframe");f.className="mp-shot";f.referrerPolicy="strict-origin-when-cross-origin";f.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";f.allowFullscreen=true;f.title=(b.getAttribute("aria-label")||"Video").replace(/^Play /,"");f.src=v.player;b.replaceWith(f);f.focus();
});
window.watchTiles();
})();
`;
export const clientCss=`
.mp{max-width:46rem;margin:0 auto;background:#fffdf8;border:1px solid #ded5c9;border-radius:14px;overflow:hidden;overflow-wrap:anywhere;color:#29251f;font-size:1rem;line-height:1.6}.mp *{box-sizing:border-box}
.mp-bar{background:#3a3a3a}.mp-bar a{display:flex;align-items:center;min-height:52px;padding:0 clamp(1.1rem,4vw,2.2rem);color:#fff;font-size:.8rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;text-decoration:none}
.mp-nav{display:flex;gap:clamp(1rem,5vw,1.8rem);padding:0 clamp(1.1rem,4vw,2.2rem);border-bottom:1px solid #ded5c9}.mp-nav a{display:flex;align-items:center;min-height:48px;color:#5f574e;text-decoration:none;font-weight:600;border-bottom:2px solid transparent;margin-bottom:-1px}.mp-nav a[aria-current]{color:#29251f;border-color:#8b5035}
.mp-main{padding:clamp(1.3rem,4vw,2.2rem) clamp(1.1rem,4vw,2.2rem) 2.6rem}.mp-main>:first-child{margin-top:0}
.mp :is(h1,h2,h3){line-height:1.25;letter-spacing:0}.mp p{margin:.5rem 0}.mp-main a:not([class]){color:#784e3a}.mp :is(a,button,input):focus-visible{outline:3px solid #8b5035;outline-offset:3px}
.mp-eyebrow{margin:0!important;color:#8b5035;font-size:.92rem;font-weight:650}.mp-title{font-family:var(--practice-display,Georgia,serif);font-size:clamp(1.75rem,6vw,2.4rem);font-weight:400;margin:.2rem 0 .6rem}.mp-meta{color:#5f574e}
.mp h2.mp-head,.mp h3.mp-head{font-family:inherit;font-size:1.15rem;font-weight:650;margin:2.1rem 0 .7rem}.mp-head span{font-weight:400;color:#5f574e;font-size:.94rem;margin-left:.4rem}.mp-group{font-size:1rem;font-weight:600;color:#5f574e;margin:1.1rem 0 .6rem;font-family:inherit}
.mp-next{margin:1.4rem 0;padding:1.3rem 1.4rem;border-radius:12px;background:#f5efe6}.mp-next h2{font-family:inherit;font-size:1.3rem;font-weight:650;margin:.2rem 0 .3rem}.mp-next .mp-button{margin-top:.6rem}.mp-welcome{padding-left:.9rem;border-left:3px solid #d39a6b}.mp-catch{color:#5f574e}
.mp-button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:.5rem 1.4rem;border:0;border-radius:6px;background:#784e3a;color:#fff;font:inherit;font-weight:650;text-decoration:none;cursor:pointer}.mp-quiet{min-height:46px;padding:.4rem 1rem;border:1px solid #cabcab;border-radius:6px;background:none;color:#29251f;font:inherit;font-weight:600;cursor:pointer}.mp button:disabled{opacity:.65;cursor:default}.mp form{margin:0}
.mp-shot{display:grid;place-items:center;width:100%;aspect-ratio:16/9;padding:0;border:0;border-radius:10px;background:#d8c8b3 center/cover no-repeat;overflow:hidden;cursor:pointer;object-fit:cover}iframe.mp-shot{background:#111}.mp-shot[aria-busy]{opacity:.6}.mp-text{font-weight:650;color:#4e3124;background:#ebdfce}.mp-fail{padding:1rem;color:#29251f;font:inherit}
.mp-play{width:52px;height:52px;border-radius:50%;background:#29251fd9;display:grid;place-items:center}.mp-play::after{content:"";border-left:15px solid #fff;border-block:9px solid transparent;margin-left:4px}
.mp-lesson h3{margin:.8rem 0 .2rem;font-size:1.2rem;font-family:inherit;font-weight:650}.mp :is(.mp-lesson,.mp-move) h3 a{color:inherit;text-decoration-color:#cabcab;text-underline-offset:.2em}.mp-lesson+.mp-lesson{margin-top:1.8rem}.mp-lesson :is(form,.mp-row){margin-top:.9rem}
.mp-move{display:grid;grid-template-columns:minmax(7rem,11rem) 1fr;gap:1rem;padding:1rem 0;border-top:1px solid #e9e1d5;align-items:start}.mp-move:has(iframe){grid-template-columns:1fr}.mp-move h3{margin:0;font-size:1.05rem;font-family:inherit;font-weight:650}.mp-move p{margin:.2rem 0;color:#4c453e}.mp small{color:#5f574e;font-size:.9rem}
.mp-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.7rem 1rem}.mp-practice{padding:1rem 0 0;border-top:1px solid #e9e1d5}.mp-done{font-weight:650;color:#3f6140}
.mp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,11.5rem),1fr));gap:1.3rem 1.1rem}.mp-tile{color:inherit;text-decoration:none}.mp-tile b,.mp-tile small{display:block}.mp-tile b{margin-top:.5rem;font-weight:600;line-height:1.35}
.mp-list{list-style:none;margin:1.2rem 0;padding:0}.mp-list li{border-top:1px solid #e9e1d5}.mp-list li>a,.mp-locked{display:block;padding:.9rem 0;color:inherit!important;text-decoration:none}.mp-list b,.mp-list small{display:block}.mp-list b{font-weight:600}.mp-list a b{text-decoration:underline;text-decoration-color:#cabcab;text-underline-offset:.2em}.mp-locked b{color:#5f574e}
.mp-search{display:flex;gap:.6rem;margin:0 0 1rem!important}.mp-search input[type=search]{flex:1;min-width:0;min-height:46px;padding:.4rem .8rem;border:1px solid #cabcab;border-radius:6px;background:#fff;color:inherit;font:inherit;font-size:16px}
.mp-back{display:inline-flex;align-items:center;min-height:44px;color:#784e3a;font-weight:600;text-decoration:none}.mp-words{margin:1.2rem 0}.mp-after{margin-top:1.8rem}
.mp-note{margin:1.5rem 0 0;padding:1rem 1.2rem;border-radius:10px;background:#f5efe6}.mp-note p{margin:.2rem 0 0}.mp-soon{color:#5f574e}.mp-draft{display:inline-block;margin-left:.5rem;padding:.05rem .5rem;border-radius:4px;background:#f1d4ab;color:#4e3124;font-size:.8rem;font-weight:650}
@media(max-width:480px){.mp-move{grid-template-columns:7rem 1fr;gap:.9rem}.mp-play{width:42px;height:42px}}
`;
