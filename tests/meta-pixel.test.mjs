import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const source=read("meta-pixel.js").replace(/const PIXEL_ID="\d*";/,'const PIXEL_ID="1234567890123";');
function run(href,{gpc=false,cookie=""}={}){
  const u=new URL(href),pings=[],scripts=[],window={};
  const ctx={URL,URLSearchParams,Set,Date,String,window,navigator:{globalPrivacyControl:gpc},location:u,
    document:{cookie,createElement:()=>({}),head:{append:s=>scripts.push(s.src)}},
    fetch:(url,o)=>{pings.push({u:new URL(url),o});return Promise.resolve();}};
  vm.runInNewContext(source,ctx);
  return {pings,scripts,window};
}
test("marketing pages load Meta's script with automatic form reading off",()=>{
  const x=run("https://masonpalmer.co/massage-therapy-portland-oregon/?fbclid=abc");
  assert.deepEqual(x.scripts,["https://connect.facebook.net/en_US/fbevents.js"]);
  assert.deepEqual(JSON.parse(JSON.stringify(x.window.fbq.queue.map(a=>[...a]))),[["set","autoConfig",false,"1234567890123"],["init","1234567890123"],["track","PageView"]]);
});
test("booking pages never load Meta's script and never send private link codes",()=>{
  const x=run("https://masonpalmer.co/book/?session_id=cs_secret&ref=0123#proof",{cookie:"_fbp=fb.1.2.3; other=no"});
  assert.deepEqual(x.scripts,[]);
  x.window.metaEvent("Schedule");x.window.metaEvent("Anything");
  assert.deepEqual(x.pings.map(p=>p.u.searchParams.get("ev")),["PageView","Schedule"]);
  for(const p of x.pings){
    assert.equal(p.u.searchParams.get("dl"),"https://masonpalmer.co/book/");
    assert.equal(p.u.searchParams.get("fbp"),"fb.1.2.3");
    assert.doesNotMatch(p.u.href,/cs_secret|proof|0123#|other/);
    assert.equal(p.o.keepalive,true);
  }
});
test("nothing is sent for opt-outs or other hosts",()=>{
  for(const x of [run("https://masonpalmer.co/book/",{gpc:true}),run("https://preview.example.com/")]){
    x.window.metaEvent("Lead");assert.equal(x.pings.length+x.scripts.length,0);
  }
});
test("private pages do not include the pixel",()=>{
  for(const p of ["book/intake/index.html","book/invite/index.html","book/package/index.html","book/reschedule/index.html","book/gift/redeem/index.html","promo.html"])
    assert.doesNotMatch(read(p),/meta-pixel|fbq/);
  assert.match(read("privacy-policy/index.html"),/Meta Pixel/);
});
