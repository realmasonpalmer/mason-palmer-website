// What a member sees. Used by the owner's preview today, and written so a signed-in member
// page can use the same screens later. It only ever receives finished course text and media.
import {PROGRAMS,PILLARS,humanize} from "./content-curriculum.mjs";
import {WEEKS,inCourse,weekItems,weekMovements,hasSession,hasAssessment} from "./course-plan.mjs";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const paras=x=>String(x||"").split(/\n{2,}/).filter(Boolean).map(p=>`<p>${e(p).replace(/\n/g,"<br>")}</p>`).join("");
const length=s=>s>0?s<60?s+" sec":Math.round(s/60)+" min":"";
export function weekView({program,week,items,texts}){
 const w=WEEKS.find(w=>w.program===program&&w.week===week),t=texts.get(w.id)||{},list=weekItems(items,w.id);
 return {...w,title:t.title||w.title,overview:t.overview||"",practice:t.practice||"",checkin:t.checkin||"",assessment:hasAssessment(week)?t.assessment||"":"",
  lessons:list.filter(x=>x.role==="lesson"&&x.media==="video"),movements:weekMovements(items,program,week),extras:list.filter(x=>x.role==="extra"||x.media==="photo"),session:hasSession(week),assess:hasAssessment(week)};
}
const media=(x,link)=>x.media==="photo"?`<img class="mp-shot" src="${e(link.photo(x))}" alt="${e(x.title)}" loading="lazy">`:`<button type="button" class="mp-shot" data-play="${e(x.key)}" aria-label="Play ${e(x.title)}"><span class="mp-play" aria-hidden="true"></span></button>`;
const tile=(x,link)=>`<article class="mp-tile">${media(x,link)}<h3>${e(x.title)}</h3><small>${e([humanize(x.sub_pillar),length(x.duration)].filter(Boolean).join(" · "))}</small></article>`;
export function memberWeek(v,link){
 const lessons=v.lessons.map(x=>`<article class="mp-lesson">${media(x,link)}<h3>${e(x.title)}</h3>${paras(x.description)}</article>`).join("");
 const moves=v.movements.map(x=>`<article class="mp-move">${media(x,link)}<div><h3>${e(x.title)}</h3>${x.description?`<p>${e(x.description)}</p>`:""}${x.repeat?`<small>From week ${x.week_number}</small>`:""}</div></article>`).join("");
 return `<p class="mp-eyebrow">${e(PROGRAMS[v.program].label)} · Week ${v.week} of 12</p><h2 class="mp-title">${e(v.title)}</h2>${paras(v.overview)}
<h3 class="mp-head">This week’s lesson</h3>${lessons||'<p class="mp-soon">Your lesson is on its way.</p>'}
<h3 class="mp-head">Your movements <span>3 to 5 times this week</span></h3>${paras(v.practice)}${moves||'<p class="mp-soon">Your movements are on their way.</p>'}
${v.extras.length?`<h3 class="mp-head">Also this week</h3><div class="mp-grid">${v.extras.map(x=>tile(x,link)).join("")}</div>`:""}
${v.session?'<div class="mp-note"><b>Massage and movement session</b><p>You have a session with Mason this week.</p></div>':""}
${v.assess?`<div class="mp-note"><b>Monthly progress check</b>${paras(v.assessment)||"<p>Look at what has changed this month.</p>"}</div>`:""}`;
}
export function memberLibrary(items,program,link){
 const mine=items.filter(x=>inCourse(x)&&x.program_id===program);
 return `<h2 class="mp-title">Library</h2>${Object.entries(PILLARS).map(([k,p])=>{
  const list=mine.filter(x=>x.pillar===k).sort((a,b)=>a.week_number-b.week_number);
  return list.length?`<h3 class="mp-head">${e(p.label)}</h3><div class="mp-grid">${list.map(x=>tile(x,link)).join("")}</div>`:"";
 }).join("")||'<p class="mp-soon">Videos show here as they are added.</p>'}`;
}
// The weekly email: one lesson and that week's movements, each a link back to the portal.
export function weeklyEmail(v){
 const lesson=v.lessons[0];
 return {subject:`Week ${v.week}: ${v.title}`,html:`<p>Hi there,</p>${paras(v.overview)||`<p>Here is your week.</p>`}<p class="mp-mail-head">This week’s lesson</p><p>${lesson?`<b>${e(lesson.title)}</b>`:"Not filmed yet"}</p><p class="mp-mail-head">Your movements, 3 to 5 times this week</p>${v.movements.length?`<ul>${v.movements.map(x=>`<li>${e(x.title)}</li>`).join("")}</ul>`:"<p>Not filmed yet</p>"}<p><span class="mp-mail-button">Open week ${v.week}</span></p><p>Mason</p>`,checkin:v.checkin};
}
export const memberCss=`
.mp{max-width:46rem;margin:0 auto;padding:clamp(1.1rem,4vw,2.2rem);background:#fffdf8;border:1px solid #ded5c9;border-radius:18px;overflow-wrap:anywhere}
.mp-nav{display:flex;gap:1.4rem;border-bottom:1px solid #ded5c9;margin:0 0 1.4rem}.mp-nav a{display:flex;align-items:center;min-height:46px;color:#625951;text-decoration:none;font-weight:600;border-bottom:2px solid transparent;margin-bottom:-1px}.mp-nav a[aria-current]{color:#292723;border-color:#292723}
.mp-eyebrow{margin:0;color:#765137;font-size:.92rem;font-weight:650}.mp-title{font-family:Georgia,serif;font-size:clamp(1.6rem,5vw,2.1rem);font-weight:400;margin:.3rem 0 .6rem}.mp-head{font-size:1.1rem;margin:1.9rem 0 .7rem}.mp-head span{font-weight:400;color:#625951;font-size:.92rem;margin-left:.4rem}
.mp-shot{display:grid;place-items:center;width:100%;aspect-ratio:16/9;padding:0;border:0;border-radius:12px;background:#d9cebf center/cover no-repeat;overflow:hidden;cursor:pointer;object-fit:cover}iframe.mp-shot{background:#111}
.mp-play{width:52px;height:52px;border-radius:50%;background:#292723d9;display:grid;place-items:center}.mp-play::after{content:"";border-left:15px solid #fff;border-block:9px solid transparent;margin-left:4px}
.mp h3{line-height:1.3}.mp-lesson h3{margin:.8rem 0 .2rem;font-size:1.2rem}.mp-lesson p,.mp-move p{margin:.2rem 0}.mp-lesson+.mp-lesson{margin-top:1.4rem}
.mp-move{display:grid;grid-template-columns:minmax(7rem,11rem) 1fr;gap:1rem;padding:.9rem 0;border-top:1px solid #eee8de;align-items:start}.mp-move:has(iframe){grid-template-columns:1fr}.mp-move h3{margin:0;font-size:1.02rem}.mp-move p{font-size:.94rem;color:#4c453e}.mp small{color:#625951}
.mp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,11.5rem),1fr));gap:1.1rem}.mp-tile h3{margin:.5rem 0 0;font-size:.98rem}.mp-tile:has(iframe){grid-column:1/-1}
.mp-note{margin:1.5rem 0 0;padding:1rem 1.1rem;border-radius:12px;background:#f3ede3}.mp-note p{margin:.2rem 0 0}.mp-soon{color:#625951}
.mp-mail-head{font-weight:650;margin-bottom:.2rem}.mp-mail-button{display:inline-block;padding:.7rem 1.3rem;border-radius:10px;background:#292723;color:#fff;font-weight:650}
@media(max-width:480px){.mp-move{grid-template-columns:6.5rem 1fr;gap:.8rem}.mp-play{width:42px;height:42px}}
`;
