import {socialDrawerCss,socialDrawerScript} from "./social-lead-drawer.mjs";
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

export function kanbanCard({key,name,detail="",content="",selectable=false}){
 const id="card-"+encodeURIComponent(String(key));
 // Text inside a button or a draggable card can't be selected, so content cards
 // keep their title outside the button and move by a separate handle.
 const heading=selectable?'<h3 class="kanban-card-heading"><span class="kanban-grip" data-drag-grip draggable="true" title="Drag to move" aria-hidden="true">⠿</span><span class="kanban-card-title">'+esc(name)+'</span><button type="button" class="kanban-card-toggle kanban-card-open" data-kanban-toggle aria-haspopup="dialog" aria-label="Open '+esc(name)+'" data-card-key="'+esc(id)+'"><span class="kanban-chevron" aria-hidden="true">›</span></button></h3>':
 '<h3 class="kanban-card-heading"><button type="button" class="kanban-card-toggle" data-kanban-toggle aria-haspopup="dialog" data-card-key="'+esc(id)+'"><span>'+esc(name)+'</span><span class="kanban-chevron" aria-hidden="true">›</span></button><span class="kanban-phone-slot" data-kanban-phone-slot></span></h3>';
 return heading+
 (detail?'<p class="pipe-detail">'+esc(detail)+'</p>':"")+
 '<div class="kanban-action-slot" data-kanban-actions></div><template data-kanban-content>'+content+'</template>';
}

