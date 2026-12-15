import test from "node:test";
import assert from "node:assert/strict";
import {visitFeedback, isVisitFeedbackPath} from "../src/public-visit-feedback.mjs";
const origin="https://masonpalmer.co";
const rate={limit:async()=>({success:true})};
const form=(values={},override={})=>new Request(origin+"/feedback/contact",{method:"POST",
  body:new URLSearchParams({token:"bfb855e4-3f40-4d10-a137-ec43c0f67e1f",message:"Thank you <script>",email:"client@example.com",...values}),
  headers:{Origin:origin,"CF-Connecting-IP":"192.0.2.1",...override}});
test("the first screen shows only Yes and No and each answer has its own action",async()=>{
  for(const path of ["/feedback","/feedback/review","/feedback/contact"]){
    assert.ok(isVisitFeedbackPath(path+"/"));
    const r=await visitFeedback(new Request(origin+path),{},{origin});
    assert.equal(r.status,200);
    const html=await r.text();
    if(path==="/feedback"){
      assert.deepEqual([...html.matchAll(/<a[^>]*>([^<]+)<\/a>/g)].map(m=>m[1]),["Yes, I enjoyed it","No, not quite"]);
    } else if(path==="/feedback/review"){
      assert.match(html,/href="https:\/\/maps\.app\.goo\.gl\/N6SCVha3LxzNRSy6A"/);
      assert.doesNotMatch(html,/<form\b|href="\/feedback\/contact"/);
    } else {
      assert.match(html,/<form method="post" action="\/feedback\/contact"/);
      assert.doesNotMatch(html,/maps\.app\.goo\.gl/);
    }
    assert.match(r.headers.get("X-Robots-Tag"),/noindex/);
  }
  assert.ok(!isVisitFeedbackPath("/feedback/oops"));
});
test("private note has fixed recipient, no HTML, and stable retry id",async()=>{
  const calls=[];
  for(let i=0;i<2;i++){
    const r=await visitFeedback(form({to:"elsewhere@example.com"}),{FULL_INTAKE_RATE:rate},{origin,sendMail:async(_,id,payload)=>calls.push({id,payload})});
    assert.equal(r.status,200);
    const html=await r.text();
    assert.match(html,/sent privately to Mason/);
    assert.doesNotMatch(html,/maps\.app\.goo\.gl/);
  }
  assert.equal(calls[0].id,calls[1].id);
  assert.equal(calls[0].payload.to,"hello@masonpalmer.co");
  assert.equal(calls[0].payload.html,undefined);
  assert.match(calls[0].payload.text,/Thank you <script>/);
});
test("rejects cross-origin, oversized and invalid data without dispatching",async()=>{
  const config={origin,sendMail:()=>assert.fail("unexpected email")};
  assert.equal((await visitFeedback(form({}, {Origin:"https://other.example"}),{},config)).status,403);
  assert.equal((await visitFeedback(form({message:"x".repeat(40001)}),{},config)).status,413);
  assert.equal((await visitFeedback(form({email:"invalid"}),{},config)).status,400);
  assert.equal((await visitFeedback(form(),{FULL_INTAKE_RATE:{limit:async()=>({success:false})}},config)).status,429);
});
test("provider failure shows retry without losing the safe rendering of the message",async()=>{
  const r=await visitFeedback(form(),{FULL_INTAKE_RATE:rate},{origin,sendMail:async()=>{throw new Error();}});
  assert.equal(r.status,503);
  const html=await r.text();assert.match(html,/message wasn’t sent/);assert.match(html,/&lt;script&gt;/);
});
