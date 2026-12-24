// Every client screen. The signed-in portal and the owner's preview both draw from here, so the
// preview can't drift from the real thing. It only receives course text and media for one client.
//
// m: {client,a,items,texts,marks,visits,plan,check,preview,to(params),photo(x),file(x,f),toggle(fields)}
//   a       accessFor(client,now)
//   items   what may be shown, already limited to placed work
//   visits  confirmed appointment times, or null when the portal doesn't show them
//   plan    the daily plan Mason set, or null to follow the program
//   check   {sunday,answers} for the open weekly check-in, or null
//   to      builds a link to another screen
//   toggle  preview only: a link that pretends to press a button. Nothing is saved.
import {PROGRAMS,PILLARS,humanize} from "./content-curriculum.mjs";
import {WEEKS,weekItems,weekMovements,hasSession,hasAssessment} from "./course-plan.mjs";
import {filesOf} from "./course-publish.mjs";
import {CHECKIN,didMark,isConcern,planFor} from "./portal-coach.mjs";
import {niceDay,practiceDays,practicedSince,LESSONS} from "./portal-rules.mjs";
import {visitTime} from "./portal-visits.mjs";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const paras=x=>String(x||"").split(/\n{2,}/).filter(Boolean).map(p=>`<p>${e(p).replace(/\n/g,"<br>")}</p>`).join("");
const minutes=s=>s>0?s<60?s+" sec":Math.round(s/60)+" min":"";
const size=n=>n>=1e6?(n/1e6).toFixed(1)+" MB":Math.max(1,Math.round(n/1000))+" KB";
export const SCREENS=Object.freeze({week:"This week",program:"Program",library:"Library",help:"Help"});
export const HELP_EMAIL="hello@masonpalmer.co";

export function weekView({program,week,items,texts}){
 const w=WEEKS.find(w=>w.program===program&&w.week===week),t=texts.get(w.id)||{},list=weekItems(items,w.id);
 return {...w,title:t.title||w.title,overview:t.overview||"",practice:t.practice||"",checkin:t.checkin||"",assessment:hasAssessment(week)?t.assessment||"":"",ready:texts.has(w.id),
  lessons:list.filter(x=>x.role==="lesson"&&x.media!=="photo"),movements:weekMovements(items,program,week),extras:list.filter(x=>x.role==="extra"||x.media==="photo"||x.role==="practice"&&x.media==="text")};
}
export const canOpen=(m,x)=>m.a.canOpen(x);
const isDone=(m,x)=>m.marks.has("done:"+x.key);
const isHeld=(m,x)=>Boolean(m.plan?.paused?.includes(x.key));
const HELD="Mason paused this one for you. Leave it out until he says it’s okay.";
const nothing=v=>!v.lessons.length&&!v.movements.length;
function weekState(m,v){
 if(nothing(v))return "Being prepared";
 if(!v.lessons.length)return "";
 if(v.lessons.every(x=>isDone(m,x)))return "Complete";
 return v.lessons.some(x=>isDone(m,x)||m.marks.has("seen:"+x.key))||practiceDays(m.marks,m.client,v.week)?"In progress":"Not started";
}
const viewOf=(m,week)=>weekView({program:m.client.program_id,week,items:m.items,texts:m.texts});
const allWeeks=m=>Array.from({length:m.a.lessons},(_,i)=>viewOf(m,i+1));
const first=m=>m.client.name?m.client.name.split(/\s+/)[0]:"";

const tag=x=>x.draft?'<span class="mp-draft">Draft</span>':"";
const media=(m,x)=>x.media==="text"?"":x.media==="photo"?`<img class="mp-shot" src="${e(m.photo(x))}" alt="${e(x.title)}" loading="lazy">`:`<button type="button" class="mp-shot" data-play="${e(x.key)}" aria-label="Play ${e(x.title)}"><span class="mp-play" aria-hidden="true"></span></button>`;
const itemLink=(m,x,from)=>e(m.to({item:x.key,...from}));
const spot=x=>"i-"+x.key;
const tile=(m,x,from)=>`<a class="mp-tile" id="${e(spot(x))}" href="${itemLink(m,x,from)}">${x.media==="photo"?`<img class="mp-shot" src="${e(m.photo(x))}" alt="" loading="lazy">`:x.media==="text"?'<span class="mp-shot mp-text" aria-hidden="true">Read</span>':`<span class="mp-shot" data-poster="${e(x.key)}" aria-hidden="true"><span class="mp-play"></span></span>`}<b>${e(x.title)}</b>${tag(x)}<small>${e([humanize(x.sub_pillar),minutes(x.duration),isHeld(m,x)?"Paused":isDone(m,x)?"Done":""].filter(Boolean).join(" · "))}</small></a>`;
// In the preview a button only pretends: it reloads the made-up client with that change.
const button=(m,fields,label,look="mp-button",about="")=>m.preview?`<a class="${look}" href="${e(m.toggle(fields))}"${about?` aria-label="${e(about)}"`:""}>${e(label)}</a>`
 :`<form method="post">${Object.entries(fields).map(([k,v])=>`<input type="hidden" name="${k}" value="${e(v)}">`).join("")}<button class="${look}"${about?` aria-label="${e(about)}"`:""}>${e(label)}</button></form>`;
