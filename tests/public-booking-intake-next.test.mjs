import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const file=path=>readFileSync(new URL("../public/"+path,import.meta.url),"utf8");
test("confirmed regular and paid-promo checkout offers the full intake, not the old iframe",async()=>{
 const book=file("book/index.html");
 assert.match(book,/id="booking-complete-actions" hidden>\s*<p><a class="cta" href="\/intake">Complete your intake form/);
 assert.doesNotMatch(book,/id="intake-frame"/);
 const fn=book.match(/async function showConfirmation\(id\) \{[\s\S]*?\n\}/)?.[0];
 const run=new Function("$","fetch","ics","planMinutes","long","tfmt","history","setTimeout",fn+"\nreturn showConfirmation;");
 for(const [status,hidden] of [["pending",true],["confirmed",false]]){
  const fields=new Map(["#booking","#confirmed","#booking-complete-actions","#booking-complete-check","#booking-complete-details","#booking-complete-title","#cWho","#cWhen","#cMap","#ics","#review-length"].map(k=>[k,{hidden:true}]));
  const fmt=new Intl.DateTimeFormat("en-US");
  const check=run(k=>fields.get(k),async()=>({json:async()=>({status,start:"2027-01-05T18:00:00Z",name:"Test Client",address:"Studio",plan:"invite-60"})}),()=>"calendar",()=>60,fmt,fmt,{replaceState(){}},cb=>cb());
  await check("cs_live_fixture");
  assert.equal(fields.get("#booking-complete-actions").hidden,hidden);
  if(!hidden)assert.equal(fields.get("#review-length").textContent,"60 minutes");
 }
});
test("free promo, private invite, package and gift-credit booking provide a full intake link after confirmation",()=>{
 for(const path of ["promo.html","book/invite/index.html","book/package/index.html","book/gift/redeem/index.html"]){
  assert.match(file(path),/id="(?:promo-intake-next|booking-intake-next)" hidden><a[^>]+href="\/intake"/);
 }
 assert.match(file("book/invite/flow.js"),/if\(!d\.ok\|\|!d\.start\)throw[^\n]+\n[^\n]+\n[^\n]+hidden=false/);
 assert.match(file("book/package/flow.js"),/if\(status===200&&data\.ok\)[\s\S]{1,600}#booking-intake-next/);
 assert.match(file("book/gift/redeem/redeem.js"),/if\(result\.ok\)\{\s+form\.hidden=true;[^\n]+booking-intake-next/);
});
