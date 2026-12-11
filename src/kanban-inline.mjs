const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

export function kanbanCard({key,name,detail="",content=""}){
 const id="card-"+encodeURIComponent(String(key));
 return '<h3><button type="button" class="kanban-card-toggle" data-kanban-toggle aria-haspopup="dialog" data-card-key="'+esc(id)+'"><span>'+esc(name)+'</span><span class="kanban-chevron" aria-hidden="true">›</span></button></h3>'+
 (detail?'<p class="pipe-detail">'+esc(detail)+'</p>':"")+
 '<div class="kanban-action-slot" data-kanban-actions></div><template data-kanban-content>'+content+'</template>';
}

export const kanbanInlineStyles=`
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
.lead-drawer.kanban-details-dialog{width:min(34rem,100vw);padding:0;box-sizing:border-box}
.lead-drawer.kanban-details-dialog.with-social{width:min(72rem,100vw);overflow:hidden}
.kanban-drawer-layout{display:grid;height:100%;grid-template-columns:minmax(0,1fr)}
.kanban-drawer-layout.with-social{grid-template-columns:minmax(0,1fr) min(34rem,50vw)}
.kanban-lead-details,.kanban-social-pane{min-width:0;min-height:0;overflow:auto;padding:0 1.25rem 1.25rem;box-sizing:border-box}
.kanban-lead-details{grid-column:1}
.kanban-drawer-layout.with-social .kanban-lead-details{grid-column:2;grid-row:1}
.kanban-social-pane{grid-column:1;grid-row:1;background:#f8f4ec;border-right:1px solid #ded5c9}
.kanban-social-pane[hidden]{display:none}
@media(prefers-reduced-motion:no-preference){
 .kanban-details-dialog[open]{animation:kanban-lead-enter .17s ease-out}
 .kanban-social-pane:not([hidden]){animation:kanban-social-enter .17s ease-out}
}
@keyframes kanban-lead-enter{from{transform:translateX(1rem);opacity:.65}to{transform:none;opacity:1}}
@keyframes kanban-social-enter{from{transform:translateX(1rem);opacity:0}to{transform:none;opacity:1}}
.kanban-lead-details .task-bar,.kanban-social-pane .task-bar{position:sticky;top:0;z-index:1;background:#fffdf8;min-height:3.6rem}
.kanban-social-pane .task-bar{background:#f8f4ec}
.kanban-lead-details section{border-bottom:1px solid #ded5c9;padding:.6rem 0 .85rem}
.kanban-lead-details section h2{margin:.4rem 0;font-size:1.05rem}
.kanban-lead-details .task-links{margin:.5rem 0}
.kanban-social-pane iframe{display:block;width:100%;min-height:28rem;border:1px solid #ded5c9;border-radius:10px;background:#fff;margin:.8rem 0}
.kanban-profile-id{overflow-wrap:anywhere}
@media(max-width:620px){
 .kanban-drawer-layout.with-social{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
 .kanban-drawer-layout.with-social .kanban-lead-details{grid-column:1;grid-row:2}
 .kanban-social-pane{border-right:0;border-bottom:1px solid #ded5c9}
}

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
    ?{id:"@"+h,url:"https://www.instagram.com/"+h+"/",embed:"https://www.instagram.com/"+h+"/embed/"}:null;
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
  const m=u.pathname.match(/^\/(p|reel|tv)\/([a-zA-Z0-9_-]+)\/?$/);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["www.instagram.com","instagram.com"].includes(u.hostname)&&m
    ?{id:m[2],url:"https://www.instagram.com/"+m[1]+"/"+m[2]+"/",embed:"https://www.instagram.com/"+m[1]+"/"+m[2]+"/embed/"}:null;
 }catch{return null;}
}
export const kanbanPanelScript="const approvedProfile="+approvedProfile.toString()+";const approvedPost="+approvedPost.toString()+";"+String.raw`
const makeButton=(label,run,cls="")=>{const b=el("button",label,cls);b.type="button";b.onclick=run;return b;};
const getCardTask=card=>{try{return JSON.parse(card.dataset.task);}catch{return null;}};
const kanbanSocial=t=>t.kind==="instagram"||t.type==="Facebook";
const mainAction=t=>kanbanSocial(t)
 ? t.kind==="instagram"&&t.comments?.length&&["new","liked"].includes(t.stage)?"Review comments":t.draft||t.dmDraft?"Review DM":"View profile"
 : ["paid","won","client","booked"].includes(t.stage)?"Review booking":
 t.links?.some(l=>l.label==="Review coffee invite")?"Review coffee invite":t.title==="No task"?"View details":t.title||"View details";