const doneButton=(m,x,back)=>isDone(m,x)?`<div class="mp-row"><span class="mp-done">Done</span>${button(m,{op:"done",id:x.key,on:"",back},"Mark as not done","mp-quiet")}</div>`:button(m,{op:"done",id:x.key,on:"1",back},"Mark as done");
const fileList=(m,x)=>{const list=filesOf(x);return list.length?`<section class="mp-card"><h2>Files</h2><ul class="mp-list">${list.map(f=>`<li><a href="${e(m.file(x,f))}"><b>${e(f.name)}</b><small>${size(f.size)}</small></a></li>`).join("")}</ul></section>`:"";};
const soon=text=>`<p class="mp-soon">${e(text)}</p>`;

// What is coming: the next appointment, the next lesson, and the end of access.
function comingUp(m){
 const {a,client,visits}=m,next=a.next,rows=[];
 if(visits?.length)rows.push(["Your next appointment",visitTime(visits[0],client.time_zone)]);
 if(next)rows.push([`Lesson ${next}: ${viewOf(m,next).title}`,"Opens "+niceDay(a.opensOn(next))]);
 if(client.ends_on)rows.push(["Your access","Through "+niceDay(client.ends_on)]);
 return rows.length?`<section class="mp-card"><h2>Coming up</h2><dl>${rows.map(([k,v])=>`<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`).join("")}</dl></section>`:"";
}
function progressCard(m){
 const views=allWeeks(m),open=views.filter(v=>m.a.isOpen(v.week)).flatMap(v=>v.lessons),done=open.filter(x=>isDone(m,x)).length;
 return `<section class="mp-card"><h2>Your progress</h2><p>${open.length?`<b>${done} of ${open.length}</b> open ${open.length===1?"lesson":"lessons"} done`:"Your first lesson will show here."}</p><ol class="mp-steps">${views.map(v=>{const on=m.a.isOpen(v.week),st=on?weekState(m,v)||"Open":"Opens "+niceDay(m.a.opensOn(v.week),true);return `<li data-on="${on?st==="Complete"?"done":"open":""}"${v.week===m.a.current?' aria-current="step"':""}>${on?`<a href="${e(m.to(v.week===m.a.current?{}:{week:v.week}))}">Lesson ${v.week}</a>`:`<span>Lesson ${v.week}</span>`}<small>${e(st)}</small></li>`;}).join("")}</ol></section>`;
}
const helpCard=()=>`<section class="mp-card"><h2>Need a hand?</h2><p>Ask about a movement, your schedule or anything that feels off.</p><p><a href="mailto:${HELP_EMAIL}">Email Mason</a></p></section>`;

