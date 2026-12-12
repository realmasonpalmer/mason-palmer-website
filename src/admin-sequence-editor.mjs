import {sequenceEmailClientSource, sequenceEmailDrawSource, sequenceEmailEditorClientSource, sequenceEmailCss} from "./admin-sequence-email.mjs";
import {setupSequenceAutosave} from "./sequence-autosave-ui.mjs";
import {sequenceAppointmentTypes, sequencePipelines, sequencePreviewClientSource, sequenceTriggerLimit} from "./admin-sequence-drafts.mjs";

const path = "/admin/automations/sequences";
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;",
})[c]);
const triggers = {
  booking_confirmed:"Booking confirmed",appointment_rescheduled:"Appointment rescheduled",
  appointment_canceled:"Appointment canceled",appointment_completed:"Appointment completed",
  lead_created:"Lead created",lead_stage_entered:"Enters a stage",
};
const types={email:"Email",wait:"Wait",sms:"Text",call:"Call task",tag:"Add tag"};
const nameOf=draft=>draft?.name||"Untitled sequence";
function triggerOf(row){
  const branches=Array.isArray(row.triggers)?row.triggers:[row];
  if(branches.length>1)return branches.length+" triggers";
  row=branches[0]??{};
  const key=row.trigger||row.trigger_key, p=sequencePipelines[row.pipeline], stage=p?.stages.find(([key])=>key===row.stage)?.[1];
  if(key==="booking_confirmed"&&row.appointmentType)return triggers[key]+" · "+sequenceAppointmentTypes[row.appointmentType];
  return key==="lead_stage_entered"&&p&&stage?p.label+" → "+stage:triggers[key]||"—";
}
const noticeOf=notice=>notice?`<p role="status" class="seq-notice">${esc(notice)}</p>`:"";

export function renderSequenceList({drafts=[],notice}={}){
  return `<section class="seq-page seq-list">
  <header class="seq-head"><h1>Sequences</h1><a class="seq-primary" href="${path}?new=1">New sequence</a></header>
  ${noticeOf(notice)}
  ${drafts.length?`<div class="seq-table-wrap"><table aria-label="Saved sequence drafts"><thead><tr><th scope="col">Name</th><th scope="col">Trigger</th><th scope="col">Steps</th><th scope="col">Status</th></tr></thead><tbody>
    ${drafts.map(row=>`<tr><th scope="row"><a href="${path}?id=${esc(encodeURIComponent(row.id))}">${esc(nameOf(row))}</a></th><td>${esc(triggerOf(row))}</td><td>${Number.isSafeInteger(row.stepCount)?row.stepCount:Number.isSafeInteger(row.step_count)?row.step_count:Array.isArray(row.steps)?row.steps.length:"—"}</td><td><span class="seq-badge">Draft</span></td></tr>`).join("")}
  </tbody></table></div>`:`<p class="seq-empty">Build your first follow-up.</p>`}
  </section>`;
}

export function renderSequenceEditor({drafts=[],draft,proof,notice}={}){
  if(!draft)return renderSequenceList({drafts,notice});
  return `<section class="seq-page seq-builder">
   <form id="sequence-editor" method="post" action="${path}">
    <input type="hidden" name="proof" value="${esc(proof)}">
    <input type="hidden" name="draft" value="${esc(JSON.stringify(draft))}">
    <header class="seq-editor-top">
     <a class="seq-back" href="${path}">‹ Sequences</a>
     <div class="seq-head seq-editor-heading">
      <div class="seq-identity"><h1><label class="seq-visually-hidden" for="sequence-name">Sequence name</label><input id="sequence-name" value="${esc(draft.name||"")}" placeholder="Sequence name" maxlength="100" autocomplete="off" required></h1><span class="seq-badge">Draft</span></div>
      <div class="seq-actions"><span id="sequence-save-status" class="seq-save-status" role="status" aria-live="polite"></span><button type="button" id="sequence-preview" class="seq-secondary" disabled>Preview run</button><button type="submit" id="sequence-save" class="seq-primary" disabled>Save draft</button></div>
     </div>
    </header>
    ${noticeOf(notice)}
    <p id="sequence-status" class="seq-status" role="status" aria-live="polite"></p>
    <noscript><p>Enable JavaScript to edit this sequence.</p></noscript>
    <div class="seq-workspace" id="sequence-workspace" hidden>
     <div class="seq-canvas"><div class="seq-workflow-copy"><h2>Workflow</h2><p>One step at a time.</p></div><div id="sequence-flow" class="seq-flow"></div></div>
     <aside class="seq-panel" id="sequence-panel" aria-labelledby="sequence-panel-title" hidden>
      <div class="seq-panel-inner">
       <header class="seq-panel-head"><h2 id="sequence-panel-title" tabindex="-1"></h2><button type="button" id="sequence-close" class="seq-icon" aria-label="Close editor">×</button></header>
       <div id="sequence-panel-content"></div>
      </div>
     </aside>
    </div>
    <div class="seq-email-workspace" id="sequence-rich-email" aria-label="Email drafting workspace" hidden></div>
   </form>
  </section>`;
}