for(const card of document.querySelectorAll?.("[data-kanban-inline]")||[]){
 const t=getCardTask(card),slot=card.querySelector("[data-kanban-actions]");
 if(t&&slot){const action=makeButton(mainAction(t),null,"kanban-primary");action.dataset.kanbanNext="";slot.append(action);}
}
function presentKanban(t,card,opener,{d,x,bar,openContact,channelUrl,closeFrame,pane,frame,note,action,contactLink}){
 d.className="task-dialog lead-drawer kanban-details-dialog";
 d.setAttribute("aria-label",t.name||"Lead details");
 x.setAttribute("aria-label","Close lead drawer");
 const layout=el("div","","kanban-drawer-layout"), right=el("div","","kanban-lead-details"), left=el("section","","kanban-social-pane");
 left.hidden=true;left.setAttribute("aria-label","Social profile panel");
 const section=(title,cls="")=>{const s=el("section","",cls);s.append(el("h2",title));right.append(s);return s;};
 const profileFocus={opener:null};
 function closeSocial(restore=true){
  if(left.hidden)return false;
  left.replaceChildren();left.hidden=true;layout.classList.remove("with-social");d.classList.remove("with-social");
  if(restore)profileFocus.opener?.focus();return true;
 }
 const network=t.kind==="instagram"||t.type==="Instagram"?"Instagram":"Facebook";
 const showSocial=(site,trigger,post)=>{
  profileFocus.opener=trigger;left.replaceChildren();left.hidden=false;layout.classList.add("with-social");d.classList.add("with-social");
  const profile=post||approvedProfile(t.profiles?.[site.toLowerCase()],site);
  const head=el("div","","task-bar"),close=makeButton("×",()=>closeSocial());close.setAttribute("aria-label","Close social panel");
  head.append(el("strong",site+(post?" post":" profile")),close);left.append(head);
  if(!profile){left.append(el("p","No exact "+site+" profile saved.","task-why"));close.focus();return;}
  left.append(el("h3",profile.id,"kanban-profile-id"));
  if(profile.embed){
   const preview=el("iframe");preview.title=site+(post?" saved post preview":" saved profile preview");
   preview.setAttribute("sandbox","allow-scripts allow-same-origin");preview.referrerPolicy="no-referrer";preview.src=profile.embed;left.append(preview);
   left.append(el("p","Public preview only. "+site+" controls whether it can be shown here. DMs aren’t available in the preview.","task-why"));
  }else left.append(el("p","Facebook doesn’t allow this profile to be opened inside the CRM.","task-why"));
  left.append(makeButton("Copy "+(post?"post":"profile")+" link",function(){copyText(profile.url,this);}));
  close.focus();
 };
 function copyText(value,button,textarea){
  const label=button.textContent;
  const result=ok=>{button.textContent=ok?"Copied":"Copy manually";clearTimeout(button.copyTimer);button.copyTimer=setTimeout(()=>button.textContent=label,1500);};
  const fallback=()=>{if(textarea){textarea.focus();textarea.select();try{return document.execCommand("copy");}catch{}}return false;};
  try{const p=navigator.clipboard?.writeText(value);if(p){p.then(()=>result(true),()=>result(fallback()));return;}}catch{}
  result(fallback());
 }
 const details=card.querySelector("[data-kanban-content]")?.content.cloneNode(true);
 right.append(bar,el("p",[t.type,t.detail].filter(Boolean).join(" · "),"task-why"));
 const next=section("Next action");
 const contact=section("Contact details");
 if(t.phone)contact.append(el("p",t.phone));if(t.email)contact.append(el("p",t.email));
 if(!t.phone&&!t.email)contact.append(el("p","No phone or email saved.","task-why"));
 const methods=el("div","","task-links");contact.append(methods);
 let contactOpen=(mode,href="",body="")=>{if(t.tools){const back=pane.querySelector(".kanban-hide-contact");if(back)back.hidden=false; openContact(href||channelUrl(mode),body);}};
 for(const [mode,label,valid] of [["call","Call",t.phone],["text","Text",t.phone],["email","Email",t.email]]){
  if(t.tools&&valid)methods.append(makeButton(label,()=>contactOpen(mode)));
  else if(mode==="email"&&valid){const a=el("a","Email");a.href="mailto:"+encodeURIComponent(valid);methods.append(a);}
  else if(mode==="call"&&valid){const a=el("a","Call");a.href="tel:"+valid.replace(/[^+0-9]/g,"");methods.append(a);}
 }
 for(const site of ["Facebook","Instagram"])if(t.profiles?.[site.toLowerCase()]||kanbanSocial(t)&&network===site)
  methods.append(makeButton(site,function(){showSocial(site,this);}));
 if(t.tools){
  const back=makeButton("Hide contact tools",()=>{if(closeFrame())back.hidden=true;},"kanban-hide-contact");back.hidden=true;
  pane.append(note,frame,back);contact.append(pane);
 }
 const outreach=t.draft||t.dmDraft||t.comments?.length?section("Drafts"):null;
 function addDraft(title,value,site,post,readOnly){
  const wrap=el("div","","comment-pair");wrap.append(el("h3",title));
  const ta=el("textarea");ta.value=value;ta.rows=3;ta.setAttribute("aria-label",title);ta.readOnly=readOnly;
  const b=makeButton(post?"Copy & show post":site&&title==="DM draft"?"Copy & show profile":title==="DM draft"?"Copy DM":"Copy comment",()=>{
   copyText(ta.value,b,ta);if(site&&(post||title==="DM draft"))showSocial(site,b,post);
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
 if(leadHistory){leadHistory.open=true;const summary=leadHistory.querySelector("summary");summary?.remove();leadHistory.querySelector('a[href^="/admin/contact?"]')?.remove();booking.append(leadHistory);}
 else booking.append(el("p",t.kind==="b2c"&&t.type==="B2C"?"No booking details saved.":"No booking linked to this lead.","task-why"));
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
 for(const [channel,label] of [["dm","DM"],["call","Call"],["text","Text"],["email","Email"]]){
  logs.append(makeButton(label,async function(){
   this.disabled=true;
   try{
    const r=await fetch(logUrl,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({kind:t.kind,id:t.id,channel,note:"Logged by hand"})});
    logNote.textContent=r.ok?"Logged":"Not logged";if(r.ok)showActivity(await r.json());
   }catch{logNote.textContent="Not logged";}finally{this.disabled=false;}
  }));
 }
 logs.append(logNote);activity.append(logs);
 const stage=details?.querySelector(".pipe-move");if(stage)section("Stage").append(stage);
 const runNext=()=>{
  if(kanbanSocial(t)){
   if(mainAction(t)==="Review comments"&&commentButton)commentButton.focus();
   else if(dmButton)dmButton.focus();else showSocial(network,next.querySelector("button"));
  }else if(mainAction(t)==="Review booking"){booking.tabIndex=-1;booking.focus();}
  else if(t.tools){
   const coffee=t.links?.find(l=>l.label==="Review coffee invite");
   if(coffee)contactOpen("email",coffee.href);else if(/call/i.test(t.title)&&!/^Text/.test(t.title)&&t.phone)contactOpen("call");
   else if(/text/i.test(t.title)&&t.phone)contactOpen("text","",t.draft);
   else if(t.email)contactOpen("email","",t.draft);else if(t.phone)contactOpen("call");
  }
 };
 next.append(makeButton(mainAction(t),runNext,"kanban-primary"));
 layout.append(left,right);d.append(layout);
 const toggle=card.querySelector("[data-kanban-toggle]");
 toggle?.setAttribute("aria-current","true");
 exitDrawer=()=>{if(!closeFrame())return;closeSocial(false);d.close();toggle?.removeAttribute("aria-current");opener?.focus();};
 socialEscape=()=>closeSocial();
 d.showModal();
 if(contactLink){
  const mode=new URL(contactLink.href,location.origin).searchParams.get("tab");
  contactOpen(mode,contactLink.href,contactLink.dataset.kanbanDraft);
 }else if(action)runNext();else x.focus();
}
`;
