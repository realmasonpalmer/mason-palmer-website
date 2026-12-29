import test from "node:test";
import assert from "node:assert/strict";
import {contentPage} from "../src/job-records.mjs";
import {fixtureDb,seed,origin,RECORDS} from "./fixtures/content-board.mjs";
const headers={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin};
const good={title:"Counter stand",spoken_hook:"Watch your feet at the counter.",on_screen_hook:"Try this while you cook",script:"Watch your feet at the counter.\nMost people lock their knees and hold the edge.\nPause when the kettle starts to boil.\nThen shift side to side and stand tall.",visual_direction:"Feet at the counter\nKnees locked, hands on the edge\nPause as the kettle boils\nShift side to side, then stand",setup:"Kitchen",cta:"",caption:"While the kettle boils.",runtime_seconds:31};
const answer=(out,more={})=>Response.json({stop_reason:"end_turn",content:[{type:"thinking",thinking:""},{type:"text",text:typeof out==="string"?out:JSON.stringify(out)}],...more});
function setup(t,reply=()=>answer(good),env={ANTHROPIC_API_KEY:"test-key"},records=RECORDS){
 const db=fixtureDb(),calls=[];seed(db,records);
 t.mock.method(console,"error",()=>{});
 t.mock.method(globalThis,"fetch",async(url,init)=>{if(String(url).includes("youtube.com"))return new Response("",{status:404});if(!["follow","manual",undefined].includes(init.redirect))throw new TypeError("Invalid redirect value");calls.push({url,init,body:JSON.parse(init.body)});return reply();});
 const all={PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:"enabled",...env},render=(b,status=200)=>new Response(b,{status});
 const ask=(q,init={})=>contentPage(new Request(origin+"/admin/content"+q,{headers,...init}),all,origin,render);
 const task=async(kind,id)=>(await (await ask("?card="+kind+":"+id)).json()).task;
 const spin=async(x,body={})=>{const r=await ask("",{method:"POST",body:new URLSearchParams({op:"spin",proof:x.board.proof,draft_id:crypto.randomUUID(),idea:"",...body})});return {code:r.status,...await r.json()};};
 const rows=()=>db.sql.prepare("SELECT kind,key,data FROM practice_job_records ORDER BY kind,key").all();
 return {calls,task,spin,rows,made:()=>rows().filter(r=>r.key.startsWith("SPIN-")).map(r=>JSON.parse(r.data)),old:()=>JSON.stringify(rows().filter(r=>!r.key.startsWith("SPIN-")))};
}

test("a spin sends the saved original and the idea, and creates one filed draft",async t=>{
 const x=setup(t),before=x.old(),r=await x.spin(await x.task("script","S-1"),{idea:"At the kitchen counter"});
 assert.equal(r.code,200);
 const {url,init,body}=x.calls[0];
 assert.equal(url,"https://api.anthropic.com/v1/messages");assert.equal(init.headers["x-api-key"],"test-key");assert.equal(body.model,"claude-opus-5-6");
 const prompt=body.messages[0].content;
 for(const part of ["You are standing up wrong","Stop doing this","Feet on the floor, camera at knee height","Habit, pause, small change","Sit near the front of the chair","At the kitchen counter","Most people rock back and throw their hands out","<beats>","exactly 4 spoken lines","Do not reinterpret, soften, embellish or replace"])assert.ok(prompt.includes(part)||body.system.includes(part),part);
 assert.doesNotMatch(prompt,/@movewell/);
 const [card]=x.made();
 assert.equal(card.status,"DRAFT");assert.equal(card.spoken_hook,good.spoken_hook);assert.equal(card.on_screen_hook,good.on_screen_hook);assert.equal(card.script,good.script);assert.equal(card.runtime,31);assert.equal(card.cta,undefined);
 assert.equal(card.slot_id,"B01-somatic_awareness");assert.equal(card.mapping_locked,true);assert.equal(card.source_hook_id,"H-1");assert.equal(card.spin_idea,"At the kitchen counter");assert.equal(card.repackaged_from,"script:S-1");
 assert.match(r.task.source.embed,/aqz-KE-bpKQ/);assert.equal(r.task.stage,"DRAFT");assert.equal(x.old(),before);
});

