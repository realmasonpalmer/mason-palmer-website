const tabs={activity:"Activity",overview:"Overview",appointments:"Appointments",intake:"Intake",billing:"Billing"};
export const clientDrawerMarkup='<dialog id="client-workspace" aria-labelledby="client-workspace-name"><div class="client-workspace-top"><header><strong id="client-workspace-name">Client</strong><button type="button" id="client-workspace-close" aria-label="Close client drawer">×</button></header><nav aria-label="Client sections">'+Object.entries(tabs).map(([key,label])=>'<button type="button" data-client-section="'+key+'">'+label+'</button>').join("")+'</nav><p id="client-workspace-status" role="status" hidden></p></div><iframe title="Client details" allow="microphone \'self\'"></iframe></dialog>';
export const clientDrawerCss=`
#client-workspace{position:fixed;inset:0 0 0 auto;margin:0;width:min(42rem,100vw);max-width:100vw;height:100dvh;max-height:100dvh;box-sizing:border-box;padding:0 1.15rem 1.15rem;border:1px solid #ded5c9;border-radius:14px 0 0 14px;background:#fffdf8;overflow:auto}
#client-workspace::backdrop{background:#29241f42}
#client-workspace .client-workspace-top{position:sticky;top:0;z-index:1;background:#fffdf8;padding:.5rem 0}
#client-workspace header{display:flex;justify-content:space-between;align-items:center;gap:.5rem;font-size:1.2rem}
#client-workspace nav{display:flex;gap:.25rem;flex-wrap:wrap;margin:0;border-bottom:1px solid #ded5c9}
#client-workspace button{border:0;color:#493524;background:transparent;min-height:44px;padding:.4rem .55rem;font:inherit;cursor:pointer}
#client-workspace button[aria-pressed=true]{background:#ede5d8;border-radius:7px;color:#292723;font-weight:700}
#client-workspace iframe{display:block;width:100%;min-height:14rem;height:auto;border:0;margin-top:.5rem}
#client-workspace{scroll-padding-top:8rem}
`;
export const clientProfileEmbedCss=`html,body{overflow:hidden}main#admin-content{margin:0;padding:0;background:transparent;min-height:0}.booking-records tr[data-current-appointment]{background:#f1e7d9}`;
export const clientDrawerScript=String.raw`
(()=>{
 const box=document.getElementById("client-workspace");
 if(!box)return;
 const frame=box.querySelector("iframe"),close=document.getElementById("client-workspace-close"),name=document.getElementById("client-workspace-name"),note=document.getElementById("client-workspace-status");
 const buttons=[...box.querySelectorAll("[data-client-section]")];
 let id=null,originLink=null,observer=null;
 const drafts=new Map();
 const status=msg=>{note.textContent=msg;note.hidden=!msg;};
 const blocked=()=>{
  const d=frame.contentDocument;
  if(d?.getElementById("dial-end")?.matches(":enabled"))return "Hang up before leaving the call.";
  if(d?.getElementById("contact-send")?.disabled||d?.querySelector("[data-contact-sending]"))return "Wait for the message to finish sending.";
  return "";
 };
 const currentForm=()=>frame.contentDocument?.querySelector("#contact-email,#contact-sms");
 const clientRoute=/^\/admin\/clients\/([A-Za-z0-9_-]{1,128})(?:\/intake\/([A-Za-z0-9_-]{1,128}))?$/;
 const clientSections=["activity","overview","appointments","intake","billing"];
 let connected=false;
 const show=(section,mode="email",path)=> {
  if(!id||!buttons.some(b=>b.dataset.clientSection===section))return;
  const msg=blocked();if(msg){status(msg);return;}
  const form=currentForm();
  if(form)drafts.set(form.id,{subject:form.elements.subject?.value||"",body:form.elements.body.value});
  observer?.disconnect();observer=null;
  buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.clientSection===section)));
  const clientPath="/admin/clients/"+encodeURIComponent(id);
  const u=section==="activity"&&!path&&connected
   ?new URL("/admin/contact",location.origin):new URL(path||clientPath,location.origin);
  if(u.origin!==location.origin)return;
  if(u.pathname==="/admin/contact"){
   u.search=new URLSearchParams({kind:"client",id,tab:mode,panel:"dialer",layout:"full"}).toString();
  }else{
   if(u.pathname!==clientPath&&!u.pathname.startsWith(clientPath+"/intake/"))return;
   u.searchParams.set("tab",section);u.searchParams.set("panel","client");
  }
  status("");box.scrollTop=0;frame.src=u.href;
 };
 frame.addEventListener("load",()=>{
  const d=frame.contentDocument,root=d?.getElementById("admin-content");
  if(!root||!id)return;
  observer?.disconnect();
  const measure=()=>{const h=Math.ceil(root.getBoundingClientRect().height)+2;if(h>0)frame.style.height=h+"px";};
  if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(measure);observer.observe(root);}measure();
  const hash=new URL(d.URL||frame.src,location.origin).hash;
  if(/^#client-appointment-[A-Za-z0-9_-]{1,128}$/.test(hash)){
   const row=d.getElementById(hash.slice(1));
   row?.setAttribute("data-current-appointment","");
   row?.scrollIntoView({block:"nearest"});
  }
  const f=currentForm(),saved=f&&drafts.get(f.id);
  if(saved){if(f.elements.subject)f.elements.subject.value=saved.subject;f.elements.body.value=saved.body;drafts.delete(f.id);}
  d.addEventListener("keydown",e=>{if(e.key==="Escape"&&!d.querySelector("dialog[open]")){e.preventDefault();requestClose();}});
  d.addEventListener("click",e=>{
   const a=e.target.closest?.("a[href]");if(!a||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
   const u=new URL(a.href),clientPath="/admin/clients/"+encodeURIComponent(id);
   if(u.origin!==location.origin)return;
   if(u.pathname==="/admin/contact"&&u.searchParams.get("id")===id){e.preventDefault();if(a.getAttribute("aria-current")!=="page")show("activity",u.searchParams.get("tab")||"call");}
   else if(u.pathname===clientPath||u.pathname.startsWith(clientPath+"/intake/")){
    e.preventDefault();const section=u.pathname.startsWith(clientPath+"/intake/")?"intake":u.searchParams.get("tab")||"overview";show(clientSections.includes(section)?section:"overview","email",u);
   }
  });
 });
 const requestClose=()=>{const msg=blocked();if(msg)status(msg);else box.close();};
 close.onclick=requestClose;
 box.addEventListener("cancel",e=>{e.preventDefault();requestClose();});
 box.addEventListener("close",()=>{id=null;observer?.disconnect();observer=null;drafts.clear();frame.removeAttribute("src");originLink?.focus({preventScroll:true});originLink=null;});
 buttons.forEach(b=>b.addEventListener("click",()=>show(b.dataset.clientSection)));
 document.addEventListener("click",e=>{
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
  const a=e.target.closest?.("a[href]");
  if(!a||a.download||a.target&&a.target!=="_self")return;
  const u=new URL(a.href,location.origin);
  if(u.origin!==location.origin)return;
  const contact=u.pathname==="/admin/contact"&&u.searchParams.get("kind")==="client";
  const match=u.pathname.match(clientRoute);
  const key=contact?u.searchParams.get("id"):match?.[1];
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(key||"")||key==="phone")return;
  if(contact&&u.searchParams.has("activity"))return;
  const requested=u.searchParams.get("tab");
  const section=contact?"activity":match?.[2]?"intake":clientSections.includes(requested)?requested:"activity";
  const appointment=a.dataset?.clientAppointment;
  if(section==="appointments"&&/^[A-Za-z0-9_-]{1,128}$/.test(appointment||""))u.hash="client-appointment-"+appointment;
  e.preventDefault();
  if(box.open){const msg=blocked();if(msg){status(msg);return;}}
  id=key;originLink=a;connected=contact||box.dataset.communications==="enabled";
  const context=a.closest?.("tr")?.querySelector("th[scope=row]")?.textContent;
  const label=a.dataset?.clientName||context||(!contact&&!requested&&!match?.[2]?a.textContent:"")||"Client";
  name.textContent=label.trim()||"Client";
  if(!box.open)box.showModal();
  show(section,contact?(u.searchParams.get("tab")||"call"):"email",contact||section==="activity"&&!match?.[2]?undefined:u);
  close.focus({preventScroll:true});
 });
})();
`;
