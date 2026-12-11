import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {nextTask,taskScript} from "../src/next-task.mjs";
import {renderPipelines,pipelineScript} from "../src/admin-lead-pipelines.mjs";
const id="a".repeat(32), pretty={product:()=>"",source:()=>"",time:()=>""};
test("List uses its drawer and Kanban opens accessible cards; filters stay local",()=>{
 for(const view of ["list","kanban"])for(const [segment,channel] of [["b2b",""],["b2c",""],["b2c","facebook"]]){
  const html=renderPipelines({segment,channel,view,rows:[{id,name:"Fictional User",stage:"new",email:"x@example.org",entry_cta:channel?"admin-facebook":"admin-manual"}],auth:new Map(),pretty,communication:true});
  if(view==="list")assert.match(html,/data-task-open aria-haspopup="dialog">Fictional User/);
  else assert.match(html,/data-kanban-toggle aria-haspopup="dialog" data-card-key="[^"]+"><span>Fictional User/);
  assert.match(html,/data-lead-query/);assert.match(html,/data-lead-stage/);
 }
 assert.doesNotThrow(()=>new vm.Script(pipelineScript));
});
test("one lead drawer points to verified in-app contact tools only for supported records",()=>{
 const lead={kind:"b2b",id,name:"One",stage:"new",email:"one@example.org",phone:"5035550100",communication:true};
 assert.match(nextTask(lead).tools,/^\/admin\/contact\?kind=b2b&id=/);
 assert.equal(nextTask({...lead,communication:false}).tools,"");
 assert.equal(nextTask({...lead,kind:"instagram",handle:"one"}).tools,"");
 assert.match(nextTask({...lead,kind:"b2c",facebook:true,facebook_url:"https://facebook.com/one",dm_draft:"Fictional draft"}).draft,/Fictional draft/);
});
test("copy and open does not write contact activity, but explicit log does",async()=>{
 const calls=[],elements=[];let handler;
 const el=tag=>({tag,children:[],addEventListener(){},setAttribute(){},append(...items){this.children.push(...items);},replaceChildren(){this.children=[];},showModal(){this.open=true;},focus(){},querySelector(){return null;}});
 const ctx={document:{createElement:tag=>{const e=el(tag);elements.push(e);return e;},body:el("body"),addEventListener:(event,fn)=>{handler=fn;}},navigator:{clipboard:{writeText:async v=>{calls.push(["copy",v]);}}},window:{open:url=>calls.push(["open",url])},fetch:async(url,opts)=>{calls.push([opts?.method||"GET",url]);return {ok:false};},URL,URLSearchParams,setTimeout(){}};
 vm.runInNewContext(taskScript,ctx);
 const card={dataset:{task:JSON.stringify(nextTask({kind:"b2c",id,name:"Fictional",stage:"new",facebook:true,facebook_url:"https://facebook.com/test.person",dm_draft:"Fictional draft"}))},querySelector(){return null;}};
 handler({target:{closest:q=>q==="[data-task]"?card:q==="[data-task-open]"?el("button"):null}});
 elements.find(x=>x.textContent==="Copy DM & open profile ↗").onclick();
 await Promise.resolve();
 assert.deepEqual(calls.filter(([method])=>method!=="GET"),[["copy","Fictional draft"],["open","https://www.facebook.com/test.person"]]);
 elements.find(x=>x.textContent==="Log DM").onclick();
 assert.equal(calls.filter(([method])=>method==="POST").length,1);
});
