const tabs={activity:"Activity",overview:"Overview",appointments:"Appointments",intake:"Intake",billing:"Billing"};
const channels={call:"Call",text:"Text",email:"Email"};
export const clientDrawerMarkup='<dialog id="client-workspace" aria-labelledby="client-workspace-name"><div class="client-workspace-top"><header><strong id="client-workspace-name">Client</strong><div id="client-workspace-visit" hidden></div><button type="button" id="client-workspace-close" aria-label="Close client drawer">×</button></header><nav aria-label="Client sections"><button type="button" id="client-workspace-visit-tab" aria-pressed="false" hidden>This visit</button>'+Object.entries(tabs).map(([key,label])=>'<button type="button" data-client-section="'+key+'">'+label+'</button>').join("")+'</nav><div id="client-workspace-channels" role="group" aria-label="Contact methods" hidden>'+Object.entries(channels).map(([key,label])=>'<button type="button" data-client-channel="'+key+'" aria-pressed="false">'+label+'</button>').join("")+'</div><p id="client-workspace-status" role="status" hidden></p></div><div id="client-workspace-scroll"><iframe title="Client details" allow="microphone \'self\'"></iframe></div><div id="client-workspace-payment" hidden></div></dialog>';
export const clientDrawerCss=`
#client-workspace{position:fixed;inset:0 0 0 auto;margin:0;width:min(42rem,100vw);max-width:100vw;height:100dvh;max-height:100dvh;box-sizing:border-box;padding:0 1.15rem 1.15rem;border:1px solid #ded5c9;border-radius:14px 0 0 14px;background:#fffdf8;overflow:auto}
#client-workspace[open]{display:flex;flex-direction:column;overflow:hidden}
#client-workspace-scroll{flex:1;min-height:0;overflow:auto;scroll-padding-top:.5rem}
#client-workspace-payment{flex:none;max-height:72dvh;overflow:auto;padding:.6rem 0 0;border-top:1px solid #ded5c9;background:#fffdf8}
#client-workspace-payment[hidden]{display:none}
#client-workspace::backdrop{background:#29241f42}
#client-workspace .client-workspace-top{position:sticky;top:0;z-index:1;background:#fffdf8;padding:.5rem 0}
#client-workspace header{display:flex;justify-content:space-between;align-items:center;gap:.5rem;font-size:1.2rem}
#client-workspace nav [hidden]{display:none}
#client-workspace[data-visit] header{margin-bottom:.4rem}
#client-workspace[data-visit] #client-workspace-name{display:none}#client-workspace-visit[hidden]{display:none}
#client-workspace #client-workspace-close{margin-left:auto}
#client-workspace nav{display:flex;gap:.25rem;flex-wrap:wrap;margin:0;border-bottom:1px solid #ded5c9}
#client-workspace button{border:0;color:#493524;background:transparent;min-height:44px;padding:.4rem .55rem;font:inherit;cursor:pointer}
#client-workspace button[aria-pressed=true]{background:#ede5d8;border-radius:7px;color:#292723;font-weight:700}
#client-workspace-channels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.25rem;margin-top:.45rem;padding:.2rem;border:1px solid #ded5c9;border-radius:9px;background:#f5f0e7}
#client-workspace-channels[hidden]{display:none}
#client-workspace iframe{display:block;width:100%;min-height:14rem;height:auto;border:0;margin-top:.5rem}
#client-workspace{scroll-padding-top:8rem}
@media(max-width:680px){
 #client-workspace{border-radius:0;padding-inline:.75rem}
 #client-workspace .client-workspace-top{padding-top:max(.35rem,env(safe-area-inset-top))}
 #client-workspace nav{gap:.15rem}
 #client-workspace nav button{padding-inline:.45rem;font-size:.84rem}
 #client-workspace-payment{padding-bottom:env(safe-area-inset-bottom)}
}

`;
export const clientProfileEmbedCss=`html,body{overflow:hidden;background:#fffdf8}main#admin-content{margin:0;padding:0;background:transparent;min-height:0}.booking-records tr[data-current-appointment]{background:#f1e7d9}`;
export const clientDrawerScript=String.raw`
(()=>{
 const box=document.getElementById("client-workspace");
 if(!box)return;
 const frame=box.querySelector("iframe"),close=document.getElementById("client-workspace-close"),name=document.getElementById("client-workspace-name"),note=document.getElementById("client-workspace-status");
 const buttons=[...box.querySelectorAll("[data-client-section]")];
 const methods=document.getElementById("client-workspace-channels"),methodButtons=[...box.querySelectorAll("[data-client-channel]")];
 const channelMenu=mode=>{
  methods.hidden=!mode;
  methodButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.clientChannel===mode)));
 };
 const footer=document.getElementById("client-workspace-payment"),scroll=document.getElementById("client-workspace-scroll")||box;
 const bar=document.getElementById("client-workspace-visit");
 const visitTab=document.getElementById("client-workspace-visit-tab");
 const clearPayment=()=>{if(bar){bar.replaceChildren();bar.hidden=true;}if(footer){footer.replaceChildren();footer.hidden=true;}};
 let visitUrl=null,person="";
 const markVisit=on=>{if(visitTab){visitTab.hidden=!visitUrl;visitTab.setAttribute("aria-pressed",String(on));}};
 let id=null,originLink=null,observer=null,calendarRefresh=false;
 const drafts=new Map();
 const status=msg=>{note.textContent=msg;note.hidden=!msg;};
 const blocked=()=>{
  const d=frame.contentDocument;
  if(d?.getElementById("dial-end")?.matches(":enabled"))return "Hang up before leaving the call.";
  if(d?.querySelector?.("[data-plan-busy]"))return "Wait for the payment to finish.";
  if(d?.querySelector?.("[data-note-unsaved]"))return "Saving your note. Try again in a moment.";
  if(d?.getElementById("contact-send")?.disabled||d?.querySelector("[data-contact-sending]"))return "Wait for the message to finish sending.";
  return "";
 };
 const currentForm=()=>frame.contentDocument?.querySelector("#contact-email,#contact-sms");
 const keepDraft=()=>{const form=currentForm();if(form)drafts.set(form.id,{subject:form.elements.subject?.value||"",body:form.elements.body.value});};
 const openVisit=url=>{
  keepDraft();visitUrl=url;box.dataset.visit="";frame.title="Appointment details";
  connected=box.dataset.communications==="enabled";
  buttons.forEach(b=>b.setAttribute("aria-pressed","false"));markVisit(true);
  name.textContent="Appointment";channelMenu(null);status("");clearPayment();scroll.scrollTop=0;frame.src=url;
 };
 const clientRoute=/^\/admin\/clients\/([A-Za-z0-9_-]{1,128})(?:\/intake\/([A-Za-z0-9_-]{1,128}))?$/;
 const clientSections=["activity","overview","appointments","intake","billing"];
 let connected=false;
 const show=(section,mode="email",path)=> {
  if(!id||!buttons.some(b=>b.dataset.clientSection===section))return;
  const msg=blocked();if(msg){status(msg);return;}
  if(box.dataset.visit!==undefined){
   const edits=frame.contentDocument?.getElementById("visit-edit");
   if(edits&&!edits.hidden){status("Save or cancel your edits first.");return;}
   delete box.dataset.visit;frame.title="Client details";name.textContent=person||"Client";
  }
  keepDraft();markVisit(false);
  observer?.disconnect();observer=null;
  buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.clientSection===section)));
  const clientPath="/admin/clients/"+encodeURIComponent(id);
  const u=section==="activity"&&!path&&connected
   ?new URL("/admin/contact",location.origin):new URL(path||clientPath,location.origin);
  if(u.origin!==location.origin)return;
  const isContact=u.pathname==="/admin/contact";
  if(isContact){
   u.search=new URLSearchParams({kind:"client",id,tab:mode,panel:"dialer",layout:"full"}).toString();
  }else{
   if(u.pathname!==clientPath&&!u.pathname.startsWith(clientPath+"/intake/"))return;
   u.searchParams.set("tab",section);u.searchParams.set("panel","client");
  }
  channelMenu(isContact?(mode==="email"||mode==="text"?mode:"call"):null);
  status("");clearPayment();scroll.scrollTop=0;frame.src=u.href;
 };
 frame.addEventListener("load",()=>{
  const d=frame.contentDocument,root=d?.getElementById("admin-content");
  if(!root||!id)return;
  observer?.disconnect();
  const measure=()=>{const h=Math.ceil(root.getBoundingClientRect().height)+2;if(h>0)frame.style.height=h+"px";};
  if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(measure);observer.observe(root);}measure();
  const focused=root.querySelector?.("[data-selected-appointment]");
  if(box.dataset.visit!==undefined){
   person=focused?.querySelector?.("h1")?.textContent||person;
   clearPayment();
   if(focused?.querySelector?.("[data-appointment-type-saved]")){
    const calendar=new URL(location.href);
    if(/^\/admin\/?$/.test(calendar.pathname))calendarRefresh=true;
   }
   scroll.scrollTop=0;
  }
  if(focused){
   const payment=focused.querySelector('form[data-appointment-checkout][action="/admin/actions/appointment-checkout"]');
   const plans=focused.querySelector("[data-plan-checkout]");
   if(plans){
    plans.addEventListener("plan-checkout-done",()=>{
     if(/^\/admin\/?$/.test(new URL(location.href).pathname))calendarRefresh=true;
     if(id&&frame.contentDocument===d)frame.contentWindow.location.reload();
    });
    window.planCheckout?.start(plans);
   }else if(footer&&payment){footer.replaceChildren(payment.cloneNode(true));footer.hidden=false;payment.hidden=true;}
  }
  if(focused&&bar){
   // The page's own buttons do the work; the header shows a copy that stays in reach.
   const source=focused.querySelector("[data-visit-bar]"),items=x=>[...x.querySelectorAll("button,a")];
   const mirror=()=>{bar.replaceChildren(source.cloneNode(true));bar.hidden=false;};
   if(source){
    focused.setAttribute("data-in-drawer","");mirror();
    bar.onclick=e=>{
     const b=e.target.closest("button,a");if(!b)return;
     e.preventDefault();e.stopPropagation();
     const msg=blocked();if(msg){status(msg);return;}
     const i=items(bar).indexOf(b);items(source)[i]?.click();
     if(b.dataset.visitDo){mirror();scroll.scrollTop=0;items(bar).find(x=>x.getClientRects().length)?.focus({preventScroll:true});}
    };
   }
  }
  const hash=new URL(d.URL||frame.src,location.origin).hash;
  if(/^#client-appointment-[A-Za-z0-9_-]{1,128}$/.test(hash)){
   const row=d.getElementById(hash.slice(1));
   row?.setAttribute("data-current-appointment","");
   row?.scrollIntoView({block:"nearest"});
   const payment=row?.querySelector('form[data-appointment-checkout][action="/admin/actions/appointment-checkout"]');
   if(footer&&payment){
    footer.replaceChildren(payment.cloneNode(true));
    footer.hidden=false;payment.hidden=true;
   }
  }
  const f=currentForm(),saved=f&&drafts.get(f.id);
  if(saved){if(f.elements.subject)f.elements.subject.value=saved.subject;f.elements.body.value=saved.body;drafts.delete(f.id);}
  d.addEventListener("keydown",e=>{if(e.key==="Escape"&&!d.querySelector("dialog[open]")){e.preventDefault();requestClose();}});
  d.addEventListener("click",e=>{
   const a=e.target.closest?.("a[href]");if(!a||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
   const u=new URL(a.href),clientPath="/admin/clients/"+encodeURIComponent(id);
   if(u.origin!==location.origin)return;
   if(box.dataset.visit!==undefined){if(u.pathname.startsWith(clientPath+"/intake/"))a.target="_top";
    else if(/^\/admin\/?$/.test(u.pathname)&&/^\/admin\/?$/.test(new URL(location.href).pathname)){e.preventDefault();requestClose();}
    else if(/^\/admin\/?$/.test(u.pathname))a.target="_top";
    else if(u.pathname==="/admin/contact"||u.pathname===clientPath)follow(e,a);
    return;}
   if(u.pathname===clientPath&&u.searchParams.has("appointment"))follow(e,a);
   else if(u.pathname==="/admin/contact"&&u.searchParams.get("id")===id){e.preventDefault();if(a.getAttribute("aria-current")!=="page")show("activity",u.searchParams.get("tab")||"call");}
   else if(u.pathname===clientPath||u.pathname.startsWith(clientPath+"/intake/")){
    e.preventDefault();const section=u.pathname.startsWith(clientPath+"/intake/")?"intake":u.searchParams.get("tab")||"overview";show(clientSections.includes(section)?section:"overview","email",u);
   }
  });
 });
 const requestClose=()=>{const msg=blocked();if(msg)status(msg);else box.close();};
 close.onclick=requestClose;
 box.addEventListener("cancel",e=>{e.preventDefault();requestClose();});
 box.addEventListener("close",()=>{
  id=null;visitUrl=null;person="";markVisit(false);channelMenu(null);delete box.dataset.visit;observer?.disconnect();observer=null;drafts.clear();clearPayment();frame.removeAttribute("src");
  originLink?.focus({preventScroll:true});originLink=null;
  if(calendarRefresh){calendarRefresh=false;location.reload();}
 });
 buttons.forEach(b=>b.addEventListener("click",()=>show(b.dataset.clientSection)));
 visitTab?.addEventListener("click",()=>{
  if(!visitUrl||box.dataset.visit!==undefined)return;
  const msg=blocked();if(msg)status(msg);else openVisit(visitUrl);
 });
 methodButtons.forEach(b=>b.addEventListener("click",()=>{
  if(!methods.hidden&&b.getAttribute("aria-pressed")!=="true")show("activity",b.dataset.clientChannel);
 }));
 const follow=(e,a)=>{
  if(!a||a.download||a.target&&a.target!=="_self")return;
  const u=new URL(a.href,location.origin);
  if(u.origin!==location.origin)return;
  const contact=u.pathname==="/admin/contact"&&u.searchParams.get("kind")==="client";
  const match=u.pathname.match(clientRoute);
  const key=contact?u.searchParams.get("id"):match?.[1];
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(key||"")||key==="phone")return;
  if(contact&&u.searchParams.has("activity"))return;
  const visit=u.searchParams.get("appointment");
  if(visit&&match&&!match[2]&&/^[0-9a-f]{32}$/.test(visit)){
   e.preventDefault();if(box.open&&blocked()){status(blocked());return;}
   if(id!==key){drafts.clear();person="";}
   id=key;if(!box.open)originLink=a;person=a.dataset?.clientName||person;
   u.searchParams.set("panel","client");openVisit(u.href);
   if(!box.open)box.showModal();close.focus({preventScroll:true});return;
  }
  const requested=u.searchParams.get("tab");
  const section=contact?"activity":match?.[2]?"intake":clientSections.includes(requested)?requested:"activity";
  const appointment=a.dataset?.clientAppointment;
  if(section==="appointments"&&/^[A-Za-z0-9_-]{1,128}$/.test(appointment||""))u.hash="client-appointment-"+appointment;
  e.preventDefault();
  if(box.open){const msg=blocked();if(msg){status(msg);return;}}
  if(id!==key)visitUrl=null;
  id=key;delete box.dataset.visit;frame.title="Client details";if(!box.open)originLink=a;connected=contact||box.dataset.communications==="enabled";
  const context=a.closest?.("tr")?.querySelector("th[scope=row]")?.textContent;
  const label=a.dataset?.clientName||context||(!contact&&!requested&&!match?.[2]?a.textContent:"")||"Client";
  name.textContent=label.trim()||"Client";
  if(!box.open)box.showModal();
  show(section,contact?(u.searchParams.get("tab")||"call"):"email",contact||section==="activity"&&!match?.[2]?undefined:u);
  close.focus({preventScroll:true});
 };
 document.addEventListener("click",e=>{
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
  follow(e,e.target.closest?.("a[href]"));
 });
})();
`;

export const appointmentCheckoutCss=`
form[data-appointment-checkout][hidden]{display:none!important}
form[data-appointment-checkout]{display:flex;flex-wrap:wrap;align-items:end;column-gap:.75rem;row-gap:.25rem;padding:.4rem 0}
form[data-appointment-checkout] strong{white-space:nowrap}
form[data-appointment-checkout] label{display:grid;font-size:.83rem}
form[data-appointment-checkout] input[name="amount"]{width:7rem;border:1px solid #a8927b;border-radius:6px;background:#fff;font:inherit;padding:.55rem}
form[data-appointment-checkout] small{display:block;color:#655d51;font-size:.8rem;white-space:normal}
form[data-appointment-checkout]>small{flex-basis:100%}
#client-workspace form[data-appointment-checkout] button,form[data-appointment-checkout] button{background:#4b3526;color:#fff;border:1px solid #4b3526;border-radius:7px;font-weight:650;min-height:44px;padding:.45rem .65rem;white-space:nowrap}
`;
