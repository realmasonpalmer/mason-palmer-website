import test from "node:test";
import assert from "node:assert/strict";
import {contentPage} from "../src/job-records.mjs";
import {originals,shortlist} from "../src/content-match.mjs";
import {fixtureDb,seed,origin,RECORDS} from "./fixtures/content-board.mjs";
const headers={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin};
const good={title:"Desk neck check",spoken_hook:"You are turning your head wrong.",on_screen_hook:"Stop doing this",script:"You are turning your neck wrong at the desk.\nMost desk people snap the turn and lose the check.\nPause when you reach a slow neck turn.\nThen check the desk posture and turn again.",visual_direction:"Desk, chest up\nSlow neck turn\nPause\nTurn again",setup:"Desk",cta:"",caption:"One check.",runtime_seconds:20};
const pick={original:1,fit:"close",match_reason:"It shows one habit and one small change.",program_id:"neck_shoulders",method:"mobility",place_reason:"A gentle neck movement."};
const answer=(out,more={})=>Response.json({stop_reason:"end_turn",content:[{type:"text",text:JSON.stringify(out)}],...more});
function setup(t,{match=()=>answer(pick),write=()=>answer(good),env={ANTHROPIC_API_KEY:"test-key"},records=RECORDS}={}){
 const db=fixtureDb(),calls=[];seed(db,records);t.mock.method(console,"error",()=>{});
 t.mock.method(globalThis,"fetch",async(url,init)=>{if(String(url).includes("youtube.com"))return new Response("",{status:404});const body=JSON.parse(init.body);calls.push(body);return body.system.startsWith("You sort")?match():write();});
 const all={PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:"enabled",...env};
 const ask=(q,init={})=>contentPage(new Request(origin+"/admin/content"+q,{headers,...init}),all,origin,(b,status=200)=>new Response(b,{status}));
 const proof=async()=>(await (await ask("?capture=1")).json()).proof;
 const go=async(body={})=>{const r=await ask("",{method:"POST",body:new URLSearchParams({op:"capture",proof:await proof(),draft_id:crypto.randomUUID(),idea:"quick neck turn check for desk people",...body})});return {code:r.status,...await r.json()};};
 const rows=()=>db.sql.prepare("SELECT key,data FROM practice_job_records ORDER BY kind,key").all();
 return {calls,ask,go,made:()=>rows().filter(r=>r.key.startsWith("SPIN-")).map(r=>JSON.parse(r.data)),old:()=>JSON.stringify(rows().filter(r=>!r.key.startsWith("SPIN-")))};
}

test("an idea is matched to a real original, written, and filed as one draft",async t=>{
 const x=setup(t),before=x.old(),r=await x.go();
 assert.equal(r.code,200);assert.equal(x.calls.length,2);
 const [match,write]=x.calls.map(c=>c.messages[0].content);
 assert.match(match,/1\. READY outlier 9\.1x\nTitle: Why your back hates chairs\nSpoken hook: You are standing up wrong/);
 assert.match(match,/quick neck turn check/);assert.doesNotMatch(match,/@movewell|Old hook, no labels/);
 assert.match(write,/You are standing up wrong/);assert.match(write,/Most people rock back and throw their hands out/);assert.match(write,/quick neck turn check/);assert.match(write,/Fill the original beats/);assert.match(write,/<beats>/);
 assert.doesNotMatch(write,/current_version|Sit near the front of the chair/,"an older take on the same reel stays out");
 const [card]=x.made();
 assert.equal(card.source_hook_id,"H-1");assert.equal(card.repackaged_from,"hook:H-1");assert.equal(card.status,"DRAFT");assert.equal(card.spoken_hook,good.script.split("\n")[0]);assert.equal(card.original_script.includes("Most people rock back"),true);
 assert.deepEqual([card.program_id,card.pillar,card.sub_pillar,card.classification_state,card.week_number,card.mapping_locked],["neck_shoulders","lengthen","mobility","proposed",undefined,undefined]);
 assert.equal(r.note,"Matched: It shows one habit and one small change. Filed in Neck & Shoulders · Lengthen · Mobility.");
 assert.match(r.task.source.embed,/aqz-KE-bpKQ/);assert.equal(x.old(),before);
 assert.match(await (await x.ask("?tab=scripts&program=neck_shoulders&pillar=lengthen")).text(),/Desk neck check/);
});

