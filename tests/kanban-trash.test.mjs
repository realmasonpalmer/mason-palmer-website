import test from "node:test";
import assert from "node:assert/strict";
import {pipelineScript,pipelineStyles} from "../src/admin-lead-pipelines.mjs";
import {SCRIPT_STAGES} from "../src/job-records.mjs";

test("shared board script has a trash bin that archives via the card's own stage form",()=>{
  assert.match(pipelineScript,/data-trash/);
  assert.match(pipelineScript,/ARCHIVE_STAGES=\["closed","ARCHIVED","REJECTED","not_now"\]/);
  assert.match(pipelineScript,/form\.requestSubmit\(\)/);
  assert.match(pipelineStyles,/\.pipe-trash\{position:fixed/);
  assert.doesNotThrow(()=>new Function(pipelineScript));
});

test("script board has an Archived stage",()=>{
  assert.ok(SCRIPT_STAGES.some(([k])=>k==="ARCHIVED"));
});

test("dropping a template-backed card on the bin submits its own signed form as archived",async()=>{
 const vm=await import("node:vm");
 const on=()=>{const h={};return {h,addEventListener(type,run){h[type]=run;}};};
 const submitted=[];
 const makeForm=()=>{const select={value:"DRAFT",options:["DRAFT","FILMED","ARCHIVED"].map(value=>({value}))};
  const form={isConnected:false,hidden:false,querySelector:s=>s==="select"?select:null,requestSubmit(){submitted.push({stage:select.value,hidden:form.hidden,connected:form.isConnected});},cloneNode:()=>makeForm()};
  return form;};
 const template={content:{querySelector:s=>s.startsWith("form.pipe-move")?makeForm():null}};
 const card={append(f){f.isConnected=true;},querySelector:s=>s==="[data-kanban-content]"?template:null};
 const board={...on(),querySelectorAll:()=>[]};
 let bin;
 const document={addEventListener(){},querySelector:s=>s===".pipe-board"?board:null,querySelectorAll:()=>[],getElementById:()=>null,
  createElement:()=>(bin={...on(),hidden:false,dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){if(k==="data-over")delete this.dataset.over;}}),
  body:{append(){}}};
 vm.runInNewContext(pipelineScript,{document,sessionStorage:{getItem:()=>null,setItem(){}},window:{addEventListener(){}},location:{pathname:"/admin/content"}});
 assert.ok(bin&&bin.hidden,"bin starts hidden");
 const dt={setData(){}};
 board.h.dragstart({target:{closest:()=>card},dataTransfer:dt});
 assert.equal(bin.hidden,false,"bin shows while dragging an archivable card");
 let prevented=false;
 bin.h.drop({preventDefault(){prevented=true;}});
 assert.ok(prevented);
 assert.deepEqual(submitted,[{stage:"ARCHIVED",hidden:true,connected:true}]);
 assert.equal(bin.hidden,true,"bin hides after the drop");
});

test("dropping a CRM lead submits only the Archive form and never a stage move",async()=>{
 const vm=await import("node:vm");
 const on=()=>{const h={};return {h,addEventListener(type,run){h[type]=run;}};};
 const calls=[];
 const archiveForm={hidden:false,requestSubmit(){calls.push("archive");}};
 const stageForm={querySelector:()=>({value:"new",options:[{value:"new"},{value:"closed"}]}),requestSubmit(){calls.push("move");}};
 const template={content:{querySelector:s=>s==="[data-lead-archive-form]"?{cloneNode:()=>archiveForm}:s.startsWith("form.pipe-move")?{cloneNode:()=>stageForm}:null}};
 const card={append(){},querySelector:s=>s==="[data-kanban-content]"?template:null};
 const board={...on(),hasAttribute:s=>s==="data-crm-lead-board",querySelectorAll:()=>[]};
 let bin;
 const document={addEventListener(){},querySelector:s=>s===".pipe-board"?board:null,querySelectorAll:()=>[],getElementById:()=>null,
  createElement:()=>(bin={...on(),hidden:false,dataset:{},setAttribute(){},removeAttribute(){}}),body:{append(){}}};
 vm.runInNewContext(pipelineScript,{document,sessionStorage:{getItem:()=>null,setItem(){}},window:{addEventListener(){}},location:{pathname:"/admin/leads"}});
 board.h.dragstart({target:{closest:()=>card},dataTransfer:{setData(){}}});
 assert.equal(bin.hidden,false);
 bin.h.drop({preventDefault(){}});
 assert.deepEqual(calls,["archive"]);
 assert.equal(archiveForm.hidden,true);
 assert.equal(bin.hidden,true);
});
