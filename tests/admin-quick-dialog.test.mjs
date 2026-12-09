import test from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {quickDialogMarkup,quickDialogScript} from "../src/admin-quick-dialog.mjs";

test("compact picker has no visible heading or close button and dismisses only on backdrop clicks",()=>{
  assert.match(quickDialogMarkup,/aria-labelledby="quick-picker-title"/);
  assert.match(quickDialogMarkup,/class="quick-sr-only"/);
  assert.doesNotMatch(quickDialogMarkup,/<button/);
  const events={};let closed=0;
  const dialog={showModal(){},close(){closed++},getBoundingClientRect:()=>({left:100,right:400,top:100,bottom:350}),
    addEventListener:(type,fn)=>events[type]=fn};
  const other={addEventListener(){}};
  const document={getElementById:id=>id==="quick-picker"?dialog:other,addEventListener(){}};
  runInNewContext(quickDialogScript,{document,fetch:()=>{}});
  const pointer=(target,clientX,clientY)=>({target,clientX,clientY});
  events.pointerdown(pointer(dialog,250,200)); events.click(pointer(dialog,250,200));
  events.pointerdown(pointer(other,40,30)); events.click(pointer(other,40,30));
  events.pointerdown(pointer(dialog,250,200)); events.click(pointer(dialog,20,60));
  assert.equal(closed,0);
  events.pointerdown(pointer(dialog,20,60)); events.click(pointer(dialog,20,60));
  assert.equal(closed,1);
});
