// The owner's controls on the Plan of Care deck: the editing panel and the presenting script.
// Pure markup and browser code. Saving is handled in plan-of-care-page.mjs.
import {PROGRAMS} from "./content-curriculum.mjs";
import {DECK_LIMITS,RESULTS} from "./plan-of-care.mjs";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

export function deckEditor(v,revision){
 const line=(k,label,hint="")=>`<label>${label}<input name="${k}" maxlength="${DECK_LIMITS[k]}" value="${esc(v[k])}"${hint?` placeholder="${esc(hint)}"`:""}></label>`;
 const box=(k,label,hint="")=>`<label>${label}<textarea name="${k}" rows="2" maxlength="${DECK_LIMITS[k]}"${hint?` placeholder="${esc(hint)}"`:""}>\n${esc(v[k])}</textarea></label>`;
 const pick=(k,label,options)=>`<label>${label}<select name="${k}">${options.map(([x,l])=>`<option value="${x}"${x===v[k]?" selected":""}>${l}</option>`).join("")}</select></label>`;
 const group=(id,title,note,body)=>`<fieldset data-group="${id}"><legend>${title}</legend>${note?`<p>${note}</p>`:""}${body}</fieldset>`;
 const each=f=>[1,2,3].map(i=>`<div class="set">${f(i)}</div>`).join("");
 return `<dialog class="editor" aria-label="Edit this deck"><form method="dialog" autocomplete="off" data-revision="${revision}"><header><h2>Edit this deck</h2><button type="button" data-close aria-label="Close">×</button></header><div class="fields">
${group("client","Client and program","",line("first","First name")+pick("program","Portal program to show",[["","Not chosen (shows Neck &amp; Shoulders)"],...Object.entries(PROGRAMS).map(([k,p])=>[k,esc(p.label)])])+line("title","Program title"))}
${group("goal","What they want to get back to","Their own words. It shows in quotation marks.",box("goal","Goal")+box("why","Why it matters")+line("goalShort","Goal in a few words, for later slides","Hiking with my kids"))}
${group("found","What you discovered today","Plain words. Describe what you saw, not a diagnosis.",each(i=>line("finding"+i,"Observation "+i,i===1?"Right shoulder lifts when you reach":"")+line("note"+i,"What it means for them"))+each(i=>`<div class="pair">${line("area"+i,"Area they named "+i)}${pick("score"+i,"Discomfort",[["","None given"],...Array.from({length:10},(_,n)=>[String(n+1),n+1+"/10"])])}</div>`)+box("impact","What it has made harder (their words)")+box("pattern","When it started and what affects it (their words). Shows only when there are no observations."))}
${group("changed","What changed today","Measure the same thing before and after. A row joins the “What changed” slide once it has an after result.",each(i=>line("measure"+i,"Measurement "+i,i===1?"Turning your head left":"")+`<div class="trio">${line("before"+i,"Before",i===1?"45°":"")}${line("after"+i,"After",i===1?"60°":"")}${pick("result"+i,"Result",[["","Choose"],...Object.entries(RESULTS)])}</div>`)+box("felt","What they said afterward (their words)"))}
${group("roadmap","Roadmap","One personal line under each phase. Optional.",line("listen","Listen, months 1–2")+line("lengthen","Lengthen, months 3–4")+line("strengthen","Strengthen, months 5–6"))}
${group("program","Program","",box("promise","Your promise. Leave empty to leave it off the price slide."))}
</div><footer><small role="status"></small><button type="button" data-close class="quiet">Cancel</button><button type="submit">Save</button></footer></form></dialog>`;
}
export const deckEditorCss=`
.editor{position:fixed;inset:0 0 0 auto;width:min(30rem,100vw);max-width:none;height:100dvh;max-height:none;margin:0;padding:0;border:0;background:#fffdf8;color:#211b16;font:1rem/1.45 Inter,system-ui,sans-serif;box-shadow:0 0 3rem #0008}.editor::backdrop{background:#120e0b99}.editor form{display:flex;flex-direction:column;height:100%}
.editor header,.editor footer{display:flex;align-items:center;gap:.6rem;padding:.8rem 1.2rem;border-bottom:1px solid #e3d9cb}.editor header{justify-content:space-between}.editor h2{font-size:1.5rem}.editor footer{border:0;border-top:1px solid #e3d9cb;padding-bottom:max(.8rem,env(safe-area-inset-bottom))}.editor footer small{flex:1;color:#6b5f52;font-size:.9rem}.editor small[data-error]{color:#9b2c1d}
.editor .fields{flex:1;overflow:auto;padding:0 1.2rem 2rem;overscroll-behavior:contain}.editor fieldset{border:0;padding:1.4rem 0 .6rem;min-width:0}.editor fieldset+fieldset{border-top:1px solid #e3d9cb}.editor legend{float:left;width:100%;padding:0;font:400 1.35rem/1.2 Newsreader,Georgia,serif}.editor legend+*{clear:both}.editor fieldset>p{padding-top:.3rem;color:#6b5f52;font-size:.92rem}
.editor label{display:block;padding-top:.8rem;font-size:.9rem;font-weight:600}.editor :is(input,textarea,select){display:block;width:100%;min-height:44px;margin-top:.3rem;padding:.5rem .65rem;border:1px solid #bba890;border-radius:4px;background:#fff;color:inherit;font:400 1rem/1.4 Inter,system-ui,sans-serif}.editor textarea{resize:vertical;field-sizing:content;min-height:64px}.editor ::placeholder{color:#8c8072}
.editor .set+.set{margin-top:1rem;padding-top:.2rem;border-top:1px dashed #e3d9cb}.editor .set .pair{margin-top:0}.pair{display:grid;grid-template-columns:1fr 8.5rem;gap:.7rem}.trio{display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:.7rem}
.editor button{min-height:44px;padding:.4rem 1.3rem;border:1px solid #8b5035;border-radius:99px;background:#8b5035;color:#fff;font:600 1rem Inter,system-ui,sans-serif;cursor:pointer}.editor :is(.quiet,header button){background:none;color:#211b16;border-color:#bba890}.editor header button{border:0;font-size:1.6rem;padding:0 .6rem}.editor button:disabled{opacity:.6}`;

