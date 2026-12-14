import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseBookingNames} from "../src/booking-lead-gate.mjs";

test("a public booking needs both named fields and accepts compound international names",()=>{
 assert.deepEqual(parseBookingNames({first:" Ana  María ",last:" O’Neill-Soto "}),{
  first:"Ana María",last:"O’Neill-Soto",name:"Ana María O’Neill-Soto"
 });
 for(const input of [{name:"Old Full Name"},{first:"Ada"},{last:"Ng"},{first:" ",last:"Ng"},{first:"Ada",last:7},{first:"Ada",last:"."}]){
  assert.equal(parseBookingNames(input),null);
 }
});
test("promo and regular contact and review forms all require separate autofillable name fields",()=>{
 for(const [path,count] of [["promo.html",1],["book/index.html",2]]){
  const html=readFileSync(new URL("../public/"+path,import.meta.url),"utf8");
  assert.equal([...html.matchAll(/<input[^>]+name="first"[^>]+autocomplete="given-name"[^>]+required[^>]*>/g)].length,count);
  assert.equal([...html.matchAll(/<input[^>]+name="last"[^>]+autocomplete="family-name"[^>]+required[^>]*>/g)].length,count);
 }
});
