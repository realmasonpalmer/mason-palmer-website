// Styles and scripts for the Course portal, plus the uploader the script drawer shares.
export const courseCss=`
.cp{max-width:48rem;margin:0 auto}.cp .cb-bar{align-items:center}.cp h1{margin:0}.cp h2{margin:0}.cp [hidden]{display:none!important}
.cp .cb-seg a{padding:0 1.1rem}
.cp-post{margin:0 0 1.2rem!important;padding:1rem!important;border-radius:18px!important}.cp-post textarea{display:block;width:100%;border:0;background:none;color:inherit;font:inherit;font-size:1.1rem;line-height:1.5;resize:none;padding:.3rem .2rem;field-sizing:content;min-height:5.2rem;max-height:40vh}.cp-post textarea:focus{outline:none}.cp-post:focus-within{border-color:#755134!important;box-shadow:0 0 0 1px #755134}
.cp-row{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap}.cp .cp-post .cb-primary{min-width:7rem}
.cp-file{position:relative;cursor:pointer}.cp-file input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:0}.cp-file:focus-within{outline:2px solid #755134;outline-offset:3px}
.cp-small{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.3rem 1rem;border:1px solid #cabcab;border-radius:10px;background:#fffdf8;color:#292723;font:inherit;font-size:.94rem;font-weight:600;text-decoration:none;cursor:pointer;white-space:nowrap}
.cp-files{list-style:none;margin:0 0 .8rem;padding:0;font-size:.94rem}.cp-files li{display:flex;justify-content:space-between;align-items:center;gap:1rem;border-top:1px solid #eee8de;overflow-wrap:anywhere}.cp-files button{border:0;background:none;color:#625951;font:inherit;min-height:44px;text-decoration:underline;cursor:pointer}
.cp-answer{margin:0 0 1.2rem;padding:1.1rem 1.2rem;border-radius:14px;background:#f0e9dd;overflow-wrap:anywhere}.cp-answer p{margin:0;white-space:pre-wrap}.cp-answer ul{margin:.7rem 0 0;padding-left:1.1rem;color:#4c453e;font-size:.94rem}.cp-answer button{margin:.9rem .6rem 0 0}.cp-answer progress{display:block;width:100%;height:8px;margin:.7rem 0 0;accent-color:#292723}.cp-answer[data-bad]{background:#fff0e9;color:#7a2616}
.cp-list{list-style:none;margin:0;padding:0}.cp-list li{display:flex;align-items:center;justify-content:space-between;gap:1rem;border-top:1px solid #e6dfd3}.cp-list li>div{padding:.8rem 0;min-width:0}.cp-list b{display:block;font-weight:600;overflow-wrap:anywhere}.cp-list small{display:block;color:#625951;font-size:.88rem}.cp-list [data-open]{flex:1;min-height:58px;padding:.6rem 0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.cp-attention{margin:0 0 1.4rem;padding:0 1.1rem;border:1px solid #d9b98a;border-radius:14px;background:#fff8ea}.cp-attention li:first-child{border-top:0}
.cp-next{margin:0;max-width:none!important}.cp-next h2{font-size:clamp(1.5rem,4.5vw,2rem);line-height:1.2;margin:.5rem 0 .3rem}.cp-next p{margin:.3rem 0}.cp-next .cb-primary{margin-top:1.2rem;display:inline-flex;min-width:12rem;text-decoration:none}
.cp-later>summary{min-height:48px;display:flex;align-items:center;cursor:pointer;font-weight:600;color:#625951;list-style:none}.cp-later>summary::-webkit-details-marker{display:none}:is(.cp-later,.cp-week)>summary::after{content:"";flex:none;width:.45rem;height:.45rem;margin:-.2rem .3rem 0 .6rem;border:solid #625951;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}.cp-week>summary>span:first-child{flex:1;min-width:0}
.cp-course{margin:2.4rem 0 0}.cp-course>.cb-seg{margin:.9rem 0 .6rem}.cp-course h3{margin:1.6rem 0 .2rem;font-size:1.05rem}
.cp-week{border-bottom:1px solid #ded5c9}.cp-week>summary{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:58px;cursor:pointer;list-style:none}.cp-week>summary::-webkit-details-marker{display:none}.cp-body{padding:0 0 1.4rem}
.cp-adds{display:flex;gap:.6rem;flex-wrap:wrap;padding:.8rem 0}.cp-add{display:inline-flex;align-items:center;min-height:44px;padding:0 1rem;border:1px dashed #b9a994;border-radius:10px;font-weight:600;font-size:.94rem}
.cp label:not(.cp-file){display:block;margin:.8rem 0 0;font-size:.9rem;font-weight:650}.cp label small{font-weight:400;color:#625951;margin-left:.3rem}.cp :is(form,.cp-fields) :is(input,textarea,select){display:block;width:100%;margin:.3rem 0 0;padding:.6rem .7rem;border:1px solid #cabcab;border-radius:9px;background:#fffdf8;color:inherit;font:inherit;font-size:16px;font-weight:400;line-height:1.5;resize:vertical}
.cp-week .cp-row{margin-top:1rem;justify-content:flex-start}.cp-week .cp-row a{display:inline-flex;align-items:center;min-height:44px}
.cp-dialog{position:fixed;inset:0 0 0 auto;width:min(30rem,100vw);height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#f8f5ef;color:inherit;box-shadow:-12px 0 40px #2f261d33}.cp-dialog::backdrop{background:#2f261d66}.cp-dialog[open]{display:flex;flex-direction:column}.cp-dialog header,.cp-dialog footer{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.6rem 1.1rem;background:#fffdf8;border-bottom:1px solid #ded5c9;flex:none}.cp-dialog footer{border:0;border-top:1px solid #ded5c9;padding-bottom:calc(.6rem + env(safe-area-inset-bottom))}.cp-dialog header button{width:46px;height:46px;border:0;background:none;font-size:1.6rem;cursor:pointer}.cp-fields{flex:1;overflow:auto;padding:1rem 1.1rem;overscroll-behavior:contain}.cp-fields .mp-shot{margin:0 0 .4rem}.cp-dialog [role=status]{margin:0;padding:0 1.1rem;background:#fffdf8;color:#7a2616}
.cp-preview{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.4rem 1rem;margin:0 0 1rem}.cp-weeks{display:flex;justify-content:space-between;margin:1rem 0}.cp-weeks a{display:inline-flex;align-items:center;min-height:46px;font-weight:600;text-decoration:none}
@media(max-width:680px){.cp .cb-seg{width:100%}.cp-next .cb-primary{width:100%}.cp-list li:has(.cp-small){align-items:center}}
`;