export const deckScript=String.raw`
(()=>{
const $=(q,from=document)=>from.querySelector(q),all=(q,from=document)=>[...from.querySelectorAll(q)],body=document.body;
const editor=$(".editor"),form=$("form",editor),note=$("footer small",editor),intro=$("#intro"),stage=$(".stage"),count=$("output",stage);
const values=()=>Object.fromEntries(new FormData(form)),original=JSON.stringify(values());
const changed=()=>JSON.stringify(values())!==original;
let saving=false,leaving=false,at=0;
$("#print").onclick=()=>print();

// Editing
const say=(text,error)=>{note.textContent=text;note.toggleAttribute("data-error",Boolean(error));};
for(const b of all("[data-edit]"))b.onclick=()=>{editor.showModal();const g=$('[data-group="'+b.dataset.edit+'"]',editor);g.scrollIntoView();$("input,textarea,select",g).focus({preventScroll:true});};
const close=()=>{if(saving)return;if(changed()){if(!confirm("Close without saving your changes?"))return;form.reset();}say("");editor.close();};
for(const b of all("[data-close]",editor))b.onclick=close;
editor.addEventListener("cancel",e=>{e.preventDefault();close();});
addEventListener("beforeunload",e=>{if(!leaving&&changed())e.preventDefault();});
// Enter in a one-line field would otherwise save half-finished work.
form.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.tagName==="INPUT")e.preventDefault();});
form.addEventListener("submit",async e=>{
 e.preventDefault();if(saving)return;
 saving=true;const button=$("[type=submit]",form);button.disabled=true;say("Saving…");
 let error="Not saved. Check your connection and try again.";
 try{
  const r=await fetch(location.pathname+location.search,{method:"POST",body:new URLSearchParams({...values(),revision:form.dataset.revision}),redirect:"error"});
  const x=await r.json();if(r.ok&&x.ok){leaving=true;location.reload();return;}
  error=x.error||error;
 }catch{}
 saving=false;button.disabled=false;say(error,true);
});

// Presenting: one slide at a time, starting from the one on screen.
const deck=()=>all(".slide:not(.gap):not([hidden])");
const show=i=>{
 const list=deck();at=Math.max(0,Math.min(i,list.length-1));
 for(const s of all(".slide.on"))s.classList.remove("on");
 list[at].classList.add("on");$("main").scrollTop=0;count.textContent=(at+1)+" / "+list.length;
 $('[data-go="-1"]',stage).disabled=!at;$('[data-go="1"]',stage).disabled=at===list.length-1;
};
const presenting=()=>"present" in body.dataset;
const start=()=>{
 const mid=innerHeight/2,near=deck().map((s,i)=>{const r=s.getBoundingClientRect();return [Math.abs(r.top+r.height/2-mid),i];}).sort((a,b)=>a[0]-b[0])[0][1];
 body.dataset.present="";stage.hidden=false;show(near);
 document.documentElement.requestFullscreen?.().catch(()=>{});
};
const stop=()=>{
 if(!presenting())return;
 const s=deck()[at];delete body.dataset.present;stage.hidden=true;s.classList.remove("on");
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 s.scrollIntoView({block:"center"});
};
$("#present").onclick=start;$("#leave").onclick=stop;
document.addEventListener("fullscreenchange",()=>{if(!document.fullscreenElement)stop();});
for(const b of all("[data-go]",stage))b.onclick=()=>show(at+Number(b.dataset.go));
const toggleIntro=()=>{
 const on=intro.hidden;intro.hidden=!on;
 for(const b of all("[data-intro]"))b.setAttribute("aria-pressed",String(on));
 $(".bar [data-intro]").textContent=on?"Hide four-week option":"Show four-week option";
 if(presenting())show(on?deck().indexOf(intro):at);else if(on)intro.scrollIntoView({block:"center"});
};
for(const b of all("[data-intro]"))b.onclick=toggleIntro;
document.addEventListener("keydown",e=>{
 if(!presenting()||e.metaKey||e.ctrlKey||e.altKey)return;
 if((e.key===" "||e.key==="Enter")&&e.target.closest("button"))return;
 const go={ArrowRight:at+1,ArrowDown:at+1,PageDown:at+1," ":at+1,ArrowLeft:at-1,ArrowUp:at-1,PageUp:at-1,Home:0,End:Infinity}[e.key];
 if(go!==undefined){e.preventDefault();show(go);}
 else if(e.key==="Escape")stop();
 else if(e.key.toLowerCase()==="i")toggleIntro();
});
let from=null;
addEventListener("touchstart",e=>{from=e.touches.length===1?[e.touches[0].clientX,e.touches[0].clientY]:null;},{passive:true});
addEventListener("touchend",e=>{
 if(!from||!presenting())return;
 const x=e.changedTouches[0].clientX-from[0],y=e.changedTouches[0].clientY-from[1];from=null;
 if(Math.abs(x)>60&&Math.abs(x)>2*Math.abs(y))show(at+(x<0?1:-1));
},{passive:true});

// The portal preview: fit each screen, show the practice list on the phone, and load the video covers.
const fit=new ResizeObserver(list=>{for(const {target:t} of list)if(t.clientWidth)t.style.setProperty("--s",t.clientWidth/t.dataset.w);});
const covers=new Map(),cover=id=>{if(!covers.has(id))covers.set(id,fetch("/admin/course?play="+encodeURIComponent(id),{redirect:"error"}).then(r=>r.json()).then(x=>x.ok?x.poster:"").catch(()=>""));return covers.get(id);};
for(const s of all(".screen")){
 fit.observe(s);
 const f=$("iframe",s),ready=()=>{
  const d=f.contentDocument;if(!d||f.dataset.ready||!$(".mp",d))return;f.dataset.ready="1";
  const moves=s.classList.contains("phone")&&$("#movements",d);if(moves)f.contentWindow.scrollTo(0,moves.getBoundingClientRect().top-20);
  for(const x of all("[data-play],[data-poster]",d).slice(0,6))cover(x.dataset.play||x.dataset.poster).then(p=>{if(p)x.style.backgroundImage='url("'+p+'")';});
 };
 f.addEventListener("load",ready);if(f.contentDocument?.readyState==="complete")ready();
}
})();
`;
