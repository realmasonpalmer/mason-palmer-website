import {approvedProfile,kanbanInlineStyles,kanbanPanelScript} from "./kanban-inline.mjs";
import {dialPhone} from "./admin-communications.mjs";
import {outreachEligible,outreachIdentity,nextOutreachRow} from "./lead-outreach-queue.mjs";
import {socialUrl} from "./social-url.mjs";
// The next step for a lead, shown in a popup when the owner clicks a kanban card.
// Order for everyone: message first (DM, email or text), then call, then follow up.
const first=name=>{const n=String(name||"").trim().replace(/^@/,"").split(/\s+/)[0];return n&&!/@|^[+(]?\d/.test(n)&&!/^general$/i.test(n)?n:"there";};
const PROMO="https://masonpalmer.co/promo";
const opener=name=>`Hey ${first(name)}! I'm starting my massage therapy practice back up and would love to fill my calendar with free sessions while I get it up and running again. Would you want to book a free 30 minute massage?`;
const followup=name=>`Hey ${first(name)}, just checking back on the free 30 minute massage. Want me to hold a time for you? ${PROMO}`;
const bookIt=name=>`Awesome ${first(name)}! Here's where to book your free 30 minute massage: ${PROMO}`;
const contactUrl=(kind,id,email)=>"/admin/contact?kind="+kind+"&id="+encodeURIComponent(id)+(email?"&tab=email":"");
const NEW=["cold","new","social","liked","commented"],SENT=["contacted","dmed"],DONE=["paid","won","client","booked"];

// lead: {kind:"b2b"|"b2c"|"instagram", id, name, stage, email, phone, handle,
//        facebook (bool), dm_draft, followup_draft, reply_draft, their_reply, coffeeSent}
export function nextTask(lead){
 const {kind,id,name,stage,email,phone}=lead;
 const links=[];
 const ig=kind==="instagram";
 if(ig&&lead.handle)links.push({label:"Open Instagram",href:"https://www.instagram.com/"+encodeURIComponent(lead.handle)+"/",out:true});
 if(!ig&&email)links.push({label:"Email",href:contactUrl(kind,id,true)});
 if(!ig&&phone)links.push({label:"Text or call",href:contactUrl(kind,id,false)});
 const fbUrl=approvedProfile(socialUrl(lead.facebook_url,"facebook"),"Facebook")?.url||"", igUrl=socialUrl(lead.instagram_url,"instagram")||"";
 const digits=String(phone||"").replace(/\D/g,"");
 // Where Copy sends you: their profile for a DM, Messages for a text, the email composer otherwise.
 const target=ig&&lead.handle?{href:"https://www.instagram.com/"+encodeURIComponent(lead.handle)+"/",channel:"dm",label:"Copy and open Instagram"}
  :lead.facebook?(fbUrl?{href:fbUrl,channel:"dm",label:"Copy and open Facebook"}:null)
  :igUrl?{href:igUrl,channel:"dm",label:"Copy and open Instagram"}
  :fbUrl?{href:fbUrl,channel:"dm",label:"Copy and open Facebook"}
  :digits.length>=10?{href:"sms:"+(digits.length===10?"+1":"+")+digits,channel:"text",label:"Copy and open Messages"}
  :email?{href:contactUrl(kind,id,true),channel:"email",label:"Copy and open email"}:null;
 // Call: their phone if we have it, otherwise their Instagram or Facebook (logged as a call there).
 const igProfile=ig&&lead.handle?"https://www.instagram.com/"+encodeURIComponent(lead.handle)+"/":igUrl;
 const fbProfile=fbUrl;
 const call=digits.length>=10?{label:"Call",href:ig?"tel:+"+(digits.length===10?"1":"")+digits:contactUrl(kind,id,false),note:"Phone"}
  :igProfile?{label:"Call on Instagram",href:igProfile,note:"via Instagram"}
  :fbProfile?{label:"Call on Facebook",href:fbProfile,note:"via Facebook"}:null;
 const tools=lead.communication&&!ig?(dialPhone(phone)||email?contactUrl(kind,id,!dialPhone(phone)):""):"";
 const task=(title,why,draft="",done="")=>({kind:ig?"instagram":kind,id,name,clientId:lead.clientId||"",socialId:lead.socialId||"",warm:Boolean(lead.warm),stage:lead.filterStage||stage,boardGroup:lead.boardGroup||"",priorityAddedAt:lead.priorityAddedAt||"",priorityStageAt:lead.priorityStageAt||"",priorityTouchAt:lead.priorityTouchAt||"",priorityCheckoutAt:lead.priorityCheckoutAt||"",priorityIds:Array.isArray(lead.priorityIds)?lead.priorityIds:[],type:lead.type||(ig?"Instagram":lead.facebook?"Facebook":kind==="b2b"?"B2B":"B2C"),email,phone,phoneDial:dialPhone(phone),tools,detail:lead.detail||lead.company||lead.niche||"",history:lead.history||[],comments:lead.comments||[],dmDraft:lead.dm_draft||"",profiles:{facebook:fbUrl,instagram:igProfile},title,why,draft,done,links,target,call,note:title});

 if(ig&&lead.queueTask==="like")return task("Like and follow","Open the profile, like two recent posts and follow the account. Mark Done on the Today card afterward.");
 if(ig&&lead.queueTask==="comment")return task("Leave a comment","Follow the numbered steps on the Today card. Mark Done only after posting.");
 if(stage==="closed"||stage==="not_now")return task("No task","They said no or went quiet. Leave them for 30 days.");
 if(DONE.includes(stage))return task("Thank them and ask for a referral","They booked. Ask who else needs a massage.",
  `Thanks again ${first(name)}! If you know anyone who'd love a massage, I give $25 for every 60 minute and $50 for every 90 minute session referred.`);
 if(stage==="checkout")return task(phone?"Text them to finish booking":"Email them to finish booking","They started checkout but didn't pay.",
  `Hey ${first(name)}, saw you started booking. Want me to hold a time for you? ${PROMO}`,"contacted");
 if(stage==="replied"||stage==="conversation"||stage==="engaged")return task("Answer their reply and book them",lead.their_reply?"They said: "+lead.their_reply:"They replied. Get them on the calendar.",
  lead.reply_draft||bookIt(name),ig?"":"conversation");

 if(NEW.includes(stage)){
  if(kind==="b2b"){
   if(email&&!lead.coffeeSent){links.unshift({label:"Review coffee invite",href:"/admin/contact?kind=b2b&id="+encodeURIComponent(id)+"&tab=email&draft=coffee"});
    return task("Send the coffee invite","Step 1: email. Then call in 2 days.","","contacted");}
   if(phone)return task("Text, then call","Step 1: text. No email on file.",`Hi ${first(name)}, I'm Mason, a massage therapist in Sellwood. I host Body Pros Coffee, Tuesdays 8am at Slow Pour. Free 30 minute massage for anyone who comes. Want in?`,"contacted");
   return task("Find a contact","No email or phone yet. Check their website.");
  }
  if(ig)return task("Send the DM","Step 1: DM. Tweak a word so it sounds like you.",lead.dm_draft||opener(name),"dmed");
  return task(phone?"Text them":lead.facebook?"Message them on Facebook":email?"Email them":"Send a DM","Step 1: message. Then call.",lead.dm_draft||opener(name),"contacted");
 }
 if(SENT.includes(stage)||stage==="followed_up"){
  if(phone&&stage!=="followed_up")return task("Call them","Step 2: call. You already messaged them.","","conversation");
  if(stage==="followed_up")return task(phone?"Call one last time":"Last nudge, then close","Step 3: one more try, then move to Not moving forward.","",ig?"not_now":"closed");
  return task("Send a follow-up","Step 2: no phone, so nudge once.",lead.followup_draft||followup(name),ig?"followed_up":"");
 }
 return task("Check in","Open their activity and pick the next step.");
}
const attr=x=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export const taskAttr=lead=>' data-task="'+attr(JSON.stringify(nextTask(lead)))+'"';
export const taskName=label=>'<button type="button" class="lead-name" data-task-open aria-haspopup="dialog">'+attr(label)+'</button>';

// Opens only when a card is clicked (not its links, menus or drag).
export const taskScript=`
(() => {
if(typeof document.addEventListener!=="function")return;
let d=null, exitDrawer=()=>{}, refreshBoardOnExit=false;
if(typeof window!=="undefined")window.addEventListener?.("crm-lead-stage-changed",()=>{if(d?.open)refreshBoardOnExit=true;});
const boardScrollKey=typeof location!=="undefined"?"crm-send-next-scroll:"+location.pathname+location.search:"";
try{
 const scroll=JSON.parse(sessionStorage.getItem(boardScrollKey)||"null");
 if(scroll){sessionStorage.removeItem(boardScrollKey);window.requestAnimationFrame(()=>{
  const board=document.querySelector("[data-crm-lead-board]");
  if(board)board.scrollLeft=scroll[2];
  window.scrollTo(scroll[0],scroll[1]);
 });}
}catch{}
const dialog=()=>{
 if(d)return d;
 d=document.createElement("dialog");d.className="task-dialog lead-drawer";d.setAttribute("aria-label","Next task");
 document.body.append(d);
 d.addEventListener("cancel",ev=>{ev.preventDefault();exitDrawer();});
 d.addEventListener("close",()=>{
  if(d.open||!refreshBoardOnExit)return; // stay in the queue during handoff
  try{sessionStorage.setItem(boardScrollKey,JSON.stringify([window.scrollX,window.scrollY,document.querySelector("[data-crm-lead-board]")?.scrollLeft||0]));}catch{}
  location.reload();
 });return d;
};
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;if(cls)x.className=cls;return x;};
const contactEditForm=t=>{
 const add=el("form","","task-add");
 add.innerHTML='<h3>Add phone or email</h3><label>Phone <input name="phone" type="tel" autocomplete="off"></label><label>Email <input name="email" type="email" autocomplete="off"></label><button>Save</button><span class="task-why" role="status"></span>';
 add.onsubmit=ev=>{ev.preventDefault();const fd=new FormData(add),msg=add.querySelector("[role=status]");
  fetch("/admin/api/lead-log",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({action:"contact",kind:t.kind,id:t.id,phone:fd.get("phone")||"",email:fd.get("email")||""})})
   .then(r=>r.ok?(msg.textContent="Saved. Reloading…",setTimeout(()=>location.reload(),600)):r.json().then(x=>msg.textContent=x.error||"Not saved"),()=>msg.textContent="Not saved");};
 return add;
};
${kanbanPanelScript}
const outreachEligible=${outreachEligible.toString()};
const outreachIdentity=${outreachIdentity.toString()};
const nextOutreachRow=${nextOutreachRow.toString()};
let queueHandoff=null;
const visits={call:new Set(),text:new Set(),email:new Set()};
function nextVisibleContact(card,t,mode){
 const scope=card.closest("[data-crm-lead-board], table")||card.closest("main");
 if(!scope||!visits[mode])return null;
 const modeSelector=card.hasAttribute("data-kanban-inline")?"[data-kanban-inline][data-task]":"tr[data-task]";
 const rows=[...scope.querySelectorAll(modeSelector)].map(node=>({node,current:node===card,hidden:node.hidden||Boolean(node.closest("[hidden]")),record:getCardTask(node)}));
 return nextOutreachRow(rows,t,mode,visits[mode])?.node||null;
}
document.addEventListener("click",ev=>{
 const card=ev.target.closest("[data-task]");
 const contactLink=ev.target.closest('a[href^="/admin/contact?"]');
 const inKanban=card?.hasAttribute?.("data-kanban-inline");
 const action=inKanban&&ev.target.closest("[data-kanban-next]");
 const cardToggle=inKanban&&ev.target.closest("[data-kanban-toggle]");
 if(!card||(!contactLink&&!cardToggle&&!action&&!ev.target.closest("[data-task-open]")&&ev.target.closest("a,button,select,input,textarea,label,form,summary,[data-pipe-expand],details[open]")))return;
 // Dragging across card text to select it ends in a click. Keep the selection instead of opening the drawer.
 if(inKanban&&!contactLink&&!cardToggle&&!action){const picked=typeof getSelection==="function"?getSelection():null;if(picked&&!picked.isCollapsed&&picked.containsNode(card,true))return;}
 if(contactLink&&(ev.metaKey||ev.ctrlKey||ev.altKey||ev.shiftKey||ev.button!==0))return;
 let t;try{t=JSON.parse(card.dataset.task);}catch{return;}
 if(contactLink&&!t.tools)return;
 if(contactLink){ev.preventDefault();ev.stopPropagation();}
 const continued=queueHandoff?.card===card?queueHandoff:null;
 if(continued)queueHandoff=null;
 const opener=(contactLink?.classList?.contains("kanban-priority-contact")?card.querySelector("[data-kanban-toggle]"):contactLink)||action||cardToggle||ev.target.closest("[data-task-open]")||card.querySelector(inKanban?"[data-kanban-toggle]":"[data-task-open]");
 dialog().replaceChildren();
 d.className="task-dialog lead-drawer";d.setAttribute("aria-label","Next task");
 const pane=el("div","","lead-contact-pane"), frame=el("iframe"), note=el("p","","task-why");let frameOpen=false;
 const setContactOpen=open=>{d.classList.toggle("contact-tools-open",open);};
 const drafts=new Map();let fitObserver=null,fitContact=false;
 frame.title="Call, text, and email";frame.setAttribute("allow","microphone 'self'");frame.hidden=true;note.setAttribute("role","status");
 const active=()=>{const doc=frame.contentDocument;return doc?.getElementById("dial-end")?.matches(":enabled")?"Hang up before leaving the call.":(doc?.getElementById("contact-send")?.disabled||doc?.querySelector("[data-contact-sending]"))?"Wait for the message to finish sending.":"";};
 const saveDraft=()=>{const form=frameOpen&&frame.contentDocument?.querySelector("#contact-email,#contact-sms");
  if(form)drafts.set(form.id,{subject:form.elements.subject?.value||"",body:form.elements.body.value});};
 const closeFrame=()=>{const msg=frameOpen&&active();if(msg){note.textContent=msg;return false;}saveDraft();fitObserver?.disconnect();fitObserver=null;frameOpen=false;setContactOpen(false);frame.hidden=true;frame.removeAttribute("src");note.textContent="";return true;};
 exitDrawer=()=>{if(closeFrame()){d.close();opener?.focus();}};
 const openContact=(href,body,focusComposer=false,fit=fitContact)=>{
  if(!t.tools)return;
  const u=new URL(href,location.origin);
  if(u.origin!==location.origin||u.pathname!=="/admin/contact"||u.searchParams.get("kind")!==t.kind||u.searchParams.get("id")!==String(t.id))return;
  const msg=frameOpen&&active();if(msg){note.textContent=msg;return;}
  if(frameOpen){if(new URL(frame.src).searchParams.get("tab")===u.searchParams.get("tab")&&new URL(frame.src).searchParams.get("draft")===u.searchParams.get("draft"))return;saveDraft();}
  const mode=u.searchParams.get("tab")||"call";
  for(const b of d.querySelectorAll("[data-lead-channel]"))b.setAttribute("aria-pressed",String(b.dataset.leadChannel===mode));
  const slotWork=Boolean(window.crmSlotOutreach?.draft(t));
  const queued=!slotWork&&outreachEligible(t,mode)&&!outreachIdentity(t).some(key=>visits[mode].has(key))&&(mode==="email"||continued?.mode===mode||nextVisibleContact(card,t,mode));
  if(queued)u.searchParams.set("queue","1");else u.searchParams.delete("queue");
  fitContact=fit;fitObserver?.disconnect();fitObserver=null;
  if(fitContact)u.searchParams.set("layout","full");
  u.searchParams.set("panel","dialer");frameOpen=true;setContactOpen(true);frame.hidden=false;note.textContent="";
  frame.onload=()=>{
   const doc=frame.contentDocument;if(!doc)return;
   if(queued){
    let sound=null;
    const forChannel=e=>(e.detail?.channel||(e.detail?.action==="sms"?"text":e.detail?.action))===mode;
    const stillHere=()=>frameOpen&&d.open&&frame.contentDocument===doc;
    doc.addEventListener("crm-outreach-intent",e=>{if(forChannel(e)&&stillHere())sound=prepareCompletionSound();});
    doc.addEventListener("crm-outreach-accepted",e=>{
     if(!forChannel(e)||!stillHere()||!e.detail?.id)return;
     if(e.detail.stageChanged)refreshBoardOnExit=true;
     if(e.detail.stagePending){note.textContent=(e.detail.action==="sms"?"Text":"Email")+" sent, but the stage couldn’t be updated. Don’t resend.";note.tabIndex=-1;note.focus({preventScroll:true});return;}
     const keys=outreachIdentity(t);
     if(keys.some(key=>visits[mode].has(key)))return;
     keys.forEach(key=>visits[mode].add(key));
     if(e.detail.completed!==false)playCompletionSound(sound);
     const next=nextVisibleContact(card,t,mode);
     const toggle=next?.querySelector("[data-kanban-toggle],[data-task-open]");
     if(!toggle){note.textContent="All done for this view.";note.tabIndex=-1;note.focus({preventScroll:true});return;}
     exitDrawer();if(d.open){note.textContent="Saved. Close the drawer to keep going.";return;}
     queueHandoff={card:next,mode};toggle.click();
     if(queueHandoff?.card===next){queueHandoff=null;toggle.focus({preventScroll:true});}
    });
   }
   if(fitContact){frame.style.removeProperty("height");}
   const f=doc.querySelector("#contact-email,#contact-sms");
   if(f){const saved=drafts.get(f.id);if(saved){if(f.elements.subject)f.elements.subject.value=saved.subject;f.elements.body.value=saved.body;drafts.delete(f.id);}else{const slot=typeof window!=="undefined"?window.crmSlotOutreach?.draft(t):"";
    if(slot&&f.elements.subject)f.elements.subject.value="A massage opening";
    if((slot||body)&&(slot||!f.elements.body.value||f.dataset.sendDirect==="true"))f.elements.body.value=(slot||body).slice(0,f.elements.body.maxLength>0?f.elements.body.maxLength:5000);}}
   if(focusComposer&&f?.elements.body)f.elements.body.focus({preventScroll:true});
   doc.addEventListener("keydown",e=>{if(e.key==="Escape"&&!doc.querySelector("dialog[open]")){e.preventDefault();exitDrawer();}});
   doc.querySelector(".contact-tabs")?.addEventListener("click",e=>{const a=e.target.closest("a[href]");if(!a||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();if(a.getAttribute("aria-current")!=="page")openContact(a.href);});
  };
  frame.src=u.href;
  if(fitContact){const container=frame.closest(".kanban-lead-details");if(container)container.scrollTop=0;}
  else pane.scrollIntoView({block:"nearest"});
 };
 const channelUrl=mode=>{const u=new URL(t.tools,location.origin);u.searchParams.set("tab",mode);return u.href;};
 const bar=el("div","","task-bar");bar.append(el("strong",t.name||"Lead"));
 const x=el("button","×");x.type="button";x.setAttribute("aria-label","Close");x.onclick=()=>exitDrawer();bar.append(x);d.append(bar);
 if(inKanban||opensConversation(t)||kanbanSocial(t)){
  presentLeadDrawer(t,card,opener,{d,x,bar,openContact,channelUrl,closeFrame,pane,frame,note,action,contactLink,queueMode:continued?.mode,fromList:!inKanban});return;
 }
 d.append(el("p",[t.type,t.detail].filter(Boolean).join(" · "),"task-why"),el("h2",t.title),el("p",t.why,"task-why"));
 const logBox=el("div","","task-log");
 const send=(channel,note)=>fetch("/admin/api/lead-log",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({kind:t.kind,id:t.id,channel,note})}).then(r=>r.ok?r.json():null).then(show,()=>{});
 if(t.draft){const ta=el("textarea");ta.value=t.draft;ta.rows=5;
  const c=el("button",t.target?t.target.label:"Copy draft","primary");c.type="button";
  c.onclick=()=>{
   const label=t.target?t.target.label:"Copy draft";
   const copied=ok=>{c.textContent=ok?"Copied":"Copy manually";setTimeout(()=>c.textContent=label,1500);};
   const manual=()=>{ta.focus();ta.select();try{return document.execCommand("copy");}catch{return false;}};
   let p;try{p=navigator.clipboard?.writeText(ta.value);}catch{}
   if(!p)copied(manual());
   if(t.target&&t.target.href.startsWith("https://"))window.open(t.target.href,"_blank","noopener,noreferrer");
   if(p)p.then(()=>copied(true),()=>copied(manual()));
   if(t.target&&!t.target.href.startsWith("https://")){
    if(t.tools)openContact(channelUrl(t.target.channel==="email"?"email":"text"),ta.value);
    else if(p)p.then(()=>location.href=t.target.href,()=>{});else location.href=t.target.href;
   }
  };d.append(ta,c);}
 if(t.links.length){const row=el("p","","task-links");for(const l of t.links){const a=el("a",l.label);a.href=l.href;if(l.out){a.target="_blank";a.rel="noopener noreferrer";}else if(t.tools){a.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();openContact(l.href);};}row.append(a);}d.append(row);}
 const sel=card.querySelector("form select");
 if(t.done&&sel&&[...sel.options].some(o=>o.value===t.done)&&sel.value!==t.done){
  const b=el("button","Mark as "+[...sel.options].find(o=>o.value===t.done).textContent);b.type="button";
  b.onclick=()=>{sel.value=t.done;sel.form.requestSubmit();};d.append(b);}
 if(t.call){const b=el("button",t.call.label,"primary");b.type="button";
  b.onclick=()=>{if(t.call.href.startsWith("https://"))window.open(t.call.href,"_blank","noopener,noreferrer");else if(t.tools)openContact(channelUrl("call"));else location.href=t.call.href;};d.append(b);}
 const contact=el("section","","task-contact");contact.append(el("h3","Contact details"),el("p",[t.email,t.phone].filter(Boolean).join(" · ")||"No email or phone saved.","task-why"));
 if(t.history?.length){const details=el("details");details.append(el("summary","Lead history"));const items=el("ul");for(const entry of t.history)items.append(el("li",entry));details.append(items);contact.append(details);}
 if(t.tools){
  const methods=el("div","","task-links contact-launchers");
  for(const [mode,title,available] of [["call","Call",t.phone],["text","Text",t.phone],["email","Email",t.email]])if(available){const b=el("button",title);b.type="button";b.onclick=()=>openContact(channelUrl(mode));methods.append(b);}
  const back=el("button","Hide contact tools");back.type="button";back.onclick=()=>{if(closeFrame()){back.hidden=true;methods.querySelector("button")?.focus();}};
  frame.addEventListener("load",()=>{back.hidden=!frameOpen;});back.hidden=true;
  pane.append(note,frame,back);contact.append(methods,pane);
 }else if(t.kind==="instagram"&&t.email){
  const a=el("a","Open email app");a.href="mailto:"+encodeURIComponent(t.email);contact.append(a);
 }
 d.append(contact);
 const add=contactEditForm(t);
 const logs=el("p","","task-links");
 for(const [ch,lbl] of [["dm","Log DM"],["call","Log call"],["text","Log text"],["email","Log email"]]){const b=el("button",lbl);b.type="button";b.onclick=()=>send(ch,"Logged by hand");logs.append(b);}
 d.append(el("h3","Contact log"),logBox,logs,add);
 function show(data){
  if(!data)return;logBox.replaceChildren();
  const c=data.counts;logBox.append(el("p","DMs "+c.dm+" · Calls "+c.call+" · Texts "+c.text+" · Emails "+c.email+" · Total "+data.total,"task-counts"));
  const ol=el("ol");for(const x of data.log.slice(0,30)){const when=new Date(x.at);ol.append(el("li",x.channel.toUpperCase()+" · "+(isNaN(when)?x.at:when.toLocaleString())+(x.note?" · "+x.note:"")));}
  if(data.log.length)logBox.append(ol);else logBox.append(el("p","No contact yet.","task-why"));
 }
 logBox.append(el("p","Loading log…","task-why"));
 fetch("/admin/api/lead-log?kind="+encodeURIComponent(t.kind)+"&id="+encodeURIComponent(t.id)).then(r=>r.ok?r.json():null).then(show,()=>{});
 d.showModal();if(contactLink)openContact(contactLink.href);
});
})();
`;
export const taskStyles=kanbanInlineStyles+`
.lead-name{border:0;background:none;color:inherit;font:inherit;font-weight:650;padding:0;text-align:left;text-decoration:underline;text-underline-offset:.18em;cursor:pointer}.lead-name:focus-visible{outline:2px solid #855a3c;outline-offset:3px}.lead-drawer.task-dialog{position:fixed;inset:0 0 0 auto;margin:0;max-height:100dvh;height:100dvh;max-width:100vw;border-radius:14px 0 0 14px;overflow:auto}.task-contact p{margin:.35rem 0}.lead-contact-pane iframe{width:100%;height:clamp(25rem,75vh,48rem);border:1px solid #ded7ca;border-radius:8px}.lead-contact-pane iframe[hidden]{display:none}.pipe-card[data-task]{cursor:pointer}.pipe-card[data-task]:hover{border-color:#855a3c}
.task-dialog{width:min(30rem,calc(100% - 1.4rem));border:1px solid #d9cebf;border-radius:14px;padding:14px 20px 18px;background:#fffdf8;color:#292723;box-shadow:0 15px 45px #29241f35}
.task-dialog::backdrop{background:#2f261d50}.task-bar{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ded7ca;padding-bottom:6px}
.task-bar button{border:0;background:none;font-size:1.4rem;min-width:42px;min-height:42px;cursor:pointer}.task-dialog h2{margin:.8rem 0 .2rem;font-size:1.3rem}
.task-why{color:#625951;margin:0 0 .7rem}.task-dialog textarea{width:100%;font:inherit;font-size:.9rem;padding:.5rem;border:1px solid #d6cbbc;border-radius:8px}
.task-dialog button{margin:.5rem .4rem 0 0;padding:.5rem .8rem;border-radius:7px;border:1px solid #695a48;background:#fffdf8;cursor:pointer}.task-dialog button.primary{background:#292723;color:#fff}
.task-dialog h3{margin:1rem 0 .3rem;font-size:1rem}.task-counts{font-weight:650;margin:.2rem 0}.task-log ol{max-height:12rem;overflow:auto;padding-left:1.1rem;font-size:.82rem;margin:.3rem 0}
.task-add label{display:block;margin:.3rem 0;font-size:.85rem}.task-add input{width:100%}
.contact-tools-open .contact-launchers{display:none}.task-links{display:flex;flex-wrap:wrap;gap:.5rem}.task-links a{padding:.45rem .8rem;border:1px solid #d6cbbc;border-radius:7px;text-decoration:none;font-weight:600}
`;