export const sequenceEditorCss = `
.seq-page,.seq-page *{box-sizing:border-box}
.seq-page{background:#fdfaf4;border:1px solid #ded5c7;border-radius:16px;padding:0;max-width:1370px;margin:0 auto;color:#292622;overflow:hidden}
.seq-builder{overflow:clip}
.seq-page [hidden]{display:none!important}
.seq-page button,.seq-page input,.seq-page textarea,.seq-page select{font:inherit}
.seq-page button{cursor:pointer}.seq-page button:disabled{cursor:default;opacity:.55}
.seq-head,.seq-identity,.seq-actions,.seq-panel-head{display:flex;align-items:center;gap:.75rem}.seq-head,.seq-panel-head{justify-content:space-between}
.seq-head h1{line-height:1.2;font-size:clamp(1.55rem,3.7vw,2.15rem);margin:0;min-width:0}
.seq-list .seq-head{padding:1.45rem 1.6rem}
.seq-primary,.seq-secondary{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.53rem .95rem;border-radius:9px;font-weight:650!important;line-height:1.2;text-decoration:none;white-space:nowrap;border:1px solid #bbaa94}
.seq-primary{background:#292622;color:#fffdfa;border-color:#292622}.seq-primary:hover:not(:disabled){background:#403933;border-color:#403933}
.seq-secondary{background:#fffdfa;color:#322c26}.seq-secondary:hover:not(:disabled){background:#f5eee3}
.seq-list .seq-empty{margin:0;border-top:1px solid #ded5c7;padding:1.6rem;color:#65594d}
.seq-table-wrap{overflow-x:auto;padding:0 1.6rem 1.6rem}.seq-table-wrap table{min-width:34rem}
.seq-table-wrap a,.seq-back{color:#574937;text-underline-offset:.2em}.seq-back{display:inline-flex;align-items:center;min-height:40px;text-decoration:none;font-weight:620;font-size:.91rem}
.seq-editor-top{border-bottom:1px solid #ded5c7;padding:.55rem 1.5rem 1rem}
.seq-identity{flex:1;min-width:0}.seq-identity h1{width:min(100%,27rem)}
.seq-identity input{border:1px solid transparent;border-radius:8px;background:transparent;color:inherit;width:100%;padding:.27rem .37rem;margin-left:-.38rem;font-size:inherit;font-weight:720;min-height:44px}
.seq-identity input:hover{border-color:#d5c3ac}.seq-identity input:focus{background:#fffdfa;border-color:#9c7950}
.seq-badge{color:#5f4b36;font-size:.76rem;font-weight:650;border-radius:8px;background:#ebdecb;padding:.3rem .57rem;white-space:nowrap}
.seq-notice,.seq-status:not(:empty){margin:.75rem 1.5rem;background:#f1e9dd;padding:.55rem .8rem;border-radius:8px;color:#544431;font-size:.89rem}.seq-status:empty{margin:0}
.seq-workspace{display:grid;grid-template-columns:minmax(0,1fr);align-items:stretch;min-height:32rem}
.seq-workspace:has(.seq-panel:not([hidden])){grid-template-columns:minmax(0,1fr) minmax(18rem,24rem)}
.seq-canvas{padding:1.1rem 1.5rem 2rem;min-width:0}.seq-workflow-copy h2,.seq-card-kicker{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:#6d5842;font-weight:720;margin:0}
.seq-workflow-copy p{color:#65594d;margin:.35rem 0 1rem}.seq-flow{width:min(100%,35rem);margin:auto}
.seq-start{background:#f8efe3;border:1px solid #ded5c7;border-radius:12px;padding:.67rem}
.seq-start>p{margin:0 0 .45rem .2rem}.seq-branches{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(10rem,100%),1fr));gap:.5rem}
.seq-branches .seq-card{padding:.59rem .74rem;min-height:55px}
.seq-branches .seq-trigger-add{border-style:dashed;background:transparent;color:#624b35;font-weight:650;text-align:center}
.seq-branches .seq-trigger-add:hover{background:#fffdfa;border-color:#a67640}.seq-trigger-remove{margin:.26rem 0}
.seq-fan-in{font-size:.75rem;text-align:center;position:relative;padding:.65rem 0 0;color:#685a4c;margin:0}
.seq-fan-in::before{content:"";position:absolute;left:50%;top:0;height:.55rem;border-left:1px solid #d8cbb9}
.seq-flow-list{width:min(100%,29rem);list-style:none;margin:0 auto;padding:0}.seq-node{position:relative}.seq-card{display:block;width:100%;text-align:left;padding:.63rem 3rem .63rem .83rem;min-height:63px;border:1px solid #d8cbb9;background:#fffdfa;color:#292622;border-radius:10px}
.seq-card:hover,.seq-card[aria-expanded=true]{background:#fbf4e9;border-color:#a67640}.seq-card strong,.seq-card small,.seq-card-kicker{display:block}.seq-card strong{font-size:1rem;line-height:1.25;margin:.1rem 0 .08rem;overflow-wrap:anywhere}
.seq-card small{color:#65594d;font-size:.81rem;line-height:1.35;overflow-wrap:anywhere}.seq-flow-add{display:grid;place-items:center;position:relative;min-height:37px}
.seq-flow-add:before{content:"";position:absolute;inset:0 auto;border-left:1px solid #d8cbb9;pointer-events:none}.seq-flow-add button{position:relative;border-radius:99px;width:36px;min-height:36px;padding:0;background:#fffdfa;border:1px solid #d8cbb9;color:#5f4a32;font-weight:650;font-size:1.12rem;line-height:1}
.seq-flow-add button:hover{background:#f2e7d7}.seq-menu{position:absolute;right:.24rem;top:.28rem;z-index:1}
.seq-menu summary{cursor:pointer;min-width:40px;min-height:40px;display:grid;place-items:center;font-size:1.12rem;list-style:none;color:#584a3b;border-radius:7px}
.seq-menu summary::-webkit-details-marker{display:none}.seq-menu summary:hover,.seq-menu[open] summary{background:#f0e7d9}
.seq-menu ul{position:absolute;right:0;min-width:9rem;background:#fffdfa;list-style:none;margin:0;padding:.27rem;border-radius:9px;border:1px solid #d8cbb9}
.seq-menu button{display:block;width:100%;border:0;text-align:left;background:transparent;color:#292622;padding:.36rem .5rem;min-height:38px;white-space:nowrap}.seq-menu button:hover:not(:disabled){background:#f2e7d7}
.seq-panel{border-left:1px solid #ded5c7;padding:1.1rem 1.35rem 1.5rem;min-width:0;background:#fdfaf4}
.seq-panel-inner{position:sticky;top:.75rem;display:flex;flex-direction:column;max-height:calc(100dvh - 1.5rem)}
#sequence-panel-content{min-height:0;overflow-y:auto;padding:0 .2rem;margin:0 -.2rem}
.seq-panel-head{flex:none}
.seq-panel-head h2{margin:0;font-size:1.31rem}.seq-panel-head{margin:0 0 .45rem}.seq-icon{min-width:44px;min-height:44px;border:0;border-radius:8px;background:transparent;color:#685542;font-size:1.3rem!important;padding:.3rem}
.seq-icon:hover{background:#f1e9dc}.seq-panel p{font-size:.87rem;color:#635748;margin:.24rem 0 .9rem;overflow-wrap:anywhere}
.seq-fields label{display:grid;gap:.3rem;font-weight:630;font-size:.84rem;margin:.65rem 0;color:#5c4d3d}
.seq-fields :is(input,select,textarea),.seq-preview select{display:block;width:100%;min-height:44px;background:#fffdfa;border:1px solid #cfbca4;border-radius:8px;padding:.5rem .63rem;color:#292622}
.seq-fields textarea{min-height:7rem;resize:vertical;line-height:1.4}.seq-fields .seq-split{display:grid;grid-template-columns:1fr 1fr;gap:.7rem}.seq-panel-copy{border-top:1px solid #ded5c7;padding-top:.85rem;margin-top:1.15rem}
.seq-panel-copy strong{font-size:.93rem}.seq-card-options{display:grid;gap:.55rem}.seq-card-options button{display:block;width:100%;text-align:left}.seq-draft-note{background:#f1e8db;border-radius:8px;padding:.62rem .74rem!important;margin-top:1.15rem!important;color:#624b35!important}
.seq-timeline{padding:0;list-style:none}.seq-timeline li{padding:.65rem .42rem .6rem .7rem;margin:0 0 .45rem;border-left:2px solid #977754;background:#faf3e7;border-radius:0 7px 7px 0}
.seq-timeline li[data-state="skipped"],.seq-timeline li[data-state="stopped"]{border-left-color:#b1a79a;background:#f5f1e9}.seq-timeline li p{margin:.22rem 0 0;white-space:pre-wrap}.seq-timeline time{display:block;color:#685849;font-size:.75rem}.seq-timeline strong{font-size:.88rem}
.seq-exit-group{margin:.9rem 0;display:grid;gap:.45rem}.seq-exit-card{border-left:3px solid #a28360}.seq-enrollment-link{margin-top:.75rem}.seq-enroll-option{margin:.5rem 0 1rem}.seq-enroll-option label{display:flex;flex-direction:row-reverse;justify-content:space-between;gap:.5rem;font-weight:650}.seq-enroll-option p{margin:.25rem 0;color:#675b4e;font-size:.83rem}
.seq-save-status{color:#6c6052;font-size:.8rem;align-self:center;max-width:15rem}.seq-save-status:empty{display:none}
.seq-visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;clip:rect(0,0,0,0);overflow:hidden;white-space:nowrap}
@media(max-width:880px){.seq-workspace:has(.seq-panel:not([hidden])){grid-template-columns:minmax(0,1fr) minmax(15rem,19rem)}.seq-panel,.seq-canvas{padding-inline:1rem}}
@media(max-width:670px){.seq-editor-top,.seq-list .seq-head{padding-inline:1rem}.seq-editor-heading{align-items:flex-start;flex-direction:column}.seq-identity{width:100%}.seq-actions{width:100%}.seq-actions>*{flex:1}.seq-workspace:has(.seq-panel:not([hidden])){grid-template-columns:1fr}.seq-panel{grid-row:1;border-left:0;border-bottom:1px solid #ded5c7}.seq-workspace:has(.seq-panel:not([hidden])) .seq-canvas{grid-row:2}.seq-status:not(:empty){margin-inline:1rem}}
@media(max-width:670px){
 .seq-panel-inner{position:static;max-height:none}
 .seq-panel[data-mode=add]{position:fixed;inset:auto 0 0;z-index:6;border:1px solid #ded5c7;border-radius:16px 16px 0 0;box-shadow:0 -4px 24px #29262222;padding-bottom:calc(.9rem + env(safe-area-inset-bottom,0px))}
 .seq-panel[data-mode=add] .seq-panel-inner{max-height:calc(55dvh - 2rem - env(safe-area-inset-bottom,0px))}
 .seq-workspace:has(.seq-panel[data-mode=add]:not([hidden])) .seq-canvas{grid-row:auto;padding-bottom:calc(55dvh + 2rem)}
}
`+sequenceEmailCss;

