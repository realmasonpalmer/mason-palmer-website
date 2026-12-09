import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {renderSequenceEditor,sequenceEditorCss,sequenceEditorScript} from "../src/admin-sequence-editor.mjs";
const id='test"& evil';
const draft={id,revision:2,name:'<script>x</script>',trigger:'lead_created',steps:[{type:'sms',body:'Hello " > <script>alert(1)</script>'}]};
test("escapes draft, saved-list name, notice and proof; outputs private draft-only form",()=>{
  const html=renderSequenceEditor({drafts:[draft],draft,proof:'"><img>',notice:'<i>Saved</i>'});
  assert.match(html,/method="post" action="\/admin\/automations\/sequences"/);
  assert.match(html,/\?id=test%22%26%20evil" aria-current="page"/);
  assert.match(html,/&lt;script&gt;x&lt;\/script&gt;/);
  assert.match(html,/name="proof" value="&quot;&gt;&lt;img&gt;"/);
  assert.match(html,/&lt;i&gt;Saved&lt;\/i&gt;/);
  assert.doesNotMatch(html,/<script|<img|type="submit">(?:Send|Publish)/i);
  assert.match(html,/Save draft/);
  assert.match(sequenceEditorCss,/@media/);
});
test("inline JS compiles, has no external request or unsafe DOM sink, and exits without form",()=>{
  assert.doesNotMatch(sequenceEditorScript,/<\/script|\.innerHTML|\.outerHTML|\bfetch\(/i);
  vm.runInNewContext(sequenceEditorScript,{document:{getElementById:()=>null}});
});

test("add, reorder, delete, preview, and preserve the signed draft identity on submit",()=>{
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.value="";this.textContent="";this.hidden=true;}
    append(...x){this.children.push(...x);}
    replaceChildren(...x){this.children=x;}
    get lastElementChild(){return this.children.at(-1);}
    get valueAsNumber(){return Number(this.value);}
    get selectedOptions(){return this.children.filter(c=>c.value===this.value);}
    setAttribute(k,v){this[k]=v;}
    addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}
    fire(k){for(const fn of this.listeners[k]??[])fn({preventDefault(){throw Error("unexpected preventDefault");}});}
    focus(){this.focused=true;}
  }
  const element=x=>new Element(x);
  const form=element("form"), hidden=element("input"), controls=element("div");
  const elements=Object.fromEntries(["name","trigger","steps","step-type","add-step","update","preview-steps","dirty","preview-trigger"].map(x=>[x,element("div")]));
  elements.trigger.append(Object.assign(element("option"),{value:"lead_created",text:"Lead created"}));
  hidden.value=JSON.stringify(draft);
  form.elements={namedItem:key=>key==="draft"?hidden:null};
  form.querySelector=()=>controls;
  const document={createElement:element,getElementById:id=>id==="sequence-editor"?form:elements[id.slice("sequence-".length)]};
  vm.runInNewContext(sequenceEditorScript,{document,window:{addEventListener(){}},TextEncoder});
  assert.equal(controls.hidden,false);
  const list=elements.steps;
  assert.equal(list.children.length,1);
  elements["step-type"].value="wait";
  elements["add-step"].fire("click");
  assert.equal(list.children.length,2);
  list.children[1].children[0].children[1].children[0].fire("click");
  assert.match(elements["preview-steps"].children[0].textContent,/Wait 1 day/);
  elements["step-type"].value="email";
  elements["add-step"].fire("click");
  list.children[1].children[0].children[1].children[2].fire("click");
  assert.equal(list.children.length,2);
  form.fire("submit");
  const saved=JSON.parse(hidden.value);
  assert.equal(saved.id,draft.id);
  assert.equal(saved.revision,2);
  assert.deepEqual(saved.steps,[{type:"wait",amount:1,unit:"days"},{type:"email",subject:"",body:""}]);
});

test("the browser script also runs with Wrangler's function-name helper transform",()=>{
  const transformed=sequenceEditorScript.replace('"use strict";','"use strict"; const fn=__name(()=>3,"fn"); if(fn()!==3) throw Error("name helper");');
  vm.runInNewContext(transformed,{document:{getElementById:()=>null}});
});
