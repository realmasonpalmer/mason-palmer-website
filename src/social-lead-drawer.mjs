export const socialDrawerCss=`
.kanban-lead-details.social-lead-details{background:#fffdf7}
.social-lead-details .task-bar{background:#fffdf7;align-items:center;gap:.5rem}
.social-lead-details .task-bar strong{font-size:1.4rem;line-height:1.3;flex:1;overflow-wrap:anywhere}
.social-stage{display:inline-block;border-radius:99px;background:#f0ebe0;color:#56493e;font-size:.76rem;padding:.26rem .52rem}
.social-network{margin:.6rem 0;color:#5d584f;font-size:.75rem;font-weight:700;letter-spacing:.07em;text-transform:uppercase}
.social-work>label{display:block;font-weight:650;margin:1rem 0 .45rem}
.social-work>p{margin:.45rem 0;color:#665a50;font-size:.85rem}
.social-lead-details .social-work textarea{background:#fff;border:1px solid #d4d9ce;min-height:7.5rem;padding:.8rem;line-height:1.45;resize:vertical}
.social-lead-details .social-work button,.social-lead-details .social-profile{min-height:44px;box-sizing:border-box;width:100%;margin:.6rem 0 0;border:0;border-radius:10px;font-weight:700;font-size:.95rem;text-align:center}
.social-lead-details .social-work .social-copy{background:#ebf0e7;color:#193831}
.social-lead-details .social-work .social-complete,.social-lead-details .social-profile{display:block;background:#143d34;color:#fffdf8;padding:.7rem}
.social-work .social-complete:disabled,.social-copy:disabled{opacity:.68;cursor:wait}
.social-lead-details button:focus-visible,.social-lead-details summary:focus-visible{outline:2px solid #785738;outline-offset:2px}
.social-lead-details details{margin-top:.85rem;border-top:1px solid #ded5c9;padding:.35rem 0}
.social-lead-details summary{padding:.6rem 0;cursor:pointer;color:#584c41;font-weight:600}
.social-lead-details .social-history-entry{overflow-wrap:anywhere}
.social-sound-option{display:flex;align-items:center;gap:.5rem;min-height:44px;color:#584c41;font-size:.85rem}
.social-sound-option input[type=checkbox]{width:1rem;height:1rem;margin:0;accent-color:#584c41}
.social-complete-note:not(:empty){margin:.65rem 0;color:#193831}
@media(prefers-reduced-motion:no-preference){.social-complete-note:not(:empty){animation:social-complete-enter .22s ease-out}@keyframes social-complete-enter{from{opacity:.35;transform:translateY(4px)}to{opacity:1;transform:none}}}
`;

export function socialLeadChoices(t){
 if(["closed","not_now","paid","booked","client","won"].includes(t.stage))return [];
 const isIg=t.kind==="instagram";
 const isReply=t.stage==="replied", isFollow=t.stage==="contacted"||t.stage==="dmed"||t.stage==="followed_up";
 const dmKey=isReply?"reply":isFollow?"followup":"dm", value=isReply||isFollow?t.draft||t.dmDraft:t.dmDraft||t.draft;
 const dm=value?[{id:dmKey,type:"dm",label:isReply?"Reply draft":isFollow?"Follow-up draft":"DM draft",text:value}]:[];
 const comments=isIg?(t.comments||[]).map((c,i)=>({id:"comment-"+(c.slot||i+1),type:"comment",label:"Comment draft",text:c.comment,post:c.post})).filter(c=>c.text&&/^comment-[12]$/.test(c.id)):[];
 return isIg&&!t.warm&&["new","liked"].includes(t.stage)&&comments.length?[...comments,...dm]:[...dm,...comments];
}