function initSequenceEditor(triggers,types,pipelines,buildSequencePreview,maxTriggers,appointmentTypes,emailHelpers,drawEmail,mountEmail,setupSequenceAutosave){
  const form=document.getElementById("sequence-editor");
  if(!form)return;
  const q=id=>document.getElementById("sequence-"+id), payload=form.elements.namedItem("draft");
  let data;try{data=JSON.parse(payload.value);}catch{return;}
  if(!data||!Array.isArray(data.steps))return;
  const name=q("name"),flow=q("flow"),panel=q("panel"),title=q("panel-title"),content=q("panel-content"),status=q("status"),save=q("save"),previewButton=q("preview");
  const richWorkspace=q("rich-email"),normalWorkspace=q("workspace");
  const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(text,fn,cls)=>{const n=node("button",text,cls);n.type="button";n.addEventListener("click",fn);return n;};
  const steps=data.steps.map(s=>({...s})), waits={minutes:43200,hours:720,days:30};
  const branches=Array.isArray(data.triggers)?data.triggers.map(b=>({...b})):
    data.trigger?[{trigger:data.trigger,...(data.trigger==="lead_stage_entered"?{pipeline:data.pipeline,stage:data.stage}:data.trigger==="booking_confirmed"&&data.appointmentType?{appointmentType:data.appointmentType}:{})}]:[];
  if(!branches.length)branches.push({trigger:""});
  const entry={firstBookingOnly:data.enrollment?.firstBookingOnly===true,noReentry:data.enrollment?.noReentry!==false};
  const exits=(data.enrollment?.exitTriggers||[]).map(x=>({...x}));
  const exitTypes=Object.assign({lead_replied:"Lead replies",lead_archived:"Lead is archived"},triggers);
  const settings=()=>entry.firstBookingOnly||!entry.noReentry||exits.length?{enrollment:{...entry,...(exits.length?{exitTriggers:exits}:{})}}:{};
  let state=null,changed=false,previewCase="eligible",previewBranch=0,menu=null,previousOpen=null;
  const say=msg=>{status.textContent=msg;};
  const snapshot=()=>({id:data.id,revision:data.revision,name:name.value.trim(),triggers:branches,steps,...settings()});
  const proof=form.elements.namedItem("proof"), saveStatus=q("save-status");
  const auto=proof&&saveStatus?setupSequenceAutosave({
    snapshot,proof:()=>proof.value,apply:out=>{data.revision=out.revision;proof.value=out.proof;},
    status:saveStatus,disable:value=>{save.disabled=value;},
    fetcher:(...args)=>fetch(...args),replace:url=>{if(location.pathname==="/admin/automations/sequences"&&new URLSearchParams(location.search).get("new")==="1")history.replaceState(null,"",url);},
    set:(fn,delay)=>setTimeout(fn,delay),clear:id=>clearTimeout(id),
  }):null;
  const touch=()=>{if(auto)auto.touch();else{changed=true;say("Unsaved changes");}};
  const triggerText=b=>triggers[b?.trigger]||"Choose a trigger";
  const stageText=b=>{
    const p=pipelines[b?.pipeline],stage=p?.stages.find(([k])=>k===b?.stage)?.[1];
    return p?.label&&stage?p.label+" → "+stage:"Choose a pipeline and stage";
  };
  const appointmentText=b=>appointmentTypes[b?.appointmentType]||"Any appointment";
  const branchDetail=b=>b?.trigger==="lead_stage_entered"?stageText(b):b?.trigger==="booking_confirmed"?appointmentText(b):"";
  const branchLabel=(b,labels=triggers)=>b?.trigger==="lead_stage_entered"?stageText(b):[labels[b?.trigger],b?.appointmentType?appointmentText(b):""].filter(Boolean).join(" · ");
  const validBranch=(b,labels=triggers)=>Object.hasOwn(labels,b?.trigger)&&
    (b.trigger!=="lead_stage_entered"||pipelines[b.pipeline]?.stages.some(([k])=>k===b.stage));
  const branchKey=i=>i===0?"trigger":"trigger-"+i;
  const editBranch=i=>open({mode:"trigger",key:branchKey(i),index:i});
  function removeBranch(i){
    const removed=branches.splice(i,1)[0];if(!removed)return;
    if(!branches.length)branches.push({trigger:""});
    previewBranch=previewBranch>i?previewBranch-1:Math.min(previewBranch,branches.length-1);
    state=null;panel.hidden=true;touch();renderFlow();
    focus(locate(branchKey(Math.min(i,branches.length-1))));say("Trigger removed from this draft.");
    const undo=button("Undo",()=>{
      if(branches.length===1&&!branches[0].trigger)branches[0]=removed;
      else if(branches.length<maxTriggers)branches.splice(i,0,removed);
      touch();renderFlow();focus(locate(branchKey(i)));say("Trigger restored.");
    },"seq-secondary");
    status.append(document.createTextNode(" "),undo);
  }
  const waitLabel=s=>s.amount?"Wait "+s.amount+" "+(s.amount===1?String(s.unit).replace(/s$/,""):s.unit):"Set a wait";
  function short(s,max=75){const t=String(s||"").replace(/\s+/g," ").trim();return t.length>max?t.slice(0,max-1)+"…":t;}
  function caption(s){
    if(s.type==="wait")return [waitLabel(s),"Then continue if they haven’t replied or booked."];
    if(s.type==="email")return ["Send email",s.subject?"Subject: "+short(s.subject):"Add a subject and message."];
    if(s.type==="sms")return ["Send a follow-up text",s.body?short(s.body):"Only if the contact opted in."];
    if(s.type==="tag")return ["Add tag",s.tag?short(s.tag):"Choose a tag for the lead or client."];
    return ["Create a call task",s.note?short(s.note):"Manual task. No automatic dialing."];
  }
  const locate=key=>flow.querySelector('[data-sequence-open="'+key+'"]');
  const focus=target=>target?.focus({preventScroll:true});
  function closePanel(){
    const key=state?.key||previousOpen;
    state=null;panel.hidden=true;renderFlow();focus(key==="preview"?previewButton:locate(key)||locate("trigger"));
  }
  function open(opts,focusFirst=true){
    if(state?.mode==="email")closeEmail();
    state=opts;previousOpen=opts.key;panel.dataset.mode=opts.mode;renderFlow();renderPanel();
    panel.hidden=false;
    if(focusFirst){
      focus(title);
      if(opts.mode!=="add"&&window.matchMedia?.("(max-width: 670px)").matches)panel.scrollIntoView({block:"start",behavior:"instant"});
    }
  }
  function closeEmail(){
    if(state?.mode!=="email")return;
    const key=state.key;state=null;richWorkspace.hidden=true;richWorkspace.replaceChildren();normalWorkspace.hidden=false;
    renderFlow();focus(locate(key));
  }
  function chooseStep(i){
    if(steps[i]?.type!=="email"){open({mode:"step",index:i,key:"step-"+i});return;}
    state={mode:"email",index:i,key:"step-"+i};previousOpen=state.key;
    panel.hidden=true;normalWorkspace.hidden=true;richWorkspace.hidden=false;
    mountEmail({root:richWorkspace,step:steps[i],onChange:touch,onBack:closeEmail,helpers:emailHelpers,drawEmail});
  }
  function addAt(i){open({mode:"add",index:i,key:"add-"+i});}
  const retain=()=>{if(state){renderPanel();panel.hidden=false;}else panel.hidden=true;};
  function changedOrder(indices,focusIndex,message){
    touch();
    if(state?.mode==="step"){
      const i=indices(state.index);state=i==null?null:{...state,index:i,key:"step-"+i};
    }else if(state?.mode==="add")state=null;
    renderFlow();retain();focus(locate(focusIndex)||locate("trigger"));say(message);
  }
  function move(i,j){[steps[i],steps[j]]=[steps[j],steps[i]];changedOrder(n=>n===i?j:n===j?i:n,"step-"+j,"Moved to step "+(j+1)+".");}
  function duplicate(i){
    if(steps.length>=16)return;
    steps.splice(i+1,0,JSON.parse(JSON.stringify(steps[i])));changedOrder(n=>n<=i?n:n+1,"step-"+(i+1),"Step duplicated.");
  }
  function remove(i){
    const removed=steps.splice(i,1)[0];if(!removed)return;
    changedOrder(n=>n===i?null:n<i?n:n-1,steps.length?"step-"+Math.min(i,steps.length-1):"add-0","Step removed from this draft.");
    const undo=button("Undo",()=>{
      if(steps.length>=16)return;
      steps.splice(i,0,removed);
      changedOrder(n=>n<i?n:n+1,"step-"+i,"Step restored.");
    },"seq-secondary");
    status.append(document.createTextNode(" "),undo);
  }
  function makeInsert(i){
    const wrap=node("div",null,"seq-flow-add"),b=button("+",()=>addAt(i));
    b.dataset.sequenceOpen="add-"+i;b.disabled=steps.length>=16&&exits.length>=maxTriggers;
    b.setAttribute("aria-label",i===steps.length?"Add step at end":"Insert before step "+(i+1));
    b.setAttribute("aria-expanded",String(state?.key===b.dataset.sequenceOpen));wrap.append(b);return wrap;
  }
  function renderFlow(){
    flow.replaceChildren();menu=null;
    const start=node("div",null,"seq-start");start.setAttribute("role","group");start.setAttribute("aria-label","Start triggers");
    start.append(node("p","Start","seq-card-kicker"));
    const incoming=node("div",null,"seq-branches");
    branches.forEach((branch,i)=>{
      const key=branchKey(i),trigger=button(null,()=>editBranch(i),"seq-card");
      trigger.dataset.sequenceOpen=key;trigger.setAttribute("aria-expanded",String(state?.key===key));
      trigger.setAttribute("aria-controls","sequence-panel");
      if(branches.length>1)trigger.append(node("span","Trigger "+(i+1),"seq-card-kicker"));
      trigger.append(node("strong",triggerText(branch)));
      if(branchDetail(branch))trigger.append(node("small",branchDetail(branch)));
      incoming.append(trigger);
    });
    if(validBranch(branches[0])&&branches.length<maxTriggers){
      const addTrigger=button("Add a trigger",()=>{
        if(branches.length>=maxTriggers)return;
        branches.push({trigger:""});touch();editBranch(branches.length-1);
      },"seq-card seq-trigger-add");
      addTrigger.dataset.sequenceOpen="add-trigger";incoming.append(addTrigger);
    }
    start.append(incoming);flow.append(start);
    if(branches.length>1)flow.append(node("p","Any trigger → One workflow","seq-fan-in"));
    const list=node("ol",null,"seq-flow-list");list.setAttribute("aria-label","Sequence steps");
    steps.forEach((s,i)=>{
      const item=node("li");item.append(makeInsert(i));
      const tile=node("div",null,"seq-node"),b=button(null,()=>chooseStep(i),"seq-card");
      b.dataset.sequenceOpen="step-"+i;b.setAttribute("aria-expanded",String(state?.key===b.dataset.sequenceOpen));
      const [headline,sub]=caption(s);
      b.append(node("span",String(i+1).padStart(2,"0")+" · "+types[s.type],"seq-card-kicker"),node("strong",headline),node("small",sub));
      const details=node("details",null,"seq-menu"),summary=node("summary","⋯");
      summary.setAttribute("aria-label","Actions for step "+(i+1));details.append(summary);
      details.addEventListener("toggle",()=>{if(details.open){if(menu&&menu!==details)menu.open=false;menu=details;}else if(menu===details)menu=null;});
      const options=node("ul");
      for(const [label,disabled,fn] of [["Move up",i===0,()=>move(i,i-1)],["Move down",i===steps.length-1,()=>move(i,i+1)],
        ["Duplicate",steps.length>=16,()=>duplicate(i)],["Remove",false,()=>remove(i)]]){
        const opt=node("li"),action=button(label,fn);action.disabled=disabled;opt.append(action);options.append(opt);
      }
      details.append(options);tile.append(b,details);item.append(tile);list.append(item);
    });
    flow.append(list,makeInsert(steps.length));
    if(exits.length){
      const exitGroup=node("div",null,"seq-exit-group");
      exitGroup.setAttribute("role","group");exitGroup.setAttribute("aria-label","Exit rules");
      exitGroup.append(node("p","Exit rules","seq-card-kicker"));
      for(const [i,e] of exits.entries()){
        const key="exit-"+i,card=button(null,()=>open({mode:"exit",key,index:i}),"seq-card seq-exit-card");
        card.dataset.sequenceOpen=key;card.append(node("strong",exitTypes[e.trigger]||"Choose an exit trigger"));
        if(branchDetail(e))card.append(node("small",branchDetail(e)));
        exitGroup.append(card);
      }
      flow.append(exitGroup);
    }
    const rules=button("Enrollment",()=>open({mode:"enrollment",key:"enrollment"}),"seq-secondary seq-enrollment-link");
    rules.dataset.sequenceOpen="enrollment";flow.append(rules);
  }
  function field(label,n){const wrap=node("label",label);wrap.append(n);return wrap;}
  function select(options,value,change){
    const n=node("select");
    for(const [k,label] of options){const opt=node("option",label);opt.value=k;n.append(opt);}
    n.value=value;n.addEventListener("change",()=>change(n.value));return n;
  }
  function input({value,max,type,rows,min,onInput}){
    const n=node(rows?"textarea":"input");
    if(type)n.type=type;if(rows)n.rows=rows;if(type==="number"){n.min=min||1;n.max=max;n.step="1";}else if(max)n.maxLength=max;
    n.value=value??"";n.addEventListener("input",()=>onInput(type==="number"?(n.value===""?null:n.valueAsNumber):n.value));return n;
  }
  function updateCard(i){
    const target=locate("step-"+i);
    if(target){const [headline,sub]=caption(steps[i]);target.querySelector("strong").textContent=headline;target.querySelector("small").textContent=sub;}
  }
  function entryCheckbox(label,key,help){
    const row=node("div",null,"seq-enroll-option"),control=node("input");control.type="checkbox";control.checked=entry[key];
    control.addEventListener("change",()=>{entry[key]=control.checked;touch();});
    row.append(field(label,control),node("p",help));return row;
  }
  function triggerFields(b,labels){
    const fields=node("div",null,"seq-fields");
    fields.append(field("Trigger",select([["","Choose a trigger"],...Object.entries(labels)],b.trigger,t=>{
      b.trigger=t;
      if(t!=="booking_confirmed")delete b.appointmentType;
      if(t!=="lead_stage_entered"){delete b.pipeline;delete b.stage;}
      else if(!pipelines[b.pipeline]){b.pipeline="";b.stage="";}
      touch();renderFlow();renderPanel();focus(content.querySelector("select"));
    })));
    if(b.trigger==="lead_stage_entered"){
      fields.append(field("Pipeline",select([["","Choose a pipeline"],...Object.entries(pipelines).map(([k,p])=>[k,p.label])],b.pipeline,p=>{
        b.pipeline=p;b.stage="";touch();renderFlow();renderPanel();focus(content.querySelectorAll("select")[1]);
      })));
      if(pipelines[b.pipeline])fields.append(field("Stage",select([["","Choose a stage"],...pipelines[b.pipeline].stages],b.stage,v=>{b.stage=v;touch();renderFlow();})));
    }
    if(b.trigger==="booking_confirmed"){
      fields.append(field("Appointment type",select([["","Any appointment"],...Object.entries(appointmentTypes)],b.appointmentType||"",type=>{
        if(type)b.appointmentType=type;else delete b.appointmentType;
        touch();renderFlow();
      })));
    }
    return fields;
  }
  function renderPanel(){
    content.replaceChildren();content.scrollTop=0;if(!state)return;
    if(state.mode==="trigger"){
      const i=state.index??0,b=branches[i];
      if(!b)return closePanel();
      title.textContent=branches.length>1?"Edit trigger "+(i+1):"Edit trigger";
      content.append(node("p",b.trigger==="lead_stage_entered"?"Start when a lead enters this stage.":"Choose one event that starts the workflow."));
      content.append(triggerFields(b,triggers));
      if(branches.length>1)content.append(button("Remove trigger",()=>removeBranch(i),"seq-secondary seq-trigger-remove"));
    }else if(state.mode==="enrollment"){
      title.textContent="Enrollment";
      content.append(
        entryCheckbox("First booking only","firstBookingOnly","Applies to Booking confirmed triggers. Later bookings do not start this sequence."),
        entryCheckbox("Lead cannot re-enter this sequence","noReentry","Applies across all start triggers, even after a lead exits.")
      );
    }else if(state.mode==="exit"){
      const i=state.index,b=exits[i];if(!b)return closePanel();
      title.textContent="Edit exit trigger";
      content.append(node("p","When this matches, remove the contact from this sequence and cancel pending steps."),triggerFields(b,exitTypes),
        button("Remove exit trigger",()=>{exits.splice(i,1);touch();closePanel();say("Exit trigger removed from this draft.");},"seq-secondary"));
    }else if(state.mode==="add"){
      title.textContent="Add a step";
      const options=node("div",null,"seq-card-options"),i=state.index;
      for(const [kind,label] of Object.entries(types)){const item=button(label,()=>{
       if(steps.length>=16)return;
       steps.splice(i,0,kind==="wait"?{type:"wait",amount:1,unit:"days"}:kind==="email"?{type:"email",subject:"",body:""}:kind==="call"?{type:"call",note:""}:kind==="tag"?{type:"tag",tag:""}:{type:"sms",body:""});
       touch();chooseStep(i);
      },"seq-secondary");item.disabled=steps.length>=16;options.append(item);}
      if(exits.length<maxTriggers)options.append(button("Exit trigger",()=>{
        const index=exits.length;exits.push({trigger:""});touch();open({mode:"exit",key:"exit-"+index,index});
      },"seq-secondary"));
      content.append(options);
    }else if(state.mode==="step"){
      const i=state.index,s=steps[i];if(!s)return closePanel();
      title.textContent="Edit "+types[s.type].toLowerCase();
      const fields=node("div",null,"seq-fields");
      const update=(key,value)=>{if(value===null&&key==="dueHours")delete s[key];else s[key]=value;touch();updateCard(i);};
      if(s.type==="wait"){
        const row=node("div",null,"seq-split"),amount=input({value:s.amount,type:"number",max:waits[s.unit],onInput:v=>update("amount",v)});
        row.append(field("Amount",amount),field("Unit",select(Object.keys(waits).map(x=>[x,x]),s.unit,u=>{update("unit",u);amount.max=waits[u];})));fields.append(row);
      }else if(s.type==="sms"){
        fields.append(field("Message",input({value:s.body,max:480,rows:6,onInput:v=>update("body",v)})));
        content.append(node("p","Only for contacts opted in to texts."));
      }else if(s.type==="tag"){
        fields.append(field("Tag",input({value:s.tag,max:80,onInput:v=>update("tag",v)})));
        content.append(node("p","Apply this tag to the lead or client in the sequence."));
      }else{
        content.append(node("p","A manual reminder to call. It never dials."));
        fields.append(field("Instructions (optional)",input({value:s.note,max:480,rows:4,onInput:v=>update("note",v)})),field("Due within hours (optional)",input({value:s.dueHours,type:"number",max:720,onInput:v=>update("dueHours",v)})));
      }
      content.append(fields);
    }else if(state.mode==="preview"){renderPreview();}
    content.append(node("p","Draft only · No messages are sent","seq-draft-note"));
  }
  function renderPreview(){
    title.textContent="Preview run";
    const branch=branches[previewBranch]||branches[0];
    const example=buildSequencePreview({triggers:[branch],steps}), block=node("div",null,"seq-preview");
    block.append(node("p",example.contact.name+" · Fictional contact"));
    if(branches.length>1){
      const labels=branches.map((b,i)=>[String(i),branchLabel(b)||triggerText(b)]);
      block.append(field("Sample trigger",select(labels,String(previewBranch),choice=>{
        previewBranch=Number(choice);if(previewCase==="otherstage"&&branches[previewBranch]?.trigger!=="lead_stage_entered"||previewCase==="otherappointment"&&!branches[previewBranch]?.appointmentType)previewCase="eligible";renderPanel();focus(content.querySelector("select"));
      })));
    }
    const scenario=select([["eligible","Eligible contact"],["optout","Not opted in to texts"],["unknown","Missing contact details"],...(branch.appointmentType?[["otherappointment","Books a different appointment type"]]:[]),...(entry.firstBookingOnly&&branch.trigger==="booking_confirmed"?[["returning","Already had a booking"]]:[]),...(entry.noReentry?[["reentry","Already entered this sequence"]]:[]),...exits.flatMap((b,i)=>validBranch(b,exitTypes)?[["exit-"+i,"Exit after first step: "+branchLabel(b,exitTypes)]]:[]),...(branch.trigger==="lead_stage_entered"?[["otherstage","No longer in the stage"]]:[]),["reply","Replies after first step"],["booking","Books after first step"],["archive","Archived after first step"]],previewCase,value=>{previewCase=value;renderPanel();focus(content.querySelectorAll("select")[branches.length>1?1:0]);});
    block.append(field("Sample scenario",scenario));
    const ol=node("ol",null,"seq-timeline"),fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
    const start=Date.parse("2027-06-07T17:00:00Z"); // Monday, 10 am Pacific, for every fictional run.
    function add(label,description,offset,state){
      const item=node("li");item.dataset.state=state;
      const moment=new Date(start+offset*60000),time=node("time",fmt.format(moment)+" PT");time.dateTime=moment.toISOString();
      item.append(time,node("strong",label),node("p",description));ol.append(item);
    }
    const ok=validBranch(branch);
    const blockedStart=previewCase==="otherappointment"&&branch.appointmentType?"Appointment type does not match.":previewCase==="returning"&&entry.firstBookingOnly&&branch.trigger==="booking_confirmed"?"Not the first booking.":previewCase==="reentry"&&entry.noReentry?"This contact already entered the sequence.":"";
    add(triggerText(branch),blockedStart||(branchDetail(branch)||(branch.trigger?"Sample trigger occurs.":"This preview needs a trigger.")),0,ok&&!blockedStart?"run":"skipped");
    for(const [i,s] of example.timeline.entries()){
      const after=i>0,exitHit=previewCase.startsWith("exit-")?exits[Number(previewCase.slice(5))]:null;
      const stopped=after&&(Boolean(exitHit)||["reply","booking","archive"].includes(previewCase));
      const reason=!ok?"This trigger is incomplete.":previewCase==="otherstage"&&branch.trigger==="lead_stage_entered"?"Contact is no longer in this stage.":blockedStart?blockedStart:stopped?(exitHit?"Exit trigger matched.":({reply:"Contact replied.",booking:"Contact booked.",archive:"Contact was archived."})[previewCase]):
        previewCase==="optout"&&s.type==="sms"?"No text opt-in.":
        previewCase==="unknown"&&["email","sms","call"].includes(s.type)?"Required contact detail is missing.":
        s.type==="email"&&(!s.subject||!s.body)?"Subject or message is empty.":s.type==="sms"&&!s.body?"Message is empty.":s.type==="tag"&&!s.tag?"No tag chosen.":"";
      const label=s.type==="wait"?waitLabel(s):types[s.type];
      const detail=s.type==="email"?[s.subject,s.preheader,s.body].filter(Boolean).join("\n"):s.type==="sms"?s.body:s.type==="tag"?"Tag “"+s.tag+"” would be added to "+example.contact.name+".":s.type==="call"?
        (s.note?s.note+"\n":"")+"Manual call task"+(s.dueHours?" · Due within "+s.dueHours+" hours.":"."):"Continue when the wait ends.";
      add((reason?(stopped?"Stopped · ":"Skip · "):"")+label,reason||detail,s.offsetMinutes||0,stopped?"stopped":reason?"skipped":"run");
      if(!reason&&s.type==="email"&&s.rich){
        const richPreview=node("details");richPreview.append(node("summary","Show email layout"));drawEmail(richPreview,s.rich,emailHelpers,{fill:true});
        ol.lastElementChild?.append(richPreview);
      }
    }
    if(example.timeline.length===0)block.append(node("p","Add a step to see it here."));
    block.append(ol);content.append(block);
  }
  q("close").addEventListener("click",closePanel);
  previewButton.addEventListener("click",()=>open({mode:"preview",key:"preview"}));
  form.addEventListener("keydown",event=>{
    if(event.key!=="Escape")return;
    if(menu){event.preventDefault();const summary=menu.querySelector("summary");menu.open=false;focus(summary);}
    else if(state?.mode==="email"){event.preventDefault();closeEmail();}
    else if(state){event.preventDefault();closePanel();}
  });
  name.addEventListener("input",touch);
  form.addEventListener("submit",event=>{
    const reject=(msg,fn)=>{event.preventDefault();fn();say(msg);};
    const cleanName=name.value.trim();
    if(auto?.isSaving())return reject("Wait for this save to finish.",()=>{});
    if(!cleanName)return reject("Enter a sequence name.",()=>focus(name));
    const invalid=branches.findIndex(b=>!validBranch(b));
    if(invalid>=0)return reject(branches[invalid].trigger==="lead_stage_entered"?"Choose a pipeline and stage.":"Choose what starts this trigger.",()=>editBranch(invalid));
    const seen=new Set();
    for(const [i,b] of branches.entries()){
      const k=JSON.stringify([b.trigger,b.pipeline||"",b.stage||"",b.appointmentType||""]);
      if(seen.has(k))return reject("That trigger already exists. Choose another or remove this one.",()=>editBranch(i));
      seen.add(k);
    }
    const badExit=exits.findIndex(b=>!validBranch(b,exitTypes));
    if(badExit>=0)return reject("Choose a valid exit trigger.",()=>open({mode:"exit",key:"exit-"+badExit,index:badExit}));
    const exitKeys=exits.map(b=>JSON.stringify([b.trigger,b.pipeline||"",b.stage||"",b.appointmentType||""]));
    const duplicateExit=exitKeys.findIndex((key,index)=>exitKeys.indexOf(key)!==index);
    if(duplicateExit>=0)return reject("That exit trigger already exists.",()=>open({mode:"exit",key:"exit-"+duplicateExit,index:duplicateExit}));
    const bad=steps.findIndex(s=>s.type==="wait"&&(!Number.isInteger(s.amount)||s.amount<1||s.amount>waits[s.unit])||s.type==="call"&&s.dueHours!=null&&(!Number.isInteger(s.dueHours)||s.dueHours<1||s.dueHours>720));
    const invalidEmail=steps.findIndex(s=>s.type==="email"&&s.rich&&!emailHelpers.validate(s.rich));
    if(invalidEmail>=0)return reject("Check the email content on step "+(invalidEmail+1)+".",()=>{if(state?.mode!=="email"||state.index!==invalidEmail)chooseStep(invalidEmail);});
    if(bad>=0)return reject("Check the time on step "+(bad+1)+".",()=>chooseStep(bad));
    const out=JSON.stringify({id:data.id,revision:data.revision,name:cleanName,triggers:branches,steps,...settings()});
    if(new TextEncoder().encode(out).byteLength>30_000)return reject("This draft is too long. Shorten a message before saving.",()=>{});
    if(auto&&!auto.manualSubmit()){event.preventDefault();return;}
    payload.value=out;changed=false;save.disabled=true;save.textContent="Saving…";
  });
  window.addEventListener("beforeunload",event=>{if(changed||auto?.hasUnsaved()){event.preventDefault();event.returnValue="";}});
  window.addEventListener("pageshow",()=>{save.disabled=false;save.textContent="Save draft";});
  renderFlow();q("workspace").hidden=false;save.disabled=false;previewButton.disabled=false;
}

export const sequenceEditorScript="(()=>{const __name=(value)=>value;("+initSequenceEditor.toString()+")("+[JSON.stringify(triggers),JSON.stringify(types),JSON.stringify(sequencePipelines),sequencePreviewClientSource,sequenceTriggerLimit,JSON.stringify(sequenceAppointmentTypes),sequenceEmailClientSource,sequenceEmailDrawSource,sequenceEmailEditorClientSource,"("+setupSequenceAutosave.toString()+")"].join(",")+");})();";
