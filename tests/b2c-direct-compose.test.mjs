import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {contactScript} from "../src/admin-contact-ui.mjs";

function compose(action,direct){
 const outgoing=[],pending=[],callbacks={};
 const mk=()=>({children:[],style:{},textContent:"",append(...nodes){this.children.push(...nodes);},prepend(item){this.children.unshift(item);},querySelector(n){return this.children.find(x=>x.tag===n)||null;}});
 const button={disabled:false,focus(){}};
 const field={body:{value:"Hello there."},...(action==="email"?{subject:{value:"A note"}}:{})};
 const form={dataset:direct?{sendDirect:"true"}:{},elements:field,querySelector:()=>button,addEventListener:(evt,fn)=>callbacks[evt]=fn};
 const dialog={opens:0,showModal(){this.opens++;},addEventListener(){}};
 const nodes={"contact-status":mk(),"contact-activity":mk(),"contact-confirm":dialog,"contact-send":{disabled:false},"contact-cancel":{focus(){}},"send-to":mk(),"send-subject":mk(),"send-body":mk(),["contact-"+action]:form};
 let next=0;
 vm.runInNewContext(contactScript,{
  document:{getElementById:id=>nodes[id],createElement:tag=>Object.assign(mk(),{tag})},
  location:{search:"?kind="+(direct?"b2c":"b2b")+"&id=fixture"},
  fetch:(url,o)=>{outgoing.push([url,JSON.parse(o.body)]);return new Promise(resolve=>pending.push(resolve));},
  URLSearchParams,FormData:class{get(k){return form.elements[k]?.value??null;}},
  crypto:{randomUUID:()=>"fake-"+(++next)}
 });
 const submit=()=>callbacks.submit({preventDefault(){}});
 const response=(ok,error)=>pending.shift()({ok,json:async()=>ok?{ok:true}:{error}});
 return {outgoing,button,nodes,dialog,field,form,submit,response};
}

for (const action of ["sms","email"]){
 test("B2C "+action+" sends only on explicit submit and updates Activity without a review dialog",async()=>{
  const v=compose(action,true);
  assert.deepEqual(v.outgoing,[]);
  const first=v.submit();v.submit();
  assert.equal(v.outgoing.length,1);
  assert.equal(v.form.dataset.contactSending,"true");
  assert.equal(v.button.disabled,true);
  assert.equal(v.outgoing[0][1].confirmed,true);
  assert.equal(v.outgoing[0][1].body,"Hello there.");
  assert.equal(v.dialog.opens,0);
  v.response(true);await first;
  assert.equal(v.field.body.value,"");
  assert.equal(v.button.disabled,false);
  assert.ok(v.nodes["contact-activity"].children[0].children.length);
 });
}

test("a failed attempt keeps the draft and reuses the same ID for an identical retry",async()=>{
 const v=compose("sms",true);
 const first=v.submit();v.response(false,"Check Activity");await first;
 assert.equal(v.field.body.value,"Hello there.");
 assert.equal(v.nodes["contact-status"].textContent,"Check Activity");
 const second=v.submit();assert.equal(v.outgoing[0][1].id,v.outgoing[1][1].id);
 v.response(false,"Already attempted");await second;
});

test("the B2B composer keeps its existing review flow",()=>{
 const v=compose("email",false);v.submit();
 assert.equal(v.dialog.opens,1);assert.deepEqual(v.outgoing,[]);
});
