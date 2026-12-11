import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {nextTask,taskScript} from "../src/next-task.mjs";
test("Instagram expands one card and only copies the selected draft to its exact post",async()=>{
 const calls=[],elements=[];let handler;
 const el=tag=>({tag,dataset:{},children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(){},append(...x){this.children.push(...x);},replaceChildren(){this.children=[];},showModal(){this.open=true;},close(){this.open=false;},focus(){},get childElementCount(){return this.children.length;}});
 const ctx={document:{createElement:tag=>{const n=el(tag);elements.push(n);return n;},body:el("body"),addEventListener:(event,fn)=>{handler=fn;}},navigator:{clipboard:{writeText:async v=>calls.push(["copy",v])}},window:{open:u=>calls.push(["open",u])},fetch:async(...a)=>{calls.push(["fetch",...a]);return {ok:false};},URL,URLSearchParams,setTimeout(){}};
 vm.runInNewContext(taskScript,ctx);
 const controls=t=>{
  const toggle=el("button"),content=el("div"),actions=el("div");
  content.hidden=true;
  const card={hasAttribute:k=>k==="data-kanban-inline",dataset:{task:JSON.stringify(t)},querySelector:k=>({"[data-kanban-toggle]":toggle,"[data-kanban-content]":content,"[data-kanban-actions]":actions}[k])};
  return {toggle,content,actions,click(){handler({target:{closest:k=>k==="[data-task]"?card:k==="[data-kanban-toggle]"?toggle:null}});}};
 };
 const data={kind:"instagram",handle:"example",id:"example",name:"Example",stage:"liked",comments:[
  {comment:"Draft A",post:"https://www.instagram.com/p/CorrectA/"},
  {comment:"Draft B",post:"https://www.instagram.com/reel/CorrectB/"},
  {comment:"Draft C",post:"https://elsewhere.example/p/unsafe"}
 ]};
 const a=controls(nextTask(data)),b=controls(nextTask({...data,handle:"exampletwo",id:"exampletwo"}));
 a.click();assert.equal(a.content.hidden,false);b.click();assert.equal(a.content.hidden,true);a.click();assert.equal(b.content.hidden,true);
 a.actions.children.find(x=>x.textContent==="Review comments").onclick();
 assert.deepEqual(calls,[]);
 elements.find(x=>x.textContent==="Copy & open post 2").onclick();
 assert.deepEqual(calls,[["copy","Draft B"],["open","https://www.instagram.com/reel/CorrectB/"]]);
 assert.equal(elements.filter(x=>x.tag==="a").some(x=>String(x.href).includes("elsewhere")),false);
 elements.find(x=>x.textContent==="×").onclick();assert.equal(a.content.hidden,false);
});