// Used here and in the script drawer: window.courseUpload(file,{note,card,progress}).
export const courseUploadScript=String.raw`
(()=>{
const PAGE="/admin/course";
const send=window.coursePost=async(body,raw)=>{
 let r;
 try{
  // A long upload outlives any form, so each request signs a new one.
  const p=await (await fetch(PAGE+"?proof=1",{redirect:"error"})).json();
  r=await fetch(PAGE,{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({...body,proof:p.proof})});
  if(raw&&r.ok)return r;
  const x=await r.json();if(r.ok&&x.ok)return x;
  throw Object.assign(Error(x.message||"That didn’t work. Try again."),{told:true});
 }catch(err){if(err.told)throw err;throw Error("Connection lost. Check your signal and try again.");}
};
const xhr=(method,url,body,headers,progress)=>new Promise((ok,no)=>{
 const x=new XMLHttpRequest();x.open(method,url);for(const [k,v] of Object.entries(headers||{}))x.setRequestHeader(k,v);
 if(progress)x.upload.onprogress=ev=>progress(ev.loaded);
 x.onload=()=>x.status>=200&&x.status<300?ok(x):no(Object.assign(Error("The upload was refused. Try again."),{status:x.status}));
 x.onerror=x.onabort=()=>no(Error("The upload stopped. Check your signal and try again."));x.send(body);
});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// Big files go up in pieces, and a dropped connection picks up from the last piece that landed.
async function pieces(url,file,progress){
 const SIZE=52428800,T={"Tus-Resumable":"1.0.0"};let at=0,misses=0;
 while(at<file.size){
  const from=at;
  try{await xhr("PATCH",url,file.slice(from,from+SIZE),{...T,"Upload-Offset":String(from),"Content-Type":"application/offset+octet-stream"},n=>progress(from+n));at=Math.min(file.size,from+SIZE);misses=0;}
  catch(err){
   if(++misses>6)throw err;
   await pause(1500*misses);
   try{const n=Number((await xhr("HEAD",url,null,T)).getResponseHeader("Upload-Offset"));if(Number.isSafeInteger(n)&&n>=from)at=n;}catch{}
  }
 }
}
async function photo(file){
 let pic;try{pic=await createImageBitmap(file);}catch{throw Error("This photo can’t be read here. Save it as a JPEG and try again.");}
 for(const [side,quality] of [[1800,.85],[1400,.8],[1000,.7]]){
  const k=Math.min(1,side/Math.max(pic.width,pic.height)),c=document.createElement("canvas");c.width=Math.round(pic.width*k);c.height=Math.round(pic.height*k);
  const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(pic,0,0,c.width,c.height);
  const data=c.toDataURL("image/jpeg",quality).split(",")[1];if(data.length<1800000)return data;
 }
 throw Error("This photo is too big.");
}
let busy=0;
window.addEventListener("beforeunload",ev=>{if(busy)ev.preventDefault();});
window.courseUpload=async(file,{note="",card="",progress=()=>{}}={})=>{
 const id=crypto.randomUUID(),base={id,name:file.name,note,card};busy++;
 try{
  if(file.type.startsWith("image/"))return (await send({...base,op:"photo",data:await photo(file)})).item;
  if(file.type&&!file.type.startsWith("video/"))throw Error("Choose a video or a photo.");
  const up=await send({...base,op:"start",size:file.size}),show=n=>progress(Math.min(1,n/file.size));
  if(up.mode==="tus")await pieces(up.url,file,show);
  else{const body=new FormData();body.append("file",file);await xhr("POST",up.url,body,{},show);}
  progress(1);
  // The file is safe now. If this last call is lost, the timer on the server picks it up.
  try{return (await send({op:"uploaded",id})).item;}catch{return {id,state:"uploading"};}
 }finally{busy--;}
};
})();
`;

