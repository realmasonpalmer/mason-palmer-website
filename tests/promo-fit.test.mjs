import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {promoFitDeclined,promoQuestions,parsePromoFit,promoFitLevel,promoFitHtml,readPromoFits} from "../src/promo-fit.mjs";
import {renderPlanOfCare} from "../src/plan-of-care.mjs";
const strong={want:"recurring",timing:"now",rhythm:"often"};
test("the promo page asks exactly the questions the server accepts",()=>{
 const page=readFileSync(new URL("../public/promo.html",import.meta.url),"utf8");
 assert.doesNotMatch(page,/id="step-budget"|name="fit-budget"/);
 for(const [key,[question,options]] of Object.entries(promoQuestions)){
  assert.ok(page.includes("<legend>"+question+"</legend>"));
  assert.deepEqual([...page.matchAll(new RegExp('name="fit-'+key+'" value="([a-z]+)"><span>([^<]+)','g'))].map(m=>[m[1],m[2]]),Object.entries(options));
 }
});
test("fit levels follow goal, timing and rhythm; budget is no longer required",()=>{
 assert.equal(parsePromoFit(strong),null);
 assert.deepEqual(parsePromoFit({...strong,attend:true,extra:"<b>"}),strong);
 assert.deepEqual(parsePromoFit({...strong,attend:true,budget:"no"}),strong);
 assert.doesNotMatch(promoFitHtml(strong),/Does that work for you/);
 assert.match(promoFitHtml({...strong,budget:"no"}),/Not right now/);
 assert.equal(promoFitLevel(strong),"Strong fit");
 for(const change of [{timing:"unsure"},{rhythm:"sometimes"}])assert.equal(promoFitLevel({...strong,...change}),"Possible fit");
 for(const change of [{rhythm:"free"},{want:"curious"},{timing:"unsure",rhythm:"sometimes"},{budget:"no"}])assert.equal(promoFitLevel({...strong,...change}),"Low fit");
 assert.equal(promoFitHtml(undefined),"");assert.match(promoFitHtml(strong),/Strong fit/);
});
test("missing storage never breaks a page",async()=>{
 assert.equal((await readPromoFits({prepare(){throw Error("no such table");}})).size,0);
});
test("the deck repeats the guest's goal, never budget or fit",()=>{
 const row={version:3,name:"Ana",answers:JSON.stringify({issues:[],goals:["","","",""]})};
 const deck=renderPlanOfCare(row,{promo:strong});
 assert.match(deck,/You said you want to ease something that keeps coming back/);assert.doesNotMatch(deck,/realistic/);
 assert.doesNotMatch(deck,/Strong fit|spread out/);
 assert.doesNotMatch(renderPlanOfCare(row,{promo:{...strong,want:"curious",rhythm:"free"}}),/You said/);
});

test("previous budget answers are retained while new answers contain only three questions",async()=>{
 const rows=[{client_id:"past",answers:JSON.stringify({...strong,budget:"spread"})},{client_id:"new",answers:JSON.stringify(strong)}];
 const fits=await readPromoFits({prepare(){return {bind(){return {all:async()=>({results:rows})}}}}});
 assert.equal(fits.get("past").budget,"spread");assert.deepEqual(fits.get("new"),strong);
});

test("the page and the server turn away the same answers",()=>{
 const flow=readFileSync(new URL("../public/book/invite/flow.js",import.meta.url),"utf8");
 const rule=flow.match(/const lowFit=\(\)=>(.+);/)[1];
 const page=new Function("fitValue","return "+rule);
 const keys=k=>Object.keys(promoQuestions[k][1]);
 for(const want of keys("want"))for(const timing of keys("timing"))for(const rhythm of keys("rhythm")){
  const a={want,timing,rhythm};
  assert.equal(page(k=>a[k]),promoFitDeclined(a),JSON.stringify(a));
  assert.equal(promoFitDeclined(a),promoFitLevel(a)==="Low fit");
 }
});
