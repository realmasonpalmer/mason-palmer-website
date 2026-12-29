import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {renderSequenceEditor,renderSequenceList,sequenceEditorCss,sequenceEditorScript} from "../src/admin-sequence-editor.mjs";
const id='test"& evil';
const draft={id,revision:2,name:'<script>x</script>',trigger:'lead_created',steps:[{type:'sms',body:'Hello "{{first_name}}" > <script>alert(1)</script>'}]};

test("separate list entry, summary fields, and empty state expose only one new sequence control",()=>{
 const empty=renderSequenceList();
 assert.match(empty,/Build your first follow-up\./);
 assert.equal((empty.match(/New sequence/g)||[]).length,1);
 assert.doesNotMatch(empty,/sequence-editor|Save draft|<form/);
 const html=renderSequenceEditor({drafts:[{...draft,trigger:"lead_stage_entered",pipeline:"b2c",stage:"checkout",stepCount:4}]});
 assert.match(html,/\?new=1/);
 assert.match(html,/\?id=test%22%26%20evil/);
 assert.match(html,/&lt;script&gt;x&lt;\/script&gt;/);
 assert.match(html,/B2C → Checkout started/);
 assert.match(html,/<td>4<\/td><td><span class="seq-badge">Draft/);
});

test("escapes draft content, notice and proof; builder has just one signed draft-only form and one panel",()=>{
 const html=renderSequenceEditor({drafts:[draft],draft,proof:'"><img>',notice:'<i>Saved</i>'});
 assert.match(html,/method="post" action="\/admin\/automations\/sequences"/);
 assert.match(html,/&lt;script&gt;x&lt;\/script&gt;/);
 assert.match(html,/name="proof" value="&quot;&gt;&lt;img&gt;"/);
 assert.match(html,/&lt;i&gt;Saved&lt;\/i&gt;/);
 assert.doesNotMatch(html,/<script|<img|New sequence|type="submit">(?:Send|Publish)/i);
 assert.equal((html.match(/id="sequence-panel"/g)||[]).length,1);
 assert.match(html,/Save draft/);
 assert.match(sequenceEditorCss,/@media/);
});
test("inline script compiles without provider sends or unsafe DOM writes",()=>{
 assert.doesNotMatch(sequenceEditorScript,/<\/script|\.innerHTML|\.outerHTML|XMLHttpRequest|sendBeacon/i);
 assert.match(sequenceEditorScript,/credentials:"same-origin"/);
 vm.runInNewContext(sequenceEditorScript,{document:{getElementById:()=>null}});
});

function fakeEditor(initial=draft,source=sequenceEditorScript,viewport={}){
 let focused;
 class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.dataset={};this.value="";this.selectionStart=0;this.selectionEnd=0;this.textContent="";this.hidden=true;}
  append(...x){this.children.push(...x);}
  replaceChildren(...x){this.children=x;}
  get valueAsNumber(){return Number(this.value);}
  setAttribute(k,v){this[k]=v;}
  addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}
  fire(k,extra){let prevented=false;for(const fn of this.listeners[k]??[])fn({preventDefault(){prevented=true;},...extra});return prevented;}
  focus(){focused=this;this.fire("focus");}
  setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}
  dispatchEvent(event){this.fire(event.type,event);}
  scrollIntoView(){this.scrolled=true;}
  get lastElementChild(){return this.children.at(-1);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  querySelectorAll(selector){
   const key=selector.match(/^\[data-sequence-open="([^"]+)"\]$/)?.[1];
   const match=n=>key?n.dataset?.sequenceOpen===key:n.tagName===selector;
   const descend=n=>n&&n.children?n.children.flatMap(c=>[...(match(c)?[c]:[]),...descend(c)]):[];
   return descend(this);
  }
 }
 const element=tag=>new Element(tag);
 const form=element("form"), hidden=element("input");
 const fields=Object.fromEntries(["name","flow","panel","panel-title","panel-content","status","save","preview","close","workspace","rich-email"].map(x=>[x,element(x==="name"?"input":"div")]));
 hidden.value=JSON.stringify(initial);fields.name.value=initial.name;
 form.elements={namedItem:key=>key==="draft"?hidden:null};
 const document={createElement:element,createTextNode:text=>element("#text"),getElementById:id=>id==="sequence-editor"?form:fields[id.slice(9)]};
 vm.runInNewContext(source,{document,window:{addEventListener(){},...viewport},TextEncoder,Event,URL});
 return {field:fields,form,hidden,focused:()=>focused,open:key=>fields.flow.querySelector('[data-sequence-open="'+key+'"]'),panel:()=>fields["panel-content"]};
}
const click=(el)=>el.fire("click");
const named=(root,text)=>root.querySelectorAll("button").find(n=>n.textContent===text);
const choose=(el,value)=>{el.value=value;el.fire("change");};