export const courseScript=String.raw`
(()=>{
const root=document.querySelector("[data-course]");if(!root)return;
const C=JSON.parse(root.dataset.course),$=(s,from=root)=>from.querySelector(s),$$=(s,from=root)=>[...from.querySelectorAll(s)];
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;if(cls)x.className=cls;return x;};
const btn=(label,run,cls)=>{const b=el("button",label,cls);b.type="button";b.onclick=run;return b;};
const human=x=>{const s=String(x||"").replace(/_/g," ");return s.charAt(0).toUpperCase()+s.slice(1);};

// ---------- videos: a signed link is fetched only when a tile is on screen or tapped
const links=new Map(),link=id=>{if(!links.has(id))links.set(id,fetch("/admin/course?play="+id,{redirect:"error"}).then(r=>r.json()).then(x=>x.ok?x:null).catch(()=>null).then(x=>{if(!x)links.delete(id);return x;}));return links.get(id);};
const seen=new IntersectionObserver(list=>{for(const x of list)if(x.isIntersecting){seen.unobserve(x.target);link(x.target.dataset.play).then(v=>{if(v)x.target.style.backgroundImage='url("'+v.poster+'")';});}});
const watch=()=>$$("[data-play]").forEach(x=>seen.observe(x));
async function play(b){
 const v=await link(b.dataset.play);
 if(!v){b.replaceChildren(el("span","This video can’t play right now."));return;}
 const f=el("iframe","","mp-shot");f.src=v.player+"?autoplay=true";f.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";f.allowFullscreen=true;f.title=b.getAttribute("aria-label")||"Video";b.replaceWith(f);
}
root.addEventListener("click",ev=>{const b=ev.target.closest("[data-play]");if(b)play(b);});
watch();

const area=$("[data-live]");if(!area)return;
// ---------- the box at the top
const text=$("#cp-text"),pick=$("[data-pick]"),chosen=$(".cp-files"),go=$("[data-send]"),out=$(".cp-answer");
let files=[],working=false;const talk=[];
const tell=(message,bad)=>{out.hidden=false;out.toggleAttribute("data-bad",Boolean(bad));out.replaceChildren(el("p",message));};
const lock=on=>{working=on;go.disabled=pick.disabled=on;for(const x of $$("[data-ask],[data-upload]"))x.disabled=on;};
const list=()=>{chosen.hidden=!files.length;chosen.replaceChildren(...files.map((f,i)=>{const li=el("li",f.name);li.append(btn("Remove",()=>{files.splice(i,1);list();}));return li;}));go.textContent=files.length?"Upload":"Send";};
pick.onchange=()=>{files.push(...pick.files);pick.value="";list();};
const post=$(".cp-post");
post.addEventListener("dragover",ev=>ev.preventDefault());
post.addEventListener("drop",ev=>{if(ev.dataTransfer.files.length){ev.preventDefault();files.push(...ev.dataTransfer.files);list();}});
go.onclick=()=>{if(working)return;const said=text.value.trim();if(files.length)upload(files.slice(),{note:said},true);else if(said)ask(said,true);else text.focus();};
text.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&(ev.metaKey||ev.ctrlKey)){ev.preventDefault();go.click();}});

async function upload(todo,opts,fromBox){
 lock(true);const landed=[];
 for(const [i,f] of todo.entries()){
  const many=todo.length>1?" "+(i+1)+" of "+todo.length:"";
  tell("Uploading"+many+"… Keep this page open.");const bar=el("progress");bar.max=1;bar.value=0;out.append(bar);
  try{landed.push(await window.courseUpload(f,{...opts,progress:n=>{bar.value=n;}}));if(fromBox){files=files.filter(x=>x!==f);list();}}
  catch(err){tell(f.name+": "+err.message,true);lock(false);refresh();return;}
 }
 if(fromBox)text.value="";
 const added=landed.filter(x=>x?.state==="placed");
 if(added.length===todo.length)tell(added.map(x=>(x.unsure?"Best guess for “":"Added “")+x.title+"”: "+x.where+".").join("\n"));
 else tell("Uploaded. Claude is finding where "+(todo.length>1?"they go":"it goes")+". You can leave this page.");lock(false);refresh();
}
async function ask(question,fromBox){
 lock(true);tell("Thinking…");const id=crypto.randomUUID();let end=null;
 out.scrollIntoView({block:"nearest",behavior:"smooth"});
 try{
  const r=await window.coursePost({op:"ask",id,question,earlier:JSON.stringify(talk.slice(-4))},true),reader=r.body.getReader(),dec=new TextDecoder();let rest="";
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   rest+=dec.decode(value,{stream:true});const rows=rest.split("\n");rest=rows.pop();
   for(const row of rows)if(row){const x=JSON.parse(row);if(x.step)tell(x.step+"…");if(x.done)end=x;}
  }
  if(!end)throw Error("The connection dropped. Reload to see what was saved.");
 }catch(err){tell(err.message,true);lock(false);refresh();return;}
 lock(false);if(fromBox)text.value="";talk.push({q:question,a:end.answer});
 tell(end.answer,end.partial&&!end.changed.length);
 if(end.changed.length){
  const names=[...new Set(end.changed)],ul=el("ul");for(const n of names.slice(0,8))ul.append(el("li",n));if(names.length>8)ul.append(el("li","And "+(names.length-8)+" more"));out.append(ul);
 }
 if(end.undo){const u=btn("Undo",async()=>{
  u.disabled=true;
  try{const x=await window.coursePost({op:"undo",id:end.undo});tell(x.kept?"Undone, except "+x.kept+" you changed since.":"Undone.");talk.push({q:"Undo that.",a:"Undone."});}catch(err){u.disabled=false;out.append(el("p",err.message));return;}
  refresh();},"cp-small");out.append(u);}
 refresh();
}

// ---------- the course underneath
const edited=()=>$$("form[data-week]",area).some(f=>f.dataset.changed);
// Redraws the course without losing the answer above or closing what is open. Unsaved writing is never replaced.
async function refresh(){
 if(edited()||$("dialog[open]"))return;
 try{
  const r=await fetch(location.href,{redirect:"error"});if(!r.ok)return;
  const fresh=new DOMParser().parseFromString(await r.text(),"text/html").querySelector("[data-live]");
  if(!fresh||edited()||$("dialog[open]"))return;
  for(const d of $$("details[open]",area)){const same=d.id?fresh.querySelector("#"+d.id):fresh.querySelector(".cp-later");if(same)same.open=true;}
  area.replaceChildren(...fresh.childNodes);poll();
 }catch{}
}
let timer=0;
function poll(){
 clearTimeout(timer);
 const rows=$$("[data-busy]",area);if(!rows.length)return;
 timer=setTimeout(async()=>{
  try{
   const x=await window.coursePost({op:"status",ids:rows.map(r=>JSON.parse(r.dataset.item).id).join(",")});let over=false;
   for(const item of x.items){const row=rows.find(r=>JSON.parse(r.dataset.item).id===item.id);if(!item.label)over=true;else if(row)$("small",row).textContent=item.problem?item.problem+" Trying again.":item.label+"…";}
   if(over){await refresh();if(!$$("[data-busy]",area).length&&!working){const it=x.items.find(i=>i.where);if(it&&!it.unsure)tell("Added “"+it.title+"” to "+it.where+".");}}
  }catch{}
  poll();
 },document.hidden?20000:5000);
}
poll();
area.addEventListener("change",ev=>{const x=ev.target;if(x.matches("[data-upload]")&&x.files.length&&!working){upload([x.files[0]],{note:x.dataset.note||"",card:x.dataset.card||""});x.value="";out.scrollIntoView({block:"nearest"});}});
area.addEventListener("input",ev=>{const f=ev.target.closest("form[data-week]");if(f){f.dataset.changed="1";$("[data-save]",f).hidden=false;}});
area.addEventListener("submit",async ev=>{
 const f=ev.target.closest("form[data-week]");if(!f)return;ev.preventDefault();
 const b=$("[data-save]",f);b.disabled=true;b.textContent="Saving…";
 try{await window.coursePost({op:"week",id:f.dataset.week,...Object.fromEntries(new FormData(f))});delete f.dataset.changed;b.textContent="Saved";setTimeout(()=>{if(!f.dataset.changed)b.hidden=true;b.textContent="Save";},1500);}
 catch(err){b.textContent="Save";tell(err.message,true);out.scrollIntoView({block:"nearest"});}
 b.disabled=false;
});
area.addEventListener("click",ev=>{
 const a=ev.target.closest("[data-ask]");if(a&&!working){ask(a.dataset.ask);return;}
 const o=ev.target.closest("[data-open]");if(o)edit(JSON.parse(o.closest("[data-item]").dataset.item));
});
window.addEventListener("beforeunload",ev=>{if(edited())ev.preventDefault();});

function edit(t){
 const d=el("dialog","","cp-dialog"),head=el("header"),body=el("div","","cp-fields"),note=el("p"),foot=el("footer");note.setAttribute("role","status");
 d.dataset.outsideClose="off";d.setAttribute("aria-label",t.title);
 const x=btn("×",()=>leave());x.setAttribute("aria-label","Close");head.append(el("strong",t.title),x);
 const field=(label,node)=>{const l=el("label",label);l.append(node);return l;};
 const pickOne=(options,value,empty)=>{const s=el("select");if(empty)s.append(new Option(empty,""));for(const [v,l] of options)s.append(new Option(l,v));s.value=String(value||"");return s;};
 if(t.media==="photo"){const i=el("img","","mp-shot");i.src="/admin/course?photo="+t.id;i.alt=t.title;body.append(i);}
 else if(!["uploading","failed"].includes(t.state)){const b=btn("",null,"mp-shot");b.dataset.play=t.id;b.setAttribute("aria-label","Play "+t.title);b.append(el("span","","mp-play"));body.append(b);seen.observe(b);}
 const ready=!["uploading","transcribing","failed"].includes(t.state);
 if(t.problem)body.append(el("p",t.problem));
 if(!ready&&!t.problem)body.append(el("p","This video is still being prepared. Its details show up here in a minute or two."));
 if(t.reason)body.append(el("p",(t.unsure?"Claude’s best guess: ":"Why it’s here: ")+t.reason,"cb-meta"));
 let dirty=false;
 if(ready){
  const title=el("input"),description=el("textarea");title.value=t.title;title.maxLength=200;description.value=t.description;description.rows=5;description.maxLength=2000;
  const role=pickOne(Object.entries(C.roles),t.role),program=pickOne(Object.entries(C.programs).map(([k,p])=>[k,p.label]),t.program_id,"Choose a program");
  const week=pickOne(Array.from({length:12},(_,i)=>[String(i+1),"Week "+(i+1)]),t.week_number,"Choose a week"),method=el("select");
  // A week belongs to one sub-pillar, so only its methods can be chosen.
  const methods=keep=>{const p=Object.values(C.pillars).find(p=>p.weeks.includes(Number(week.value)));method.replaceChildren(new Option(p?"Choose a method":"Choose a week first",""),...(p?p.subs:[]).map(s=>new Option(human(s),s)));method.value=p?.subs.includes(keep)?keep:"";};
  methods(t.sub_pillar);week.addEventListener("change",()=>methods(method.value));
  body.append(field("Title",title),field("Description",description),field("Type",role),field("Program",program),field("Week",week),field("Method",method));
  body.addEventListener("input",()=>{dirty=true;});body.addEventListener("change",()=>{dirty=true;});
  const save=btn(t.unsure||t.state!=="placed"?"Looks right":"Save",async()=>{
   save.disabled=true;note.textContent="";
   try{await window.coursePost({op:"item",id:t.id,title:title.value,description:description.value,role:role.value,program_id:program.value,week_number:week.value,sub_pillar:method.value});dirty=false;leave();}
   catch(err){note.textContent=err.message;save.disabled=false;}
  },"cb-primary");foot.append(save);
 }
 foot.prepend(btn("Remove",async()=>{if(!confirm("Remove “"+t.title+"” from the course?"))return;try{await window.coursePost({op:"remove",id:t.id});dirty=false;leave();}catch(err){note.textContent=err.message;}},"cp-small"));
 const leave=()=>{if(dirty&&!confirm("Close without saving?"))return;d.close();d.remove();refresh();};
 d.addEventListener("cancel",ev=>{ev.preventDefault();leave();});
 d.append(head,body,note,foot);root.append(d);d.showModal();
}
})();
`;
