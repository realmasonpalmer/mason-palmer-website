const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

export function kanbanCard({key,name,detail="",content=""}){
 const id="card-"+encodeURIComponent(String(key));
 return '<h3><button type="button" class="kanban-card-toggle" data-kanban-toggle aria-expanded="false" aria-controls="'+esc(id)+'"><span>'+esc(name)+'</span><span class="kanban-chevron" aria-hidden="true">⌄</span></button></h3>'+
 (detail?'<p class="pipe-detail">'+esc(detail)+'</p>':"")+
 '<div class="kanban-inline" data-kanban-content id="'+esc(id)+'" hidden><div data-kanban-actions></div>'+content+'</div>';
}

export const kanbanInlineStyles=`
.pipe-board .pipe-card[data-kanban-inline]{cursor:default}
.pipe-board .pipe-card[data-kanban-inline]:has([aria-expanded=true]){border-color:#946d50}
.pipe-card .kanban-card-toggle{display:flex;align-items:flex-start;justify-content:space-between;gap:.6rem;width:100%;min-height:38px;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-weight:700;text-align:left;cursor:pointer}
.kanban-card-toggle:focus-visible{outline:2px solid #946d50;outline-offset:2px}
.kanban-chevron{color:#765137;flex:none}
.kanban-card-toggle[aria-expanded=true] .kanban-chevron{transform:rotate(180deg)}
.kanban-inline[hidden]{display:none!important}
.kanban-inline{margin:.7rem 0 0;padding-top:.7rem;border-top:1px solid #ded5c9}
.kanban-inline details{margin:.55rem 0}
.kanban-inline summary{cursor:pointer;font-size:.85rem;color:#654530;font-weight:650}
.kanban-inline .pipe-move{padding:.55rem 0 .15rem}
.kanban-inline .kanban-primary{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;min-height:44px;margin:0 0 .55rem;background:#292723;color:#fffdf8;border:1px solid #292723;border-radius:9px;text-decoration:none;padding:.45rem .55rem;font:inherit;font-weight:700;text-align:center;cursor:pointer}
.kanban-inline .kanban-quiet{display:inline-flex;align-items:center;min-height:32px;margin:0 .55rem .15rem 0;padding:0;color:#654530;text-decoration:underline;text-underline-offset:3px;font:inherit;font-size:.82rem;background:none;border:0;cursor:pointer}
.kanban-timeline{font-size:.8rem;margin:.35rem 0;padding-left:1.1rem}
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

export const kanbanPanelScript=`
let selectedCard=null;
const inlineReadLog=(target,t)=>{
 target.textContent="Loading…";
 fetch("/admin/api/lead-log?kind="+encodeURIComponent(t.kind)+"&id="+encodeURIComponent(t.id))
 .then(async r=>r.ok?r.json():null).then(data=>{
   target.replaceChildren();
   if(!data){target.textContent="Activity unavailable";return;}
   if(!data.log?.length){target.textContent="No outreach logged";return;}
   const list=el("ol","","kanban-timeline");
   for(const x of data.log.slice(0,15)){const dt=new Date(x.at);list.append(el("li",x.channel+" · "+(Number.isNaN(dt.getTime())?x.at:dt.toLocaleDateString())+(x.note?" · "+x.note:"")));}
   target.append(list);
 },()=>{target.textContent="Activity unavailable";});
};
function collapseInline(card){
 if(!card)return;
 card.querySelector("[data-kanban-toggle]")?.setAttribute("aria-expanded","false");
 const content=card.querySelector("[data-kanban-content]");if(content)content.hidden=true;
 if(selectedCard===card)selectedCard=null;
}
function socialPanel(t,opener,selected){
 if(d?.open)return;
 const box=dialog();box.className="task-dialog lead-drawer action-only";box.setAttribute("aria-label",t.type+" outreach");box.replaceChildren();
 exitDrawer=()=>{box.close();opener.focus();};
 const bar=el("div","","task-bar"),x=el("button","×");x.type="button";x.setAttribute("aria-label","Close");x.onclick=exitDrawer;bar.append(el("strong",t.name||"Lead"),x);box.append(bar);
 const tabs=el("div","","action-tabs"),contents=el("div");
 const postUrl=value=>{try{const u=new URL(value);return u.protocol==="https:"&&/^(www\\.)?instagram\\.com$/.test(u.hostname)&&/^\\/(p|reel|tv)\\/[A-Za-z0-9_-]+\\/?$/.test(u.pathname)?u.href:"";}catch{return "";}};
 const safeSocial=value=>{try{const u=new URL(value);return u.protocol==="https:"&&/^(www\\.)?(instagram|facebook)\\.com$/.test(u.hostname)?u.href:"";}catch{return "";}};
 const network=t.kind==="instagram"?"Instagram":"Facebook";
 const external=(href,label)=>{const a=el("a",label);a.href=href;a.target="_blank";a.rel="noopener noreferrer";return a;};
 const draftBox=(title,value,href,buttonLabel,linkLabel,edit)=>{
  const part=el("section","","comment-pair");part.append(el("h3",title));
  const ta=el("textarea");ta.rows=value.length>110?4:3;ta.value=value;ta.readOnly=!edit;ta.setAttribute("aria-label",title);
  const linkRow=el("div","","task-links"),copy=el("button",buttonLabel,"primary");copy.type="button";
  copy.onclick=()=>{
   const update=ok=>{copy.textContent=ok?"Copied":"Copy manually";setTimeout(()=>{copy.textContent=buttonLabel;},1500);};
   const fallback=()=>{ta.focus();ta.select();try{return document.execCommand("copy");}catch{return false;}};
   let result;try{result=navigator.clipboard?.writeText(ta.value);}catch{}
   if(href)window.open(href,"_blank","noopener,noreferrer");
   if(result)result.then(()=>update(true),()=>update(fallback()));else update(fallback());
  };
  linkRow.append(copy);if(href)linkRow.append(external(href,linkLabel));
  part.append(ta,linkRow);return part;
 };
 const comments=t.kind==="instagram"&&Array.isArray(t.comments)?t.comments:[];
 const profile=safeSocial(t.target?.href||t.links.find(l=>l.out)?.href);
 const search=profile&&new URL(profile).pathname.startsWith("/search/");
 const update=mode=>{
  contents.replaceChildren();
  for(const b of tabs.children)b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
  if(mode==="comments"){
   comments.forEach((c,i)=>{const u=postUrl(c.post),n=i+1;contents.append(draftBox("Comment "+n,c.comment,u,u?"Copy & open post "+n:"Copy comment","Post "+n+" ↗",false));});
  }else if(t.draft||t.dmDraft){
   const dm=["replied","dmed","contacted","followed_up"].includes(t.stage)?t.draft||t.dmDraft:t.dmDraft||t.draft;
   contents.append(draftBox("DM draft",dm,profile,profile?(search?"Copy DM & search Facebook":"Copy DM & open "+network):"Copy DM",search?"Search Facebook ↗":"Open profile ↗",true));
  }else if(profile){const row=el("div","","task-links");row.append(external(profile,search?"Search Facebook ↗":"Open profile ↗"));contents.append(row);}
  else contents.append(el("p","No profile link or draft saved.","task-why"));
 };
 if(comments.length)for(const [value,label] of [["comments","Comments ("+comments.length+")"],["dm","DM draft"]]){
  const b=el("button",label);b.type="button";b.dataset.mode=value;b.onclick=()=>update(value);tabs.append(b);
 }
 box.append(tabs,contents);update(selected==="comments"&&comments.length?"comments":"dm");box.showModal();x.focus();
}
function expandableClick(ev,card,t){
 const toggle=card.querySelector("[data-kanban-toggle]");
 if(!toggle)return false;
 const target=ev.target.closest("[data-kanban-toggle]");
 if(!target&&ev.target.closest("a,button,select,input,textarea,label,form,summary,details,[data-kanban-content]"))return true;
 const content=card.querySelector("[data-kanban-content]");
 if(!content.hidden){collapseInline(card);return true;}
 collapseInline(selectedCard);
 selectedCard=card;content.hidden=false;toggle.setAttribute("aria-expanded","true");
 const actions=card.querySelector("[data-kanban-actions]");
 if(actions.childElementCount)return true;
 const isSocial=t.kind==="instagram"||t.type==="Facebook";
 const commentFirst=t.kind==="instagram"&&t.comments?.length&&(t.stage==="new"||t.stage==="liked");
 const done=["paid","won","client","booked","closed","not_now"].includes(t.stage);
 const button=(label,run,primary=false)=>{const b=el("button",label,primary?"kanban-primary":"kanban-quiet");b.type="button";b.onclick=()=>run(b);actions.append(b);};
 const contact=(mode,label,primary=false,href="",draft="")=>{
  const u=new URL(href||t.tools,location.origin);u.searchParams.set("tab",mode);
  const a=el("a",label,primary?"kanban-primary":"kanban-quiet");a.href=u.pathname+u.search;
  if(draft)a.dataset.kanbanDraft=draft;
  actions.append(a);
 };
 if(isSocial){
  if(!done)button(commentFirst?"Review comments":t.draft||t.dmDraft?"Review DM":"Open profile",b=>socialPanel(t,b,commentFirst?"comments":"dm"),true);
  if(commentFirst)button("DM draft",b=>socialPanel(t,b,"dm"));
  else if(t.kind==="instagram"&&t.comments?.length)button("Comments",b=>socialPanel(t,b,"comments"));
  if(done)button("Profile",b=>socialPanel(t,b,"dm"));
 }
 if(t.tools){
  const primary=!isSocial&&!done?(t.email?"email":t.phone?"call":""):"";
  if(primary){const coffee=t.links.find(l=>l.label==="Review coffee invite");
   contact(primary,primary==="email"?(coffee?"Review coffee invite":"Open email"):"Open phone",true,primary==="email"?coffee?.href:"",primary==="email"?t.draft:"");
  }
  for(const [mode,label,valid] of [["call","Call",t.phone],["text","Text",t.phone],["email","Email",t.email]])if(valid&&mode!==primary)contact(mode,label,false,"",mode==="email"||mode==="text"?t.draft:"");
 }else if(!isSocial&&!done&&t.email){
  const a=el("a","Open email","kanban-primary");a.href="mailto:"+encodeURIComponent(t.email);actions.append(a);
 }
 const history=el("details"),h=el("summary","Activity"),out=el("div","","kanban-timeline");
 history.append(h,out);history.addEventListener("toggle",()=>{if(history.open)inlineReadLog(out,t);});
 const log=el("details");log.append(el("summary","Log activity"));const logStatus=el("p","","task-why");logStatus.setAttribute("role","status");
 for(const [channel,label] of [["dm","DM"],["call","Call"],["text","Text"],["email","Email"]]){
  const b=el("button",label,"kanban-quiet");b.type="button";b.onclick=async()=>{
   b.disabled=true;try{
    const r=await fetch("/admin/api/lead-log",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({kind:t.kind,id:t.id,channel,note:"Logged by hand"})});
    logStatus.textContent=r.ok?"Logged":"Not logged";if(r.ok)inlineReadLog(out,t);
   }catch{logStatus.textContent="Not logged";}finally{b.disabled=false;}
  };log.append(b);
 }
 log.append(logStatus);history.append(log);actions.append(history);
 return true;
}
`;
