import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {compareLeadValues,leadTableScript} from "../src/lead-table.mjs";
import {renderPipelines} from "../src/admin-lead-pipelines.mjs";
test("All Leads sorting ignores case and always puts missing values last",()=>{
 for(const direction of [1,-1]){
  const names=["","Cedar","alder"," "].sort((a,b)=>compareLeadValues(a,b,direction));
  assert.deepEqual(names,direction===1?["alder","Cedar",""," "]:["Cedar","alder",""," "]);
 }
});
test("Column visibility restores and persists; sorting does not issue a request",()=>{
 const makeRow=value=>({querySelector:()=>({dataset:{sortValue:value}})});
 const rows=["Zebra","","Alder"].map(makeRow);
 const cells=[{hidden:false},{hidden:false}];
 let order,click,change,written,aria;
 const button={dataset:{leadSort:"company"},lastElementChild:{},parentElement:{
  removeAttribute(){aria=null;},setAttribute(_k,v){aria=v;}
 },addEventListener(_k,f){click=f;}};
 const input={dataset:{leadColChoice:"instagram"},checked:false,matches:()=>true};
 const table={tBodies:[{querySelectorAll:()=>rows,append:(...x)=>{order=x;}}],querySelectorAll:s=>s.includes("lead-sort")?[button]:cells};
 const picker={querySelectorAll:()=>[input],addEventListener:(k,f)=>{if(k==="change")change=f;}};
 const data=new Map(),sessionStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const mount=()=>vm.runInNewContext(leadTableScript,{sessionStorage,document:{querySelector:s=>s.includes("table")?table:picker,addEventListener(){}},localStorage:{getItem:()=>'{"instagram":true}',setItem:(_k,v)=>{written=v;}}});
 mount();assert.equal(input.checked,true);assert.ok(cells.every(x=>!x.hidden));
 click();assert.deepEqual(order,[rows[2],rows[0],rows[1]]);assert.equal(aria,"ascending");
 click();assert.deepEqual(order,[rows[0],rows[2],rows[1]]);assert.equal(aria,"descending");
 order=undefined;aria=null;mount();assert.deepEqual(order,[rows[0],rows[2],rows[1]]);assert.equal(aria,"descending");
 input.checked=false;change({target:input});assert.ok(cells.every(x=>x.hidden));assert.equal(written,'{"instagram":false}');
});
test("Facebook lead navigation offers exactly List and Kanban",()=>{
 const page=renderPipelines({segment:"b2c",view:"list",rows:[],auth:new Map(),pretty:{},channel:"facebook"});
 const nav=page.match(/<nav aria-label="Lead view"[\s\S]*?<\/nav>/)?.[0];
 assert.match(nav,/>List<\/a>/);assert.match(nav,/>Kanban<\/a>/);assert.doesNotMatch(nav,/Messages|Today/);
});
