const path = "/admin/automations/sequences";
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;",
})[c]);

export function renderSequenceEditor({drafts=[], draft, proof, notice}={}) {
  const list = drafts.map(row => {
    const current = row.id===draft?.id ? ' aria-current="page"' : "";
    return `<li><a href="${path}?id=${esc(encodeURIComponent(row.id))}"${current}>${esc(row.name || "Untitled sequence")}</a></li>`;
  }).join("");
  return `<section class="seq-page">
  <header class="seq-head"><div><p class="seq-eyebrow">Automations</p><h1>Sequences</h1><p>Build a follow-up as a draft. Nothing is sent from this editor.</p></div><a class="seq-link" href="${path}">New sequence</a></header>
  ${notice ? `<p role="status" class="seq-notice">${esc(notice)}</p>` : ""}
  <div class="seq-layout">
    <nav class="seq-saved" aria-label="Saved sequences"><h2>Saved drafts</h2>${list ? `<ul>${list}</ul>` : "<p>No drafts yet.</p>"}</nav>
    <form class="seq-form" id="sequence-editor" method="post" action="${path}">
      <input type="hidden" name="proof" value="${esc(proof)}">
      <input type="hidden" name="draft" value="${esc(JSON.stringify(draft ?? null))}">
      <div class="seq-editor-head"><h2>Sequence builder</h2><span class="seq-badge">Draft</span></div>
      <noscript><p>Enable JavaScript to edit this sequence.</p></noscript>
      <div class="seq-controls" hidden>
        <label>Sequence name<input id="sequence-name" required maxlength="100" autocomplete="off"></label>
        <div class="seq-trigger">
          <p class="seq-eyebrow">Trigger</p>
          <label>Start when<select id="sequence-trigger">
            <option value="booking_confirmed">Booking confirmed</option>
            <option value="appointment_rescheduled">Appointment rescheduled</option>
            <option value="appointment_canceled">Appointment canceled</option>
            <option value="appointment_completed">Appointment completed</option>
            <option value="lead_created">Lead created</option>
          </select></label>
        </div>
        <ol id="sequence-steps" class="seq-steps" aria-label="Sequence steps"></ol>
        <div class="seq-add">
          <label>Add a step<select id="sequence-step-type"><option value="wait">Wait</option><option value="email">Send email</option><option value="sms">Send SMS</option></select></label>
          <button id="sequence-add-step" type="button">Add step</button>
          <span aria-live="polite" id="sequence-update" class="seq-update"></span>
        </div>
        <details class="seq-preview"><summary>Preview sequence</summary><p id="sequence-preview-trigger"></p><ol id="sequence-preview-steps"></ol></details>
        <div class="seq-save"><button type="submit">Save draft</button><span id="sequence-dirty" aria-live="polite"></span></div>
      </div>
    </form>
  </div>
</section>`;
}
export const sequenceEditorCss = `
.seq-page { max-width:1000px; margin:0 auto; }
.seq-page [hidden] { display:none !important; }
.seq-head,.seq-editor-head,.seq-save,.seq-add,.seq-step-head,.seq-step-actions { display:flex; align-items:center; gap:.65rem; flex-wrap:wrap; }
.seq-head,.seq-editor-head,.seq-step-head { justify-content:space-between; }
.seq-head h1,.seq-editor-head h2,.seq-saved h2 { margin:0; }
.seq-head p { margin:.35rem 0; }
.seq-layout { display:grid; grid-template-columns:minmax(155px,1fr) minmax(0,3fr); align-items:start; gap:1rem; margin-top:1rem; }
.seq-saved,.seq-form,.seq-trigger,.seq-step,.seq-preview,.seq-notice { background:#fffaf4; border:1px solid #ded5ca; border-radius:12px; padding:1rem; }
.seq-saved ul,.seq-steps { list-style:none; margin:0; padding:0; }
.seq-saved a { display:block; padding:.55rem; color:inherit; overflow-wrap:anywhere; }
.seq-saved a[aria-current] { background:#eee4d9; border-radius:7px; font-weight:600; }
.seq-form label { display:grid; gap:.25rem; margin:.55rem 0; font-weight:600; }
.seq-form input:not([type=hidden]),.seq-form select,.seq-form textarea { box-sizing:border-box;width:100%;max-width:100%;min-height:2.35rem;font:inherit; }
.seq-form textarea { min-height:5rem; resize:vertical; }
.seq-trigger,.seq-preview,.seq-save { margin-top:1rem; }
.seq-steps:not(:empty) .seq-step { margin-top:1.1rem; position:relative; }
.seq-step::before { content:""; position:absolute; height:1.1rem; border-left:1px solid #a28c79; left:1.2rem; bottom:100%; }
.seq-step-head h3 { font-size:1rem; margin:0; }
.seq-step-actions button { padding:.3rem .5rem; font-size:.88rem; }
.seq-add { margin-top:.5rem; align-items:end; }
.seq-add label { margin:0; min-width:130px; }
.seq-step-wait { display:grid; grid-template-columns:1fr 1fr; gap:.75rem; }
.seq-eyebrow,.seq-badge { color:#6d503c; font-size:.75rem; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
.seq-badge { border:1px solid #c3a88f; border-radius:1rem; padding:.25rem .6rem; }
.seq-link { color:inherit; white-space:nowrap; }
.seq-preview summary { cursor:pointer; font-weight:700; }
.seq-preview p,.seq-preview li { white-space:pre-wrap; overflow-wrap:anywhere; }
.seq-update,#sequence-dirty { font-size:.9rem; }
@media (max-width:640px) { .seq-layout { grid-template-columns:1fr; } .seq-form { padding:.75rem; } }
`;

