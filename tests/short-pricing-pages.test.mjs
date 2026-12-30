import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const massage=read("public/massage-therapy-portland-oregon/index.html"),book=read("public/book/index.html");
test("only 90-minute sessions are sold online",()=>{
 const options=book.slice(book.indexOf('<div id="options"'),book.indexOf('id="entry-terms"'));
 for(const text of ["90-minute","$1,350","$2,400","$250"])assert.ok(options.includes(text),text);
 assert.doesNotMatch(options,/60 minutes|data-minutes|\$175|\$950/);
 assert.doesNotMatch(massage,/60[ -]min|minutes=60|\$175|\$950|60 or 90/);
 assert.match(read("wrangler.jsonc"),/"PRACTICE_SHORT_BOOKING": "disabled"/);
});
test("gift cards are no longer sold, but cards already bought can be redeemed",()=>{
 for(const page of ["index.html","massage-therapy-portland-oregon/index.html","business-consulting-portland-oregon/index.html","music-production-portland-oregon/index.html","book/invite/index.html","book/index.html"])
  assert.doesNotMatch(read("public/"+page),/href="\/book\/gift\/(?:"|\?)/,page);
 assert.doesNotMatch(read("wrangler.jsonc"),/PRACTICE_GIFT_SALES/);
 assert.match(book,/href="\/book\/gift\/redeem\/"/);assert.ok(read("public/book/gift/redeem/index.html"));
 assert.match(read("public/_redirects"),/^\/book\/gift\/ \/book\/ 302$/m);
});
