// Styles and drawer script for the filtered Content board. The script runs beside
// the shared Kanban script and takes over only cards that carry board data.
import {flowCss} from "./content-flow.mjs";
export const contentBoardCss=`
.cb-page{max-width:1200px}.cb-page h1{margin:0 0 .6rem}
.cb-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.9rem 1.5rem;margin:0 0 1.2rem}
.cb-nav{display:flex;gap:1.6rem;align-items:center}.cb-nav>a,.cb-nav>details>summary{display:flex;align-items:center;min-height:44px;color:#625951;text-decoration:none;font-weight:600;border-bottom:2px solid transparent;cursor:pointer}
.cb-nav>a[aria-current],.cb-nav summary[data-on]{color:#292723;border-color:#292723}
.cb-pop{position:relative}.cb-pop>summary{list-style:none;white-space:nowrap}.cb-pop>summary::-webkit-details-marker{display:none}.cb-pop>summary::after{content:"";width:.4rem;height:.4rem;margin:-.2rem 0 0 .55rem;border:solid;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);flex:none}
.cb-menu{position:absolute;z-index:20;top:calc(100% + .4rem);right:0;min-width:11rem;padding:.5rem;background:#fffdf8;border:1px solid #ded5c9;border-radius:14px;box-shadow:0 12px 32px #2f261d2b}
.cb-menu>a{display:flex;align-items:center;min-height:44px;padding:0 .8rem;border-radius:8px;color:#292723;text-decoration:none}.cb-menu>a:hover,.cb-menu>a[aria-current]{background:#f3ede3}
.cb-settings label{display:grid;gap:.3rem;font-size:.88rem;font-weight:600}.cb-settings :is(select,button){font:inherit;font-size:16px;min-height:46px;width:100%;padding:.4rem .7rem;border:1px solid #cabcab;border-radius:9px;background:#fff;color:inherit}
.cb-primary,.pipe-card .cb-primary{display:flex;align-items:center;justify-content:center;min-height:50px;padding:.5rem 1.6rem;border:0;border-radius:10px;background:#292723;color:#fff;font:inherit;font-weight:650;cursor:pointer}
.cb-seg{display:flex;padding:4px;border-radius:12px;background:#ebe4d8}.cb-seg :is(a,button){flex:1;display:flex;align-items:center;justify-content:center;min-height:44px;margin:0;padding:0 1.1rem;border:0;border-radius:9px;background:none;color:#574d43;font:inherit;font-weight:600;text-decoration:none;white-space:nowrap;cursor:pointer}.cb-seg :is([aria-current],[aria-pressed=true]){background:#fffdf8;color:#292723;box-shadow:0 1px 3px #2f261d2b}
.cb-search{margin:0 0 1.4rem}.cb-search input[type=search]{font:inherit;font-size:16px;width:min(100%,22rem);min-height:46px;padding:.4rem .9rem;border:1px solid #d6cbbc;border-radius:10px;background:#fffdf8;color:inherit}
.cb-narrowed{margin:0 0 1.4rem;color:#625951}.cb-narrowed a{display:inline-block;padding:.5rem .4rem}
.cb-settings{display:grid;gap:.9rem;justify-items:start;max-width:30rem;margin:0 0 2rem}.cb-settings h2,.cb-settings p{margin:0}
.cb-quiet,.cb-quiet a{color:#625951}.cb-quiet{margin:1.8rem 0 0;font-size:.92rem}.cb-quiet a{display:inline-block;padding:.6rem 0}
.cb-toast:empty{display:none}.cb-rows .cb-meta,.cb-page .pipe-board .cb-meta{margin-top:-.35rem}
.cb-hero{max-width:44rem;padding:clamp(1.4rem,4vw,2.4rem);background:#fffdf8;border:1px solid #ded5c9;border-radius:18px}.cb-hero>p{margin:0}
.cb-eyebrow{color:#765137;font-size:.92rem;font-weight:650}
.cb-hero .cb-card{cursor:pointer;overflow-wrap:anywhere}.cb-hero .cb-card h3{margin:.5rem 0 0;font-size:clamp(1.5rem,4.5vw,2rem);line-height:1.2}.cb-hero .cb-opening{margin:.9rem 0 0;font-size:1.12rem;line-height:1.5;-webkit-line-clamp:4}.cb-hero .cb-meta{margin:.9rem 0 0;font-size:.95rem}.cb-hero .cb-card .cb-primary{width:auto;min-width:12rem;margin:1.6rem 0 0;text-align:center}
.cb-later{margin:2.2rem 0 .3rem;font-size:1.05rem}.cb-rows{max-width:44rem}.cb-rows .cb-card{padding:1rem .2rem;border-bottom:1px solid #ded5c9;cursor:pointer;overflow-wrap:anywhere}.cb-rows h3{margin:0;font-size:1.02rem}.cb-rows .cb-opening{display:none}
.cb-opening{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:.3rem 0 0;font-size:.88rem}.cb-meta{font-size:.84rem;color:#625951;margin:.35rem 0 0}
.cb-methods{display:flex;flex-wrap:wrap;gap:.45rem;margin:0 0 1.2rem}.cb-methods a{display:inline-flex;align-items:center;min-height:36px;padding:0 .85rem;border:1px solid #ded5c9;border-radius:999px;color:#574d43;font-size:.9rem;text-decoration:none;white-space:nowrap}.cb-methods a:hover{background:#f3ede3}.cb-methods a[aria-current]{background:#292723;border-color:#292723;color:#fff}
@media(max-width:680px){.cb-methods{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.cb-methods a{min-height:44px}}
.cb-page .rec-board{gap:1rem}.cb-page .rec-board .cb-card[draggable=true]{cursor:grab;user-select:none;-webkit-user-select:none}.cb-page .rec-board .cb-card[draggable=true]:active{cursor:grabbing}.cb-page .pipe-board .pipe-card{padding:.9rem;margin-bottom:.7rem}.cb-page .rec-export{margin:1.4rem 0 0}.cb-page .rec-export button{border:0;background:none;padding:.5rem 1rem .5rem 0;color:#625951;font:inherit;font-size:.9rem;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.cb-tabs{display:grid;grid-template-columns:repeat(3,1fr);max-width:44rem;margin:0 0 1.4rem;border-bottom:1px solid #ded5c9}.cb-tabs a{padding:.6rem .2rem .8rem;color:#625951;text-decoration:none;border-bottom:3px solid transparent;margin-bottom:-1px}.cb-tabs a[aria-current]{color:#292723;border-color:#292723}.cb-tabs[data-count="4"]{display:flex;gap:clamp(1.1rem,5vw,2.4rem)}.cb-tabs b{display:block;font-size:1.1rem}.cb-tabs span{font-size:.84rem}
main .cb-lessons{max-width:44rem;padding:0;margin:0 0 1.6rem;border:0;background:none}.cb-lessons h2{margin:1.4rem 0 .3rem;font-size:1.1rem}
.cb-lessons>details{border-bottom:1px solid #ded5c9}.cb-lessons>details>summary{display:flex;justify-content:space-between;gap:1rem;align-items:center;min-height:60px;cursor:pointer;list-style:none;font-size:1.05rem}.cb-lessons>details>summary::-webkit-details-marker{display:none}.cb-lessons summary span{color:#625951;font-size:.92rem}
.cb-lessons ul{list-style:none;margin:0 0 1rem;padding:0 1rem;background:#fffdf8;border-radius:12px}.cb-lessons li{display:flex;align-items:center;gap:1rem}.cb-lessons li+li{border-top:1px solid #eee8de}.cb-lessons li>a:first-child{flex:1;min-width:0;display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:62px;color:inherit;text-decoration:none}.cb-lessons li b{font-weight:600}.cb-lessons small{display:block;color:#625951;font-size:.84rem}.cb-hooks{flex:none;padding:.7rem 0;color:#625951;font-size:.84rem}
.cb-state{flex:none;font-size:.86rem;color:#726a5f}.cb-state[data-state=approved]{color:#855a14;font-weight:650}.cb-state[data-state=filmed]{color:#3d6b2c;font-weight:650}
@media(max-width:680px){.cb-bar{margin-bottom:1rem}.cb-seg{width:100%;box-sizing:border-box}.cb-seg a{padding:0 .3rem;font-size:clamp(.78rem,3.7vw,.95rem);flex:auto}.cb-nav{width:100%;justify-content:space-between;gap:.8rem}.cb-hero .cb-card .cb-primary{width:100%}.cb-page .pipe-lane:not(:has(.pipe-card)){display:none}}
.cb-drawer{display:flex;flex-direction:column;height:100%;box-sizing:border-box}.cb-drawer .task-bar{padding:.3rem 1rem;flex:none}.cb-scroll{flex:1;min-height:0;overflow:auto;padding:0 1rem 1.2rem;overscroll-behavior:contain}
.cb-scroll h2{font-size:1.1rem;margin:1rem 0 .4rem}.cb-scroll h3{margin:.7rem 0 .1rem;font-size:.85rem}.cb-scroll .cb-value{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font-size:.92rem}.cb-none{color:#726a5f;font-style:italic}
.cb-scroll label{display:block;margin:.6rem 0;font-size:.85rem;font-weight:650}.cb-scroll :is(input:not([type=checkbox]),select,textarea){display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;font-weight:400;padding:.5rem;border:1px solid #cabcab;border-radius:8px;background:#fffdf8;color:inherit}.cb-scroll textarea{line-height:1.5;resize:vertical}
.cb-scroll label.cb-check{display:flex;gap:.5rem;align-items:center;min-height:40px}
.cb-scroll details>summary{cursor:pointer;font-weight:650;min-height:40px;padding:.5rem 0}
.cb-foot{flex:none;border-top:1px solid #ded5c9;background:#fffdf8;padding:.5rem 1rem calc(.6rem + env(safe-area-inset-bottom))}.cb-foot .cb-row{display:flex;gap:.4rem}.cb-foot .cb-row>*{flex:1;margin:0;min-height:46px;font:inherit;font-size:.88rem;font-weight:650;padding:.3rem}
.cb-drawer [hidden]{display:none!important}.cb-original{margin:0 0 1rem}.cb-drawer .cb-upload{width:100%;min-height:46px;margin:0 0 .6rem;border:1px solid #cabcab;border-radius:9px;background:#fffdf8;color:inherit;font:inherit;font-weight:600;cursor:pointer}.cb-spin{margin:0;padding:1rem 0 .4rem;border-top:1px solid #ded5c9}.cb-scroll .cb-spin h2{margin:0 0 .2rem}.cb-spin .task-why{margin:0}.cb-drawer .cb-spin .cb-primary{width:100%;margin:.8rem 0 0;border:0;background:#292723;color:#fff}.cb-drawer .cb-spin .cb-primary:disabled{opacity:.5}.cb-foot:has([role=status]:empty):not(:has(.cb-row>:not([hidden]))){display:none}.cb-label{margin:.8rem 0 .3rem;font-size:.85rem;font-weight:650}.cb-drawer .cb-seg button{padding:0 .4rem}.cb-drawer .task-why button{min-height:40px;margin-left:.4rem}.cb-tools{display:grid;gap:.2rem;justify-items:start}.cb-tools button{min-height:44px;padding:0;border:0;background:none;color:#654530;font:inherit;font-weight:600;cursor:pointer}.cb-scroll>details{border-top:1px solid #ded5c9;margin:0}.cb-scroll>details>summary{min-height:54px;padding:.95rem 0;box-sizing:border-box}.cb-scroll textarea.cb-words{font-size:1.1rem;line-height:1.6;field-sizing:content;min-height:9rem}.cb-foot select{border:1px solid #695a48;border-radius:7px;background:#fffdf8;color:inherit;min-width:0}
.cb-foot [role=status]{margin:0 0 .4rem;font-size:.88rem;min-height:1.3em}.cb-foot [data-tone=bad]{color:#8a2b18;font-weight:650}.cb-foot button:disabled{opacity:.5;cursor:default}
.cb-conflict{border:1px solid #a4492f;border-radius:8px;padding:.6rem;margin:0 0 .5rem;background:#fff4ee;font-size:.9rem}
.cb-prompter{position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;border:0;padding:0;background:#111;color:#fff}.cb-prompter[open]{display:flex;flex-direction:column}
.cb-prompter-text{flex:1;overflow:auto;padding:35vh 7vw 70vh;font-size:clamp(2rem,7vw,4.2rem);line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere}.cb-prompter-bar{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;padding:.7rem 1rem calc(.7rem + env(safe-area-inset-bottom));background:#222}.cb-prompter-bar button{min-height:46px;padding:.4rem 1rem;font:inherit;border:1px solid #777;border-radius:8px;background:#333;color:#fff}.cb-prompter-bar label{display:flex;gap:.5rem;align-items:center;flex:1;min-width:9rem}.cb-prompter-bar input{flex:1;min-width:0}
@media(max-width:680px){.cb-scroll{padding-inline:1.1rem}.cb-foot{padding-inline:1.1rem}}
.cb-drawer .cb-plain{border:0;background:none;color:#625951;font:inherit;text-decoration:underline;min-height:44px;padding:0;cursor:pointer}
.cb-capture{box-sizing:border-box;max-width:44rem;margin:0 0 1.3rem;padding:1rem;background:#fffdf8;border:1px solid #ded5c9;border-radius:18px}.cb-capture label{display:block;margin:0 0 .5rem;font-size:1.1rem;font-weight:650}.cb-capture textarea{display:block;width:100%;box-sizing:border-box;margin:0;padding:.7rem .8rem;border:1px solid #cabcab;border-radius:10px;background:#fff;color:inherit;font:inherit;font-size:16px;line-height:1.5;resize:vertical;field-sizing:content;min-height:5.6rem;max-height:45vh}
.cb-capture-row{display:flex;gap:.6rem;margin:.7rem 0 0}.cb-capture-row button{flex:1;margin:0;min-height:50px;border-radius:10px;font:inherit;font-weight:650;cursor:pointer}.cb-capture [data-capture-talk]{border:1px solid #cabcab;background:#fffdf8;color:#292723}.cb-capture [data-capture-talk][aria-pressed=true]{border-color:#8a2b18;background:#8a2b18;color:#fff}.cb-capture button:disabled{opacity:.5;cursor:default}.cb-capture [hidden]{display:none}.cb-capture p{margin:.7rem 0 0;font-size:.92rem}.cb-capture p:empty{display:none}.cb-capture p[data-tone=bad]{color:#8a2b18;font-weight:650}
${flowCss}`;