test("new draft starts empty and requires name then trigger before saving",()=>{
 const x=fakeEditor({...draft,name:"",trigger:"",steps:[]});
 assert.equal(x.field.workspace.hidden,false);
 assert.equal(x.open("trigger").querySelector("strong").textContent,"Choose a trigger");
 assert.equal(x.open("add-trigger"),null);
 assert.equal(x.form.fire("submit"),true);assert.equal(x.focused(),x.field.name);
 x.field.name.value="Booking follow-up";
 assert.equal(x.form.fire("submit"),true);
 assert.equal(x.field["panel-title"].textContent,"Edit trigger");
 choose(x.panel().querySelector("select"),"lead_stage_entered");
 const pipeline=x.panel().querySelectorAll("select")[1];
 assert.equal(pipeline.value,"");
 assert.equal(x.form.fire("submit"),true);
 choose(x.panel().querySelectorAll("select")[1],"b2c");
 const stage=x.panel().querySelectorAll("select")[2];
 assert.equal(stage.value,"");
 assert.equal(stage.children.some(o=>o.value==="engaged"),true);
 assert.equal(stage.children.some(o=>o.value==="social"),false);
 choose(stage,"checkout");
 assert.equal(x.open("trigger").querySelector("small").textContent,"B2C → Checkout started");
 assert.equal(x.form.fire("submit"),false);
 assert.equal(JSON.parse(x.hidden.value).triggers[0].stage,"checkout");assert.equal(x.field.save.disabled,true);
});

test("inline insert, move, duplicate, remove/undo, one editor, and keyboard focus keep the signed draft identity",()=>{
 const x=fakeEditor();
 click(x.open("add-0"));click(named(x.panel(),"Wait"));assert.equal(x.field["panel-title"].textContent,"Edit wait");
 assert.equal(x.open("step-0").querySelector("strong").textContent,"Wait 1 day");
 click(x.open("add-2"));click(named(x.panel(),"Call task"));
 x.panel().querySelector("textarea").value="Call before lunch";x.panel().querySelector("textarea").fire("input");
 x.panel().querySelector("input").value="4";x.panel().querySelector("input").fire("input");
 let menus=x.field.flow.querySelectorAll("details");
 click(named(menus[2],"Move up"));assert.equal(x.focused(),x.open("step-1"));
 menus=x.field.flow.querySelectorAll("details");
 click(named(menus[1],"Duplicate"));assert.equal(x.open("step-2").querySelector("small").textContent,"Call before lunch");
 menus=x.field.flow.querySelectorAll("details");
 click(named(menus[2],"Remove"));assert.equal(x.open("step-2").querySelector("strong").textContent,"Send a follow-up text");
 click(named(x.field.status,"Undo"));assert.equal(x.open("step-2").querySelector("strong").textContent,"Create a call task");
 x.form.fire("keydown",{key:"Escape"});assert.equal(x.field.panel.hidden,true);
 assert.equal(x.form.fire("submit"),false);
 const saved=JSON.parse(x.hidden.value);
 assert.equal(saved.id,draft.id);assert.equal(saved.revision,draft.revision);
 assert.deepEqual(saved.steps,[{type:"wait",amount:1,unit:"days"},{type:"call",note:"Call before lunch",dueHours:4},{type:"call",note:"Call before lunch",dueHours:4},draft.steps[0]]);
});

test("fictional preview simulates opted-out, replies, and later delivery in Pacific time",()=>{
 const x=fakeEditor({...draft,steps:[{type:"email",subject:"Hi {{first_name}}",body:"Hello"}, {type:"wait",amount:1,unit:"days"},draft.steps[0]]});
 click(x.field.preview);
 const timeline=()=>x.panel().querySelector("ol").children;
 assert.match(timeline()[1].querySelector("p").textContent,/Hi Avery/);
 assert.match(timeline()[2].querySelector("time").textContent,/Tue.*10:00 AM PT/);
 assert.match(timeline()[3].querySelector("p").textContent,/Avery/);
 choose(x.panel().querySelector("select"),"optout");
 assert.equal(timeline()[3].dataset.state,"skipped");assert.match(timeline()[3].querySelector("p").textContent,/No text opt-in/);
 choose(x.panel().querySelector("select"),"reply");
 assert.equal(timeline()[3].dataset.state,"stopped");assert.match(timeline()[3].querySelector("p").textContent,/Contact replied/);
 x.form.fire("keydown",{key:"Escape"});assert.equal(x.focused(),x.field.preview);
});

