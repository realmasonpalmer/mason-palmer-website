export const phoneSurfaceCss=`
/* A phone surface, not a second admin form. */
.phone-surface{display:flex;flex-direction:column;align-items:center;gap:.45rem;position:relative;isolation:isolate;overflow:hidden;margin:0 0 14px;padding:clamp(1.4rem,7vw,2.35rem) .85rem 1.4rem;border:1px solid #47423d;border-radius:24px;background:radial-gradient(ellipse at 50% 8%,#4e463e 0%,#302c28 42%,#211f1d 100%);color:#fff7ee;text-align:center}
.phone-surface h1{font:600 clamp(1.25rem,6vw,1.8rem)/1.2 system-ui;margin:.6rem 0 0;max-width:100%;overflow-wrap:anywhere}
.phone-surface .phone-number{margin:0;color:#ded1c3;font-size:.92rem;letter-spacing:.045em;font-variant-numeric:tabular-nums}
.phone-avatar{display:grid;place-items:center;width:68px;height:68px;border-radius:50%;background:#f6eadd22;border:1px solid #f6eadd37;font-size:1.4rem;font-weight:550;letter-spacing:.045em}
.phone-surface #contact-status{color:#ead9c9;margin:.2rem 0 0;min-height:1.55em;font-size:.83rem}
.phone-controls{display:flex;justify-content:center;align-items:flex-start;gap:clamp(.85rem,5vw,1.65rem);margin:.8rem 0 0}
.phone-controls button{display:grid;justify-items:center;gap:.35rem;width:76px;border:0;background:none;color:#fff7ee;padding:0 0 .18rem;cursor:pointer;font:550 .8rem/1.3 system-ui}
.phone-controls button:focus-visible{outline-color:#fff7ee;border-radius:12px}
.phone-controls button[hidden]{display:none}
.phone-action-icon{display:grid;place-items:center;width:55px;height:55px;border-radius:50%;background:#625b54;color:#fff7ee;border:1px solid transparent}
.phone-action-icon svg{width:22px;height:22px}
`;
export const contactCss=`
#contact-email label,#contact-sms label{display:block}
#contact-email input,#contact-email textarea,#contact-sms textarea{display:block;width:min(100%,43rem);padding:.65rem;margin-top:.3rem;font:inherit;border:1px solid #bcb0a0;border-radius:6px}
#contact-confirm{width:min(35rem,95vw);background:#fffdf8;border:1px solid #d4c6b8;border-radius:10px}
#contact-confirm::backdrop{background:#29241f66}#contact-confirm p{overflow-wrap:anywhere}
#contact-status{min-height:1.5em;color:#654c36}

.contact-tabs{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;border:1px solid #e1d7ca;border-radius:12px;background:#eee9e0}
.contact-tabs a{display:grid;place-items:center;min-height:42px;border:1px solid transparent;border-radius:8px;padding:.3rem;text-decoration:none;color:#574d43;font-size:.86rem}
.contact-tabs a[aria-current]{background:#fffdf8;color:#292723;border-color:#e0d8cc;font-weight:700;box-shadow:0 1px 3px #29241f12}
.contact-pane:has(#contact-email,#contact-sms){padding:0;overflow:hidden}
#contact-email .compose-row,#contact-sms .compose-row{display:grid;grid-template-columns:4rem minmax(0,1fr);align-items:center;min-height:44px;gap:.35rem;padding:.32rem .9rem;border-bottom:1px solid #ebe3da;margin:0;color:#292723}
.compose-row>span,.compose-message>span{font-size:.77rem;font-weight:650;color:#64594c}
.compose-row>div{font-size:.83rem;overflow-wrap:anywhere}
.compose-recipient{justify-self:start;padding:.2rem .5rem;border-radius:8px;background:#f1ebe1}
#contact-email .compose-row input{width:100%;border:0;background:transparent;margin:0;padding:.3rem .1rem;font-size:.9rem}
#contact-email .compose-message,#contact-sms .compose-message{display:block;padding:.62rem .9rem .35rem}
#contact-email .compose-message textarea,#contact-sms .compose-message textarea{width:100%;margin:0;padding:.36rem .08rem;border:0;background:transparent;resize:vertical;font-size:.91rem;min-height:9.25rem}
#contact-email .compose-message textarea:focus-visible,#contact-sms .compose-message textarea:focus-visible{outline:2px solid #755134;outline-offset:1px}
.compose-actions{display:flex;flex-wrap:wrap;gap:.45rem;justify-content:flex-end;padding:.58rem .9rem;border-top:1px solid #ebe3da}
.compose-actions button,#contact-send{min-height:44px;border:1px solid #292723;background:#292723;color:#fff7ee;padding:.42rem .78rem;border-radius:7px;font:650 .85rem system-ui;cursor:pointer}
.compose-actions:has([data-send-next]) button:not([data-send-next]){background:#fffdf8;color:#292723;border-color:#cabfb2}
.contact-pane:has(#contact-email,#contact-sms)>#contact-status{margin:.4rem .9rem;font-size:.82rem;min-height:0}
.contact-pane:has(#contact-email,#contact-sms)>#contact-status:empty{margin:0}
#admin-content:has(.phone-surface)>.contact-pane-call{background:none;border:0;padding:0;margin:0}

${phoneSurfaceCss}
#dial-call .phone-action-icon{background:#158046;color:white}
#dial-end .phone-action-icon{background:#c4333d;color:white}
#dial-mute[aria-pressed="true"] .phone-action-icon{background:#fff7ee;color:#24211e}
#call-outcome fieldset{display:grid;gap:.75rem;border:0;margin:0;padding:0}
#call-outcome legend{font-weight:700;padding:0;margin-bottom:.45rem}
#call-outcome .call-outcome-choices{display:flex;flex-wrap:wrap;gap:.45rem}
#call-outcome label{display:flex;align-items:center;min-height:44px;padding:0 .65rem;border:1px solid #cfc3b6;border-radius:.65rem;cursor:pointer}
#call-outcome label:has(input:checked){background:#211d19;color:#fff}
#call-outcome button{justify-self:start;min-height:44px}
.phone-controls button:enabled:hover .phone-action-icon{border-color:#fff7ee}
.phone-controls button:disabled{opacity:.62;cursor:not-allowed}
#admin-content:has(.phone-surface)>section{margin:0 0 14px}
#admin-content:has(.phone-surface)>section:nth-last-child(2):not(:has(form)){padding:10px 12px;background:none;border:0;color:#655a50;font-size:.84rem}
#admin-content:has(.phone-surface)>section:nth-last-child(2):not(:has(form))>p{margin:0}
#admin-content:has(.phone-surface)>section:last-child h2{font:650 .95rem/1.35 system-ui;margin:0 0 .65rem}
/* One shared thread; the selected tab changes the composer. */
#admin-content>.contact-tabs{position:sticky;top:0;z-index:2}
#admin-content>.conversation{margin:0 0 .8rem;padding:.65rem;border:1px solid #e5dace;border-radius:12px;background:#fcf9f2}
.conversation>header{display:flex;align-items:baseline;justify-content:space-between;gap:.35rem}
.conversation>header h2{font-size:.98rem;margin:0}
.conversation>header span{color:#6a5c4d;font-size:.75rem}
.conversation [data-thread-older]{margin:.35rem 0;border:0;background:none;color:#735237;text-decoration:underline;cursor:pointer;padding:.35rem;font:inherit;font-size:.8rem}
.conversation-scroll{max-height:min(39vh,29rem);min-height:3.5rem;overflow:auto;overscroll-behavior:contain;padding:.25rem 0 .1rem}
.conversation-list{margin:0;padding:0;list-style:none;display:grid;gap:.5rem}
.conversation-entry{max-width:92%;min-width:0;justify-self:start;border:1px solid #e7dfd3;border-radius:12px;background:#f5eee4;padding:.45rem .65rem;overflow-wrap:anywhere}
.conversation-entry.conversation-outbound{justify-self:end;background:#eee4d7}
.conversation-entry p{margin:.3rem 0 0;white-space:pre-wrap;font-size:.86rem}
.conversation-entry .conversation-meta{margin:0;color:#5f5042;font-size:.74rem}
.conversation-entry summary{margin-top:.25rem;cursor:pointer;font-size:.85rem;font-weight:650}
.conversation-scroll [data-thread-empty]{margin:.5rem .15rem;color:#6a5c4d;font-size:.86rem}
.conversation-entry[hidden],.conversation-list[hidden],.conversation [data-thread-older][hidden]{display:none}
#contact-email .compose-message textarea,#contact-sms .compose-message textarea{min-height:5.3rem}

@media(max-width:280px){.phone-controls{gap:.35rem}.phone-controls button{width:66px}.phone-avatar{width:56px;height:56px}}
@media(max-width:680px){
 .contact-tabs a{min-height:44px}
 .contact-pane:has(#contact-email,#contact-sms){overflow:visible}
 #contact-email .compose-row input,#contact-email .compose-message textarea,#contact-sms .compose-message textarea{font-size:16px}
 #contact-email .compose-message,#contact-sms .compose-message{padding:.55rem .7rem .35rem}
 #contact-email .compose-message textarea,#contact-sms .compose-message textarea{min-height:4.75rem;scroll-margin-block:.65rem 4.25rem}
 .compose-actions{padding:.5rem .7rem max(.55rem,env(safe-area-inset-bottom))}
 .compose-actions button{flex:1 1 7rem}
 .phone-controls button{min-height:44px}
}

.composer-mobile #contact-email .compose-row input{scroll-margin-block:.65rem 4.25rem}
.composer-mobile .compose-actions{position:sticky;bottom:var(--composer-bottom,0px);z-index:1;background:#fffdf8}
.composer-mobile #contact-confirm[open]{display:flex;flex-direction:column;max-height:var(--composer-review-height,calc(100dvh - 2rem));bottom:var(--composer-bottom,0px)}
.composer-mobile #contact-confirm #send-body{min-height:0;overflow:auto;overscroll-behavior:contain}
.composer-mobile .confirm-actions{display:flex;flex-wrap:wrap;gap:.4rem}
.composer-mobile .confirm-actions button{min-height:44px}

`;
export const fullContactDrawerCss=`
html,body{overflow:hidden}
main#admin-content{padding:0;background:transparent;min-height:0}
#admin-content>h1{display:none}
#admin-content>.contact-tabs{position:static;margin:0 0 .7rem}
#admin-content .conversation-scroll{max-height:none;min-height:0;overflow:visible;overscroll-behavior:auto}
`;
export const contactScript=`
(() => {
const el=id=>document.getElementById(id), status=el("contact-status"), dialog=el("contact-confirm");
const note=text=>{status.textContent=text;};
// Safari leaves the layout viewport at full height while its keyboard
// shrinks the visual viewport, including when the composer is in a drawer.
if(typeof window.matchMedia==="function"&&(el("contact-email")||el("contact-sms"))){
 let host=window,frame=null;
 try{if(window.parent!==window&&window.frameElement){host=window.parent;frame=window.frameElement;}}catch{}
 const mobile=host.matchMedia("(max-width:680px)"), view=host.visualViewport;
 const style=document.documentElement.style;
 let pending=0;
 const update=()=>{
  pending=0;
  document.documentElement.classList.toggle("composer-mobile",mobile.matches);
  if(!mobile.matches){
   style.removeProperty("--composer-bottom");style.removeProperty("--composer-review-height");return;
  }
  const visibleTop=view?.offsetTop||0, visibleBottom=visibleTop+(view?.height||host.innerHeight);
  const rect=frame?.getBoundingClientRect(), top=rect?.top||0;
  const height=frame?window.innerHeight:host.innerHeight;
  style.setProperty("--composer-bottom",Math.round(Math.max(0,Math.min(height,top+height-visibleBottom+2)))+"px");
  style.setProperty("--composer-review-height",Math.floor(Math.max(0,Math.min(top+height,visibleBottom)-Math.max(top,visibleTop)-24))+"px");
 };
 const schedule=()=>{if(!pending)pending=requestAnimationFrame(update);};
 const events=[[host,"resize"],[host,"scroll",true],[mobile,"change"],[view,"resize"],[view,"scroll"],[window,"resize"]];
 for(const [target,type,options] of events)target?.addEventListener(type,schedule,options);
 window.addEventListener("pagehide",event=>{
  if(event.persisted)return;
  for(const [target,type,options] of events)target?.removeEventListener(type,schedule,options);
  cancelAnimationFrame(pending);
 });
 update();
}
const query=new URLSearchParams(location.search), route="/admin/contact?kind="+encodeURIComponent(query.get("kind")||"")+"&id="+encodeURIComponent(query.get("id")||"");
const request=async payload=>{
  const response=await fetch(route,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(result.error||"That action couldn’t be completed. Check Activity before trying again.");
  return result;
};
const inQueue=query.get("queue")==="1"&&typeof window!=="undefined"&&window.parent!==window;
const queueEvent=(type,attempt)=>{
 if(inQueue)document.dispatchEvent(new CustomEvent("crm-outreach-"+type,{detail:{action:attempt.action,channel:attempt.action==="sms"?"text":"email",id:attempt.id,stageChanged:attempt.stageChanged,stagePending:attempt.stagePending}}));
};
let draft=null;
const scroller=el("conversation-scroll"), earlier=document.querySelector?.("[data-thread-older]");
scroller?.addEventListener("toggle",async ev=>{
 const d=ev.target, id=d.dataset?.bookingEmailEntry, body=d.querySelector?.("[data-booking-email-body]");
 if(!id||!body||!d.open||d.dataset.copyLoaded)return;
 d.dataset.copyLoaded="pending";
 body.textContent="Loading original email…";
 try{
  const r=await fetch(route+"&activity=booking-email&entry="+encodeURIComponent(id),{cache:"no-store",credentials:"same-origin"});
  if(!r.ok)throw Error("unavailable");
  const copy=await r.json();d.querySelector("summary").textContent="Booking confirmation · "+copy.subject;
  body.textContent=copy.body;d.dataset.copyLoaded="yes";
 }catch{body.textContent="The original email copy is unavailable.";delete d.dataset.copyLoaded;}
},true);
const threadKey="crm-conversation:"+route;
const hiddenEntries=()=>Array.from(scroller?.querySelectorAll("[data-thread-entry][hidden]")||[]);
const revealOlder=n=>{for(const row of hiddenEntries().slice(-n))row.hidden=false;if(earlier)earlier.hidden=!hiddenEntries().length;};
if(scroller){
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem(threadKey)||"null");}catch{}
 if(saved?.revealed>0)revealOlder(Math.min(88,saved.revealed));
 const singleScroll=query.get("layout")==="full"&&window.parent!==window;
 const saveScroll=()=>{try{sessionStorage.setItem(threadKey,JSON.stringify({top:scroller.scrollTop,revealed:Math.max(0,scroller.querySelectorAll("[data-thread-entry]:not([hidden])").length-12)}));}catch{}};
 if(!singleScroll)scroller.scrollTop=Number.isFinite(saved?.top)?saved.top:scroller.scrollHeight;
 scroller.addEventListener("scroll",saveScroll,{passive:true});
 if(earlier)earlier.onclick=()=>{const before=scroller.scrollHeight,top=scroller.scrollTop;revealOlder(12);scroller.scrollTop=top+scroller.scrollHeight-before;saveScroll();};
}
if(scroller&&typeof window!=="undefined"&&typeof document.visibilityState==="string"){
 let reading=false;
 const refreshIncoming=async()=>{
  if(reading||document.visibilityState!=="visible")return;
  reading=true;
  try{
   const response=await fetch(route+"&activity=inbound",{cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(!response.ok)return;
   const {items}=await response.json(),list=scroller.querySelector("ol");
   if(!Array.isArray(items)||!list)return;
   const existing=new Set(Array.from(list.querySelectorAll("[data-inbound-id]"),node=>node.dataset.inboundId));
   const atBottom=scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<32;
   for(const msg of items.filter(item=>["sms","email"].includes(item.channel)&&!existing.has(item.id)).sort((a,b)=>a.at-b.at)){
    if(existing.has(msg.id))continue;
    const row=document.createElement("li"),meta=document.createElement("p"),body=document.createElement("p");
    row.className="conversation-entry";row.dataset.threadEntry="";row.dataset.inboundId=msg.id;row.dataset.messageAt=msg.at;
    meta.className="conversation-meta";meta.textContent=(msg.channel==="sms"?"Text":"Email")+" · Incoming · Received · "+msg.when;
    body.textContent=msg.body||"";
    row.append(meta);
    if(msg.channel==="email"||body.textContent.length>220){
     const detail=document.createElement("details"),title=document.createElement("summary");
     title.textContent=msg.subject||"View full message";detail.append(title,body);row.append(detail);
    }else row.append(body);
    const next=Array.from(list.children).find(n=>Number(n.getAttribute("data-message-at"))>msg.at);
    row.hidden=Boolean(next?.hidden); list.insertBefore(row,next||null);
    existing.add(msg.id);
   }
   if(existing.size){list.hidden=false;scroller.querySelector("[data-thread-empty]")?.remove();}
   if(atBottom)scroller.scrollTop=scroller.scrollHeight;
  }catch{}finally{reading=false;}
 };
 window.setInterval(refreshIncoming,4000);
 document.addEventListener("visibilitychange",refreshIncoming);
}
const recentAttempts=new WeakMap();
const appendAccepted=payload=>{
 const activity=scroller||el("contact-activity");if(!activity)return;
 let list=activity.querySelector("ol");
 if(!list){
  list=document.createElement("ol");list.className="conversation-list";activity.append(list);
 }
 activity.querySelector("[data-thread-empty]")?.remove();list.hidden=false;
 const item=document.createElement("li"),meta=document.createElement("p"),details=document.createElement("details"),summary=document.createElement("summary"),content=document.createElement("p");
 item.className="conversation-entry conversation-outbound";item.setAttribute?.("data-thread-entry","");item.setAttribute?.("data-message-at",String(Date.now()));
 meta.className="conversation-meta";meta.textContent=(payload.action==="sms"?"Text":"Email")+" · To contact · Accepted by provider · "+new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Los_Angeles"}).format(new Date())+" Pacific";
 const message=String(payload.body||"").trim();content.textContent=message;
 if(payload.action==="email"||message.length>220){summary.textContent=payload.subject||"View full message";details.append(summary,content);item.append(meta,details);}
 else item.append(meta,content);
 list.append(item);activity.scrollTop=activity.scrollHeight;
};
const messageAccepted=(payload,result)=>result.ok===true&&result.id===payload.id;
const refreshCounter=()=>{try{window.parent.dispatchEvent(new Event("crm-revenue-action"));}catch{}};
const markAccepted=(form,payload)=>{
 recentAttempts.delete(form);
 try{appendAccepted(payload);}catch{}
 form.elements.body.value="";
 if(form.elements.subject)form.elements.subject.value="";
 note(payload.action==="sms"?"Text sent to provider.":"Email sent to provider.");
};
const sendDirect=async(form,button,payload,advance)=>{
 if(form.dataset.contactSending)return;
 form.dataset.contactSending="true";button.disabled=true;note("Sending…");
 let accepted=null;
 try{
  if(advance)queueEvent("intent",payload);
  const result=await request(advance?{...payload,advance:true}:payload);
  if(advance&&!messageAccepted(payload,result))throw Error("Check Activity before trying again. Sending could not be confirmed.");
  markAccepted(form,payload);refreshCounter();
  if(result.stageChanged)try{window.parent.dispatchEvent(new Event("crm-lead-stage-changed"));}catch{}
  if(result.stagePending)note((payload.action==="sms"?"Text":"Email")+" sent, but the lead stage couldn’t be updated. Don’t resend.");
  accepted={...payload,stageChanged:result.stageChanged,stagePending:result.stagePending};
 }catch(error){note(error.message);}
 finally{delete form.dataset.contactSending;button.disabled=false;button.focus();}
 if(advance&&accepted)queueEvent("accepted",accepted);
};
for(const action of ["email","sms"]){
 const form=el("contact-"+action);if(!form)continue;
 const actions=inQueue?form.querySelector(".compose-actions"):null;
 let nextButton=null;
 if(actions){
  nextButton=document.createElement("button");nextButton.type="submit";nextButton.setAttribute("data-send-next","");
  nextButton.textContent="Send & next →";actions.append(nextButton);
 }
 form.addEventListener("submit",event=>{
   event.preventDefault();const fields=new FormData(form);
   if(form.dataset.contactSending)return;
   const advance=Boolean(nextButton&&event.submitter===nextButton);
   const payload={action,subject:fields.get("subject"),body:fields.get("body"),confirmed:true,...(action==="sms"?{recipient:form.dataset.recipient}:{})};
   const previous=recentAttempts.get(form);
   const attempt=previous&&previous.subject===payload.subject&&previous.body===payload.body?previous:{...payload,id:crypto.randomUUID()};
   if(form.dataset.sendDirect==="true"){
    const button=event.submitter||form.querySelector('button[type="submit"]');
    if(!button||button.disabled)return;
    recentAttempts.set(form,attempt);
    return sendDirect(form,button,attempt,advance);
   }
   draft={form,data:attempt,advance,opener:event.submitter};
   el("send-to").textContent="To: "+(form.dataset.recipient||"Current contact");
   el("send-subject").textContent=draft.data.subject||"";el("send-body").textContent=draft.data.body||"";
   el("contact-send").textContent=advance?"Send & next →":action==="sms"?"Send text":"Send email";
   dialog.showModal();el("contact-cancel").focus();
 });
}
el("contact-cancel").onclick=()=>dialog.close();
dialog.addEventListener("cancel",event=>{if(el("contact-send").disabled)event.preventDefault();});
el("contact-send").onclick=async event=>{
 if(!draft||event.currentTarget.disabled)return;const button=event.currentTarget;
 const {form,data,advance,opener}=draft;draft=null;
 button.disabled=true;el("contact-cancel").disabled=true;
 let accepted=null;
 try{
  recentAttempts.set(form,data);
  if(advance)queueEvent("intent",data);
  const result=await request(advance?{...data,advance:true}:data);
  if(advance&&!messageAccepted(data,result))throw Error("Check Activity before trying again. Sending could not be confirmed.");
  dialog.close();
  refreshCounter();
  if(advance){markAccepted(form,data);accepted={...data,stageChanged:result.stageChanged,stagePending:result.stagePending};}
  else{form.reset();location.reload();}
 }
 catch(error){dialog.close();note(error.message);opener?.focus();}
 finally{button.disabled=false;el("contact-cancel").disabled=false;}
 if(advance&&accepted){opener?.focus();queueEvent("accepted",accepted);}
};
const start=el("dial-call"), mute=el("dial-mute"), end=el("dial-end");
if(!start)return;
const enabled=!start.disabled;
let device=null,active=null,starting=false,ended=false;
const phone=start.closest("section"), person=document.querySelector("#admin-content>h1"), controlRow=start.closest("p"), number=controlRow.previousElementSibling;
const onPhone=window.parent!==window && query.get("panel")==="dialer" && phone && person && number;
const actionLabels=new Map();
if(onPhone){
 const surface=document.createElement("div");surface.className="phone-surface";
 const avatar=document.createElement("div");avatar.className="phone-avatar";avatar.setAttribute("aria-hidden","true");
 const words=person.textContent.trim().split(/\\s+/).filter(Boolean);
 avatar.textContent=(words.length>1?[words[0],words.at(-1)]:words).map(w=>Array.from(w)[0]).join("").toLocaleUpperCase()||"•";
 phone.before(surface);
 number.classList.add("phone-number");controlRow.classList.add("phone-controls");
 const destination=(number.textContent||"").trim().match(/^\\+1(\\d{3})(\\d{3})(\\d{4})$/);
 if(destination)number.textContent="+1 ("+destination[1]+") "+destination[2]+"-"+destination[3];
 surface.append(avatar,number,status,controlRow);
 const handset='<path d="M7 3h3l1.5 4-2 2a13 13 0 0 0 5.5 5.5l2-2 4 1.5v3c0 1.1-.9 2-2 2C11.3 19 5 12.7 5 5a2 2 0 0 1 2-2Z"/>';
 const paths=[handset,'<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 10.5a7 7 0 0 0 14 0M12 17.5v4M9 21.5h6"/>','<path d="M3 15v-3c0-4 18-4 18 0v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-2a13 13 0 0 0-8 0v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>'];
 [start,mute,end].forEach((button,i)=>{
   const icon=document.createElement("span");icon.className="phone-action-icon";icon.setAttribute("aria-hidden","true");
   icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">'+paths[i]+'</svg>';
   const label=document.createElement("span");label.textContent=button.textContent;
   actionLabels.set(button,label);button.replaceChildren(icon,label);
 });
 status.textContent=enabled?"Ready to call":"Calling isn’t available";
}
const muteLabel=text=>{(actionLabels.get(mute)||mute).textContent=text;};
const showControls=inCall=>{if(onPhone){start.hidden=inCall;mute.hidden=!inCall;end.hidden=!inCall;}};
showControls(false);

const outcomeForm=el("call-outcome"), outcomeButton=outcomeForm?.querySelector("button");
const callQueue=Boolean(onPhone&&query.get("queue")==="1");
let currentIntent=null,outcomeIntent=null,savingOutcome=false;
const callQueueSignal=(type,id,completed)=>{if(callQueue)document.dispatchEvent(new CustomEvent(type,{detail:{channel:"call",id,completed}}));};
if(outcomeButton){
 if(!callQueue)outcomeButton.textContent="Save outcome";
 outcomeForm.onchange=()=>{outcomeButton.disabled=savingOutcome||!new FormData(outcomeForm).get("outcome");};
 outcomeForm.onsubmit=async event=>{
  event.preventDefault();
  const outcome=new FormData(outcomeForm).get("outcome");
  if(!outcomeIntent||!outcome||active||starting||savingOutcome)return;
  const id=outcomeIntent;
  savingOutcome=true;outcomeForm.setAttribute("data-contact-sending","");start.disabled=true;outcomeButton.disabled=true;callQueueSignal("crm-outreach-intent",id);
  let completed=null;
  try{
   const result=await request({action:"call-outcome",id,outcome});
   if(result.ok!==true)throw Error("Could not save the call outcome.");
   outcomeIntent=null;outcomeForm.hidden=true;note("Call outcome saved.");
   completed=result.completed===true;
   if(!callQueue)start.focus();
  }catch(error){note(error.message);}
  finally{savingOutcome=false;outcomeForm.removeAttribute("data-contact-sending");start.disabled=!enabled;outcomeButton.disabled=!outcomeIntent;}
  if(completed!==null)callQueueSignal("crm-outreach-accepted",id,completed);
 };
}

const clear=(text,canLog=false)=>{
 if(!active&&!starting)return;
 outcomeIntent=canLog&&active?currentIntent:null;currentIntent=null;
 ended=true;active=null;starting=false;start.disabled=!enabled;end.disabled=true;mute.disabled=true;
 showControls(false);muteLabel("Mute");mute.setAttribute("aria-pressed","false");
 if(device){device.destroy();device=null;}
 if(outcomeIntent&&outcomeForm){
   outcomeForm.hidden=false;outcomeForm.reset();outcomeButton.disabled=true;
   note("Call ended.");outcomeForm.querySelector("input")?.focus();
 }else{note(text);if(onPhone&&enabled)start.focus();}
};
start.onclick=async()=>{
 if(start.disabled||starting||active)return;
 if(!window.Twilio?.Device){note("The calling library didn’t load. Refresh and try again.");return;}
 outcomeIntent=null;if(outcomeForm)outcomeForm.hidden=true;
 starting=true;ended=false;start.disabled=true;end.disabled=false;showControls(true);if(onPhone)end.focus();note("Starting call…");
 try{
   const {id,token}=await request({action:"call",id:crypto.randomUUID(),recipient:start.dataset?.recipient});if(ended)return;
   currentIntent=id;device=new Twilio.Device(token,{closeProtection:true,logLevel:4});
   device.on("error",()=>clear("Couldn’t connect. Check microphone access and Activity."));
   const call=await device.connect({params:{intent:id}});if(ended){call.disconnect();return;}
   active=call;starting=false;note("Connecting…");
   call.on("ringing",()=>note("Ringing…"));
   call.on("accept",()=>{mute.disabled=false;note("Connected");});
   call.on("disconnect",()=>clear("Call ended.",true));
   call.on("cancel",()=>clear("Call ended.",true));
   call.on("reject",()=>clear("Call was declined.",true));
   call.on("error",()=>clear("The call failed. Refresh to see Activity."));
 }catch(error){clear("Couldn’t start the call. Check microphone access and Activity.");}
};
end.onclick=()=>{if(active)active.disconnect();clear("Call ended.",true);};
mute.onclick=()=>{if(!active)return;const muted=!active.isMuted();active.mute(muted);mute.setAttribute("aria-pressed",String(muted));muteLabel(muted?"Unmute":"Mute");};
})();
`;

export const voiceSdkIntegrity="sha384-tLJGju79ssnYo3T4aW0kf9wM4NspUp3ITOtupV6W/bBGf6sA38I8gqxqwvWjQCSr";
export const voiceSdkUrl="https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@2.19.1/dist/twilio.min.js";