function initSequenceEditor() {
  "use strict";
  const form = document.getElementById("sequence-editor");
  if (!form) return;
  const draft = form.elements.namedItem("draft");
  let data;
  try { data = JSON.parse(draft.value); } catch { return; }
  if (!data || !Array.isArray(data.steps)) return;
  const el = id => document.getElementById("sequence-"+id);
  const name = el("name"), trigger = el("trigger"), list = el("steps"), type = el("step-type");
  const add = el("add-step"), update = el("update"), preview = el("preview-steps"), dirty = el("dirty");
  const limits = {steps:16,subject:160,email:2500,sms:480,wait:{minutes:43200,hours:720,days:30}};
  const titles = {wait:"Wait",email:"Send email",sms:"Send SMS"};
  name.value = data.name || "";
  trigger.value = data.trigger || "booking_confirmed";
  if (!trigger.value) trigger.selectedIndex=0;
  const steps = data.steps.filter(x=>x && ["wait","email","sms"].includes(x.type)).map(x=>({...x}));
  let changed = false;
  const node = (tag,text,css) => {
    const n=document.createElement(tag);
    if (text != null) n.textContent=text;
    if(css) n.className=css;
    return n;
  };
  const field = (text,control) => {
    const label=node("label",text);
    label.append(control);
    return label;
  };
  function renderPreview() {
    el("preview-trigger").textContent="Starts when: "+trigger.selectedOptions[0]?.text;
    preview.replaceChildren();
    for (const step of steps) {
      let line;
      if (step.type==="wait") {
        const unit = Number(step.amount) === 1 ? step.unit.replace(/s$/,"") : step.unit;
        line = "Wait "+(step.amount || "…")+" "+unit;
      } else if(step.type==="email") {
        line = "Email: "+(step.subject || "No subject yet")+"\n"+(step.body || "No body yet");
      } else {
        line = "SMS: "+(step.body || "No text yet");
      }
      preview.append(node("li",line));
    }
    if(!steps.length) preview.append(node("li","Add a step to preview it here."));
  }
  function change() {
    changed = true;
    dirty.textContent = "Unsaved changes";
    renderPreview();
  }
  function control(step,key,tag="input",settings={}) {
    const n=node(tag);
    if(tag==="select") for(const unit of settings.options) {
      const o=node("option",unit);
      o.value=unit;
      n.append(o);
    }
    if (tag==="input" && key==="amount") { n.type="number"; n.min="1"; n.max=limits.wait[step.unit]; n.step="1"; }
    if(settings.maxLength) n.maxLength=settings.maxLength;
    n.required=key==="amount" || key==="unit";
    n.value=step[key] ?? "";
    const input=()=>{
      step[key]=key==="amount" ? n.valueAsNumber : n.value;
      change();
    };
    n.addEventListener(tag==="select"?"change":"input",input);
    return n;
  }
  function button(label, aria, disabled, click) {
    const n = node("button",label);
    n.type="button";
    n.disabled=disabled;
    n.setAttribute("aria-label",aria);
    n.addEventListener("click",click);
    return n;
  }
  function renderSteps() {
    list.replaceChildren();
    steps.forEach((s,i)=>{
      const item=node("li",null,"seq-step");
      item.tabIndex=-1;
      const head=node("div",null,"seq-step-head"), label="Step "+(i+1)+": "+titles[s.type];
      head.append(node("h3",label));
      const actions=node("div",null,"seq-step-actions");
      const move=to=>{
        [steps[i],steps[to]]=[steps[to],steps[i]];
        change();
        renderSteps();
        list.children[to]?.focus();
        update.textContent="Moved to step "+(to+1)+".";
      };
      actions.append(button("↑","Move step "+(i+1)+" up",i===0,()=>move(i-1)),
        button("↓","Move step "+(i+1)+" down",i===steps.length-1,()=>move(i+1)),
        button("Delete","Delete step "+(i+1),false,()=>{
          steps.splice(i,1);
          change();
          renderSteps();
          (list.children[Math.min(i,steps.length-1)] || add).focus();
          update.textContent=label+" deleted.";
        }));
      head.append(actions);
      item.append(head);
      if(s.type==="wait"){
        const fields=node("div",null,"seq-step-wait");
        const amount=control(s,"amount"), unit=control(s,"unit","select",{options:["minutes","hours","days"]});
        unit.addEventListener("change",()=>{ amount.max=limits.wait[s.unit]; });
        fields.append(field("Amount",amount),field("Unit",unit));
        item.append(fields);
      } else if(s.type==="email"){
        item.append(field("Subject",control(s,"subject","input",{maxLength:limits.subject})),
          field("Email body",control(s,"body","textarea",{maxLength:limits.email})));
      } else {
        item.append(field("Text message",control(s,"body","textarea",{maxLength:limits.sms})));
      }
      list.append(item);
    });
    add.disabled=steps.length>=limits.steps;
    if (add.disabled) update.textContent="Maximum "+limits.steps+" steps.";
    renderPreview();
  }
  add.addEventListener("click",()=>{
    if (steps.length>=limits.steps) return;
    const kind=type.value;
    const step=kind==="wait"?{type:"wait",amount:1,unit:"days"}:kind==="email"?{type:"email",subject:"",body:""}:{type:"sms",body:""};
    steps.push(step);
    change();
    renderSteps();
    list.lastElementChild?.focus();
    if (!add.disabled) update.textContent=titles[kind]+" added.";
  });
  name.addEventListener("input",change);
  trigger.addEventListener("change",change);
  form.addEventListener("submit",event=>{
    if(!name.value.trim()){
      event.preventDefault();
      name.focus();
      dirty.textContent="Enter a sequence name.";
      return;
    }
    const payload=JSON.stringify({id:data.id,revision:data.revision,name:name.value.trim(),trigger:trigger.value,steps});
    if(new TextEncoder().encode(payload).byteLength>30_000){
      event.preventDefault();
      dirty.textContent="This draft is too long. Shorten a message before saving.";
      return;
    }
    draft.value=payload;
    changed=false;
  });
  window.addEventListener("beforeunload",event=>{
    if (changed) event.preventDefault();
  });
  renderSteps();
  form.querySelector(".seq-controls").hidden=false;
}

// Wrangler keeps function names when it bundles. If that transform inserts
// __name calls, scope an identity helper inside the serialized browser script.
export const sequenceEditorScript = "(()=>{const __name=(value)=>value;("+initSequenceEditor.toString()+")();})();";