test("two triggers share one action lane, select a single preview trigger, save, and remove with undo",()=>{
 const x=fakeEditor();
 assert.equal(x.open("add-trigger").textContent,"Add a trigger");
 click(x.open("add-trigger"));
 assert.equal(x.open("trigger-1").querySelector("strong").textContent,"Choose a trigger");
 choose(x.panel().querySelector("select"),"lead_stage_entered");
 choose(x.panel().querySelectorAll("select")[1],"b2c");
 choose(x.panel().querySelectorAll("select")[2],"checkout");
 assert.equal(x.open("trigger-1").querySelector("small").textContent,"B2C → Checkout started");
 assert.equal(x.open("step-1"),null);
 click(x.field.preview);
 choose(x.panel().querySelector("select"),"1");
 assert.equal(x.panel().querySelector("ol").children[0].querySelector("p").textContent,"B2C → Checkout started");
 assert.equal(x.panel().querySelector("ol").children.length,2);
 click(x.open("trigger-1"));
 click(named(x.panel(),"Remove trigger"));
 assert.equal(x.open("trigger-1"),null);
 click(named(x.field.status,"Undo"));
 assert.equal(x.open("trigger-1").querySelector("small").textContent,"B2C → Checkout started");
 assert.equal(x.form.fire("submit"),false);
 const out=JSON.parse(x.hidden.value);
 assert.deepEqual(out.triggers,[{trigger:"lead_created"},{trigger:"lead_stage_entered",pipeline:"b2c",stage:"checkout"}]);
 assert.equal(Object.hasOwn(out,"trigger"),false);
 assert.deepEqual(out.steps,draft.steps);
 assert.match(renderSequenceList({drafts:[out]}),/2 triggers/);
});

test("incomplete or duplicate branches stop save and land on the branch editor",()=>{
 const x=fakeEditor();
 click(x.open("add-trigger"));
 assert.equal(x.form.fire("submit"),true);
 assert.match(x.field.status.textContent,/Choose what starts/);
 choose(x.panel().querySelector("select"),"lead_created");
 assert.equal(x.form.fire("submit"),true);
 assert.match(x.field.status.textContent,/already exists/);
 assert.equal(x.field["panel-title"].textContent,"Edit trigger 2");
 assert.equal(x.open("trigger-1")["aria-expanded"],"true");
 assert.deepEqual(JSON.parse(x.hidden.value),draft);
});

test("browser serialization supports bundler function and variable renaming",()=>{
 const withHelper=sequenceEditorScript.replace("const __name=(value)=>value;","const __name=(value)=>value;__name(()=>3,'sample');")
  .replace(/function initSequenceEditor\(triggers,types,pipelines,buildSequencePreview,maxTriggers,appointmentTypes,emailHelpers,drawEmail,mountEmail,setupSequenceAutosave\)/,"function seqInit(triggers,types,pipelines,buildSequencePreview,maxTriggers,emailHelpers,drawEmail,mountEmail,setupSequenceAutosave)")
  .replace(/(?<!\.)\btriggers\b/g,"triggers2").replace(/\btypes\b/g,"types2")
  .replace(/\bpipelines\b/g,"pipelines2").replace(/\bbuildSequencePreview\b/g,"previewFn");
 const editor=fakeEditor(draft,withHelper);assert.equal(editor.field.workspace.hidden,false);
 assert.equal(editor.open("trigger").querySelector("strong").textContent,"Lead created");
 assert.match(sequenceEditorScript,/function initSequenceEditor\(triggers,types,pipelines,buildSequencePreview,maxTriggers,appointmentTypes,emailHelpers,drawEmail,mountEmail,setupSequenceAutosave\)/);
 assert.doesNotMatch(sequenceEditorScript,/const triggers=/);
});


test("email step opens the full editor, formats & personalizes a live preview and saves structured email content",()=>{
 const x=fakeEditor({...draft,steps:[{type:"email",subject:"Legacy subject",body:"Legacy *plain* body"}]});
 click(x.open("step-0"));
 const pane=x.field["rich-email"],inputs=pane.querySelectorAll("input"),textarea=pane.querySelector("textarea");
 assert.equal(x.field.workspace.hidden,true);assert.equal(pane.hidden,false);
 assert.equal(inputs[0].value,"Legacy subject");
 assert.match(textarea.value,/Legacy \\\*plain/);
 inputs[0].value="Hi {{first_name}}";inputs[0].fire("input");
 inputs[1].value="A booking note";inputs[1].fire("input");
 textarea.value="Welcome";textarea.fire("input");textarea.focus();textarea.setSelectionRange(0,7);
 click(named(pane,"Bold"));assert.equal(textarea.value,"**Welcome**");
 click(named(pane,"Mobile"));assert.ok(pane.querySelectorAll("div").some(d=>d.className.includes("frame-mobile")));
 click(named(pane,"Plain text"));
 assert.equal(pane.querySelector("pre").textContent,"Welcome");
 click(named(pane,"‹ Workflow"));assert.equal(x.field.workspace.hidden,false);assert.equal(x.focused(),x.open("step-0"));
 assert.equal(x.form.fire("submit"),false);
 const email=JSON.parse(x.hidden.value).steps[0];
 assert.deepEqual(email,{type:"email",subject:"Hi {{first_name}}",body:"Welcome",rich:{version:1,preheader:"A booking note",blocks:[{type:"paragraph",text:"**Welcome**"}]}});
});