export const kanbanInlineStyles=`
${socialDrawerCss}
.pipe-board .pipe-card[data-kanban-inline]{cursor:pointer}
.pipe-board .pipe-card[data-kanban-inline]:has([aria-current=true]){border-color:#946d50}
.pipe-card .kanban-card-toggle{display:flex;align-items:flex-start;justify-content:space-between;gap:.6rem;width:100%;min-height:38px;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-weight:700;text-align:left;cursor:pointer}
.kanban-card-toggle:focus-visible{outline:2px solid #946d50;outline-offset:2px}
.kanban-chevron{color:#765137;flex:none}
.kanban-card-toggle[aria-expanded=true] .kanban-chevron{transform:rotate(180deg)}
.kanban-inline[hidden]{display:none!important}
.kanban-inline{margin:.7rem 0 0;padding-top:.7rem;border-top:1px solid #ded5c9}
.kanban-inline details{margin:.55rem 0}
.kanban-inline summary{cursor:pointer;font-size:.85rem;color:#654530;font-weight:650}
.kanban-inline .pipe-move{padding:.55rem 0 .15rem}
.kanban-action-slot .kanban-primary,.kanban-lead-details .kanban-primary{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;min-height:44px;margin:0 0 .55rem;background:#292723;color:#fffdf8;border:1px solid #292723;border-radius:9px;text-decoration:none;padding:.45rem .55rem;font:inherit;font-weight:700;text-align:center;cursor:pointer}
.kanban-inline .kanban-quiet{display:inline-flex;align-items:center;min-height:32px;margin:0 .55rem .15rem 0;padding:0;color:#654530;text-decoration:underline;text-underline-offset:3px;font:inherit;font-size:.82rem;background:none;border:0;cursor:pointer}
.kanban-action-slot .kanban-primary{margin:.45rem 0 0}
.pipe-card .kanban-card-heading{display:flex;align-items:flex-start;gap:4px}
.kanban-card-heading .kanban-card-toggle{flex:1;min-width:0;width:auto}
.kanban-card-title{flex:1;min-width:0;font-weight:700;cursor:text}
.pipe-card .kanban-card-heading .kanban-card-open{flex:none;width:32px;justify-content:center;align-items:flex-start}
.kanban-grip{flex:none;width:22px;min-height:26px;color:#8a7763;cursor:grab;user-select:none;-webkit-user-select:none}
.kanban-grip:active{cursor:grabbing}
.pipe-card button{user-select:none;-webkit-user-select:none}
.kanban-source-video{height:min(58vh,560px);aspect-ratio:9/16;max-width:100%;margin:.4rem auto .7rem;border-radius:10px;overflow:hidden;background:#292723}
.kanban-source-video iframe{width:100%;height:100%;border:0;display:block}
.kanban-drawer-layout .comment-pair:has(>.kanban-copy-text){padding:.7rem .9rem .8rem;margin:.6rem 0}.kanban-drawer-layout .comment-pair:has(>.kanban-copy-text) h3{margin:0}
.kanban-lead-details section.kanban-original{padding:.8rem 1rem 1rem;margin:.6rem 0 1rem;border:1px solid #ded5c9;border-radius:12px}
.kanban-source-link{overflow-wrap:anywhere;font-size:.88rem}
.kanban-copy-text{white-space:pre-wrap;overflow-wrap:anywhere;margin:.3rem 0 .5rem;line-height:1.5;user-select:text;-webkit-user-select:text}
.rec-original label{display:block;margin:.55rem 0}.rec-original textarea{display:block;width:100%;box-sizing:border-box;font:inherit}
.kanban-phone-slot:empty{display:none}
.kanban-phone-slot{flex:none}
.kanban-phone-slot .kanban-phone{display:flex;align-items:center;justify-content:center;width:30px;height:34px;border-radius:6px;background:transparent;color:#158046;text-decoration:none;line-height:1}
.kanban-phone-slot .kanban-phone:hover{background:#e3f0e7;color:#126735}.kanban-phone-slot .kanban-phone:focus-visible{outline:2px solid #168044;outline-offset:1px}
.kanban-phone svg{width:18px;height:18px;fill:currentColor;pointer-events:none}
@media(pointer:coarse){.kanban-phone-slot .kanban-phone{width:36px;height:38px}}

.lead-drawer.kanban-details-dialog{width:min(34rem,100vw);padding:0;box-sizing:border-box}

.kanban-drawer-layout{height:100%}
.kanban-lead-details{min-width:0;height:100%;overflow:auto;padding:0 1.25rem 1.25rem;box-sizing:border-box}
@media(prefers-reduced-motion:no-preference){
 .kanban-details-dialog[open]{animation:kanban-lead-enter .17s ease-out}
}
@keyframes kanban-lead-enter{from{transform:translateX(1rem);opacity:.65}to{transform:none;opacity:1}}
.kanban-lead-details .task-bar{position:sticky;top:0;z-index:1;background:#fffdf8;min-height:3.6rem}
.kanban-lead-details section{border-bottom:1px solid #ded5c9;padding:.6rem 0 .85rem}
.kanban-lead-details section h2{margin:.4rem 0;font-size:1.05rem}
.kanban-lead-details .task-links{margin:.5rem 0}
.lead-drawer.kanban-details-dialog:has(.lead-conversation-first){overflow:hidden}
.lead-conversation-first>.lead-contact-pane iframe{display:block;height:calc(100dvh - 9.5rem);min-height:18rem;border:0;border-radius:0;scroll-margin-top:7rem}
.lead-drawer-chrome{position:sticky;top:0;z-index:3;background:#fffdf8;padding-bottom:.5rem}
.kanban-lead-details .lead-drawer-chrome .task-bar{position:static;min-height:3.6rem}
.lead-channel-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;border:1px solid #e1d7ca;border-radius:12px;background:#eee9e0}
.lead-channel-tabs button{min-width:0;min-height:44px;border:1px solid transparent;border-radius:8px;background:transparent;color:#574d43;font:inherit;cursor:pointer}
.lead-channel-tabs button[aria-pressed=true]{background:#fffdf8;color:#292723;border-color:#e0d8cc;font-weight:700}
.lead-channel-tabs button:disabled{opacity:.4;cursor:not-allowed}
.lead-conversation-first>.lead-contact-pane iframe[hidden]{display:none}
.kanban-lead-details details.kanban-booking summary,.lead-drawer-secondary>summary{cursor:pointer;font-weight:650;min-height:34px}
.lead-drawer-secondary>summary{padding:.6rem 0;margin-top:.45rem;color:#625951}


.lead-drawer.action-only{width:min(29rem,100vw);box-sizing:border-box}
.lead-drawer.action-only::backdrop{background:#2f261d25}
.lead-drawer.action-email{width:min(40rem,100vw)}
.action-only .task-bar{min-height:48px}
.action-only .task-bar strong{font-size:1.25rem;line-height:1.25}
.action-only .task-bar button{margin:0}
.action-only .action-tabs{display:flex;gap:.45rem;margin:1rem 0;flex-wrap:wrap}
.action-only .action-tabs button{font:inherit;font-size:.85rem;border-color:#ded5c9;border-radius:999px;margin:0}
.action-only .action-tabs [aria-pressed=true]{background:#eae0d2;color:#503827}
.action-only .comment-pair{margin:.6rem 0 1rem;padding:.8rem;border:1px solid #ded5c9;border-radius:12px;background:#f8f5ee}
.action-only .comment-pair textarea{background:#fffdf8;line-height:1.45}
.action-only .comment-pair .task-links{align-items:center}
.action-only .comment-pair button,.action-only .panel-primary{min-height:44px;font:inherit;font-size:.9rem;font-weight:700;border-radius:9px}
.action-only .panel-primary{width:100%;margin:.4rem 0}
`;

