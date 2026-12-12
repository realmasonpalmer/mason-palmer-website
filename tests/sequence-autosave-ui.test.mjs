import test from "node:test";
import assert from "node:assert/strict";
import {setupSequenceAutosave} from "../src/sequence-autosave-ui.mjs";
function fixture(){
 const pending=[],requests=[],history=[],status={},timers=new Map(),data={id:"fixture",name:"",revision:0,triggers:[],steps:[]};let proof="start",next=0;
 const save=setupSequenceAutosave({
  snapshot:()=>({...data}),proof:()=>proof,apply:out=>{data.revision=out.revision;proof=out.proof;},
  status,disable:()=>{},replace:path=>history.push(path),
  fetcher:(path,init)=>{requests.push({path,init});return new Promise(resolve=>pending.push(resolve));},
  set:fn=>{timers.set(++next,fn);return next;},clear:id=>timers.delete(id),
 });
 return {save,data,pending,requests,history,status,tick(){for(const [id,fn] of timers){timers.delete(id);fn();}},
 async reply(status,object){pending.shift()({status,ok:status>=200&&status<300,json:async()=>object});await new Promise(resolve=>setImmediate(resolve));}};
}
test("autosave coalesces input, queues the latest edit, and uses fresh signed proof",async()=>{
 const f=fixture();f.data.name="Temp";f.save.touch();f.data.name="Latest";f.save.touch();f.tick();
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,"/admin/automations/sequences");
 assert.equal(JSON.parse(f.requests[0].init.body.get("draft")).name,"Latest");
 f.data.steps.push({type:"call",note:""});f.save.touch();assert.equal(f.requests.length,1);
 await f.reply(200,{id:"fixture",revision:1,proof:"fresh"});assert.equal(f.save.hasUnsaved(),true);
 f.tick();
 assert.equal(f.requests[1].init.body.get("proof"),"fresh");
 assert.equal(JSON.parse(f.requests[1].init.body.get("draft")).steps[0].type,"call");
 await f.reply(200,{id:"fixture",revision:2,proof:"newer"});assert.equal(f.status.textContent,"Saved");assert.equal(f.save.hasUnsaved(),false);
 assert.deepEqual(f.history,["/admin/automations/sequences?id=fixture","/admin/automations/sequences?id=fixture"]);
});
test("conflict preserves edits, stops repeated saves, and allows manually saving a copy",async()=>{
 const f=fixture();f.save.touch();f.tick();assert.equal(f.save.manualSubmit(),false);
 await f.reply(409,{error:"conflict"});
 assert.match(f.status.textContent,/another tab/);
 f.data.name="Keep this edit";f.save.touch();f.tick();assert.equal(f.requests.length,1);
 assert.equal(f.save.hasUnsaved(),true);assert.equal(f.save.manualSubmit(),true);
});

test("expired proof renews only the same revision then retries once",async()=>{
 const f=fixture();f.save.touch();f.tick();
 await f.reply(400,{error:"invalid_proof"});
 assert.match(f.requests[1].path,/refreshProof=1&id=fixture&revision=0/);
 await f.reply(200,{id:"fixture",revision:0,proof:"renewed"});
 assert.equal(f.requests[2].init.body.get("proof"),"renewed");
 await f.reply(200,{id:"fixture",revision:1,proof:"new-version"});
 assert.equal(f.status.textContent,"Saved");
});