test("Enrollment checkboxes, Add step Exit trigger, and Add tag share one draft",()=>{
 const x=fakeEditor({...draft,trigger:"booking_confirmed",steps:[]});
 click(x.open("enrollment"));
 const flags=x.panel().querySelectorAll("input");
 assert.equal(flags[0].checked,false);assert.equal(flags[1].checked,true);
 flags[0].checked=true;flags[0].fire("change");
 flags[1].checked=false;flags[1].fire("change");
 click(x.open("add-0"));
 click(x.panel().querySelectorAll("button").find(b=>b.textContent==="Exit trigger"));
 choose(x.panel().querySelector("select"),"lead_replied");
 click(x.open("add-0"));
 click(x.panel().querySelectorAll("button").find(b=>b.textContent==="Add tag"));
 const tag=x.panel().querySelector("input");
 tag.value="Booked follow-up";tag.fire("input");
 assert.equal(x.form.fire("submit"),false);
 const saved=JSON.parse(x.hidden.value);
 assert.deepEqual(saved.steps,[{type:"tag",tag:"Booked follow-up"}]);
 assert.deepEqual(saved.enrollment,{firstBookingOnly:true,noReentry:false,exitTriggers:[{trigger:"lead_replied"}]});
});

test("booking type picker scopes 30 minutes, previews mismatch, and stays saved on reopen",()=>{
 const x=fakeEditor({...draft,trigger:"booking_confirmed"});
 click(x.open("trigger"));
 const type=x.panel().querySelectorAll("select")[1];
 assert.deepEqual(type.children.map(o=>o.textContent),["Any appointment","30-minute appointment","60-minute massage","90-minute massage"]);
 choose(type,"30");
 assert.equal(x.open("trigger").querySelector("small").textContent,"30-minute appointment");
 click(x.field.preview);
 choose(x.panel().querySelector("select"),"otherappointment");
 assert.equal(x.panel().querySelector("li").dataset.state,"skipped");
 assert.equal(x.panel().querySelector("li").querySelector("p").textContent,"Appointment type does not match.");
 assert.equal(x.form.fire("submit"),false);
 const stored=JSON.parse(x.hidden.value);
 assert.deepEqual(stored.triggers,[{trigger:"booking_confirmed",appointmentType:"30"}]);
 assert.match(renderSequenceList({drafts:[stored]}),/Booking confirmed · 30-minute appointment/);
 const reopened=fakeEditor(stored);
 click(reopened.open("trigger"));
 assert.equal(reopened.panel().querySelectorAll("select")[1].value,"30");
 choose(reopened.panel().querySelector("select"),"lead_created");
 assert.equal(reopened.panel().querySelectorAll("select").length,1);
 assert.equal(reopened.form.fire("submit"),false);
 assert.deepEqual(JSON.parse(reopened.hidden.value).triggers,[{trigger:"lead_created"}]);
});

test("mobile Add a step opens without scrolling away and restores the insertion button on close",()=>{
 const x=fakeEditor({...draft,steps:Array.from({length:13},()=>({type:"wait",amount:1,unit:"days"}))},sequenceEditorScript,{matchMedia:()=>({matches:true})});
 click(x.open("add-11"));
 assert.equal(x.field.panel.dataset.mode,"add");
 assert.equal(x.field.panel.scrolled,undefined);
 assert.equal(x.focused(),x.field["panel-title"]);
 click(x.field.close);
 assert.equal(x.field.panel.hidden,true);
 assert.equal(x.focused(),x.open("add-11"));
 click(x.open("add-11"));click(named(x.panel(),"Text"));
 assert.equal(x.field.panel.dataset.mode,"step");
 assert.equal(x.field.panel.scrolled,true);
 assert.equal(x.open("step-11").querySelector("strong").textContent,"Send a follow-up text");
});