const moveCard=(m,x,from,more="")=>`<article class="mp-move" id="${e(spot(x))}">${media(m,x)}<div><h3><a href="${itemLink(m,x,from)}">${e(x.title)}</a>${tag(x)}</h3>${more||(x.description?`<p>${e(x.description)}</p>`:"")}</div></article>`;
const didIt=(m,p,slot)=>m.marks.has(didMark(m.a.today,slot,p.x.key));
const slots=p=>p.times===2?[1,2]:[1];
// One button for once a day, two for morning and evening.
function planRow(m,p,from,back){
 const checks=slots(p).map(n=>{const on=didIt(m,p,n),name=p.times===2?["Morning","Evening"][n-1]:on?"Done today":"Check off";
  return button(m,{op:"did",id:p.x.key,slot:n,on:on?"":"1",back},(on?"✓ ":"")+name,on?"mp-quiet mp-ticked":"mp-quiet",`${p.x.title}, ${p.times===2?name.toLowerCase():"today"}: ${on?"done, tap to undo":"check off"}`);}).join("");
 return moveCard(m,p.x,from,`${p.amount?`<p><b>${e(p.amount)}</b></p>`:p.x.description?`<p>${e(p.x.description)}</p>`:""}<div class="mp-checks">${checks}</div>`);
}
function checkinCard(m){
 const c=m.check;if(!c)return "";
 if(c.answers)return `<section class="mp-note" id="checkin"><b>Thanks for checking in</b><p>${isConcern(c.answers)?`Leave out anything that doesn’t feel good, and <a href="mailto:${HELP_EMAIL}">email Mason</a> before you try it again. If you’re worried about it, check with your doctor.`:"Mason reads these on Mondays."}</p></section>`;
 const intro=m.texts.get(WEEKS.find(w=>w.program===m.client.program_id&&w.week===m.a.current)?.id)?.checkin;
 return `<section class="mp-next" id="checkin"><p class="mp-eyebrow">Four quick taps</p><h2>Your weekly check-in</h2>${paras(intro)}<form method="post" class="mp-asks"><input type="hidden" name="op" value="checkin"><input type="hidden" name="sunday" value="${e(c.sunday)}">${CHECKIN.map(q=>`<fieldset><legend>${e(q.ask)}</legend><div>${Object.entries(q.options).map(([v,l])=>`<label><input type="radio" name="${q.id}" value="${v}" required><span>${e(l)}</span></label>`).join("")}</div></fieldset>`).join("")}<button class="mp-button"${m.preview?" disabled":""}>${m.preview?"Clients send it here":"Send to Mason"}</button></form><p class="mp-soon">Want to say more? <a href="mailto:${HELP_EMAIL}">Email Mason</a>.</p></section>`;
}
function weekScreen(m,week){
 const v=viewOf(m,week),{a,client}=m,now=week===a.current,from={from:"week",...(now?{}:{week})},back=m.to(now?{}:{week});
 const days=now?practicedSince(m.marks,a.weekFrom):practiceDays(m.marks,client,week),fresh=now&&a.opensOn(week)>=a.weekFrom,plan=now?planFor(m):{own:false,all:[],list:[],note:""},total=plan.list.reduce((n,p)=>n+p.times,0),did=plan.list.reduce((n,p)=>n+slots(p).filter(s=>didIt(m,p,s)).length,0),empty=nothing(v)&&!plan.list.length;
 const hero={eyebrow:`${PROGRAMS[client.program_id].label} · ${now?`Week ${a.programWeek} of ${a.programWeeks} · ${a.focus}`:`Lesson ${week} of ${a.lessons}`}`,title:v.title,tall:now,back:now?null:[m.to({screen:"program"}),"Program"],
  text:now?m.marks.size?`Welcome back${first(m)?", "+first(m):""}.`:`Welcome${first(m)?", "+first(m):""}. Lessons open on a schedule. Start with this one, then practice a little each day.`:week<a.current?`You’re looking back at lesson ${week}. Everything here is still yours to use.`:`Lesson ${week} is open too. Start it whenever you like.`};
 const side=progressCard(m)+comingUp(m)+helpCard();
 const behind=now?allWeeks(m).find(w=>w.week!==week&&a.isOpen(w.week)&&w.lessons.some(x=>!isDone(m,x))):null,ahead=behind?.week>week;
 const todo=v.lessons.find(x=>!isDone(m,x)),resume=todo&&m.marks.has("seen:"+todo.key);
 const catchUp=behind?`<p class="mp-catch">${empty?"In the meantime, you can":ahead?"Want more?":"Fell behind? No rush."} <a href="${e(m.to({week:behind.week}))}">${ahead?empty?"start":"Start":empty?"pick up":"Pick up"} lesson ${behind.week}</a>${empty?".":" when you like."}</p>`:"";
 // An unfinished lesson never says the client is done. There was nothing for them to do.
 if(empty){
  const library=m.items.some(x=>canOpen(m,x));
  return {hero,side,main:`${now?checkinCard(m):""}${paras(v.overview)}<section class="mp-next"><h2>Lesson ${week} isn’t ready yet</h2><p>Mason is still putting this lesson together. There’s nothing you need to do for it right now.</p>${library?`<a class="mp-button" href="${e(m.to({screen:"library"}))}">Browse your library</a>`:`<a class="mp-button" href="mailto:${HELP_EMAIL}">Email Mason</a>`}</section>${catchUp}${extras(m,v,from)}${notes(m,v,now)}`};
 }
 const more=v.movements.filter(x=>!isHeld(m,x)&&!plan.list.some(p=>p.x.key===x.key)),held=plan.all.filter(p=>isHeld(m,p.x)).map(p=>p.x.title);let next="";
 if(now)next=todo?`<p class="mp-eyebrow">${resume?"Pick up where you left off":"Next"}</p><h2>${e(todo.title)}</h2><p>${resume?"You opened this lesson and haven’t marked it done.":"Watch this first."}</p><a class="mp-button" href="${itemLink(m,todo,from)}">${resume?"Resume lesson":"Open lesson"}</a>`
  :did<total?`<p class="mp-eyebrow">Today</p><h2>${did?`${did} of ${total} done`:"Your practice is ready"}</h2><p>${did?"Finish the rest whenever you like.":"A few minutes is plenty."}</p><a class="mp-button" href="#movements">${did?"Keep going":"Start today’s practice"}</a>`
  :`<h2>You’re all set for today</h2><p>${a.next?`Lesson ${a.next} opens ${e(niceDay(a.opensOn(a.next)))}.`:"Revisit anything you like in your library."}</p>`;
 return {hero,side,main:`${now?checkinCard(m):""}${next?`<section class="mp-next">${next}</section>`:""}${catchUp}${paras(v.overview)}
<h2 class="mp-head">${fresh?"This week’s lesson":now?"Your current lesson":"Lesson"}</h2>${v.lessons.map(x=>`<article class="mp-lesson" id="${e(spot(x))}">${media(m,x)}<h3><a href="${itemLink(m,x,from)}">${e(x.title)}</a>${tag(x)}</h3>${x.media==="text"?`<p>${e(x.description?.split("\n")[0]?.slice(0,200))}</p>`:paras(x.description)}${doneButton(m,x,back)}</article>`).join("")||soon("This lesson’s video isn’t ready yet.")}
${now?`<h2 class="mp-head" id="movements">Today’s practice${total?` <span>${did} of ${total} done</span>`:""}</h2>${plan.note?`<div class="mp-note mp-from"><b>From Mason</b>${paras(plan.note)}</div>`:""}${paras(v.practice)}
${plan.list.map(p=>planRow(m,p,from,back)).join("")||(held.length?"":soon("This lesson has no daily practice."))}${held.length?`<p class="mp-soon">Paused for now: ${e(held.join(", "))}. Leave ${held.length===1?"it":"them"} out until Mason says it’s okay.</p>`:""}${total?`<p class="mp-practice">Practiced ${days} ${days===1?"day":"days"} this week. If something hurts, stop and tell Mason.</p>`:""}
${more.length?`<h2 class="mp-head">${total?"More from this lesson":"Movements in this lesson"}</h2>${more.map(x=>moveCard(m,x,from)).join("")}`:""}`
 :`<h2 class="mp-head" id="movements">Movements</h2>${paras(v.practice)}${v.movements.map(x=>moveCard(m,x,from,isHeld(m,x)?`<p>${HELD}</p>`:"")).join("")||soon("No movements in this lesson yet.")}${v.movements.length&&days?`<p class="mp-practice">You practiced ${days} ${days===1?"day":"days"} during this lesson.</p>`:""}`}
${extras(m,v,from)}${notes(m,v,now)}`};
}
const extras=(m,v,from)=>v.extras.length?`<h2 class="mp-head">Also in this lesson</h2><div class="mp-grid">${v.extras.filter(x=>canOpen(m,x)).map(x=>tile(m,x,from)).join("")}</div>`:"";
// The newest assessment words among the lessons that are open.
const checkText=m=>{for(let w=m.a.current;w;w--){const t=viewOf(m,w).assessment;if(t)return t;}return "";};
const notes=(m,v,now)=>(now&&!m.a.over&&hasSession(m.a.programWeek)?`<div class="mp-note"><b>Massage and movement session</b><p>${m.visits?.length?`Your next appointment is ${e(visitTime(m.visits[0],m.client.time_zone))}.`:"This is a session week. Mason will confirm the time with you."}</p></div>`:"")
 +(now&&!m.a.over&&hasAssessment(m.a.programWeek)?`<div class="mp-note"><b>Monthly progress check</b>${paras(checkText(m))||"<p>Look at what has changed this month.</p>"}</div>`:"");

