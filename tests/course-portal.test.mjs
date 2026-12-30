import test from "node:test";
import assert from "node:assert/strict";
import {coursePage} from "../src/course-page.mjs";
import {courseTick,vttText,ITEM} from "../src/course-media.mjs";
import {recordsList,recordsUpsert} from "../src/job-records.mjs";
import {filmNext,weekMovements,placeOf,WEEKS} from "../src/course-plan.mjs";
import {fixtureDb,seed,origin,RECORDS} from "./fixtures/content-board.mjs";
import {fakeStream,said,uses,filed,HOST} from "./fixtures/course.mjs";
const headers={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin},uuid=()=>crypto.randomUUID();
function setup(t,{claude=()=>said(filed),env={},stream=fakeStream()}={}){
 const db=fixtureDb(),calls=[];seed(db,RECORDS);
 t.mock.method(console,"error",()=>{});
 t.mock.method(globalThis,"fetch",async(url,init={})=>{
  if(!["follow","manual",undefined].includes(init.redirect))throw new TypeError("Invalid redirect value");
  if(String(url).startsWith("https://"+HOST))return new Response(new Uint8Array([255,216,255,1]),{headers:{"Content-Type":"image/jpeg"}});
  if(String(url).startsWith("https://api.cloudflare.com/")){calls.push({url,init});return new Response(null,{status:201,headers:{Location:"https://upload.cloudflarestream.com/tus/1","stream-media-id":"bigvid"}});}
  assert.equal(url,"https://api.anthropic.com/v1/messages");const body=JSON.parse(init.body);calls.push({url,init,body});return claude(body,calls.length);
 });
 const all={PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:"enabled",ANTHROPIC_API_KEY:"test-key",STREAM:stream.binding,...env},ctx={waitUntil(){}};
 const get=(q="")=>coursePage(new Request(origin+"/admin/course"+q,{headers}),all,ctx,origin,(b,status=200)=>new Response(b,{status}));
 const raw=async body=>{const {proof}=await (await get("?proof=1")).json();return coursePage(new Request(origin+"/admin/course",{method:"POST",headers,body:new URLSearchParams({proof,...body})}),all,ctx,origin,null);};
 const post=async body=>{const r=await raw(body);return {code:r.status,...await r.json()};};
 const ask=async(question,id=uuid())=>{const r=await raw({op:"ask",id,question});assert.equal(r.status,200);const rows=(await r.text()).trim().split("\n").map(x=>JSON.parse(x));return rows.at(-1);};
 const row=(kind,key)=>{const r=db.sql.prepare("SELECT data FROM practice_job_records WHERE kind=? AND key=?").get(kind,key);return r&&JSON.parse(r.data);};
 return {db,all,calls,stream,get,raw,post,ask,row,claude:()=>calls.filter(c=>c.body),upload:async(more={})=>{const id=uuid();const a=await post({op:"start",id,name:"clip.mov",size:"5000",...more});assert.equal(a.code,200,a.message);return {id,start:a,end:await post({op:"uploaded",id})};}};
}
const put=(x,role,program,week,sub,more={})=>{const id=uuid();x.db.sql.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?)").run(ITEM,id,JSON.stringify({media:"video",media_id:"v",state:"placed",title:role+week+sub,role,...placeOf(program,week,sub).place,...more}));return id;};

