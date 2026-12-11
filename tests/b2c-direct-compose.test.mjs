import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {contactScript} from "../src/admin-contact-ui.mjs";

function compose(action,direct,{queue=false,embedded=true}={}){
 const outgoing=[],pending=[],callbacks={};
 const mk=()=>({children:[],style:{},textContent:"",append(...nodes){this.children.push(...nodes);},prepend(item){this.children.unshift(item);},querySelector(n){return this.children.find(x=>x.tag===n)||null;}});
 const button={disabled:false,focus(){}};
 const field={body:{value:"Hello there."},...(action==="email"?{subject:{value:"A note"}}:{})};
 const form={dataset:direct?{sendDirect:"true"}:{},elements:field,querySelector:()=>button,addEventListener:(evt,fn)=>callbacks[evt]=fn};
 const dialog={opens:0,showModal(){this.opens++;},close(){},addEventListener(){}},actions=mk(),events=[];
 form.querySelector=sel=>sel===".compose-actions"?actions:button;
 const nodes={"contact-status":mk(),"contact-activity":mk(),"contact-confirm":dialog,"contact-send":{disabled:false},"contact-cancel":{focus(){}},"send-to":mk(),"send-subject":mk(),"send-body":mk(),["contact-"+action]:form};
 let next=0;
 vm.runInNewContext(contactScript,{
  document:{getElementById:id=>nodes[id],createElement:tag=>Object.assign(mk(),{tag,setAttribute(){},focus(){}}),dispatchEvent:e=>{events.push(e);}},
  location:{search:"?kind="+(direct?"b2c":"b2b")+"&id=fixture"+(queue?"&queue=1":""),reload(){events.push({type:"reload"});}},
  window:embedded?{parent:{}}:{get parent(){return this;}},
  CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail;}},
  fetch:(url,o)=>{outgoing.push([url,JSON.parse(o.body)]);return new Promise(resolve=>pending.push(resolve));},
  URLSearchParams,FormData:class{get(k){return form.elements[k]?.value??null;}},
  crypto:{randomUUID:()=>"fake-"+(++next)}
 });
 const submit=submitter=>callbacks.submit({submitter,preventDefault(){}});
 const response=(ok,error,result)=>pending.shift()({ok,json:async()=>ok?(result||{ok:true,id:outgoing.at(-1)[1].id}):{error}});
 return {outgoing,button,nodes,dialog,field,form,submit,response,actions,events};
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

for(const action of ["sms","email"]){
 test("queued "+action+" advances only after exact provider acceptance",async()=>{
  const v=compose(action,true,{queue:true});
  const next=v.actions.children[0];
  assert.equal(next.textContent,"Send & next →");
  const sent=v.submit(next);v.submit(next);
  assert.equal(v.outgoing.length,1);
  assert.deepEqual(v.events.map(e=>e.type),["crm-outreach-intent"]);
  v.response(true);await sent;
  assert.deepEqual(v.events.map(e=>e.type),["crm-outreach-intent","crm-outreach-accepted"]);
  assert.equal(v.events[1].detail.id,v.outgoing[0][1].id);
  assert.equal(v.events[1].detail.channel,action==="sms"?"text":"email");
 });
}
test("queued submission keeps the draft for rejected or mismatched acceptance and never advances",async()=>{
 const v=compose("sms",true,{queue:true});
 const next=v.actions.children[0], rejected=v.submit(next);
 v.response(false,"Provider did not accept");await rejected;
 assert.equal(v.field.body.value,"Hello there.");
 const ambiguous=v.submit(next);
 v.response(true,undefined,{ok:true,id:"different-attempt"});await ambiguous;
 assert.equal(v.field.body.value,"Hello there.");
 assert.equal(v.outgoing[0][1].id,v.outgoing[1][1].id);
 assert.deepEqual(v.events.map(e=>e.type),["crm-outreach-intent","crm-outreach-intent"]);
});
test("standard Send stays in place even inside the queue; no queue button on a standalone contact",async()=>{
 const v=compose("email",true,{queue:true});
 const sent=v.submit(v.button);v.response(true);await sent;
 assert.deepEqual(v.events,[]);
 assert.deepEqual(compose("email",true,{queue:true,embedded:false}).actions.children,[]);
 assert.deepEqual(compose("email",true).actions.children,[]);
});
test("B2B Send & next keeps the review step and advances only after confirmed sending",async()=>{
 const v=compose("email",false,{queue:true});
 v.submit(v.actions.children[0]);
 assert.equal(v.dialog.opens,1);assert.deepEqual(v.outgoing,[]);assert.deepEqual(v.events,[]);
 const confirm=v.nodes["contact-send"];
 assert.equal(confirm.textContent,"Send & next →");
 const sent=confirm.onclick({currentTarget:confirm});
 v.response(true);await sent;
 assert.deepEqual(v.events.map(e=>e.type),["crm-outreach-intent","crm-outreach-accepted"]);
 assert.equal(v.field.body.value,"");
 assert.equal(confirm.disabled,false);
});
