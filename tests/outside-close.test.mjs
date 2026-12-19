import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8"),source=read("public/outside-close.js");

function setup({confirmClose=false,answer=true}={}){
 const listeners={},asked=[];
 class HTMLDialogElement{
  constructor(){this.open=true;this.dataset={};this.fields=[];this.clicks=[];this.refuse=false;this.cancels=0;}
  getBoundingClientRect(){return {left:100,right:400,top:100,bottom:400};}
  addEventListener(type,fn){if(type==="click")this.clicks.push(fn);}
  querySelectorAll(s){return s==="iframe"?[]:this.fields;}
  dispatchEvent(){this.cancels++;return !this.refuse;}
  close(){this.open=false;}
 }
 runInNewContext(source,{HTMLDialogElement,Event:class{},window:{confirm:q=>{asked.push(q);return answer;}},
  document:{currentScript:{dataset:confirmClose?{confirmClose:""}:{}},addEventListener:(k,fn)=>listeners[k]=fn}});
 const at=(target,x,y)=>({target,clientX:x,clientY:y,button:0});
 const press=(d,from,to=from,target=d)=>{listeners.pointerdown(at(target,...from));d.clicks.splice(0).forEach(fn=>fn(at(d,...to)));};
 return {HTMLDialogElement,press,asked};
}
test("a tap outside closes the dialog and a tap inside does not",()=>{
 const {HTMLDialogElement:D,press}=setup(),d=new D();
 press(d,[200,200]);assert.equal(d.open,true);
 press(d,[200,200],[20,20]);assert.equal(d.open,true,"drag out of the dialog");
 press(d,[20,20],[200,200]);assert.equal(d.open,true,"drag into the dialog");
 press(d,[20,20]);assert.equal(d.open,false);assert.equal(d.cancels,1);
});
test("a busy dialog can refuse, and an opted-out dialog never hears about it",()=>{
 const {HTMLDialogElement:D,press}=setup(),busy=new D(),call=new D();
 busy.refuse=true;press(busy,[20,20]);assert.equal(busy.open,true);
 call.dataset.outsideClose="off";press(call,[20,20]);assert.equal(call.open,true);assert.equal(call.cancels,0);
});
test("typed text in the CRM is only discarded after asking",()=>{
 for(const answer of [false,true]){
  const {HTMLDialogElement:D,press,asked}=setup({confirmClose:true,answer}),d=new D();
  d.fields=[{value:"half a message"}];press(d,[20,20]);
  assert.equal(asked.length,1);assert.equal(d.open,!answer);
 }
 const {HTMLDialogElement:D,press,asked}=setup({confirmClose:true}),d=new D();
 d.fields=[{value:"  "}];press(d,[20,20]);assert.equal(asked.length,0);assert.equal(d.open,false);
});
test("every page with a dialog loads the script and a ringing call is protected",()=>{
 for(const f of ["public/book/index.html","public/book/package/index.html"])assert.match(read(f),/<script src="\/outside-close\.js"><\/script>/);
 assert.match(read("worker.js"),/src="\/outside-close\.js" data-confirm-close/);
 assert.match(read("src/admin-incoming-ui.mjs"),/id="incoming-crm-drawer" data-outside-close="off"/);
});