test("an upload is transcribed, seen and filed into the course",async t=>{
 const x=setup(t),{id,start,end}=await x.upload({note:"For desk people"});
 assert.equal(start.url,"https://upload.videodelivery.net/one-time");assert.equal(start.mode,"basic");assert.equal(x.stream.uploads[0].requireSignedURLs,true);
 assert.equal(end.item.state,"placed");assert.match(end.item.where,/Neck & Shoulders · Lesson 1 · Body scan/);assert.deepEqual(x.stream.generated,["vid1"]);
 const saved=x.row(ITEM,id);assert.equal(saved.transcript,"Let your shoulders be heavy.\nNow roll one slowly.");assert.equal(saved.slot_id,"N01-body_scan");
 const content=x.claude()[0].body.messages[0].content;assert.equal(content.filter(c=>c.type==="image").length,4);
 for(const part of ["Let your shoulders be heavy.","For desk people","S-2 | Morning back scan"])assert.ok(content.at(-1).text.includes(part),part);
 assert.doesNotMatch(JSON.stringify(end),/transcript|vid1/);
 const page=await (await x.get()).text();assert.match(page,/Heavy shoulders/);
});
test("an upload from a filed card keeps that card's place and marks it filmed",async t=>{
 const x=setup(t),{id,end}=await x.upload({card:"S-2"});
 assert.equal(x.row(ITEM,id).slot_id,"B02-body_scan");assert.equal(x.row("script","S-2").status,"FILMED");assert.equal(end.item.unsure,false);
 assert.equal((await x.post({op:"start",id:uuid(),size:"5",card:"NOPE"})).code,404);
});
test("a confident match marks the card filmed, a guess does not and asks for a check",async t=>{
 const x=setup(t,{claude:()=>said({...filed,script_id:"S-4"})});await x.upload();assert.equal(x.row("script","S-4").status,"FILMED");
 const y=setup(t,{claude:()=>said({...filed,script_id:"S-4",sure:false})});const {id}=await y.upload();
 assert.equal(y.row("script","S-4").status,"READY TO FILM");assert.equal(y.row(ITEM,id).unsure,true);assert.match(await (await y.get()).text(),/Best guess:/);
 const z=setup(t,{claude:()=>said({...filed,week_number:9})}),r=await z.upload();assert.equal(z.row(ITEM,r.id).sub_pillar,"body_scan");assert.ok(z.row(ITEM,r.id).week_number<=4);assert.equal(z.row(ITEM,r.id).unsure,true);
});
test("the timer finishes uploads after the page closes, and Claude is paid once",async t=>{
 const stream=fakeStream({ready:false,caption:"inprogress"}),x=setup(t,{stream}),{id,end}=await x.upload();
 assert.equal(end.item.state,"uploading");stream.ready=true;await courseTick(x.all);assert.equal(x.row(ITEM,id).state,"transcribing");
 await courseTick(x.all);assert.equal(x.claude().length,0);stream.caption="ready";
 await Promise.all([courseTick(x.all),x.post({op:"status",ids:id})]);await courseTick(x.all);
 assert.equal(x.row(ITEM,id).state,"placed");assert.equal(x.claude().length,1);
});
test("Claude failing three times leaves the upload safe for the owner to place",async t=>{
 const x=setup(t,{claude:()=>Response.json({error:{type:"overloaded_error"}},{status:529})}),{id}=await x.upload();
 for(let i=0;i<2;i++){x.db.sql.prepare("UPDATE practice_job_records SET data=json_set(data,'$.claimed_ms',0) WHERE key=?").run(id);await courseTick(x.all);}
 assert.equal(x.row(ITEM,id).state,"sort");assert.match(x.row(ITEM,id).problem,/busy/);
 assert.equal((await x.post({op:"item",id,title:"Mine",role:"practice",program_id:"lower_back",week_number:"9",sub_pillar:"body_scan"})).code,400);
 assert.equal((await x.post({op:"item",id,title:"Mine",role:"practice",program_id:"lower_back",week_number:"9",sub_pillar:"stability"})).item.state,"placed");
 await x.post({op:"remove",id});assert.doesNotMatch(await (await x.get("?program=lower_back")).text(),/Mine/);
});
test("setup problems and big files say what to do",async t=>{
 const big=String(900*1e6),x=setup(t);
 assert.match((await x.post({op:"start",id:uuid(),name:"a",size:big})).message,/STREAM_API_TOKEN/);
 const y=setup(t,{env:{STREAM_API_TOKEN:"tok",CLOUDFLARE_ACCOUNT_ID:"acct"}}),r=await y.post({op:"start",id:uuid(),name:"a b.mov",size:big});
 assert.equal(r.mode,"tus");assert.equal(r.url,"https://upload.cloudflarestream.com/tus/1");assert.equal(y.calls[0].init.headers["Upload-Length"],big);assert.match(y.calls[0].init.headers["Upload-Metadata"],/requiresignedurls/);assert.doesNotMatch(JSON.stringify(r),/tok/);
 const off=fakeStream();off.off=true;assert.match((await setup(t,{stream:off}).post({op:"start",id:uuid(),size:"5"})).message,/Stream is on/);
 assert.match((await setup(t,{env:{STREAM:undefined}}).post({op:"start",id:uuid(),size:"5"})).message,/Turn on Stream/);
});
test("photos are kept privately and filed by what they show",async t=>{
 const x=setup(t),id=uuid(),data=Buffer.from([255,216,255,224,1,2,3,4,5]).toString("base64");
 const r=await x.post({op:"photo",id,name:"p.jpg",data});assert.equal(r.item.state,"placed");assert.equal(r.item.role,"extra");
 assert.equal(x.claude()[0].body.messages[0].content[0].source.data,data);
 const img=await x.get("?photo="+id);assert.equal(img.headers.get("Content-Type"),"image/jpeg");assert.match(img.headers.get("Cache-Control"),/private/);
 assert.equal((await x.post({op:"photo",id:uuid(),data:"PHNjcmlwdD4="})).code,400);
});
test("Claude builds the course with tools, and one undo puts it all back",async t=>{
 const seen=[],x=setup(t,{claude:body=>{seen.push(structuredClone(body.messages));return seen.length===1?uses(["search_library",{query:"back scan",kind:"any"}],["read_card",{kind:"script",id:"S-2"}]):seen.length===2?uses(
  ["write_week",{week_id:"N01",overview:"Start by noticing.",checkin:"How did it feel?"}],["write_week",{week_id:"N01",assessment:"no"}],["file_script",{id:"S-4",program_id:"lower_back",week_number:9,sub_pillar:"stability",role:"lesson"}],
  ["update_upload",{id:item,program_id:"neck_shoulders",week_number:3,sub_pillar:"breathwork"}],["draft_script",{program_id:"neck_shoulders",week_number:1,sub_pillar:"anatomy",role:"lesson",title:"Under the skin",spoken_hook:"Feel this.",script:"Feel this.\nThen rest.",based_on:"H-1"}],["delete_all",{}]):said("Week 1 is written.");}});
 const item=put(x,"lesson","neck_shoulders",1,"body_scan"),before={s:x.row("script","S-4"),i:x.row(ITEM,item)},id=uuid(),end=await x.ask("Build week 1",id);
 assert.equal(end.answer,"Week 1 is written.");assert.equal(end.changed.length,4);
 // Each request repeats the last one exactly and only adds to it.
 assert.deepEqual(seen[2].slice(0,3),seen[1]);assert.equal(seen[1][1].content[0].signature,"sig");
 const [found,card]=seen[1][2].content;assert.match(found.content,/S-2/);assert.match(card.content,/Before you get up/);
 const errors=seen[2][4].content.map(r=>Boolean(r.is_error));assert.deepEqual(errors,[false,true,false,false,false,true]);
 assert.equal(x.row("course_week","N01").overview,"Start by noticing.");assert.equal(x.row("script","S-4").slot_id,"B09-stability");assert.equal(x.row(ITEM,item).slot_id,"N03-breathwork");
 const draft=x.db.sql.prepare("SELECT key,data FROM practice_job_records WHERE key LIKE 'COURSE-%'").get();assert.equal(JSON.parse(draft.data).status,"DRAFT");assert.equal(JSON.parse(draft.data).source_hook_id,"H-1");
 const u=await x.post({op:"undo",id});assert.deepEqual([u.undone,u.kept],[4,0]);
 assert.deepEqual(x.row("script","S-4"),before.s);assert.deepEqual(x.row(ITEM,item),before.i);assert.equal(x.row("course_week","N01").overview,undefined);assert.equal(x.row("script",draft.key).status,"ARCHIVED");
 assert.equal((await x.post({op:"undo",id})).undone,0);
});
test("undo leaves later edits alone, and a failure partway reports what was saved",async t=>{
 let n=0;const x=setup(t,{claude:()=>++n===1?uses(["write_week",{week_id:"B02",title:"New"}]):Response.json({error:{type:"api_error"}},{status:500})}),id=uuid(),end=await x.ask("Go",id);
 assert.equal(end.partial,true);assert.match(end.answer,/already saved/);assert.equal(end.undo,id);
 await x.post({op:"week",id:"B02",title:"Mine"});assert.deepEqual((({undone,kept})=>[undone,kept])(await x.post({op:"undo",id})),[0,1]);assert.equal(x.row("course_week","B02").title,"Mine");
 const y=setup(t,{claude:()=>Response.json({stop_reason:"max_tokens",content:[{type:"tool_use",id:"a",name:"write_week",input:{week_id:"N01"}}]})}),cut=await y.ask("Go");assert.equal(cut.changed.length,0);assert.equal(cut.partial,true);assert.equal(y.row("course_week","N01"),undefined);
});
test("film next goes week by week, picks the missing method and uses cards that exist",()=>{
 const mk=(role,p,w,s,m={})=>({key:uuid(),media:"video",state:"placed",role,...placeOf(p,w,s).place,...m}),cards=RECORDS.script.map(record=>({record,stage:/film$/i.test(record.status||"")?"READY TO FILM":record.status==="FILMED"?"FILMED":"DRAFT"}));
 const fresh=filmNext([],cards);assert.equal(fresh[0].week_number,1);assert.equal(fresh[0].role,"lesson");assert.deepEqual(new Set(fresh.slice(0,2).map(x=>x.program_id)).size,2);assert.equal(fresh[2].role,"practice");
 assert.ok(fresh.some(x=>x.card?.key==="S-5"&&x.card.stage==="FILMED"));assert.equal(new Set(fresh.map(x=>x.card?.key).filter(Boolean)).size,fresh.filter(x=>x.card).length);
 const some=[mk("lesson","neck_shoulders",1,"somatic_awareness"),mk("practice","neck_shoulders",1,"breathwork")],n=filmNext(some,[],{program:"neck_shoulders"})[0];
 assert.equal(n.week_number,2);assert.ok(!["somatic_awareness","breathwork"].includes(n.sub_pillar));assert.match(n.why,/Lesson 2 has no lesson video yet, and Listen has no/);
 assert.equal(filmNext(some,[],{focus:"lower_back"})[0].program_id,"lower_back");
 assert.ok(fresh.filter(x=>x.role==="practice").every(x=>!["anatomy","self_assessment"].includes(x.sub_pillar)));
 // A full course asks for nothing it already has.
 const full=[];for(let i=0;i<400;i++){const x=filmNext(full,[],{count:1})[0];if(!x)break;full.push(mk(x.role,x.program_id,x.week_number,x.sub_pillar));}
 assert.equal(filmNext(full,[]).length,0);assert.ok(WEEKS.every(w=>full.filter(x=>x.lesson_id===w.id&&x.role==="practice").length===1),"one movement is enough");
 // Only what a lesson includes: nothing borrowed from earlier lessons, nothing left out.
 assert.equal(weekMovements(some,"neck_shoulders",2).length,0);assert.equal(weekMovements([...some,...Array.from({length:7},()=>mk("practice","neck_shoulders",2,"body_scan"))],"neck_shoulders",2).length,7);
});
test("the client preview never shows private notes, and says nothing is saved",async t=>{
 const x=setup(t);put(x,"lesson","neck_shoulders",1,"body_scan",{title:"Lesson <one>",note:"PRIVATE",transcript:"PRIVATE",reason:"PRIVATE"});put(x,"practice","neck_shoulders",1,"breathwork",{title:"Slow breath"});put(x,"lesson","neck_shoulders",1,"anatomy",{title:"Hidden",state:"filing"});
 await x.post({op:"week",id:"N01",checkin:"How was your neck?"});
 for(const q of ["","&screen=library","&screen=email"]){const h=await (await x.get("?view=client"+q)).text();assert.match(h,/Lesson &lt;one&gt;/);assert.match(h,/Slow breath/);assert.doesNotMatch(h,/PRIVATE|Hidden/);assert.match(h,/Nothing here is saved or sent/);assert.doesNotMatch(h,/<form method="post"/);}
 assert.match(await (await x.get("?view=client&screen=email")).text(),/How was your neck\?/);
 assert.match(await (await x.get("?view=client&as=w4")).text(),/Monthly progress check/);assert.match(await (await x.get("?view=client&as=ended")).text(),/Your access has ended/);
 assert.doesNotMatch(await (await x.get("?view=client&show=live&screen=library")).text(),/Slow breath/);
});
test("requests need a signed form, and jobs can’t reach course records",async t=>{
 const x=setup(t),bad=await coursePage(new Request(origin+"/admin/course",{method:"POST",headers,body:new URLSearchParams({op:"remove",id:uuid(),proof:"no"})}),x.all,{},origin,null);assert.equal(bad.status,403);
 const cross=await coursePage(new Request(origin+"/admin/course",{method:"POST",headers:{...headers,Origin:"https://evil.test"},body:new URLSearchParams({op:"ask"})}),x.all,{},origin,null);assert.equal(cross.status,403);
 assert.equal((await recordsList(x.db,new URLSearchParams({kind:ITEM}))).status,400);assert.equal((await recordsUpsert(x.db,{kind:"course_week",action:"upsert",items:[{key:"N01",title:"x"}]})).status,400);
 assert.equal((await x.post({op:"nope"})).code,400);assert.equal(vttText("WEBVTT"),"");
});