test("a retry returns the same card without paying again",async t=>{
 const x=setup(t),draft_id=crypto.randomUUID(),one=await x.go({draft_id}),two=await x.go({draft_id});
 assert.equal(one.task.id,two.task.id);assert.equal(two.note,one.note);assert.equal(x.calls.length,2);assert.equal(x.made().length,1);
 assert.equal((await x.go({draft_id,idea:"something else"})).code,409);
});

test("an unclear place is left Unassigned and a loose match says so",async t=>{
 const x=setup(t,{match:()=>answer({...pick,fit:"loose",program_id:"unsure",method:"unsure"})}),r=await x.go();
 assert.match(r.note,/^Closest match: .* Filed in Unassigned\.$/);assert.equal(x.made()[0].program_id,undefined);assert.equal(x.made()[0].classification_state,undefined);
});

test("bad input, no key, no originals or a bad answer creates nothing",async t=>{
 const x=setup(t);
 for(const [body,code] of [[{idea:"  "},400],[{idea:"x".repeat(4001)},400],[{draft_id:"no"},400],[{proof:"bad"},403]])assert.equal((await x.go(body)).code,code);
 assert.equal(x.calls.length,0);
 for(const [opts,code,says] of [[{env:{}},503,/ANTHROPIC_API_KEY/],[{records:{hook:[{key:"H",adapted_hook:"Mine"}]}},409,/No saved video/],[{match:()=>answer({...pick,original:99})},502,/No match/],[{match:()=>answer(pick,{stop_reason:"refusal"})},422,/declined/],[{write:()=>answer({...good,script:""})},502,/incomplete/]]){
  const y=setup(t,opts),r=await y.go();assert.equal(r.code,code);assert.match(r.message,says);assert.equal(y.made().length,0);
 }
});

test("ready originals lead, rejected ones drop out, and one reel counts once",()=>{
 const deps={linkKey:v=>typeof v==="string"?v:"",stageOf:(r,type)=>r.status||(type==="script"?"DRAFT":"NEW")};
 const list=originals({
  scripts:[{key:"A",status:"READY TO FILM",source_hook_id:"H1"},{key:"B",status:"READY TO FILM",source_hook_id:"H1"},{key:"C",status:"READY TO FILM",original_script:"Own words"},{key:"D",original_script:"Only a draft"}],
  hooks:[{key:"H1",original_spoken_hook:"One",video_id:"V1"},{key:"H2",original_spoken_hook:"Neck stretch"},{key:"H3",original_spoken_hook:"No",status:"REJECTED"},{key:"H4",original_spoken_hook:"Feet"}],
  videos:[{key:"V1",original_script:"Used by H1"},{key:"V2",video_title:"Only a title"}]},deps);
 assert.deepEqual(list.map(o=>[o.type,o.row.key,o.ready]),[["hook","H1",true],["script","C",true],["hook","H2",false],["hook","H4",false]]);
 assert.deepEqual(shortlist(list,"stretching my neck",3).map(o=>o.row.key),["H1","C","H2"]);
});

test("a matched original with only a summary stops instead of writing a generic script",async t=>{
 const records={...RECORDS,hook:RECORDS.hook.map(h=>h.key==="H-1"?{...h,original_script:"Beat breakdown (paraphrased, not word for word; full transcript is at the source URL):\n0:00 habit, then change."}:h),video:RECORDS.video.map(v=>{const {original_script,...rest}=v;return rest;})};
 const x=setup(t,{records}),r=await x.go();
 assert.equal(r.code,409);assert.match(r.message,/full original script isn’t available/);assert.equal(x.made().length,0);assert.equal(x.calls.length,1);
});

test("the box sits at the top of Film and Scripts only",async t=>{
 const x=setup(t),has=async q=>(await (await x.ask(q)).text()).includes("data-capture ");
 assert.deepEqual(await Promise.all(["","?tab=scripts","?tab=hooks","?tab=scripts&view=coverage"].map(has)),[true,true,false,false]);
});