export const socialDrawerScript="const socialLeadChoices="+socialLeadChoices.toString()+";"+String.raw`
const socialLogUrl="/admin/api/lead-log";
const socialLeadId=t=>String(t.socialId||t.id);
const socialGroup=t=>t.kind==="instagram"?"Instagram":"Facebook";
const socialDestination=(t,task)=>task?.type==="comment"?approvedPost(task.post):approvedProfile(t.profiles?.[socialGroup(t).toLowerCase()],socialGroup(t));
const socialKey=t=>t.kind+":"+socialLeadId(t);
const socialCache=new Map();
let socialView=0, socialBoardNeedsRefresh=false;
const completionSoundKey="practice-admin:completion-sound";
let soundPreference=true, completionAudio;
function completionSoundEnabled(){
 try{const stored=window.localStorage?.getItem(completionSoundKey);if(stored!==null&&stored!==undefined)soundPreference=stored!=="off";}catch{}
 return soundPreference;
}
function setCompletionSound(enabled){
 soundPreference=enabled;
 try{window.localStorage?.setItem(completionSoundKey,enabled?"on":"off");}catch{}
}
function prepareCompletionSound(){
 if(!completionSoundEnabled())return null;
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return null;
  if(!completionAudio||completionAudio.state==="closed")completionAudio=new Audio();
  // Unlock during the click, but make no sound until the new receipt is saved.
  if(completionAudio.state!=="running")completionAudio.resume()?.catch(()=>{});
  return completionAudio;
 }catch{return null;}
}
function playCompletionSound(audio){
 if(!audio||audio.state!=="running"||!completionSoundEnabled())return;
 try{
  const tone=audio.createOscillator(),volume=audio.createGain(),at=audio.currentTime;
  tone.type="sine";
  tone.frequency.setValueAtTime(460,at);
  tone.frequency.exponentialRampToValueAtTime(260,at+.052);
  volume.gain.setValueAtTime(.0001,at);
  volume.gain.exponentialRampToValueAtTime(.052,at+.005);
  volume.gain.exponentialRampToValueAtTime(.0001,at+.065);
  tone.connect(volume);volume.connect(audio.destination);
  tone.onended=()=>{tone.disconnect();volume.disconnect();};
  tone.start(at);tone.stop(at+.07);
 }catch{} // Audio never blocks completion or next-card navigation.
}
const socialGet=t=>fetch(socialLogUrl+"?kind="+encodeURIComponent(t.kind)+"&id="+encodeURIComponent(socialLeadId(t)),{cache:"no-store"}).then(r=>r.ok?r.json():null,()=>null);
function openSocialTarget(url){if(url)window.open(url,"_blank","noopener,noreferrer");}
function copySocialDraft(ta,button,destination,feedback){
 // Open in the same user gesture; clipboard completion never mutates CRM state.
 let result;
 const fallback=()=>{ta.focus();ta.select();try{return document.execCommand("copy");}catch{return false;}};
 try{result=navigator.clipboard?.writeText(ta.value);}catch{}
 openSocialTarget(destination?.url);
 const show=ok=>{feedback.textContent=ok?"Copied":"Select and copy the draft manually.";};
 if(result)result.then(()=>show(true),()=>show(fallback()));else show(fallback());
}
const stageNames={cold:"Cold leads",new:"New - warm website leads",engaged:"Engaged",social:"Liked or commented",contacted:"Contacted",liked:"Liked + followed",commented:"Commented",dmed:"Contacted",followed_up:"Followed up",replied:"Replied",checkout:"Checkout started",paid:"Paid",closed:"Not moving forward",not_now:"Not moving forward",booked:"Booked",client:"Client"};
function presentSocialDrawer(t,card,opener,{d,x,bar,fromList}){
 const myView=++socialView, isCurrent=()=>d.open&&myView===socialView;
 const right=el("div","","kanban-lead-details social-lead-details"),wrap=el("div","","kanban-drawer-layout");
 const badge=t.kind==="instagram"&&t.stage==="new"?"New":stageNames[t.stage];if(badge)bar.append(el("span",badge,"social-stage"),x);
 right.append(bar,el("p",socialGroup(t),"social-network"));
 const slot=typeof window!=="undefined"?window.crmSlotOutreach:null;
 slot?.selected(t,right);
 const work=el("div","","social-work"),variants=el("details","","social-variants"),detail=el("details","","social-details");
 const feedback=el("p","","social-complete-note");feedback.setAttribute("role","status");
 right.append(work,feedback,variants,detail);wrap.append(right);d.append(wrap);
 let movedToContacted=false;
 const toggle=card.querySelector(fromList?"[data-task-open]":"[data-kanban-toggle]");
 const container=card.closest?.(fromList?".lead-table-wrap":".pipe-board");
 const scroll=container?[container.scrollLeft,container.scrollTop]:null,page=[window.scrollX,window.scrollY];
 toggle?.setAttribute("aria-current","true");
 let pending=false;const drafts=new Map();
 const slotTask=slot?.task(t), choices=slotTask?[{id:slotTask,type:"dm",label:"Opening invite",text:slot.draft(t)}]:socialLeadChoices(t);
 let recorded=socialCache.get(socialKey(t))||null,completed=new Set(recorded?.completedTasks||[]);
 let selected=choices.find(c=>!completed.has(c.id))||null, edited=false;
 const soundOption=el("label","","social-sound-option"),soundToggle=el("input");
 soundToggle.type="checkbox";soundToggle.checked=completionSoundEnabled();
 soundToggle.addEventListener("change",()=>setCompletionSound(soundToggle.checked));
 soundOption.append(soundToggle,el("span","Completion sound"));
 const manual=el("details");manual.append(el("summary","Log activity"));
 const logState=el("p");logState.setAttribute("role","status");
 for(const [channel,label] of [["dm","Log DM"],["call","Log call"],["text","Log text"],["email","Log email"]]){
  manual.append(makeButton(label,async function(){
   if(this.disabled)return;this.disabled=true;
   try{const r=await fetch(socialLogUrl,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({kind:t.kind,id:socialLeadId(t),channel,note:"Logged by hand"})});
    if(!r.ok)throw Error("Not saved");recorded=await r.json();socialCache.set(socialKey(t),recorded);logState.textContent="Logged";renderDetails();
   }catch{logState.textContent="Not logged";}finally{this.disabled=false;}
  }));
 }
 manual.append(logState);
 const cloned=card.querySelector("[data-kanban-content]")?.content.cloneNode(true);
 const stageSelector=".pipe-move:not([data-lead-archive-form])",archiveSelector="[data-lead-archive-form]";
 const stage=fromList?card.querySelector(stageSelector)?.cloneNode(true):cloned?.querySelector(stageSelector);
 const archive=fromList?card.querySelector(archiveSelector)?.cloneNode(true):cloned?.querySelector(archiveSelector);
 const booking=cloned?.querySelector(".pipe-card-history,[data-kanban-booking]");
 const restore=()=>{
   d.close();toggle?.removeAttribute("aria-current");opener?.focus({preventScroll:true});
   if(scroll){[container.scrollLeft,container.scrollTop]=scroll;}
   if(typeof window.scrollTo==="function"&&Number.isFinite(page[0])&&Number.isFinite(page[1])&&(page[0]!==window.scrollX||page[1]!==window.scrollY))window.scrollTo(...page);
 };
 exitDrawer=()=>{if(pending){feedback.textContent="Finishing…";return;}restore();if(socialBoardNeedsRefresh)window.location.reload();};
 function renderDetails(){
  detail.replaceChildren();detail.append(el("summary","Details & history"));
  if(t.email||t.phone){const block=el("div");block.append(el("h3","Contact"));if(t.email)block.append(el("p",t.email));if(t.phone)block.append(el("p",t.phone));detail.append(block);}
  else detail.append(el("p","No phone or email saved.","task-why"));
  if(fromList)detail.append(contactEditForm(t));
  const profile=socialDestination(t,null);
  if(profile){const link=el("a","Open saved profile ↗");link.href=profile.url;link.target="_blank";link.rel="noopener noreferrer";detail.append(link);}
  else detail.append(el("p","No direct "+socialGroup(t)+" profile saved.","task-why"));
  if(booking)detail.append(booking);
  else if(t.history?.length){const h=el("ul");for(const item of t.history.filter(Boolean))h.append(el("li",item,"social-history-entry"));detail.append(h);}
  if(recorded?.log?.length){const log=el("ol");for(const row of recorded.log.slice(0,15)){const dt=new Date(row.at);log.append(el("li",row.channel+" · "+(isNaN(dt)?row.at:dt.toLocaleDateString())+(row.note?" · "+row.note:""),"social-history-entry"));}detail.append(el("h3","Activity"),log);}
  else if(recorded)detail.append(el("p","No outreach logged yet.","task-why"));
  detail.append(manual,soundOption);
  if(stage||archive){const controls=el("div");controls.append(el("h3","Stage"));if(stage)controls.append(stage);if(archive)controls.append(archive);detail.append(controls);}
  detail.hidden=detail.children.length<=1;
 }
 async function nextLead(){
   const queue=slotTask&&slot?.queue(t);
   if(queue){
    for(const candidate of queue){
     if(kanbanSocial(candidate)){
      if(!candidate.socialAvailable)continue;
      const data=socialCache.get(socialKey(candidate))||await socialGet(candidate);
      if(!data)throw Error("Could not check next lead");
      socialCache.set(socialKey(candidate),data);if(data.completedTasks?.includes(slotTask))continue;
     }
     if(!await slot.prepareNext(t,candidate))throw Error("Opening unavailable");
     return {click:()=>slot.openCandidate(candidate)};
    }
    return null;
   }
   const cards=[...(container||document).querySelectorAll("[data-task]")].filter(c=>!c.hidden&&!c.closest?.("[hidden]"));
   const i=cards.indexOf(card);if(i<0)return null;
   for(const other of cards.slice(i+1)){
    const model=getCardTask(other),trigger=other.querySelector("[data-kanban-toggle],[data-task-open]");
    if(!model||!trigger||!kanbanSocial(model)||socialGroup(model)!==socialGroup(t)||socialKey(model)===socialKey(t))continue;
    const options=socialLeadChoices(model);if(!options.length)continue;
    const data=socialCache.get(socialKey(model))||await socialGet(model);
    if(!data)throw Error("Could not check next lead");
    socialCache.set(socialKey(model),data);
    if(options.some(item=>!data.completedTasks?.includes(item.id)))return trigger;
   }
   return null;
 }
 function render(){
  work.replaceChildren();variants.replaceChildren();
  const others=choices.filter(c=>c.id!==selected?.id&&!completed.has(c.id));
  variants.hidden=!others.length;
  if(others.length){variants.append(el("summary","Other drafts ("+others.length+")"));for(const item of others){
    const label=item.type==="comment"?"Comment "+item.id.slice(-1):item.label;
    variants.append(makeButton(label,()=>{if(pending)return;edited=true;selected=item;variants.open=false;feedback.textContent="";render();work.querySelector("textarea")?.focus({preventScroll:true});}));
  }}
  if(!selected){
   const profile=socialDestination(t,null);
   const earlyInstagram=t.kind==="instagram"&&["new","liked","commented"].includes(t.stage)&&!movedToContacted;
   const needsMove=earlyInstagram&&completed.has("dm");
   work.append(el("p",needsMove?"DM already logged. Move this lead to Contacted.":earlyInstagram?"No DM draft yet.":choices.length?"Outreach complete.":"No draft yet."));
   if(needsMove&&stage)work.append(makeButton("Move to Contacted",()=>{
    const select=stage.querySelector("select");if(!select)return;
    select.value=[...select.options].some(o=>o.value==="contacted")?"contacted":"dmed";
    if(!select.value)return;
    detail.open=true;
    stage.requestSubmit();
   },"social-complete"));
   if(profile&&!choices.length){const a=el("a","Open "+socialGroup(t)+" profile ↗","social-profile");a.href=profile.url;a.target="_blank";a.rel="noopener noreferrer";work.append(a);}
   return;
  }
  const item=selected,destination=socialDestination(t,item),ta=el("textarea");ta.id="social-lead-draft";ta.rows=4;ta.value=drafts.get(item.id)??item.text;
  ta.addEventListener("input",()=>{edited=true;drafts.set(item.id,ta.value);});
  const lab=el("label",item.label);lab.htmlFor=ta.id;work.append(lab);
  if(item.type==="comment"&&destination)work.append(el("p","Instagram post · "+destination.id));
  work.append(ta);
  const label=item.type==="comment"?(destination?"Copy comment & open post ↗":"Copy comment"):(destination?"Copy DM & open profile ↗":"Copy DM");
  const copy=makeButton(label,()=>{edited=true;copySocialDraft(ta,copy,destination,feedback);},"social-copy");
  const done=makeButton("Complete & Next →",async ()=>{
   if(pending||completed.has(item.id))return;
   if(slotTask&&slot?.task(t)!==slotTask){feedback.textContent="That opening was cleared. Reopen the lead for its usual draft.";return;}
   pending=true;done.disabled=true;done.textContent="Completing…";feedback.textContent="";
   const audio=prepareCompletionSound();
   try{
    const r=await fetch(socialLogUrl,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({action:"social-complete",kind:t.kind,id:socialLeadId(t),task:item.id})});
    const data=r.ok?await r.json():null;
    if(!data?.completedTasks?.includes(item.id)){feedback.textContent="Could not mark complete. Try again.";return;}
    recorded=data;socialCache.set(socialKey(t),data);completed=new Set(data.completedTasks);
    if(data.movedToContacted){movedToContacted=true;socialBoardNeedsRefresh=true;}
    feedback.textContent=movedToContacted?"Moved to Contacted ✓":"Completed ✓";
    if(data.completed===true){
     if(typeof Event!=="undefined")window.dispatchEvent?.(new Event("crm-revenue-action"));
     if(isCurrent())playCompletionSound(audio);
    }
    const next=await nextLead();
    if(!isCurrent())return;
    if(next){restore();next.click();const note=document.querySelector("dialog[open] .social-complete-note");if(note)note.textContent="Previous task completed ✓";}
    else{selected=choices.find(c=>!completed.has(c.id))||null;renderDetails();render();feedback.textContent=movedToContacted?"Moved to Contacted ✓":"Completed ✓ No later lead in this view.";}
   }catch{feedback.textContent=completed.has(item.id)?"Completed. Open the next lead from the board.":"Could not mark complete. Try again.";}
   finally{pending=false;done.disabled=completed.has(item.id);done.textContent=done.disabled?"Completed ✓":"Complete & Next →";}
  },"social-complete");
  work.append(copy,done);
 }
 renderDetails();render();d.showModal();x.focus({preventScroll:true});
 socialGet(t).then(data=>{
  if(!data||!isCurrent()||pending)return;recorded=data;socialCache.set(socialKey(t),data);completed=new Set(data.completedTasks||[]);
  if(!edited){const next=choices.find(c=>!completed.has(c.id))||null;if(next?.id!==selected?.id){selected=next;render();}}
  if(!detail.open)renderDetails();
 },()=>{});
}
`;
