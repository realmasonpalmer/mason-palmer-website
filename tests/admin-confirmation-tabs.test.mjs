import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {confirmationTabs,confirmationTabsScript,clearConfirmationDraftScript,confirmationTabUrl} from "../src/admin-confirmation-tabs.mjs";

function fixture(saved=new Map(), changed={}) {
  const handlers={}, tabs=[], panels=[], fields=[];
  let selectedUrl;
  for(const [id] of confirmationTabs){
    const tabHandlers={};
    const pair=[{defaultValue:changed[id]||"Subject",value:changed[id]||"Subject"},{defaultValue:"Body",value:"Body"}];
    const panelHandlers={};
    fields.push(pair);
    panels.push({hidden:panels.length>0, querySelector:()=>({querySelectorAll:()=>pair}), addEventListener(type,fn){panelHandlers[type]=fn;}});
    tabs.push({dataset:{template:id},href:confirmationTabUrl(id),getAttribute:()=>id,setAttribute(key,value){this[key]=value;},
      addEventListener(type,fn){tabHandlers[type]=fn;},focus(){this.focused=true;},
      event(type,data){tabHandlers[type]({preventDefault(){},...data});}});
  }
  const group={querySelectorAll:()=>tabs,closest:()=>({addEventListener(type,fn){handlers[type]=fn;}})};
  const storage={getItem:key=>saved.get(key), setItem:(key,value)=>saved.set(key,value)};
  vm.runInNewContext(confirmationTabsScript,{
    document:{querySelector:()=>group,getElementById:id=>panels[confirmationTabs.findIndex(([key])=>key===id)]},
    history:{replaceState(_state,_title,url){selectedUrl=url;}},sessionStorage:storage,
  });
  return {tabs,panels,fields,handlers,saved,storage,url:()=>selectedUrl};
}

test("confirmation tabs show one editor and preserve both drafts on keyboard and pointer navigation",()=>{
  const f=fixture();
  f.fields[0][1].value="Booking copy";
  f.handlers.input({target:f.fields[0][1]});
  f.tabs[0].event("keydown",{key:"ArrowRight"});
  assert.deepEqual(f.panels.map(panel=>panel.hidden),[true,false,true,true]);
  assert.equal(f.tabs[1].focused,true);
  assert.equal(f.url(),"/admin/automations/confirmations?template=reschedule_confirmation");
  f.fields[1][1].value="Reschedule copy";
  f.handlers.input({target:f.fields[1][1]});
  f.tabs[0].event("click",{button:0});
  assert.deepEqual(f.panels.map(panel=>panel.hidden),[false,true,true,true]);
  assert.equal(f.fields[0][1].value,"Booking copy");
  const reloaded=fixture(f.saved);
  assert.equal(reloaded.fields[0][1].value,"Booking copy");
  assert.equal(reloaded.fields[1][1].value,"Reschedule copy");
  vm.runInNewContext(clearConfirmationDraftScript("booking_confirmation"),{sessionStorage:f.storage});
  const saved=fixture(f.saved);
  assert.equal(saved.fields[0][1].value,"Body");
  assert.equal(saved.fields[1][1].value,"Reschedule copy");
  const changed=fixture(f.saved,{reschedule_confirmation:"Updated remotely"});
  assert.equal(changed.fields[1][1].value,"Body");
});