export const contentBoardScript=String.raw`
(()=>{
const root=document.querySelector("[data-content-board]");if(!root)return;
const C=JSON.parse(root.dataset.contentBoard),ADDRESS="/admin/content";
const human=x=>{const s=String(x||"").replace(/_/g," ");return s.charAt(0).toUpperCase()+s.slice(1);};
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;if(cls)x.className=cls;return x;};
const btn=(label,run,cls)=>{const b=el("button",label,cls);b.type="button";b.onclick=run;return b;};
const readTask=c=>{try{return JSON.parse(c.dataset.task);}catch{return null;}};
const pad=n=>String(n).padStart(2,"0");
// Menus close on a tap outside or Escape.
document.addEventListener("click",ev=>{for(const x of root.querySelectorAll(".cb-pop[open]"))if(!x.contains(ev.target))x.open=false;});
document.addEventListener("keydown",ev=>{if(ev.key==="Escape")for(const x of root.querySelectorAll(".cb-pop[open]")){x.open=false;x.querySelector("summary").focus();}});

const ideas=new Map();
let changed=false,exitNow=null,guard=()=>false,unsaved=()=>false;
// The same record can sit in Film today and in its column. Keep every copy current.
const putTask=task=>{changed=true;for(const c of root.querySelectorAll("[data-task]")){const x=readTask(c);if(x?.record===task.record&&x.id===task.id)c.dataset.task=JSON.stringify(task);}};
// Resolves to {ok,task} or {error,message,task}. Anything unclear counts as not saved.
async function send(t,body,again=true){
 let r,data;
 try{
  r=await fetch(ADDRESS,{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:new URLSearchParams({...body,proof:t.board.proof})});
  data=await r.json();
 }catch{return {error:"network",message:"Not saved. Check your connection and retry."};}
 // Signed forms last ten minutes. Get a new one but keep the original revision, so a stale edit is still caught.
 if(r.status===403&&data?.error==="expired"&&again){
  const fresh=await getCard(t.record,t.id);
  if(fresh){t.board.proof=fresh.board.proof;return send(t,body,false);}
 }
 return r.ok&&data?.ok===true&&data.task?data:{error:data?.error||"failed",message:data?.message||"Not saved. Try again.",task:data?.task};
}
async function getCard(record,id){
 try{const r=await fetch(ADDRESS+"?"+new URLSearchParams({card:record+":"+id}),{redirect:"error"});const x=await r.json();return r.ok&&x.ok?x.task:null;}catch{return null;}
}
async function copy(value,button){
 const label=button.dataset.label||(button.dataset.label=button.textContent);let ok=false;
 try{await navigator.clipboard.writeText(value);ok=true;}catch{
  const ta=el("textarea");ta.value=value;(button.closest("dialog")||document.body).append(ta);ta.select();try{ok=document.execCommand("copy");}catch{}ta.remove();
 }
 button.textContent=ok?"Copied":"Copy failed";setTimeout(()=>{button.textContent=label;},1500);
}
const toast=el("p","","cb-toast");toast.setAttribute("role","status");root.prepend(toast);

// Dragging a card uses the same checked save as the drawer.
document.addEventListener("submit",async ev=>{
 const form=ev.target,card=form.closest?.("[data-task]");
 if(!form.matches?.("form.pipe-move")||!card)return;
 const t=readTask(card);if(!t?.board)return;
 ev.preventDefault();toast.textContent="Saving…";
 const r=await send(t,{op:"save",revision:t.board.revision,stage:form.querySelector("select").value});
 if(r.ok){location.reload();return;}
 toast.textContent=r.error==="conflict"?"This card changed since the page loaded. Reload the page, then move it again.":r.message;form.remove();
});

function prompter(value){
 const p=el("dialog","","cb-prompter"),words=el("div",value,"cb-prompter-text"),bar=el("div","","cb-prompter-bar");
 p.dataset.outsideClose="off";p.setAttribute("aria-label","Teleprompter");words.tabIndex=0;
 let on=false,last=0,at=0;
 const speed=el("input");speed.type="range";speed.min="10";speed.max="200";speed.value="55";
 const label=el("label","Speed ");label.append(speed);
 const play=btn("Start",()=>{on=!on;play.textContent=on?"Pause":"Start";last=0;at=words.scrollTop;if(on)requestAnimationFrame(step);});
 function step(now){
  if(!on||!p.open)return;
  if(last){
   // A hand scroll moves the starting point instead of fighting it.
   if(Math.abs(words.scrollTop-at)>3)at=words.scrollTop;
   at+=(now-last)/1000*Number(speed.value);words.scrollTop=at;
  }
  last=now;
  if(words.scrollTop+words.clientHeight>=words.scrollHeight-1){on=false;play.textContent="Start";return;}
  requestAnimationFrame(step);
 }
 const restart=btn("Restart",()=>{at=0;words.scrollTop=0;});
 bar.append(play,restart,label,btn("Close",()=>p.close()));p.append(words,bar);document.body.append(p);
 p.addEventListener("close",()=>{on=false;p.remove();});
 p.addEventListener("keydown",ev=>{if(ev.key===" "&&ev.target===words){ev.preventDefault();play.click();}});
 p.showModal();play.focus();
}
const field=(label,node)=>{const l=el("label",label);l.append(node);return l;};
const picker=(options,value,empty)=>{const s=el("select");if(empty!==undefined)s.append(new Option(empty,""));for(const [v,l] of options)s.append(new Option(l,v));s.value=value||"";return s;};
// Where a card belongs: program, then sub-pillar, then method and week. Each choice shows only what can follow it,
// and choosing here always means "confirmed by the owner", so jobs leave it alone.
function mapper(map,roleDefault){
 const box=el("div"),rest=el("div"),grid=el("div","","cb-grid"),seg=el("div","","cb-seg"),all=C.pillars;
 const program=picker([...Object.entries(C.programs).map(([k,p])=>[k,p.label]),...(map.classification_state==="universal"?[["universal","Works for both"]]:[])],map.classification_state==="universal"?"universal":map.program_id,"Unassigned");
 let pillar=map.pillar||Object.keys(all).find(k=>all[k].subs.includes(map.sub_pillar)||all[k].weeks.includes(Number(map.week_number)))||"";
 const sub=el("select"),week=el("select"),pending=el("p","","task-why");
 let touched=false;
 const fill=(select,options,empty,keep)=>{select.replaceChildren(new Option(empty,""),...options.map(([v,l])=>new Option(l,v)));select.value=options.some(([v])=>v===keep)?keep:"";};
 const buttons=Object.entries(all).map(([k,p])=>{const b=btn(p.label,()=>{pillar=pillar===k?"":k;change();});b.dataset.pillar=k;return b;});
 seg.setAttribute("role","group");seg.setAttribute("aria-label","Sub-pillar");seg.append(...buttons);
 const paint=(s=sub.value,w=week.value)=>{
  const p=C.programs[program.value],at=all[pillar];
  rest.hidden=!p;grid.hidden=!at;for(const b of buttons)b.setAttribute("aria-pressed",String(b.dataset.pillar===pillar));
  fill(sub,(at?.subs||[]).map(x=>[x,human(x)]),"Choose a method",s);
  fill(week,(at?.weeks||[]).map(i=>[String(i),"Lesson "+i+(p?": "+p.titles[i-1]:"")]),"Choose a lesson",w);
 };
 const change=()=>{touched=true;pending.hidden=true;paint();box.dispatchEvent(new Event("change",{bubbles:true}));};
 paint(map.sub_pillar||"",String(map.week_number||""));
 for(const x of [program,sub,week])x.addEventListener("change",()=>{touched=true;pending.hidden=true;paint();});
 grid.append(field("Method",sub),field("Lesson",week));
 rest.append(el("p","Sub-pillar","cb-label"),seg,grid);
 pending.hidden=!(map.program_id&&["","proposed","review"].includes(map.classification_state||""))||Boolean(map.invalid);
 pending.append("Suggested, not confirmed. ",btn("Looks right",change));
 box.append(pending,field("Program",program),rest);
 const value=()=>{
  const p=C.programs[program.value]?program.value:"",both=program.value==="universal",old=map.asset_role||"";
  return {m_program:p,m_pillar:p?pillar:"",m_week:p?week.value:"",m_sub:p?sub.value:"",
   m_role:old||(p||both?roleDefault:""),
   m_state:touched?(both?"universal":p?"confirmed":""):map.classification_state||"",m_lock:(touched?p||both:map.locked)?"1":""};
 };
 return {box,value,program,sub,week,title:()=>C.programs[program.value]&&week.value?C.programs[program.value].titles[Number(week.value)-1]:""};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function nextCard(current,id){
 const all=[...root.querySelectorAll("[data-film]"),...root.querySelectorAll('.pipe-lane[data-drop-stage="READY TO FILM"] [data-task]')];
 return all.find(c=>{const t=readTask(c);return c!==current&&t&&t.id!==id&&t.stage==="READY TO FILM";})||null;
}
window.contentDrawer=function(first,firstCard,opener,d,setExit,{message,after}={}){
 d.className="task-dialog lead-drawer kanban-details-dialog";
 const leave=()=>{
  if(guard())return;
  guard=unsaved=()=>false;d.close();d.replaceChildren();opener?.focus?.({preventScroll:true});
  if(after)after();else if(changed)location.reload();
 };
 exitNow=leave;setExit(leave);
 show(first,firstCard,message);
 if(!d.open)d.showModal();
 d.querySelector("[data-cb-close]")?.focus();

 function shell(title){
  const wrap=el("div","","cb-drawer"),bar=el("div","","task-bar"),scroll=el("div","","cb-scroll"),foot=el("div","","cb-foot"),status=el("p");
  const x=btn("×",()=>exitNow());x.setAttribute("aria-label","Close");x.dataset.cbClose="";
  bar.append(el("strong",title),x);status.setAttribute("role","status");foot.append(status);wrap.append(bar,scroll,foot);
  d.setAttribute("aria-label",title);d.replaceChildren(wrap);
  return {scroll,foot,status,say:(msg,bad)=>{status.replaceChildren(msg||"");status.dataset.tone=bad?"bad":"";}};
 }
 function show(t,card,message){
  const b=t.board,{scroll,foot,status,say}=shell(t.name||"Card");
  let busy=false,writing=false,uploading=false,base={},inputs={},map=null,mapBase=null;
  const sync=task=>{Object.assign(b,task.board);Object.assign(t,task,{board:b});putTask(task);};

  // ---- original
  // The video is always in view when the drawer opens. What was saved about it sits further down.
  const video=el("div","","cb-original"),clip=el("details");clip.append(el("summary","Original words and notes"));clip.open=t.record!=="script";
  let frame=null;
  if(t.source?.embed?.startsWith("https://www.youtube-nocookie.com/embed/")){
   const wrap=el("div","","kanban-source-video");frame=el("iframe");
   frame.referrerPolicy="strict-origin-when-cross-origin";frame.title="Original video";frame.allowFullscreen=true;
   frame.setAttribute("allow","autoplay; encrypted-media; picture-in-picture; fullscreen");frame.src=t.source.embed;wrap.append(frame);video.append(wrap);
   d.addEventListener("close",()=>wrap.remove(),{once:true});
  }
  if(t.source?.trusted){const a=el("a",frame?"Not playing? Open the original":"Open the original","kanban-source-link");a.href=t.source.url;a.target="_blank";a.rel="noopener noreferrer";video.append(a);}
  else video.append(el("p",t.source?"The saved link isn’t a known video site, so it isn’t opened: "+t.source.url:"Original clip unavailable.","cb-none"));
  const value=(into,name,v)=>{if(v)into.append(el("h3",name),el("p",v,"cb-value"));};
  value(clip,"Reported numbers",t.source?.facts);
  for(const [name,v] of b.original){
   if(name==="Full original script"){if(v){const x=el("details");x.append(el("summary",name),el("p",v,"cb-value"));clip.append(x);}}
   else value(clip,name,v);
  }
  if(b.links.length)clip.append(el("p","Linked source: "+b.links.join(" · "),"task-why"));

  // ---- mine
  if(b.fields.length){
   // What you read on camera stays open. The rest of the writing is one tap away.
   const own=el("div"),rest=el("details"),main=["spoken_hook","script","adapted_hook"];rest.append(el("summary","Setup, hooks and caption"));
   for(const [name,label] of b.fields){
    const short=["title","runtime"].includes(name),x=el(short?"input":"textarea");
    if(!short)x.rows=name==="script"?10:name==="caption"?4:2;
    if(name==="script")x.className="cb-words";
    x.maxLength=8000;x.value=b.mine[name];inputs[name]=x;base[name]=x.value;(main.includes(name)&&!(name==="spoken_hook"&&b.mine.spoken_hook&&b.mine.script.startsWith(b.mine.spoken_hook))?own:rest).append(field(label,x));
   }
   scroll.append(own);if(rest.children.length>1)scroll.append(rest);
  }
  if(clip.children.length>1||b.links.length)scroll.append(clip);
  const place=el("details");place.open=Boolean(b.map.invalid);
  const placeName=()=>"Program: "+(b.map.classification_state==="universal"?"Works for both":C.programs[b.map.program_id]?[C.programs[b.map.program_id].label,C.pillars[b.map.pillar]?.label].filter(Boolean).join(" · "):"Unassigned"),placeHead=el("summary",placeName());place.append(placeHead);
  if(b.map.invalid)place.append(el("p","The saved lesson details don’t agree: "+b.map.invalid+". They count for nothing until fixed.","cb-none"));
  if(b.map.classification_reason)value(place,"Why it was filed here",b.map.classification_reason);
  map=mapper({...b.map},{hook:"hook",video:"source"}[t.record]||"client_lesson");mapBase=map.value();place.append(map.box);
  scroll.append(place);
  const more=el("details"),tools=el("div","","cb-tools");more.append(el("summary","More"),tools);
  for(const [k,v] of b.extra)value(more,k,v);
  if(t.url&&t.record==="script"){const a=el("a","Open posted video");a.href=t.url;a.target="_blank";a.rel="noopener noreferrer";more.append(a);}
  const forms=card?.querySelector("[data-kanban-content]")?.content.cloneNode(true);
  if(forms){
   forms.querySelector("form.pipe-move")?.closest("details")?.remove();
   if(forms.querySelector("form")){
    const x=el("details");x.append(el("summary","Edit original text or posted link"),forms);
    x.addEventListener("submit",ev=>{if(dirty()){ev.preventDefault();say("Save your edits first.",true);}else guard=unsaved=()=>false;});more.append(x);
   }
  }

  // ---- saving
  const edits=()=>{
   const out={};
   for(const [k,x] of Object.entries(inputs))if(x.value!==base[k])out["f_"+k]=x.value;
   if(!same(map.value(),mapBase))Object.assign(out,map.value());
   return out;
  };
  const dirty=()=>Object.keys(edits()).length>0;
  const spun=spinBox(t),idle=()=>!dirty()&&!spun.idea.value.trim();
  unsaved=()=>!idle();
  guard=()=>{
   if(busy){say(uploading?"Still uploading. Keep this open.":writing?"Still writing. Give it a moment.":"Wait for the save to finish.",true);return true;}
   return !idle()&&!window.confirm(dirty()?"Close without saving your edits?":"Close without using your idea?");
  };
  const buttons=[];
  const refresh=()=>{const d=dirty();save.disabled=busy||!d;save.hidden=!d;if(calm)calm.hidden=d;for(const x of buttons)x.disabled=busy;};
  async function commit(extra={},withEdits=true){
   if(busy)return null;
   const sent=withEdits?edits():{},values=Object.fromEntries(Object.entries(inputs).map(([k,x])=>[k,x.value])),sentMap=map.value();
   busy=true;refresh();say("Saving…");foot.querySelector(".cb-conflict")?.remove();
   const r=await send(t,{op:"save",revision:b.revision,...sent,...extra});
   busy=false;
   if(r.ok){
    for(const k of Object.keys(values))if("f_"+k in sent)base[k]=values[k];
    if("m_state" in sent)mapBase=sentMap;
    sync(r.task);placeHead.textContent=placeName();save.textContent="Save";stage.value=t.stage;say("Saved");refresh();return r.task;
   }
   stage.value=t.stage;
   if(r.error==="conflict")conflict(r.task);else{say(r.message,true);if(withEdits)save.textContent="Retry";}
   refresh();return null;
  }
  function conflict(latest){
   say("Not saved. This card changed after you opened it.",true);
   const box=el("div","","cb-conflict"),row=el("div","","cb-row");
   const mineText=()=>Object.entries(inputs).filter(([k,x])=>x.value!==base[k]).map(([k,x])=>human(k)+":\n"+x.value).join("\n\n");
   const c=btn("Copy my edit",()=>copy(mineText(),c));
   row.append(btn("Reload card",async()=>{const fresh=latest||await getCard(t.record,t.id);if(!fresh){say("Couldn’t reload. Try again.",true);return;}putTask(fresh);show(fresh,card,"Showing the latest saved version.");}));
   if(mineText())row.append(c);
   box.append(el("p","Reload to see the latest version. Copy your edit first if you want to keep it."),row);status.after(box);
  }
  // Two buttons at most: the safe one on the left becomes Save once something is edited.
  let calm=null;
  const save=btn("Save",()=>commit());
  const stage=picker(b.stages,t.stage);stage.setAttribute("aria-label","Stage");
  stage.onchange=()=>commit({stage:stage.value},false);buttons.push(stage);
  const row=el("div","","cb-row");
  scroll.prepend(video,field("Stage",stage));
  buttons.push(spun.go);
  spun.go.onclick=async()=>{
   if(busy)return;if(dirty()){say("Save your edits first.",true);return;}
   busy=writing=scroll.inert=true;refresh();spun.go.textContent="Writing…";say("Writing your new card. This can take a minute.");
   const r=await spun.run();
   busy=writing=scroll.inert=false;refresh();
   if(!r.ok){spun.go.textContent="Try again";say(r.error==="network"?"The connection dropped. Try again to pick it up.":r.message,true);return;}
   ideas.delete(t.record+":"+t.id);changed=true;show(r.task,null,"New card created in Draft.");
  };
  if(t.record==="script"){
   const words=()=>inputs.script.value.trim(),none=()=>say("There’s no script text yet.",true);
   calm=btn("Teleprompter",()=>words()?prompter(words()):none());row.append(calm,save);
   if(!["FILMED","PUBLISHED","ARCHIVED"].includes(t.stage)){
    const film=btn("Filmed, next",async()=>{
     const before=t.stage,task=await commit({stage:"FILMED"});if(!task)return;
     const following=nextCard(card,t.id),undo={task,before,card};
     if(following)show(readTask(following),following,undo);else show(task,card,undo);
    },"primary");
    buttons.push(film);row.append(film);
   }
   const c=btn("Copy script",()=>words()?copy(words(),c):none());
   const pin=btn(b.pinned?"Unpin from Film":"Pin to Film",async()=>{if(await commit({pinned:b.pinned?"0":"1"},false))pin.textContent=b.pinned?"Unpin from Film":"Pin to Film";});
   buttons.push(pin);tools.append(c,pin);
  }else row.append(save);
  if(t.record==="script"&&window.courseUpload){
   // Filmed and on YouTube: paste its link and it goes to this card's week in the Course portal.
   const url=el("input"),add=btn("Add to course",null,"cb-upload"),put=field("Your video’s YouTube link",url);url.type="url";url.inputMode="url";url.placeholder="https://youtu.be/…";url.dataset.link="yes";buttons.push(add);
   add.onclick=async()=>{
    const link=url.value.trim();if(!link){url.focus();return;}if(dirty()){say("Save your edits first.",true);return;}if(busy)return;
    busy=scroll.inert=true;refresh();say("Adding your video…");let failed="",item=null;
    try{item=(await window.coursePost({op:"youtube",id:crypto.randomUUID(),url:link,card:t.id})).item;}catch(err){failed=err.message;}
    busy=scroll.inert=false;refresh();if(failed){say(failed,true);return;}
    const words=item?.where?"Added to "+item.where+". Publish that lesson in Course when it’s ready.":"Added. It’s going into your Course portal.",fresh=await getCard(t.record,t.id);changed=true;if(fresh){putTask(fresh);show(fresh,card,words);}else say(words);
   };
   const pick=el("input"),up=btn("Upload a file instead",()=>{if(dirty()){say("Save your edits first.",true);return;}pick.click();},"cb-plain");pick.type="file";pick.accept="video/*";pick.hidden=true;buttons.push(up);
   pick.onchange=async()=>{
    const file=pick.files[0];pick.value="";if(!file||busy)return;
    busy=scroll.inert=uploading=true;refresh();say("Uploading… Keep this card open.");let failed="";
    try{await window.courseUpload(file,{card:t.id,progress:n=>say("Uploading… "+Math.round(n*100)+"%")});}catch(err){failed=err.message;}
    busy=scroll.inert=uploading=false;refresh();
    if(failed){say(failed,true);return;}
    const fresh=await getCard(t.record,t.id);changed=true;if(fresh){putTask(fresh);show(fresh,card,"Uploaded. It’s going into your Course portal.");}else say("Uploaded. It’s going into your Course portal.");
   };
   scroll.querySelector("label").after(put,add,up,pick);
  }
  tools.append(btn("Write a version myself",()=>{if(dirty()&&!window.confirm("Leave without saving your edits?"))return;draft(t,card);}));
  scroll.append(more,spun.box);
  foot.append(row);
  scroll.addEventListener("input",ev=>{delete ev.target.dataset.userTyped;if(status.textContent==="Saved")say("");refresh();});
  scroll.addEventListener("change",refresh);
  refresh();
  if(typeof message==="string")say(message);
  else if(message){
   const box=el("span","Marked “"+message.task.name+"” filmed. "+(message.task.id===t.id?"That’s the last one on this screen. ":""));
   const u=btn("Undo",async()=>{
    u.disabled=true;const target=message.task;
    const r=await send(target,{op:"save",revision:target.board.revision,stage:message.before});
    if(r.ok){putTask(r.task);if(dirty()){say("Undone.");return;}show(r.task,message.card,"Undone.");}
    else say(r.error==="conflict"?"Not undone. That card changed since.":r.message,true);
   });
   status.replaceChildren(box,u);
  }
 }

 // ---- a near twin of the original, changed by the owner's idea. Nothing is saved until Claude has written it.
 function spinBox(t){
  const box=el("div","","cb-spin"),idea=el("textarea"),go=btn("Spin up with AI",null,"cb-primary"),key=t.record+":"+t.id;
  // An idea survives a trip to another card. Its id makes a retry return the same card, so a changed idea needs a new one.
  const kept=ideas.get(key)||{text:"",id:crypto.randomUUID()};ideas.set(key,kept);
  const saved=Object.fromEntries(t.board.original),full=t.board.transcript==="full",summary=t.board.transcript==="summary";
  idea.rows=6;idea.maxLength=2000;idea.value=kept.text;idea.placeholder="Same video, but standing at the kitchen counter, for people who cook a lot.";
  idea.addEventListener("input",()=>{kept.text=idea.value;kept.id=crypto.randomUUID();});
  const note=full?"Follows the original script beat for beat, and swaps in your idea.":summary?"Only a summary of this video was saved, not the full script. I’ll try to read the original transcript. If that fails, paste the transcript under Original words, then try again.":"No full transcript was saved from this video. I’ll try to read it from the original. If that fails, paste the transcript under Original words, then try again.";
  box.append(el("h2","Make a new version"),el("p",note,"task-why"),field(full?"Your idea (optional)":"Your idea",idea),go);
  return {box,idea,go,run:()=>send(t,{op:"spin",draft_id:kept.id,idea:kept.text,m_program:C.target.program,m_pillar:C.target.program?C.target.pillar:"",m_state:C.target.program?"confirmed":"",m_role:"client_lesson",m_lock:C.target.program?"1":""})};
 }

 // ---- a new draft from this source, written by hand. Nothing is saved until Create draft.
 function draft(t,card){
  const {scroll,foot,say}=shell("New draft from “"+t.name+"”"),id=crypto.randomUUID();
  const m=mapper({program_id:C.target.program,pillar:C.target.pillar,week_number:C.target.week,sub_pillar:C.target.sub,asset_role:"client_lesson",classification_state:C.target.program?"confirmed":"",locked:Boolean(C.target.program)},"client_lesson");
  const starter=()=>m.title()?"Here’s something small to try: "+m.title().charAt(0).toLowerCase()+m.title().slice(1)+".":"";
  const input=(name,value,rows)=>{const x=el(rows?"textarea":"input");if(rows)x.rows=rows;x.maxLength=2000;x.value=value||"";x.name=name;return x;};
  const title=input("title",m.title()),pattern=input("pattern",t.board.pattern,2),opening=input("opening",starter(),2),onScreen=input("on_screen",""),note=input("note","",2);
  let auto=opening.value,autoTitle=title.value,busy=false,made=false;
  const extra=el("details");extra.append(el("summary","More"),field("Hook pattern to reuse",pattern),field("On-screen hook",onScreen),field("How this differs from the source",note));
  scroll.append(field("Title",title),field("Your opening line",opening),m.box,extra);
  scroll.addEventListener("change",()=>{
   if(opening.value===auto)opening.value=auto=starter();
   if(title.value===autoTitle)title.value=autoTitle=m.title();
  });
  scroll.addEventListener("input",ev=>{delete ev.target.dataset.userTyped;});
  const touched=()=>opening.value!==auto||title.value!==autoTitle||onScreen.value||note.value||pattern.value!==(t.board.pattern||"");
  unsaved=()=>!made&&Boolean(touched());
  guard=()=>{if(busy){say("Wait for the save to finish.",true);return true;}return !made&&Boolean(touched())&&!window.confirm("Close without creating this draft?");};
  const row=el("div","","cb-row"),create=btn("Create draft",async()=>{
   if(busy)return;busy=true;create.disabled=true;say("Saving…");
   const r=await send(t,{op:"repackage",draft_id:id,title:title.value,pattern:pattern.value,opening:opening.value,on_screen:onScreen.value,note:note.value,...m.value()});
   busy=false;create.disabled=false;
   if(!r.ok){say(r.message,true);create.textContent="Retry";return;}
   made=true;changed=true;show(r.task,null,"Draft created. The source is unchanged.");
  },"primary");
  row.append(btn("Back",()=>{if(!guard())show(t,card);}),create);foot.append(row);
 }
};

// ---- say an idea, get a card
(()=>{
 const form=root.querySelector("[data-capture]");if(!form)return;
 const idea=form.querySelector("textarea"),go=form.querySelector("[data-capture-go]"),talk=form.querySelector("[data-capture-talk]"),status=form.querySelector("[role=status]"),KEPT="content-capture";
 let proof=form.dataset.proof,id=crypto.randomUUID(),busy=false,hearing=null;
 const say=(msg,bad)=>{status.textContent=msg||"";status.dataset.tone=bad?"bad":"";};
 // Phones drop pages in the background. The words and their id survive, so trying again finds a card already made.
 const keep=()=>{try{if(idea.value.trim())localStorage.setItem(KEPT,JSON.stringify({text:idea.value,id}));else localStorage.removeItem(KEPT);}catch{}};
 try{const x=JSON.parse(localStorage.getItem(KEPT)||"null");if(x?.text&&x.id){idea.value=x.text;id=x.id;}}catch{}
 const edited=()=>{id=crypto.randomUUID();keep();};
 idea.addEventListener("input",()=>{edited();if(!busy)say("");});
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 const quiet=()=>{hearing=null;talk.textContent="Talk";talk.setAttribute("aria-pressed","false");};
 if(Speech){
  talk.hidden=false;quiet();
  talk.onclick=()=>{
   if(hearing){hearing.stop();return;}
   const before=idea.value.trim(),ear=new Speech();
   ear.lang="en-US";ear.continuous=true;ear.interimResults=true;
   ear.onresult=ev=>{
    if(busy)return;
    let heard="";
    // Some Android phones resend everything so far with each result, so a longer copy replaces the shorter one.
    for(const r of ev.results){const part=r[0].transcript.trim();heard=part.toLowerCase().startsWith(heard.toLowerCase())?part:heard+" "+part;}
    idea.value=((before?before+" ":"")+heard.trim()).slice(0,idea.maxLength);idea.scrollTop=idea.scrollHeight;edited();
   };
   ear.onerror=ev=>{if(!["no-speech","aborted"].includes(ev.error))say("The mic isn’t available here. Tap the box and use your keyboard’s mic.",true);};
   ear.onend=()=>{if(hearing===ear)quiet();};
   try{ear.start();hearing=ear;talk.textContent="Stop";talk.setAttribute("aria-pressed","true");say("Listening…");}catch{quiet();say("The mic isn’t available here. Tap the box and use your keyboard’s mic.",true);}
  };
 }
 async function ask(again=true){
  let r,data;
  try{
   r=await fetch(ADDRESS,{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:new URLSearchParams({op:"capture",proof,draft_id:id,idea:idea.value})});
   data=await r.json();
   if(r.status===403&&data?.error==="expired"&&again){
    const x=await (await fetch(ADDRESS+"?capture=1",{redirect:"error"})).json();
    if(x.proof){proof=x.proof;return ask(false);}
   }
  }catch{return {message:"The connection dropped. Tap again to pick it up."};}
  return r.ok&&data?.ok===true&&data.task?data:{message:data?.message||"That didn’t work. Try again."};
 }
 form.addEventListener("submit",async ev=>{
  ev.preventDefault();if(busy)return;
  if(!idea.value.trim()){say("Say or type your idea first.",true);idea.focus();return;}
  busy=true;hearing?.stop();idea.readOnly=true;go.disabled=talk.disabled=true;go.textContent="Making it…";keep();
  say("Finding your best match, then writing the script. This can take a minute or two.");
  const r=await ask();
  busy=false;idea.readOnly=false;go.disabled=talk.disabled=false;go.textContent="Make my card";
  if(!r.ok){say(r.message,true);return;}
  idea.value="";keep();id=crypto.randomUUID();say("");
  const d=el("dialog"),m=r.task.board.map;let exit=()=>d.close();
  d.addEventListener("cancel",x=>{x.preventDefault();exit();});document.body.append(d);
  // Closing it lands on the board column where the new card now sits.
  window.contentDrawer(r.task,null,idea,d,run=>{exit=run;},{message:r.note,after:()=>location.assign(ADDRESS+"?"+new URLSearchParams({tab:"scripts",program:m.program_id||"unassigned",...(m.pillar?{pillar:m.pillar}:{})}))});
 });
 window.addEventListener("beforeunload",ev=>{if(busy)ev.preventDefault();});
})();
window.addEventListener("beforeunload",ev=>{if(unsaved())ev.preventDefault();});
})();
`;
