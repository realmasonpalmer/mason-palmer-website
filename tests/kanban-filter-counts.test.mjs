import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {pipelineScript} from "../src/admin-lead-pipelines.mjs";

test("search and stage update badges to match visible cards, and clearing restores totals",()=>{
 const makeCard=(name,stage)=>({dataset:{task:JSON.stringify({name,stage})},hidden:false,matches:()=>false});
 const cards=[makeCard("Alder Studio","new"),makeCard("Juniper House","new"),makeCard("Cedar Pilates","contacted")];
 const fakeLane=cards=>{const badge={textContent:String(cards.length)};return {badge,querySelector:()=>badge,querySelectorAll:()=>cards};};
 const lanes=[fakeLane(cards.slice(0,2)),fakeLane(cards.slice(2)),fakeLane([])];
 const query={value:"",addEventListener(event,run){this[event]=run;}};
 const stage={value:"",options:[{value:""},{value:"contacted"}],addEventListener(event,run){this[event]=run;}};
 const results={textContent:""};
 const finder={querySelector:s=>({"[data-lead-query]":query,"[data-lead-stage]":stage,"[data-lead-results]":results}[s])};
 const document={addEventListener(){},querySelector:s=>s==="[data-lead-finder]"?finder:null,
  querySelectorAll:s=>s==="main [data-task]"?cards:s==="main .pipe-board .pipe-lane"?lanes:[]};
 const values=new Map();const sessionStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
 vm.runInNewContext(pipelineScript,{document,sessionStorage});
 const counts=()=>lanes.map(l=>l.badge.textContent);
 assert.deepEqual(counts(),["2","1","0"]);
 stage.value="contacted";stage.change();
 assert.deepEqual(counts(),["0","1","0"]);assert.equal(results.textContent,"1 of 3 leads");
 stage.value="";vm.runInNewContext(pipelineScript,{document,sessionStorage});assert.equal(stage.value,"contacted");
 query.value="Alder";query.input();
 assert.deepEqual(counts(),["0","0","0"]);assert.equal(results.textContent,"0 of 3 leads");
 stage.value="";stage.change();
 assert.deepEqual(counts(),["1","0","0"]);
 query.value="";query.input();
 assert.deepEqual(counts(),["2","1","0"]);assert.equal(results.textContent,"3 leads");
});
