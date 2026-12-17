import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("dashboard injection accepts lead board attribute reordering",()=>{
 const src=readFileSync(new URL("../worker.js",import.meta.url),"utf8"),pattern=src.match(/const leadBoardPattern=(\/[^\n]+\/);/)[1];
 const re=new Function("return "+pattern)();
 for(const html of ['<div class="pipe-board all-board" data-consolidated-board data-crm-lead-board tabindex="0">','<div class="pipe-board all-board" data-crm-lead-board data-consolidated-board tabindex="0">','<div class="pipe-board ig-board" data-crm-lead-board tabindex="0">']){
  assert.equal(re.test(html),true);assert.equal(html.replace(re,m=>"DASHBOARD"+m),"DASHBOARD"+html);
 }
 assert.equal(re.test('<div class="table-scroll">'),false);
 assert.equal(re.test('<div class="pipe-board" data-crm-lead-board-other>'),false);
 assert.match(src,/body=body\.replace\(leadBoardPattern,/);
});