function programScreen(m){
 const {a,client}=m,views=allWeeks(m);
 const inside=v=>[...v.lessons,...v.movements].map(x=>`<li><a href="${itemLink(m,x,{from:"program",week:v.week})}"><b>${e(x.title)}</b>${tag(x)}<small>${e([x.role==="lesson"?"Lesson":"Movement",minutes(x.duration),isHeld(m,x)?"Paused":isDone(m,x)?"Done":""].filter(Boolean).join(" · "))}</small></a></li>`).join("");
 const row=v=>{
  if(!a.isOpen(v.week))return `<li class="mp-week mp-locked"><b>Lesson ${v.week}. ${e(v.title)}</b><small>Opens ${e(niceDay(a.opensOn(v.week)))}</small></li>`;
  const st=weekState(m,v),here=v.week===a.current,list=inside(v);
  return `<li class="mp-week" id="week-${v.week}"><details${here?" open":""}><summary><b>Lesson ${v.week}. ${e(v.title)}</b><small>${e([here?"Current":"",st||"Open"].filter(Boolean).join(" · "))}</small></summary>${list?`<ul class="mp-list">${list}</ul>`:soon("Mason is still putting this lesson together.")}<p><a href="${e(m.to(here?{}:{week:v.week}))}">Open lesson ${v.week}</a></p></details></li>`;
 };
 return {hero:{eyebrow:"Your program",title:PROGRAMS[client.program_id].label,text:a.lessons<LESSONS?`${a.programWeeks} weeks, ${a.lessons} lessons. A new one opens each week.`:`${a.programWeeks} weeks, ${a.lessons} lessons. They come weekly at first, then further apart, so you have more time to practice.`},side:progressCard(m)+comingUp(m)+helpCard(),
  main:`${Object.values(PILLARS).map(p=>{const list=views.filter(v=>p.weeks.includes(v.week));return list.length?`<h2 class="mp-head">${e(p.label)}</h2><ol class="mp-weeks">${list.map(row).join("")}</ol>`:"";}).join("")}${a.lessons<LESSONS?soon(`Your trial is the first ${a.programWeeks} weeks of the full program, lessons 1 to ${a.lessons}. If you’d like to keep going after that, talk with Mason. Nothing continues or charges on its own.`):""}`};
}
function libraryScreen(m,q,pillar){
 const words=q.toLowerCase().split(/\s+/).filter(Boolean),from={from:"library",...(q?{q}:{}),...(pillar?{pillar}:{})};
 const mine=m.items.filter(x=>x.program_id===m.client.program_id),all=mine.filter(x=>canOpen(m,x)),later=mine.some(x=>!canOpen(m,x)&&x.week_number<=m.a.lessons);
 const hit=all.filter(x=>{const t=[x.title,x.description,humanize(x.sub_pillar),PILLARS[x.pillar].label].join(" ").toLowerCase();return(!pillar||x.pillar===pillar)&&words.every(w=>t.includes(w));});
 const body=Object.entries(PILLARS).map(([k,x])=>{const list=hit.filter(i=>i.pillar===k).sort((a,b)=>a.week_number-b.week_number||(a.position??99)-(b.position??99));return list.length?`<h2 class="mp-head">${e(x.label)}</h2><div class="mp-grid">${list.map(i=>tile(m,i,from)).join("")}</div>`:"";}).join("");
 const chips=Object.entries(PILLARS).filter(([k])=>all.some(x=>x.pillar===k)),chip=(k,l)=>`<a ${k===pillar?'aria-current="true" ':""}href="${e(m.to({screen:"library",...(q?{q}:{}),...(k?{pillar:k}:{})}))}">${e(l)}</a>`;
 const form=`<form class="mp-search" role="search" method="get" action="${e(m.to({}).split("?")[0])}">${[...new URLSearchParams(m.to({screen:"library",...(pillar?{pillar}:{})}).split("?")[1])].map(([k,v])=>`<input type="hidden" name="${e(k)}" value="${e(v)}">`).join("")}<input type="search" name="q" value="${e(q)}" maxlength="80" aria-label="Search your library" placeholder="Search your library"><button class="mp-button">Search</button></form>`;
 return {hero:{eyebrow:PROGRAMS[m.client.program_id].label,title:"Library",text:"Come back to anything that helped."},
  main:`${form}${chips.length>1?`<nav class="mp-chips" aria-label="Show">${chip("","Everything")}${chips.map(([k,x])=>chip(k,x.label)).join("")}</nav>`:""}${body||(q||pillar?`<p class="mp-soon">${q?`Nothing matches “${e(q)}”. Try fewer words.`:"Nothing here yet."} <a href="${e(m.to({screen:"library"}))}">Show everything</a></p>`:soon("Your videos will show here as Mason adds them."))}${later&&!q?soon("More opens with each new lesson."):""}`};
}
function itemScreen(m,x,from){
 const back=from.from==="library"?{screen:"library",...(from.q?{q:from.q}:{}),...(from.pillar?{pillar:from.pillar}:{})}:from.from==="program"?{screen:"program"}:from.week?{week:from.week}:{};
 const label=from.from==="library"?"Library":from.from==="program"?"Program":from.week?"Lesson "+from.week:"This week",hash=from.from==="program"?"#week-"+from.week:"#"+spot(x);
 const v=m.a.isOpen(x.week_number)?viewOf(m,x.week_number):null,line=v?[...v.lessons,...v.movements]:[],after=line[line.findIndex(i=>i.key===x.key)+1];
 const next=v&&line.some(i=>i.key===x.key)&&after?`<section class="mp-card"><h2>Next in lesson ${v.week}</h2><p><a href="${itemLink(m,after,from)}">${e(after.title)}</a><br><small>${after.role==="lesson"?"Lesson":"Movement"}</small></p></section>`:"";
 return {plain:true,side:fileList(m,x)+next+helpCard(),
  main:`<a class="mp-back" href="${e(m.to(back)+hash)}">‹ ${e(label)}</a>${media(m,x)}<h1 class="mp-title">${e(x.title)}</h1>${tag(x)}<p class="mp-meta">${e([`Lesson ${x.week_number}`,x.role==="practice"?"Movement":x.role==="lesson"?"":"Extra",humanize(x.sub_pillar),minutes(x.duration)].filter(Boolean).join(" · "))}</p><div class="mp-words">${paras(x.description)}</div><div class="mp-after">${isHeld(m,x)?`<div class="mp-note"><b>Paused</b><p>${HELD}</p></div>`:doneButton(m,x,m.to({item:x.key,...from}))}</div>`};
}
const helpScreen=m=>({hero:{eyebrow:"Help",title:"Ask Mason",text:"Questions about a movement, your schedule or getting in? Send an email and he’ll get back to you."},
 main:`<p><a class="mp-button" href="mailto:${HELP_EMAIL}">Email Mason</a></p><h2 class="mp-head">If something hurts</h2><p>Stop, and tell Mason before you try it again.</p><h2 class="mp-head">Where do I start?</h2><p>Open This week and do the lesson first. Then do today’s practice and check off each movement.</p><h2 class="mp-head">I missed a week</h2><p>Nothing disappears. Open Program, choose the lesson you missed, and carry on from there.</p><h2 class="mp-head">I need to change an appointment</h2><p>Email Mason. Appointments can’t be changed here.</p>${m.preview?"":`<div class="mp-after">${button(m,{op:"signout"},"Sign out","mp-quiet")}</div>`}`});
