import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {contactScript} from "../src/admin-contact-ui.mjs";

const make=()=>({textContent:"",classList:{add(){}},disabled:false,append(){},setAttribute(){},replaceChildren(){},focus(){this.focused=true;}});
test("outbound Complete & Next is explicit, queues only after saved outcome, and retries safely",async()=>{
 const outgoing=[],events=[],callbacks={},results=[];
 const button=make(),input=make(),phone={before(){}},row={...make(),previousElementSibling:make()},person={textContent:"Fixture Lead"};
 const outcome={setAttribute(){},removeAttribute(){},hidden:true,value:null,querySelector:s=>s==="button"?button:input,reset(){this.value=null;}};
 const call={on:(name,cb)=>callbacks[name]=cb,disconnect:()=>callbacks.disconnect?.()};
 const start={...make(),closest:s=>s==="section"?phone:row},mute=make(),end=make(),status=make();
 const nodes={"dial-call":start,"dial-mute":mute,"dial-end":end,"call-outcome":outcome,"contact-status":status,"contact-confirm":{addEventListener(){}},"contact-cancel":{},"contact-send":{}};
 const Twilio={Device:class{on(){} async connect(){return call;} destroy(){}}};
 vm.runInNewContext(contactScript,{
  document:{getElementById:id=>nodes[id],createElement:make,querySelector:s=>s==="#admin-content>h1"?person:undefined,dispatchEvent:e=>events.push(e.type)},
  window:{parent:{},Twilio},Twilio,
  location:{search:"?kind=b2c&id=fixture&panel=dialer&queue=1"},URLSearchParams,
  crypto:{randomUUID:()=>"fixture-attempt"},CustomEvent:class{constructor(type){this.type=type;}},
  FormData:class{constructor(form){this.form=form;}get(){return this.form.value;}},
  fetch:async(_url,opts)=>{outgoing.push(JSON.parse(opts.body));return results.shift();}
 });
 const press=()=>outcome.onsubmit({preventDefault(){}});
 assert.equal(outcome.hidden,true);await press();assert.equal(outgoing.length,0);
 results.push({ok:true,json:async()=>({id:"fixture-attempt",token:"fixture-token"})});
 await start.onclick();
 assert.equal(outcome.hidden,true);await press();assert.equal(outgoing.length,1);
 end.onclick();assert.equal(outgoing.length,1);assert.deepEqual(events,[]);assert.equal(outcome.hidden,false);
 await press();assert.equal(outgoing.length,1);
 outcome.value="voicemail";outcome.onchange();
 results.push({ok:false,json:async()=>({error:"Not ready yet."})});await press();
 assert.equal(outcome.hidden,false);assert.deepEqual(events,["crm-outreach-intent"]);
 results.push({ok:true,json:async()=>({ok:true,completed:true})});await press();
 assert.deepEqual(outgoing.slice(1),Array(2).fill({action:"call-outcome",id:"fixture-attempt",outcome:"voicemail"}));
 assert.deepEqual(events,["crm-outreach-intent","crm-outreach-intent","crm-outreach-accepted"]);
 assert.equal(outcome.hidden,true);
});
