import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const html=await readFile(new URL('../public/book/package/buy/index.html',import.meta.url),'utf8');
const js=await readFile(new URL('../public/book/package/buy/buy.js',import.meta.url),'utf8');
const code=js.slice(js.indexOf('const back=$("#change-package");'),js.indexOf('// Contact details come first'));
function fixture(referrer,pack='6'){
 const link={},v={prevent:0,back:0,teardown:0};
 const context={$:()=>link,pack,ref:'',URL,document:{referrer},location:{origin:'https://masonpalmer.co'},history:{length:2,back:()=>v.back++},turn:0,teardown:()=>v.teardown++};
 runInNewContext(code,context);return {link,v,context,click:()=>link.onclick({button:0,preventDefault:()=>v.prevent++})};
}
test('package checkout has a visible Back to booking link outside Stripe',()=>{
 assert.match(html,/<a class="button" id="change-package"[^>]*>← Back to booking<\/a>/);
 assert(html.indexOf('id="change-package"')<html.indexOf('class="pay"'));
});
test('same-site booking history is reused and pending checkout redirects invalidated',()=>{
 const f=fixture('https://masonpalmer.co/book/','12'); f.click();
 assert.equal(f.v.back,1); assert.equal(f.v.prevent,1); assert.equal(f.v.teardown,1); assert.equal(f.context.turn,1);
 assert.equal(f.link.href,'/book/?plan=12&from=checkout');
});
test('external or empty referrer falls back to the known booking route',()=>{
 for(const referrer of ['', 'https://example.com/book/','https://masonpalmer.co/book/package/']){
  const f=fixture(referrer);f.click();assert.equal(f.v.back,0);assert.equal(f.v.prevent,0);assert.equal(f.link.href,'/book/?plan=6&from=checkout');
 }
});
