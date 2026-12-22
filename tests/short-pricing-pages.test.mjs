import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";
import {MASSAGE_CATALOG} from "../src/massage-catalog.mjs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const money=c=>"$"+(c/100).toLocaleString("en-US");
test("public pages show the same 60-minute prices as the slide deck",()=>{
 const [single,six]=MASSAGE_CATALOG.services.massage_60.offers,i=six.installments;
 const massage=read("public/massage-therapy-portland-oregon/index.html"),book=read("public/book/index.html");
 const section=massage.slice(massage.indexOf('id="short-offerings"'),massage.indexOf("Buy a 90-minute package now"));
 for(const text of [money(single.upfrontCents),money(six.upfrontCents),`${i.count} monthly payments of ${money(i.amountCents)}`,`(${money(i.totalCents)} total)`]){
  assert.ok(section.includes(text),text);assert.ok(book.includes(text),text);
 }
 assert.match(section,/plan=single&amp;minutes=60/);assert.match(section,/plan=6&amp;minutes=60/);
 assert.match(massage,/short-offers\.js/);
});
test("60-minute booking is on, and only 60-minute packages offer monthly payments",()=>{
 assert.match(read("wrangler.jsonc"),/"PRACTICE_SHORT_BOOKING": "enabled"/);
 assert.match(read("public/book/index.html"),/p\.installments === 1 \|\| state\.minutes === 60/);
});
