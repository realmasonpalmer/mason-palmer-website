import test from "node:test";
import assert from "node:assert/strict";
import {feedbackUrl,runFeedbackFollowup,feedbackDue} from "../src/visit-feedback-followup.mjs";
const visit={kind:"manual",id:"test-visit",starts_at:"2026-12-16T01:00:00Z",email:"client@example.com"};
const event={id:visit.id,status:"confirmed",start:{dateTime:visit.starts_at},end:{dateTime:"2026-12-16T02:00:00Z"}};
const at=Date.parse("2026-12-16T04:00:00Z"),enabledSince=Date.parse("2026-12-16T00:00:00Z");
test("only a matching completed calendar event is due two hours after the end",()=>{
 assert.ok(feedbackDue(visit,event,at,enabledSince));
 assert.ok(!feedbackDue(visit,event,at-1,enabledSince));
 assert.ok(!feedbackDue(visit,event,at,Date.parse(visit.starts_at)+1));
 assert.ok(!feedbackDue(visit,{...event,status:"cancelled"},at,enabledSince));
 assert.ok(!feedbackDue(visit,{...event,start:{dateTime:"2026-12-16T01:30:00Z"}},at,enabledSince));
 assert.ok(!feedbackDue(visit,{...event,extendedProperties:{private:{attendance:"no-show"}}},at,enabledSince));
 assert.ok(!feedbackDue(visit,null,at,enabledSince));
});
test("email and explicitly eligible SMS independently contain the feedback URL",async()=>{
 const messages=[];
 const options={at,now:at,enabledSince,list:async()=>[visit],calendar:async()=>event,canEmail:async()=>true,
  smsPhone:async()=>"+15035550100",deliver:async(_,message)=>messages.push(message)};
 await runFeedbackFollowup(options);
 assert.deepEqual(messages.map(m=>m.channel),["email","sms"]);
 assert.ok(messages.every(m=>m.body.includes(feedbackUrl)));
 assert.match(messages[1].body,/Reply STOP/i);
 const initialKeys=messages.map(m=>m.key);
 messages.length=0;
 await runFeedbackFollowup({...options,smsPhone:async()=>null});
 assert.deepEqual(messages.map(m=>m.key),initialKeys.slice(0,1));
 messages.length=0;
 await runFeedbackFollowup({...options,canEmail:async()=>false});
 assert.deepEqual(messages.map(m=>m.channel),["sms"]);
 messages.length=0;
 await runFeedbackFollowup({...options,calendar:async()=>{throw new Error("not found");}});
 assert.equal(messages.length,0);
});