test("hooks and videos work too, and a new card is filed where the owner is looking",async t=>{
 const x=setup(t);
 const missing=await x.spin(await x.task("hook","H-2"));
 assert.equal(missing.code,409);assert.match(missing.message,/full original script isn’t available/);assert.equal(x.made().length,0);assert.equal(x.calls.length,0);
 const v=await x.spin(await x.task("video","V-1"),{idea:"In a car park",m_program:"neck_shoulders",m_pillar:"listen",m_state:"confirmed",m_lock:"1"});
 assert.equal(v.code,200);const card=x.made().find(c=>c.source_video_id==="V-1");assert.equal(card.program_id,"neck_shoulders");assert.equal(card.pillar,"listen");
 assert.match(x.calls[0].body.messages[0].content,/In a car park/);assert.match(x.calls[0].body.messages[0].content,/<beats>/);assert.equal(x.calls.length,1);
});

test("a retry returns the finished card without paying again",async t=>{
 const x=setup(t),card=await x.task("hook","H-1"),draft_id=crypto.randomUUID();
 const one=await x.spin(card,{draft_id}),two=await x.spin(card,{draft_id});
 assert.equal(one.task.id,two.task.id);assert.equal(x.calls.length,1);assert.equal(x.made().length,1);
 assert.equal((await x.spin(await x.task("hook","H-3"),{draft_id})).code,409);
 const both=await Promise.all([x.spin(card,{draft_id:draft_id.replace(/^./,"a")}),x.spin(card,{draft_id:draft_id.replace(/^./,"a")})]);
 assert.deepEqual(both.map(r=>r.code),[200,200]);assert.equal(new Set(both.map(r=>r.task.id)).size,1);
});

test("no key, bad input or a bad answer creates nothing and says why",async t=>{
 const off=setup(t,undefined,{}),none=await off.spin(await off.task("hook","H-1"));
 assert.equal(none.code,503);assert.match(none.message,/ANTHROPIC_API_KEY/);assert.equal(off.calls.length,0);assert.equal(off.made().length,0);
 const err=(status,type,message="")=>()=>Response.json({type:"error",error:{type,message}},{status});
 for(const [reply,code,says] of [
  [err(401,"authentication_error"),503,/rejected the API key/],[err(400,"invalid_request_error","Your credit balance is too low"),503,/out of credit/],[err(529,"overloaded_error"),503,/busy/],[err(500,"api_error"),502,/Try again/],
  [()=>{throw new Error("offline");},502,/didn’t answer/],[()=>answer("",{stop_reason:"refusal"}),422,/declined/],[()=>answer("{\"title\":\"cut",{stop_reason:"max_tokens"}),502,/incomplete/],
  [()=>answer("not json"),502,/incomplete/],[()=>answer({...good,script:" "}),502,/incomplete/],[()=>answer(good,{stop_reason:"schema_enforcement_failed"}),502,/incomplete/],
 ]){const x=setup(t,reply),r=await x.spin(await x.task("hook","H-1"));assert.equal(r.code,code);assert.match(r.message,says);assert.equal(x.made().length,0);assert.doesNotMatch(JSON.stringify(r),/test-key/);}
 const x=setup(t),card=await x.task("hook","H-1");
 assert.equal((await x.spin(card,{idea:"x".repeat(2001)})).code,400);assert.equal((await x.spin(card,{draft_id:"nope"})).code,400);assert.equal((await x.spin({board:{proof:"bad"}})).code,403);assert.equal(x.calls.length,0);
});

test("a summary is not enough, a beat mismatch is retried, and a dropped idea is refused",async t=>{
 const summary={...RECORDS,hook:RECORDS.hook.map(h=>h.key==="H-1"?{...h,original_script:"Beat breakdown (paraphrased, not word for word; full transcript is at the source URL):\n0:00 habit.\n0:08 change."}:h),video:RECORDS.video.map(({original_script,...v})=>v)};
 const blocked=setup(t,undefined,{ANTHROPIC_API_KEY:"test-key"},summary);
 const stop=await blocked.spin(await blocked.task("script","S-1"),{idea:"At the kitchen counter"});
 assert.equal(stop.code,409);assert.match(stop.message,/full original script isn’t available/);assert.equal(blocked.calls.length,0);assert.equal(blocked.made().length,0);
 const loose=setup(t,()=>answer({...good,script:"Stand tall.\nBreathe."}));
 const miss=await loose.spin(await loose.task("script","S-1"),{idea:"At the kitchen counter"});
 assert.equal(miss.code,502);assert.match(miss.message,/didn’t follow the original beats/);assert.equal(loose.calls.length,2);assert.equal(loose.made().length,0);
 const drifted=setup(t,()=>answer({...good,script:"Try a gentle stretch today.\nKeep the room quiet and easy.\nPause and notice your breath.\nThen stand and drink some water."}));
 const lost=await drifted.spin(await drifted.task("hook","H-1"),{idea:"At the kitchen counter"});
 assert.equal(lost.code,502);assert.equal(drifted.made().length,0);
});