const message=(title,text,m,kind)=>({hero:{eyebrow:PROGRAMS[m.client.program_id].label,title,text},main:`<p><a class="mp-button" href="mailto:${HELP_EMAIL}">Email Mason</a></p>${kind==="soon"&&m.visits?.length?`<div class="mp-note"><b>Your next appointment</b><p>${e(visitTime(m.visits[0],m.client.time_zone))}</p></div>`:""}`});
const refuse=(title,text,m)=>({plain:true,main:`<h1 class="mp-title">${e(title)}</h1><p>${e(text)}</p><p><a class="mp-button" href="${e(m.to({}))}">Go to this week</a></p>`});

// Returns {body,screen,status}. This is the one place that decides what a client may open.
export function clientScreen(m,q){
 const {a,client}=m,ask=q.get("screen"),item=q.get("item"),week=q.get("week"),pillar=PILLARS[q.get("pillar")]?q.get("pillar"):"";
 const out=(screen,x,status=200)=>({screen,status,...x});
 if(ask==="help")return out("help",helpScreen(m));
 if(a.state==="soon")return out("week",message("Almost time",`Your program opens ${niceDay(client.starts_on)}. Come back then and lesson 1 will be here.`,m,"soon"));
 if(a.state==="ended")return out("week",message("Your access has ended",`It ran through ${niceDay(client.ends_on)}. Your progress is saved. To keep going, talk with Mason.`,m));
 if(a.state!=="open")return out("week",message("Your access is paused","Your progress is saved. Email Mason and he’ll sort it out.",m));
 if(item!==null){
  const x=m.items.find(x=>x.key===item),from={from:["library","program"].includes(q.get("from"))?q.get("from"):"week",...(q.get("q")?{q:q.get("q").slice(0,80)}:{}),...(pillar?{pillar}:{}),...(/^([1-9]|1[0-2])$/.test(week||"")?{week:Number(week)}:{})};
  if(x&&canOpen(m,x))return {...out(from.from,itemScreen(m,x,from)),item:x};
  const later=x&&x.program_id===client.program_id&&x.week_number<=a.lessons;
  return out("week",later?refuse("Not open yet",`This opens with lesson ${x.week_number}, on ${niceDay(a.opensOn(x.week_number))}.`,m):refuse("Not available","This isn’t part of what’s open for you right now.",m),404);
 }
 if(ask==="program")return out("program",programScreen(m));
 if(ask==="library")return out("library",libraryScreen(m,(q.get("q")||"").trim().slice(0,80),pillar));
 if(week!==null){
  const w=Number(week);
  if(a.isOpen(w)&&Number.isInteger(w))return out(w===a.current?"week":"program",weekScreen(m,w));
  return out("program",refuse("Not open yet",Number.isInteger(w)&&w>=1&&w<=a.lessons?`Lesson ${w} opens ${niceDay(a.opensOn(w))}.`:"That lesson isn’t part of what’s open for you right now.",m),404);
 }
 if(!a.current)return out("week",message("Almost time",`Lesson 1 opens ${niceDay(a.opensOn(1))}.`,m,"soon"));
 return out("week",weekScreen(m,a.current));
}
const heroOf=h=>`<header class="mp-hero"${h.tall?" data-tall":""}><div>${h.back?`<a class="mp-back" href="${e(h.back[0])}">‹ ${e(h.back[1])}</a>`:""}<p class="mp-eyebrow">${e(h.eyebrow)}</p><h1 class="mp-title">${e(h.title)}</h1>${h.text?`<p>${e(h.text)}</p>`:""}</div></header>`;
export const portalBar=(home,nav="")=>`<div class="mp-bar"><div><a href="${e(home)}">Mason Palmer</a>${nav}</div></div>`;
export const clientFrame=(m,x)=>`<div class="mp">${portalBar(m.to({}),`<nav class="mp-nav" aria-label="Your program">${Object.entries(SCREENS).map(([k,l])=>`<a ${k===x.screen?'aria-current="page" ':""}href="${e(m.to(k==="week"?{}:{screen:k}))}">${l}</a>`).join("")}</nav>`)}<main id="main">${x.hero?heroOf(x.hero):""}<div class="mp-wrap"${x.side?" data-side":""}><div class="mp-main">${x.main}</div>${x.side?`<aside class="mp-side" aria-label="Your progress and dates">${x.side}</aside>`:""}</div></main><footer class="mp-foot"><p>Mason Palmer</p><p><a href="mailto:${HELP_EMAIL}">${HELP_EMAIL}</a></p></footer></div>`;