export function approvedProfile(value,network){
 try{
  const u=new URL(value);
  const instagram=network==="Instagram";
  const host=u.hostname.toLowerCase();
  if(!["https:","http:"].includes(u.protocol)||u.username||u.password||u.port)return null;
  if(instagram){
   if(!["www.instagram.com","instagram.com"].includes(host))return null;
   const h=u.pathname.match(/^\/([a-zA-Z0-9._]{1,30})\/?$/)?.[1];
   return h&&!/^(accounts|direct|explore|reels?|p|tv|stories|about|developer|privacy|legal|web|oauth)$/i.test(h)
    ?{id:"@"+h,url:"https://www.instagram.com/"+h+"/"}:null;
  }
  if(!["www.facebook.com","facebook.com","m.facebook.com"].includes(host))return null;
  if(u.pathname==="/profile.php"&&/^\d+$/.test(u.searchParams.get("id")||"")){
   const id=u.searchParams.get("id");
   return {id:"Profile "+id,url:"https://www.facebook.com/profile.php?id="+id};
  }
  const person=u.pathname.match(/^\/people\/([a-z0-9.-]+)\/(\d+)\/?$/i);
  if(person)return {id:person[1],url:"https://www.facebook.com/people/"+person[1]+"/"+person[2]+"/"};
  const alias=u.pathname.match(/^\/([\w.]+)\/?$/)?.[1];
  return alias&&!/^(search|login|groups|pages|watch|reels|marketplace|people|help|events|share|plugins|messages|settings|home.php|l.php|dialog|privacy|business|policies|friends|photos|videos|groups.php|me)$/i.test(alias)
   ?{id:alias,url:"https://www.facebook.com/"+alias}:null;
 }catch{return null;}
}
export function approvedPost(value){
 try{
  const u=new URL(value);
  const m=u.pathname.match(/^\/(?:(?:[a-zA-Z0-9._]{1,30})\/)?(p|reel|tv)\/([a-zA-Z0-9_-]+)\/?$/);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["www.instagram.com","instagram.com"].includes(u.hostname)&&m
    ?{id:m[2],url:"https://www.instagram.com"+u.pathname.replace(/\/$/,"")+"/"}:null;
 }catch{return null;}
}
export const kanbanPanelScript="const approvedProfile="+approvedProfile.toString()+";const approvedPost="+approvedPost.toString()+";"+socialDrawerScript+String.raw`
const makeButton=(label,run,cls="")=>{const b=el("button",label,cls);b.type="button";b.onclick=run;return b;};
const getCardTask=card=>{try{return JSON.parse(card.dataset.task);}catch{return null;}};
const kanbanSocial=t=>t.kind==="instagram"||t.type==="Facebook";
const opensConversation=t=>Boolean(t.tools&&["b2b","b2c"].includes(t.kind)&&!kanbanSocial(t));
const mainAction=t=>t.kind==="record"?t.next||"View details":kanbanSocial(t)
 ? t.kind==="instagram"&&t.comments?.length&&["new","liked"].includes(t.stage)?"Review comments":t.draft||t.dmDraft?"Review DM":"View profile"
 : ["paid","won","client","booked"].includes(t.stage)?"Review booking":
 t.links?.some(l=>l.label==="Review coffee invite")?"Review coffee invite":t.title==="No task"?"View details":t.title||"View details";
for(const card of document.querySelectorAll?.("[data-kanban-inline]")||[]){
 const t=getCardTask(card),slot=card.querySelector("[data-kanban-actions]");
 if(t&&slot){
  const action=makeButton(mainAction(t),null,"kanban-primary");action.dataset.kanbanNext="";slot.append(action);
  const phoneSlot=card.querySelector("[data-kanban-phone-slot]");
  if(phoneSlot&&/^\+1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(t.phoneDial||"")){
   const call=el("a","","kanban-phone"),internal=Boolean(t.tools&&["b2b","b2c"].includes(t.kind));
   call.href=internal?"/admin/contact?kind="+encodeURIComponent(t.kind)+"&id="+encodeURIComponent(t.id)+"&tab=call":"tel:"+t.phoneDial;
   call.setAttribute("aria-label",(internal?"Open CRM dialer for ":"Open phone app for ")+(t.name||"lead")+" ("+t.phoneDial+")");
   call.title=(internal?"Call ":"Open phone app: ")+(t.phone||t.phoneDial);
   call.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.6 2h3.1l1.1 5.5-2.2 2.1a16 16 0 0 0 5.8 5.8l2.1-2.2 5.5 1.1v3.1c0 2-1.1 3.6-3.4 3.6C9.7 20.8 3.2 14.3 3 5.4 3 3.1 4.6 2 6.6 2z"/></svg>';
   phoneSlot.append(call);
  }
 }
}
// Plain text and CSV versions of saved content, including the clip it came from.
const recordFields=t=>[["Title",t.name],["Status",t.stage],["Original clip URL",t.source?.url||""],["Original clip",t.source?.facts||""],...(t.sections||[])];
const recordText=t=>recordFields(t).filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n\n");
function recordsCsv(list){
 const rows=list.map(recordFields),cols=[...new Set(rows.flatMap(r=>r.map(([k])=>k)))];
 // Scraped text that starts like a formula must stay text in a spreadsheet.
 const cell=v=>'"'+String(v??"").replace(/^[=+@\t\r-]/,"'$&").replace(/"/g,'""')+'"';
 return [cols,...rows.map(r=>{const m=new Map(r);return cols.map(c=>m.get(c));})].map(r=>r.map(cell).join(",")).join("\r\n");
}
function copyRecordText(value,button,node){
 const label=button.dataset.label||(button.dataset.label=button.textContent);
 const done=ok=>{button.textContent=ok?"Copied":"Copy failed";setTimeout(()=>{button.textContent=label;},1500);};
 const fallback=()=>{if(!node)return false;try{const s=getSelection();s.removeAllRanges();s.selectAllChildren(node);return document.execCommand("copy");}catch{return false;}};
 let r;try{r=navigator.clipboard?.writeText(value);}catch{}
 if(r)r.then(()=>done(true),()=>done(fallback()));else done(fallback());
}
for(const button of document.querySelectorAll?.("[data-records-export]")||[])button.onclick=()=>{
 const list=[...document.querySelectorAll(".rec-board [data-task]")].map(getCardTask).filter(Boolean);
 if(button.dataset.recordsExport==="copy"){copyRecordText(list.map(recordText).join("\n\n----------\n\n"),button);return;}
 const a=el("a"),url=URL.createObjectURL(new Blob(["\ufeff"+recordsCsv(list)],{type:"text/csv"}));
 a.href=url;a.download="content-"+button.dataset.file+".csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function presentLeadDrawer(t,card,opener,{d,x,bar,openContact,channelUrl,closeFrame,pane,frame,note,action,contactLink,queueMode,fromList}){
 d.className="task-dialog lead-drawer kanban-details-dialog";
 d.setAttribute("aria-label",t.name||"Lead details");
 x.setAttribute("aria-label","Close lead drawer");
 const quickCall=Boolean((contactLink?.classList?.contains("kanban-phone")||contactLink?.classList?.contains("kanban-priority-contact"))&&t.tools);
 if(kanbanSocial(t)&&!quickCall){presentSocialDrawer(t,card,opener,{d,x,bar,fromList});return;}

 // The filtered content board supplies its own drawer. Older boards never set t.board.
 if(t.kind==="record"&&t.board&&typeof window!=="undefined"&&window.contentDrawer){
  window.contentDrawer(t,card,opener,d,run=>{exitDrawer=run;});return;
 }
 if(t.kind==="record"){
  const layout=el("div","","kanban-drawer-layout"),right=el("div","","kanban-lead-details");
  right.append(bar);if(t.detail)right.append(el("p",t.detail,"task-why"));
  const all=makeButton("Copy everything",()=>copyRecordText(recordText(t),all),"kanban-quiet");right.append(all);
  const copyBox=(title,value,into)=>{
   const part=el("section","","comment-pair"),text=el("div",value,"kanban-copy-text"),row=el("div","","task-links");
   const copy=makeButton("Copy",()=>copyRecordText(value,copy,text),"primary");copy.setAttribute("aria-label","Copy "+title.toLowerCase());
   row.append(copy);part.append(el("h3",title),text,row);into.append(part);
  };
  const forms=card.querySelector("[data-kanban-content]")?.content.cloneNode(true),originalForm=forms?.querySelector("[data-original-form]");
  const sections=t.sections||[],isOriginal=([title])=>title.startsWith("Original ");
  const originals=sections.filter(isOriginal);
  if(t.source||originals.length||originalForm){
   const clip=el("section","","kanban-original");clip.append(el("h2","Original clip"));
   if(t.source?.embed?.startsWith("https://www.youtube-nocookie.com/embed/")){
    const wrap=el("div","","kanban-source-video"),video=el("iframe");
    // YouTube refuses to play embeds that hide which site they are on.
    video.referrerPolicy="strict-origin-when-cross-origin";video.title="Original video";video.allowFullscreen=true;
    video.setAttribute("allow","encrypted-media; picture-in-picture; fullscreen");video.src=t.source.embed;
    wrap.append(video);clip.append(wrap);d.addEventListener("close",()=>wrap.remove(),{once:true});
   }
   if(t.source){
    if(t.source.facts)clip.append(el("p",t.source.facts,"task-why"));
    const a=el("a",t.source.url,"kanban-source-link");a.href=t.source.url;a.target="_blank";a.rel="noopener noreferrer";clip.append(a);
   }else clip.append(el("p","No source video saved.","task-why"));
   for(const [title,value] of originals)copyBox(title,value,clip);
   if(originalForm){
    const missing=["Original spoken hook","Original script"].filter(title=>!originals.some(([k])=>k===title));
    const edit=el("details");edit.append(el("summary",missing.length?"Add "+missing.join(" and ").toLowerCase():"Edit original text"));
    if(t.source)edit.append(el("p","On YouTube, open the description and choose Show transcript, then paste it here.","task-why"));
    edit.append(originalForm);clip.append(edit);
   }
   right.append(clip);
  }
  if(t.url&&t.url!==t.source?.url){const a=el("a",t.urlLabel||(t.record==="script"?"Open posted video":"Open"),"kanban-primary");a.href=t.url;a.target="_blank";a.rel="noopener noreferrer";right.append(a);}
  const mine=sections.filter(x=>!isOriginal(x));
  if(mine.length&&t.record==="script")right.append(el("h2","Your version"));
  for(const [title,value] of mine)copyBox(title,value,right);
  if(!sections.length&&!t.source)right.append(el("p","Nothing else saved.","task-why"));
  if(forms){const more=el("section");more.append(el("h2","Move or update"),forms);right.append(more);}
  layout.append(right);d.append(layout);
  const toggle=card.querySelector("[data-kanban-toggle]");
  toggle?.setAttribute("aria-current","true");
  exitDrawer=()=>{d.close();toggle?.removeAttribute("aria-current");opener?.focus({preventScroll:true});};
  d.showModal();x.focus();return;
 }

 const layout=el("div","","kanban-drawer-layout"),right=el("div","","kanban-lead-details");
 const secondary=fromList?el("details","","lead-drawer-secondary"):null;
 const section=(title,cls="")=>{const s=el("section","",cls);s.append(el("h2",title));(secondary||right).append(s);return s;};
 const network=t.kind==="instagram"||t.type==="Instagram"?"Instagram":"Facebook";
 const profileFor=site=>approvedProfile(t.profiles?.[site.toLowerCase()],site);
 const openSocialLink=(url,label)=>{const a=el("a",label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;};
 const openSocial=url=>{if(url)window.open(url,"_blank","noopener,noreferrer");};
 function copyText(value,button,textarea){
  const label=button.textContent;
  const result=ok=>{button.textContent=ok?"Copied":"Copy manually";clearTimeout(button.copyTimer);button.copyTimer=setTimeout(()=>button.textContent=label,1500);};
  const fallback=()=>{if(textarea){textarea.focus();textarea.select();try{return document.execCommand("copy");}catch{}}return false;};
  try{const p=navigator.clipboard?.writeText(value);if(p){p.then(()=>result(true),()=>result(fallback()));return;}}catch{}
  result(fallback());
 }
 const conversationFirst=opensConversation(t)||quickCall;
 const details=card.querySelector("[data-kanban-content]")?.content.cloneNode(true);
 const slotDraft=typeof window!=="undefined"?window.crmSlotOutreach?.draft(t):"";
 if(conversationFirst){right.classList.add("lead-conversation-first");pane.append(note,frame);
  // The lead drawer owns its channel navigation. Do not place interactive tabs
  // inside a tall auto-fit iframe that can scroll behind the sticky header.
  const chrome=el("div","","lead-drawer-chrome"),tabs=el("nav","","lead-channel-tabs");
  tabs.setAttribute("aria-label","Contact methods");
  for(const [mode,label,valid] of [["call","Call",t.phone],["text","Text",t.phone],["email","Email",t.email]]){
   const b=el("button",label);b.type="button";b.dataset.leadChannel=mode;b.setAttribute("aria-pressed","false");b.disabled=!valid;
   b.onclick=()=>openContact(channelUrl(mode),"",false,true);tabs.append(b);
  }
  chrome.append(bar,tabs);right.append(chrome);window.crmSlotOutreach?.selected(t,right);right.append(pane);
 }
 right.append(...(conversationFirst?[]:[bar]),el("p",[t.type,t.detail].filter(Boolean).join(" · "),"task-why"));
 if(secondary){secondary.append(el("summary","Contact and stage"));right.append(secondary);}
 const next=conversationFirst?null:section("Next action");
 const contact=section("Contact details");
 if(t.phone)contact.append(el("p",t.phone));if(t.email)contact.append(el("p",t.email));
 if(!t.phone&&!t.email)contact.append(el("p","No phone or email saved.","task-why"));
 if(fromList)contact.append(contactEditForm(t));
 const methods=el("div","","task-links"), launchers=el("div","","task-links contact-launchers");contact.append(launchers,methods);
 let contactOpen=(mode,href="",body="",focus=false)=>{if(t.tools){const back=pane.querySelector(".kanban-hide-contact");if(back)back.hidden=false; openContact(href||channelUrl(mode),body,focus);}};
 for(const [mode,label,valid] of [["call","Call",t.phone],["text","Text",t.phone],["email","Email",t.email]]){
  if(conversationFirst)continue;
  if(t.tools&&valid)launchers.append(makeButton(label,()=>contactOpen(mode)));
  else if(mode==="email"&&valid){const a=el("a","Email");a.href="mailto:"+encodeURIComponent(valid);methods.append(a);}
  else if(mode==="call"&&valid){const a=el("a","Call");a.href="tel:"+valid.replace(/[^+0-9]/g,"");methods.append(a);}
 }
 for(const site of ["Facebook","Instagram"]){
  const profile=profileFor(site);
  if(profile)methods.append(openSocialLink(profile.url,site+" ↗"));
  else if(t.profiles?.[site.toLowerCase()]||kanbanSocial(t)&&network===site)
   contact.append(el("p","No exact "+site+" profile saved.","task-why"));
 }
 if(t.tools&&!conversationFirst){
  const back=makeButton("Hide contact tools",()=>{if(closeFrame()){back.hidden=true;launchers.querySelector("button")?.focus();}},"kanban-hide-contact");back.hidden=true;
  pane.append(note,frame,back);contact.append(pane);
 }
 const outreach=!conversationFirst&&(t.draft||t.dmDraft||t.comments?.length)?section("Drafts"):null;
 function addDraft(title,value,site,post,readOnly){
  const wrap=el("div","","comment-pair");wrap.append(el("h3",title));
  const ta=el("textarea");ta.value=value;ta.rows=3;ta.setAttribute("aria-label",title);ta.readOnly=readOnly;
  const target=post||(site&&title==="DM draft"?profileFor(site):null);
  const b=makeButton(target?(post?"Copy & open post":"Copy & open "+site):title==="DM draft"?"Copy DM":title==="Message draft"?"Copy draft":"Copy comment",()=>{
   copyText(ta.value,b,ta);openSocial(target?.url);
  },"primary");
  wrap.append(ta,b);outreach.append(wrap);
  return b;
 }
 let dmButton=null,commentButton=null;
 if(outreach){
  const dm=["replied","dmed","contacted","followed_up"].includes(t.stage)?t.draft||t.dmDraft:t.dmDraft||t.draft;
  if(dm)dmButton=addDraft(kanbanSocial(t)?"DM draft":"Message draft",dm,kanbanSocial(t)?network:"",null,false);
  for(const [i,c] of (t.comments||[]).entries())if(c.comment){
   const b=addDraft("Comment "+(i+1),c.comment,"Instagram",approvedPost(c.post),true);commentButton??=b;
  }
 }
 const leadHistory=details?.querySelector(".pipe-card-history,[data-kanban-booking]");
 const booking=section(t.kind==="b2c"&&t.type==="B2C"?"Booking":"Lead history");
 if(leadHistory){
  leadHistory.open=!conversationFirst;const summary=leadHistory.querySelector("summary");
  if(!conversationFirst)summary?.remove();else leadHistory.classList.add("kanban-booking");
  leadHistory.querySelector('a[href^="/admin/contact?"]')?.remove();booking.append(leadHistory);
 }
 else if(fromList&&t.history?.length){
  const list=el("ul","","kanban-timeline");for(const item of t.history)list.append(el("li",item));booking.append(list);
 }else booking.append(el("p",t.kind==="b2c"&&t.type==="B2C"?"No booking details saved.":"No booking linked to this lead.","task-why"));
 const activity=section("Activity"), activityFeed=el("div","Loading…","kanban-timeline");activity.append(activityFeed);
 const showActivity=data=>{
   activityFeed.replaceChildren();if(!data){activityFeed.textContent="Activity unavailable";return;}
   if(!data.log?.length){activityFeed.textContent="No outreach logged";return;}
   const list=el("ol");
   for(const row of data.log.slice(0,15)){const date=new Date(row.at);list.append(el("li",row.channel+" · "+(isNaN(date)?row.at:date.toLocaleDateString())+(row.note?" · "+row.note:"")));}
   activityFeed.append(list);
  };
 const logUrl="/admin/api/lead-log";
 fetch(logUrl+"?kind="+encodeURIComponent(t.kind)+"&id="+encodeURIComponent(t.id))
  .then(r=>r.ok?r.json():null).then(showActivity,()=>showActivity(null));
 const logs=el("details");logs.append(el("summary","Log activity"));
 const logNote=el("p");logNote.setAttribute("role","status");
 for(const [channel,label] of [["dm","Log DM"],["call","Log call"],["text","Log text"],["email","Log email"]]){
  logs.append(makeButton(label,async function(){
   this.disabled=true;
   try{
    const r=await fetch(logUrl,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({kind:t.kind,id:t.id,channel,note:"Logged by hand"})});
    logNote.textContent=r.ok?"Logged":"Not logged";if(r.ok)showActivity(await r.json());
   }catch{logNote.textContent="Not logged";}finally{this.disabled=false;}
  }));
 }
 logs.append(logNote);activity.append(logs);
 const stageSelector=".pipe-move:not([data-lead-archive-form])",archiveSelector="[data-lead-archive-form]";
 const stage=fromList?card.querySelector(stageSelector)?.cloneNode(true):details?.querySelector(stageSelector);
 const archive=fromList?card.querySelector(archiveSelector)?.cloneNode(true):details?.querySelector(archiveSelector);
 if(stage||archive){const controls=section("Stage");if(stage)controls.append(stage);if(archive)controls.append(archive);}
 const runNext=()=>{
  if(kanbanSocial(t)){
   if(mainAction(t)==="Review comments"&&commentButton)commentButton.focus();
   else if(dmButton)dmButton.focus();else if(profileFor(network))openSocial(profileFor(network).url);else{contact.tabIndex=-1;contact.focus();}
  }else if(mainAction(t)==="Review booking"){booking.tabIndex=-1;booking.focus();}
  else if(t.tools){
   const coffee=t.links?.find(l=>l.label==="Review coffee invite");
   if(coffee)contactOpen("email",coffee.href,"",true);else if(/call/i.test(t.title)&&!/^Text/.test(t.title)&&t.phone)contactOpen("call");
   else if(/text/i.test(t.title)&&t.phone)contactOpen("text","",t.draft,true);
   else if(t.email)contactOpen("email","",t.draft,true);else if(t.phone)contactOpen("call");
  }
 };
 next?.append(makeButton(mainAction(t),runNext,"kanban-primary"));
 layout.append(right);d.append(layout);
 const toggle=card.querySelector(fromList?"[data-task-open]":"[data-kanban-toggle]");
 const listScroller=fromList&&card.closest?.(".lead-table-wrap");
 const savedTableScroll=listScroller?[listScroller.scrollLeft,listScroller.scrollTop]:null;
 const savedPageScroll=fromList?[window.scrollX,window.scrollY]:null;
 toggle?.setAttribute("aria-current","true");
 exitDrawer=()=>{
  if(!closeFrame())return;
  d.close();toggle?.removeAttribute("aria-current");opener?.focus({preventScroll:true});
  if(savedTableScroll){[listScroller.scrollLeft,listScroller.scrollTop]=savedTableScroll;}
  if(savedPageScroll&&Number.isFinite(savedPageScroll[0])&&Number.isFinite(savedPageScroll[1])
   &&(savedPageScroll[0]!==window.scrollX||savedPageScroll[1]!==window.scrollY))window.scrollTo(savedPageScroll[0],savedPageScroll[1]);
 };
 d.showModal();
 if(conversationFirst){
  const coffee=!slotDraft&&t.links?.find(l=>l.label==="Review coffee invite");
  const leadAction=String(t.title||"");
  const defaultMode=slotDraft?(t.email?"email":"text"):coffee?"email":/^Text\b/i.test(leadAction)&&t.phone?"text":/^Call\b/i.test(leadAction)&&t.phone?"call":t.email?"email":t.phone?"text":"call";
  const mode=queueMode||(contactLink?(new URL(contactLink.href,location.origin).searchParams.get("tab")||"call"):defaultMode);
  const channelCoffee=mode==="email"?coffee:null;
  const draft=contactLink?.dataset.kanbanDraft||(!channelCoffee&&mode===defaultMode&&mode!=="call"?slotDraft||t.draft:"");
  openContact(contactLink?.href||channelCoffee?.href||channelUrl(mode),draft,Boolean(action&&!queueMode&&mode!=="call"),true);
  x.focus({preventScroll:true});return;
 }
 if(contactLink){
  const mode=new URL(contactLink.href,location.origin).searchParams.get("tab");
  contactOpen(mode,contactLink.href,contactLink.dataset.kanbanDraft);
 }else if(action)runNext();else x.focus();
}
`;