// The one page shell for clients and for the owner's preview.
export function portalPage(req,title,body,{status=200,script="",headers={},css=""}={}){
 const nonce=crypto.randomUUID().replaceAll("-","");
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${e(title)} | Mason Palmer</title><link rel="stylesheet" href="/practice-type.css"><style nonce="${nonce}">${clientCss}${css}</style></head><body><a class="mp-skip" href="#main">Skip to content</a>${body}${script?`<script nonce="${nonce}">${script}</script>`:""}</body></html>`;
 return new Response(req.method==="HEAD"?null:html,{status,headers:{...portalHeaders,"Content-Type":"text/html; charset=utf-8",
  "Content-Security-Policy":`default-src 'none'; style-src 'self' 'nonce-${nonce}'; script-src 'nonce-${nonce}'; font-src 'self'; img-src 'self' https://i.ytimg.com https://*.cloudflarestream.com; frame-src https://www.youtube-nocookie.com https://*.cloudflarestream.com; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,...headers}});
}
export const portalHeaders=Object.freeze({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"same-origin"});

// The new-lesson email, for the owner to read. Nothing sends it yet.
export function weeklyEmail(v,name="there"){
 const lesson=v.lessons[0];
 return {subject:`Lesson ${v.week}: ${v.title}`,html:`<p>Hi ${e(name)},</p>${paras(v.overview)||`<p>Your next lesson is open.</p>`}<p><b>The lesson</b><br>${lesson?e(lesson.title):"Not filmed yet"}</p><p><b>New movements to explore</b></p>${v.movements.length?`<ul>${v.movements.map(x=>`<li>${e(x.title)}</li>`).join("")}</ul>`:"<p>Not filmed yet</p>"}<p><span class="mp-button">Open lesson ${v.week}</span></p><p>Mason</p>`,checkin:v.checkin};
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
// Also used by the owner page, where videos open in its side panel.
export const shotCss=`.mp-shot{display:grid;place-items:center;width:100%;aspect-ratio:16/9;padding:0;border:0;border-radius:6px;background:#d8c8b3 center/cover no-repeat;overflow:hidden;cursor:pointer;object-fit:cover}iframe.mp-shot{background:#111}.mp-shot[aria-busy]{opacity:.6}.mp-text{font-weight:650;color:#4e3124;background:#ebdfce}.mp-fail{padding:1rem;color:#29251f;font:inherit}
.mp-play{width:52px;height:52px;border-radius:50%;background:#29251fd9;display:grid;place-items:center}.mp-play::after{content:"";border-left:15px solid #fff;border-block:9px solid transparent;margin-left:4px}
`;
export const clientCss=`
html{background:#f5efe6;scroll-padding-top:5rem}body{margin:0;font-family:var(--practice-text,system-ui,sans-serif);color:#29251f}.mp-skip{position:absolute;left:-999px}.mp-skip:focus{left:1rem;top:1rem;background:#fff;padding:.7rem;z-index:9}
.mp{--gutter:clamp(1.15rem,5vw,4rem);min-height:100vh;display:flex;flex-direction:column;background:#fbf7f0;overflow-wrap:anywhere;font-size:1rem;line-height:1.6}.mp *{box-sizing:border-box}.mp main{flex:1}
.mp-bar>div,.mp-hero>div,.mp-wrap,.mp-foot{width:100%;max-width:78rem;margin-inline:auto;padding-inline:var(--gutter)}
.mp-bar{background:#2f2e2c}.mp-bar>div{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;column-gap:2rem}.mp-bar>div>a{display:flex;align-items:center;min-height:60px;color:#fff;font-size:.8rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;text-decoration:none}
.mp-nav{display:flex;gap:clamp(1rem,3vw,2.2rem)}.mp-nav a{display:flex;align-items:center;min-height:60px;color:#ded5c9;text-decoration:none;font-weight:600;border-bottom:3px solid transparent}.mp-nav a:hover{color:#fff}.mp-nav a[aria-current]{color:#fff;border-color:#d39a6b}
.mp-hero{color:#fff;background:#3b2a21 linear-gradient(90deg,#1d1511eb,#1d15118c 60%,#1d151147),#3b2a21;background-image:linear-gradient(90deg,#1d1511eb,#1d15118c 60%,#1d151147),url("/images/embody-hero.webp");background-size:cover;background-position:center 40%}.mp-hero>div{padding-block:clamp(1.8rem,4vw,3rem)}.mp-hero[data-tall]>div{padding-block:clamp(2.6rem,7vw,5.5rem)}.mp-hero p{max-width:38rem;margin:.4rem 0 0}.mp .mp-hero .mp-eyebrow{color:#f1d4ab}.mp .mp-hero .mp-back{color:#fff}
.mp-wrap{padding-block:clamp(1.6rem,4vw,3rem) 4rem}.mp-wrap:not([data-side]) .mp-main{max-width:none}
@media(min-width:62rem){.mp-wrap[data-side]{display:grid;grid-template-columns:minmax(0,1fr) 20rem;gap:clamp(2rem,5vw,4.5rem);align-items:start}.mp-side{position:sticky;top:1.5rem}}
.mp-side{display:grid;gap:1rem;margin-top:2.5rem}@media(min-width:40rem) and (max-width:61.99rem){.mp-side{grid-template-columns:1fr 1fr}}@media(min-width:62rem){.mp-side{margin-top:0}}
.mp-main>:first-child{margin-top:0}.mp :is(h1,h2,h3){line-height:1.25;letter-spacing:0}.mp p{margin:.5rem 0}.mp-main>p{max-width:42rem}.mp :is(.mp-main,.mp-side,.mp-foot) a:not([class]){color:#784e3a}.mp-side .mp-card p a,.mp-move h3 a,.mp-lesson h3 a{display:inline-flex;align-items:center;min-height:44px}.mp :is(a,button,input,summary):focus-visible{outline:3px solid #b0683f;outline-offset:3px}
.mp-eyebrow{margin:0!important;color:#8b5035;font-size:.92rem;font-weight:650}.mp-title{font-family:var(--practice-display,Georgia,serif);font-size:clamp(1.9rem,5vw,2.6rem);font-weight:400;margin:.2rem 0 .4rem;text-wrap:balance}.mp-hero[data-tall] .mp-title{font-size:clamp(2.2rem,6vw,3.6rem);line-height:1.1}.mp-meta{color:#5f574e}
.mp h2.mp-head{font-family:var(--practice-display,Georgia,serif);font-size:1.6rem;font-weight:400;margin:2.6rem 0 .9rem}.mp-head span{font-family:var(--practice-text,sans-serif);color:#5f574e;font-size:.94rem;margin-left:.5rem;white-space:nowrap}
.mp :is(.mp-card,.mp-next,.mp-note){background:#fffdf8;border:1px solid #e3d9cb;border-radius:8px}.mp-card{padding:1.2rem 1.3rem}.mp-card h2{font-family:inherit;font-size:1.02rem;font-weight:650;margin:0 0 .5rem}.mp-card .mp-list{margin:0}.mp-card .mp-list li:first-child{border:0}.mp-card dl{margin:0}.mp-card dl>div+div{margin-top:.8rem}.mp-card dt{font-weight:600}.mp-card dd{margin:0;color:#5f574e}
.mp-steps{list-style:none;margin:.8rem 0 0;padding:0}.mp-steps li{display:flex;justify-content:space-between;align-items:center;gap:1rem;min-height:38px;padding-left:1.6rem;position:relative}.mp-steps li::before{content:"";position:absolute;left:0;width:.8rem;height:.8rem;border:2px solid #cabcab;border-radius:50%}.mp-steps li[data-on=open]::before{border-color:#8b5035}.mp-steps li[data-on=done]::before{border-color:#3f6140;background:#3f6140}.mp-steps li[aria-current]{font-weight:650}.mp-steps small{font-weight:400;text-align:right}.mp-steps a{padding:.4rem 0}
.mp-next{margin:0 0 1.6rem;padding:clamp(1.3rem,3vw,2rem)}.mp-next h2{font-family:var(--practice-display,Georgia,serif);font-size:1.7rem;font-weight:400;margin:.2rem 0 .3rem}.mp-next .mp-button{margin-top:.7rem}.mp-catch{color:#5f574e}
.mp-button,.mp-quiet{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:.5rem 1.5rem;border:1px solid #784e3a;border-radius:4px;background:#784e3a;color:#fff;font:inherit;font-weight:650;text-decoration:none;cursor:pointer}.mp-button:hover{background:#633e2d}.mp-quiet{padding-inline:1rem;border-color:#bba890;background:none;color:#29251f;font-weight:600}.mp form{margin:0}
${shotCss}.mp-lesson h3{margin:.9rem 0 .2rem;font-size:1.25rem;font-family:inherit;font-weight:650}.mp :is(.mp-lesson,.mp-move) h3 a{color:inherit;text-decoration-color:#cabcab;text-underline-offset:.2em}.mp-lesson+.mp-lesson{margin-top:2.2rem}.mp-lesson :is(form,.mp-row,.mp-button){margin-top:.9rem}
.mp-move{display:grid;grid-template-columns:minmax(7rem,14rem) 1fr;gap:1.2rem;padding:1.2rem 0;border-top:1px solid #e3d9cb;align-items:start}.mp-move:has(iframe){grid-template-columns:1fr}.mp-move h3{margin:0;font-size:1.08rem;font-family:inherit;font-weight:650}.mp-move p{margin:.2rem 0;color:#4c453e}.mp small{color:#5f574e;font-size:.9rem}
.mp-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.7rem 1rem}.mp-practice{padding:1.1rem 0 0;border-top:1px solid #e3d9cb}.mp-done{font-weight:650;color:#3f6140}
.mp-checks{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:.7rem}.mp-ticked{border-color:#3f6140;background:#e9efe4;color:#2f4a30}.mp-from{margin:0 0 1rem}
.mp-asks fieldset{margin:1.2rem 0 0;padding:0;border:0}.mp-asks legend{padding:0;font-weight:650}.mp-asks fieldset>div{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.5rem}.mp-asks label{position:relative;display:inline-flex}.mp-asks input[type=radio]{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.mp-asks label span{display:flex;align-items:center;min-height:46px;padding:.3rem 1.1rem;border:1px solid #bba890;border-radius:4px}.mp-asks input:checked+span{border-color:#784e3a;background:#784e3a;color:#fff;font-weight:600}.mp-asks input:focus-visible+span{outline:3px solid #b0683f;outline-offset:3px}.mp-asks .mp-button{margin-top:1.4rem}.mp-asks .mp-button[disabled]{opacity:.6;cursor:default}
.mp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr));gap:1.8rem 1.4rem}.mp-tile{color:inherit;text-decoration:none}.mp-tile b,.mp-tile small{display:block}.mp-tile b{margin-top:.6rem;font-weight:600;line-height:1.35}.mp-tile:hover b{text-decoration:underline}
.mp-list,.mp-weeks{list-style:none;margin:.4rem 0;padding:0}.mp-list li{border-top:1px solid #e9e1d5}.mp-list li>a{display:block;padding:.8rem 0;color:inherit!important;text-decoration:none}.mp :is(.mp-list,.mp-week) :is(b,small){display:block}.mp-list b{font-weight:600}.mp-list a b{text-decoration:underline;text-decoration-color:#cabcab;text-underline-offset:.2em}
.mp-week{border-top:1px solid #d9cebf}.mp-weeks{border-bottom:1px solid #d9cebf}.mp-week summary{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0 1rem;min-height:60px;padding:.7rem 0;cursor:pointer;list-style:none}.mp-week summary::-webkit-details-marker{display:none}.mp-week summary b{flex:1 1 14rem;font-size:1.08rem;font-weight:650}.mp-week summary small::after{content:"+";display:inline-block;width:1rem;margin-left:.8rem;text-align:center;font-size:1.1rem}.mp-week details[open] summary small::after{content:"–"}.mp-week details{padding-bottom:.1rem}.mp-week details>:not(summary){margin-left:1rem}.mp-locked{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0 1rem;min-height:60px;padding:.7rem 0}.mp-locked b{color:#5f574e;font-weight:600}
.mp-search{display:flex;gap:.6rem;max-width:36rem}.mp-search input[type=search],.mp-field input{min-height:50px;padding:.4rem .9rem;border:1px solid #bba890;border-radius:4px;background:#fff;color:inherit;font:inherit;font-size:16px}.mp-search input[type=search]{flex:1;min-width:0}
.mp-chips{display:flex;flex-wrap:wrap;gap:.4rem 1.4rem;margin-top:1rem}.mp-chips a{display:flex;align-items:center;min-height:44px;color:#5f574e!important;font-weight:600;text-decoration:none;border-bottom:2px solid transparent}.mp-chips a[aria-current]{color:#29251f!important;border-color:#8b5035}
.mp-back{display:inline-flex;align-items:center;min-height:44px;color:#784e3a;font-weight:600;text-decoration:none}.mp-back+.mp-shot{margin-top:.4rem}.mp-shot+.mp-title{margin-top:1.4rem}.mp-words{margin:1.2rem 0;max-width:42rem}.mp-after{margin-top:1.8rem}
.mp-note{margin:1.8rem 0 0;padding:1.1rem 1.3rem}.mp-note p{margin:.2rem 0 0}.mp-soon{color:#5f574e}.mp-draft{display:inline-block;margin-left:.5rem;padding:.05rem .5rem;border-radius:4px;background:#f1d4ab;color:#4e3124;font-size:.8rem;font-weight:650}
.mp-foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 2rem;padding-block:1.4rem 2rem;border-top:1px solid #e3d9cb;color:#5f574e;font-size:.94rem}
.mp-door{display:grid;min-height:calc(100vh - 60px)}.mp-door>div:last-child{padding:clamp(2rem,6vw,5rem) var(--gutter);max-width:38rem;align-self:center}.mp-photo{min-height:11rem;background:#3b2a21 url("/images/embody-hero.webp") 55% center/cover}@media(min-width:56rem){.mp-door{grid-template-columns:1.1fr 1fr}}
.mp-field{display:block;font-weight:600;margin:1.2rem 0 .9rem}.mp-field input{display:block;width:100%;margin-top:.35rem}
.mp-letter{max-width:40rem;margin:0 auto;padding:clamp(1.3rem,4vw,2.5rem);background:#fffdf8;border:1px solid #e3d9cb;border-radius:8px}
@media(max-width:44rem){.mp-bar>div>a{min-height:50px}.mp-nav{width:100%;justify-content:space-between;gap:.5rem}.mp-nav a{min-height:46px}.mp-move{grid-template-columns:7rem 1fr;gap:.9rem}.mp-play{width:42px;height:42px}.mp-head span{display:block;margin:0}.mp-door{min-height:0}}
`;
