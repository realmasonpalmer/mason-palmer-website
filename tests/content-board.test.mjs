import test from "node:test";
import assert from "node:assert/strict";
import {leadsApi} from "../src/leads-api.mjs";
import {contentPage,videoTitle} from "../src/job-records.mjs";
import {writeRecord,readRecord,revisionOf} from "../src/job-record-store.mjs";
import {SLOTS,PROGRAMS,PILLARS,normalizeCurriculum,coverage,pickToFilm,readCurriculum} from "../src/content-curriculum.mjs";
import {trustedMedia} from "../src/content-board.mjs";
import {contentBoardScript} from "../src/content-board-ui.mjs";
import {fixtureDb,seed,ownerWorker,origin,RECORDS} from "./fixtures/content-board.mjs";

const key="a".repeat(64),headers={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin};
const decode=s=>s.replace(/&(?:quot|amp|lt|gt|#39);/g,x=>({"&quot;":'"',"&amp;":"&","&lt;":"<","&gt;":">","&#39;":"'"}[x]));
const tasks=html=>[...html.matchAll(/data-task="([^"]+)"/g)].map(([,x])=>JSON.parse(decode(x)));
const board=html=>html.slice(html.indexOf('class="pipe-board'));
const ids=html=>tasks(board(html)).map(t=>t.id).sort();
function setup(records=RECORDS,flag="enabled"){
 const db=fixtureDb();seed(db,records);
 const env={PRACTICE_DB:db,PRACTICE_LEADS_TOKEN:key,PRACTICE_CONTENT_CURRICULUM:flag};
 const render=(body,status=200)=>new Response(body,{status});
 const get=(q="",more={},as=env)=>contentPage(new Request(origin+"/admin/content"+q,{headers:{...headers,...more}}),as,origin,render);
 const post=(body,more={},q="")=>contentPage(new Request(origin+"/admin/content"+q,{method:"POST",headers:{...headers,...more},body:new URLSearchParams(body)}),env,origin,render);
 const api=async(path,body)=>{const r=await leadsApi(new Request(origin+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+key,...(body?{"Content-Type":"application/json"}:{})},body:body&&JSON.stringify(body)}),env,origin);return {code:r.status,...await r.json()};};
 const put=(kind,items)=>api("/api/leads",{segment:"records",kind,action:"upsert",items});
 const task=async(kind,id)=>(await (await get("?card="+encodeURIComponent(kind+":"+id))).json()).task;
 const save=async(t,body)=>{const r=await post({op:"save",proof:t.board.proof,revision:t.board.revision,...body});return {code:r.status,...await r.json()};};
 const dump=()=>JSON.stringify(db.sql.prepare("SELECT * FROM practice_job_records ORDER BY kind,key").all());
 const saved=(kind,id)=>JSON.parse(db.sql.prepare("SELECT data FROM practice_job_records WHERE kind=? AND key=?").get(kind,id).data);
 return {db,env,get,post,api,put,task,save,dump,saved,page:async(q,more)=>(await get(q,more)).text()};
}

test("curriculum has 104 lessons: 52 a program, four of each method, 5/5/3 a week",()=>{
 assert.equal(SLOTS.length,104);assert.equal(new Set(SLOTS.map(s=>s.slot_id)).size,104);
 for(const program of Object.keys(PROGRAMS)){
  const mine=SLOTS.filter(s=>s.program_id===program);assert.equal(mine.length,52);
  for(const [pillar,p] of Object.entries(PILLARS))for(const sub of p.subs)assert.deepEqual(mine.filter(s=>s.sub_pillar===sub).map(s=>s.week_number),p.weeks,pillar);
  assert.deepEqual(Array.from({length:12},(_,i)=>mine.filter(s=>s.week_number===i+1).length),[5,5,5,5,5,5,5,5,3,3,3,3]);
 }
 for(const s of SLOTS)assert.deepEqual(normalizeCurriculum({slot_id:s.slot_id}).fields,{slot_id:s.slot_id,program_id:s.program_id,pillar:s.pillar,sub_pillar:s.sub_pillar,lesson_id:s.lesson_id,week_number:s.week_number,curriculum_version:1});
 assert.ok(normalizeCurriculum({slot_id:"N01-stability"}).error);
 assert.equal(normalizeCurriculum({slot_id:"B09-stability"}).fields.pillar,"strengthen");
 for(const bad of [{slot_id:"N01-1"},{program_id:"hips"},{sub_pillar:"yoga",week_number:2},{pillar:"listen",sub_pillar:"yoga"},{week_number:"3"},{week_number:13},{lesson_id:"B02",program_id:"neck_shoulders"},{curriculum_version:2},{mapping_locked:"yes"},{asset_role:"ad"}])assert.ok(normalizeCurriculum(bad).error,JSON.stringify(bad));
 assert.deepEqual(normalizeCurriculum({program_id:"lower_back",classification_state:"proposed"}).fields,{program_id:"lower_back",classification_state:"proposed",curriculum_version:1});
 assert.equal(PROGRAMS.neck_shoulders.titles[7],"Reach across your body");assert.equal(PROGRAMS.lower_back.titles[8],"A smoother landing");
});

test("any confirmed script fills its lesson; proposals, sources and reviewed media stay separate",()=>{
 const at={...normalizeCurriculum({slot_id:"B09-stability"}).fields};
 const rec=(role,state="confirmed",more={})=>({...at,asset_role:role,classification_state:state,...more});
 const slot=(scripts,sources)=>coverage(scripts,sources).get("B09-stability");
 let s=slot([{record:rec("social_short"),stage:"READY TO FILM"},{record:rec("social_short"),stage:"FILMED"}],[rec("hook"),rec("source"),rec("source","proposed")]);
 assert.equal(s.state,"filmed");assert.equal(s.lessons,2);assert.equal(slot([{record:{...at,classification_state:"confirmed"},stage:"READY TO FILM"}]).state,"approved");assert.equal(s.sources,2);assert.equal(s.proposed,1);
 assert.equal(slot([{record:rec("client_lesson","proposed"),stage:"FILMED"}]).state,"empty");
 for(const [stage,state] of [["DRAFT","draft"],["NEEDS REVISION","draft"],["READY TO FILM","approved"],["FILMED","filmed"],["PUBLISHED","filmed"],["ARCHIVED","empty"]])assert.equal(slot([{record:rec("client_lesson"),stage}]).state,state);
 assert.equal(slot([{record:rec("client_lesson"),stage:"FILMED"}]).clientReady,false);
 for(const more of [{client_asset_url:"",client_asset_reviewed:true},{client_asset_url:"https://x.test/v"},{client_asset_url:" ",client_asset_reviewed:true}])assert.equal(slot([{record:rec("client_lesson","confirmed",more),stage:"FILMED"}]).clientReady,false);
 assert.equal(slot([{record:rec("client_lesson","confirmed",{client_asset_url:"https://x.test/v",client_asset_reviewed:true}),stage:"FILMED"}]).clientReady,true);
 assert.equal(readCurriculum({slot_id:"N01-stability",classification_state:"confirmed"}).classification_state,"review");
});

test("Film today: pinned, then earliest missing lesson, then quality, then the same setup",()=>{
 const c=(id,slot,more={})=>({record:{id,...(slot?normalizeCurriculum({slot_id:slot,asset_role:"client_lesson",classification_state:"confirmed"}).fields:{}),...more}});
 const pick=list=>pickToFilm(list,coverage([])).map(x=>x.record.id);
 assert.deepEqual(pick([c("late","B09-stability",{quality_score:99}),c("early","B01-anatomy",{quality_score:10}),c("short","",{quality_score:100}),c("pin","",{film_pinned:true})]),["pin","early","late"]);
 assert.deepEqual(pick([c("a","",{quality_score:90,setup:"Chair"}),c("b","",{quality_score:80,setup:"Bed"}),c("c","",{quality_score:80,setup:"chair"})]),["a","c","b"]);
 assert.deepEqual(pick([c("one","B01-anatomy",{quality_score:9}),c("again","B01-anatomy",{quality_score:8}),c("next","B02-anatomy")]),["one","next","again"]);
});

test("records past 2,000 page fully, keep offsets working and stay reachable by key",async()=>{
 const x=setup({}),put=x.db.sql.prepare("INSERT INTO practice_job_records(kind,key,data,created_at) VALUES('hook',?,?,?)");
 x.db.sql.exec("BEGIN");for(let i=0;i<2305;i++)put.run("H-"+String(i).padStart(5,"0"),JSON.stringify({n:i,status:i%5?"NEW":"USED"}),"2026-01-01 00:00:"+String(Math.floor(i/50)).padStart(2,"0"));x.db.sql.exec("COMMIT");
 const url="/api/leads?segment=records&kind=hook&limit=500",first=await x.api(url);
 assert.equal(first.total,2305);assert.equal(first.items.length,500);
 const seen=first.items.map(r=>r.key);let next=first.next_cursor;
 await x.put("hook",[{key:"H-NEW",n:1}]);
 while(next){const p=await x.api(url+"&cursor="+next);seen.push(...p.items.map(r=>r.key));next=p.next_cursor;}
 assert.equal(seen.length,2305);assert.equal(new Set(seen).size,2305);assert.ok(!seen.includes("H-NEW"));
 assert.equal((await x.api(url+"&offset=2300")).items.length,6);
 assert.equal((await x.api("/api/leads?segment=records&kind=hook&key=H-00000")).items[0].n,0);
 assert.equal((await x.api(url+"&status=USED")).total,461);
 assert.equal((await x.api(url+"&cursor=nope")).code,400);
 const html=await x.page("?tab=hooks&program=all");
 assert.match(html,/Show all 2306 to copy/);assert.equal(ids(html).length,120);assert.equal((html.match(/class="pipe-count">(\d+)/g)||[]).map(s=>Number(s.split(">")[1])).reduce((a,b)=>a+b),2306);
 assert.equal(ids(await x.page("?tab=hooks&program=all&q=H-0&show=all")).length,2305);
});

test("overlapping status and tagging writes both survive",async()=>{
 const x=setup();
 await x.put("config",[{key:"curriculum_mode",value:"live"},{key:"curriculum_backfill",value:"on"}]);
 await Promise.all([x.put("hook",[{key:"H-3",status:"USED"}]),x.put("hook",[{key:"H-3",program_id:"lower_back",classification_state:"proposed"}]),x.put("hook",[{key:"H-3",note:"third"}])]);
 const h=x.saved("hook","H-3");
 assert.equal(h.status,"USED");assert.equal(h.program_id,"lower_back");assert.equal(h.note,"third");assert.equal(h.adapted_hook,"Old hook, no labels");
});

test("a write that lands between the check and the save is a conflict, not a loss",async()=>{
 const x=setup(),row=await readRecord(x.db,"script","S-1"),revision=await revisionOf(row.raw);
 const real=x.db.prepare;let once=true;
 const racing={...x.db,prepare:q=>{if(once&&q.startsWith("UPDATE")){once=false;x.db.sql.prepare("UPDATE practice_job_records SET data=json_set(data,'$.status','FILMED') WHERE key='S-1'").run();}return real(q);}};
 const done=await writeRecord(racing,"script","S-1",{caption:"mine"},{revision});
 assert.equal(done.conflict,true);assert.equal(done.current.status,"FILMED");assert.notEqual(x.saved("script","S-1").caption,"mine");
 const stale=await x.put("script",[{key:"S-1",status:"DRAFT",if_revision:revision},{key:"S-6",status:"DRAFT"}]);
 assert.equal(stale.code,409);assert.deepEqual(stale.conflicts,["S-1"]);assert.equal(stale.saved,1);assert.equal(x.saved("script","S-1").status,"FILMED");
 const fresh=(await x.api("/api/leads?segment=records&kind=script&key=S-1")).items[0];
 assert.equal((await x.put("script",[{...fresh,status:"PUBLISHED",if_revision:fresh.record_revision}])).code,200);
 assert.equal(x.saved("script","S-1").record_revision,undefined);assert.equal(x.saved("script","S-1").if_revision,undefined);
 assert.equal((await x.put("script",[{key:"S-1",title:"dup",if_revision:"new"}])).code,409);
 assert.equal((await x.put("script",[{key:"S-1",if_revision:"zzz"}])).code,400);
});

test("job classification saves unless turned off, and respects backfill, locks and owner-only fields",async()=>{
 const x=setup(),tag={program_id:"lower_back",sub_pillar:"yoga",week_number:5,classification_state:"proposed"};
 assert.equal((await x.put("video",[{key:"V-8",...tag}])).skipped,undefined);assert.equal(x.saved("video","V-8").sub_pillar,"yoga");
 await x.put("config",[{key:"curriculum_mode",value:"off"}]);
 let r=await x.put("video",[{key:"V-9",video_title:"New",...tag}]);
 assert.equal(r.code,200);assert.equal(r.saved,1);assert.ok(r.skipped[0].fields.includes("program_id"));assert.deepEqual(x.saved("video","V-9"),{video_title:"New"});
 r=await x.put("video",[{key:"V-10",...tag}]);assert.equal(r.saved,0);assert.equal((await x.api("/api/leads?segment=records&kind=video&key=V-10")).total,0);
 await x.put("config",[{key:"curriculum_mode",value:"shadow"}]);
 assert.equal((await x.put("video",[{key:"V-10",...tag}])).saved,0);
 await x.put("config",[{key:"curriculum_mode",value:"live"}]);
 assert.equal((await x.put("video",[{key:"V-10",...tag}])).skipped,undefined);
 assert.equal(x.saved("video","V-10").slot_id,"B05-yoga");assert.equal(x.saved("video","V-10").pillar,"lengthen");
 // Moving to another method never leaves the old slot behind.
 await x.put("video",[{key:"V-10",program_id:"lower_back",sub_pillar:"mobility"}]);
 assert.equal(x.saved("video","V-10").slot_id,undefined);assert.equal(x.saved("video","V-10").sub_pillar,"mobility");
 // Older record, backfill off: the rest of the update still saves.
 r=await x.put("video",[{key:"V-9",views:5,...tag}]);
 assert.equal(x.saved("video","V-9").views,5);assert.equal(x.saved("video","V-9").program_id,undefined);assert.ok(r.skipped[0].fields.includes("slot_id"));
 await x.put("config",[{key:"curriculum_backfill",value:"on"}]);
 await x.put("video",[{key:"V-9",...tag}]);assert.equal(x.saved("video","V-9").slot_id,"B05-yoga");
 await writeRecord(x.db,"video","V-9",{mapping_locked:true});
 r=await x.put("video",[{key:"V-9",views:6,mapping_locked:false,program_id:"neck_shoulders"}]);
 const v=x.saved("video","V-9");assert.equal(v.views,6);assert.equal(v.mapping_locked,true);assert.equal(v.program_id,"lower_back");assert.deepEqual(r.skipped[0].fields.sort(),["mapping_locked","program_id"]);
 assert.equal((await x.put("video",[{key:"V-11",slot_id:"N01-stability"}])).code,400);
 r=await x.put("script",[{key:"S-1",client_asset_url:"https://x.test",client_asset_reviewed:true,film_pinned:true}]);
 assert.equal(r.saved,0);assert.equal(x.saved("script","S-1").client_asset_reviewed,undefined);
});

test("programs filter before paging and unlabelled cards stay visible in All",async()=>{
 const x=setup(),n=RECORDS.script.length;
 assert.equal(ids(await x.page("?tab=scripts")).length,n);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=lower_back")),["S-1","S-2","S-3","S-4"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=neck_shoulders&area=neck")),["S-6"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=neck_shoulders&area=shoulder")),["S-5"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=unassigned")),["N01-1","S-7"]);
 assert.deepEqual(ids(await x.page("?tab=hooks&program=universal")),["H-2"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=lower_back&week=6")),["S-3"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=all&role=social_short")),["S-3"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=all&status=PUBLISHED")),["N01-1"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=all&q=functional+strength")),["S-4"]);
 assert.deepEqual(ids(await x.page("?tab=scripts&program=nonsense&week=99")),ids(await x.page("?tab=scripts")));
 const film=async q=>tasks(await x.page(q)).map(t=>t.id);
 assert.deepEqual(await film("?tab=scripts&program=lower_back&view=film"),["S-1","S-2","S-3","S-4"]);
 const none=await x.page("?tab=scripts&program=neck_shoulders&view=film");assert.match(none,/Nothing is ready to film\. This draft is closest/);assert.deepEqual(tasks(none).map(t=>t.id),["S-6"]);
 assert.match(await x.page("?tab=scripts&program=all&q=zzzz&view=film"),/No ready or draft scripts here/);
});

test("one short menu and the same two quick choices on every screen",async()=>{
 const x=setup();
 for(const [q,on] of [["","Film"],["?tab=scripts","Scripts"],["?tab=scripts&view=coverage","Scripts"],["?tab=hooks","Research"],["?tab=videos","Research"]]){
  const html=await x.page(q),nav=html.split('class="cb-nav"')[1].split("</nav>")[0];
  assert.deepEqual([...nav.split("<details")[0].matchAll(/<a [^>]*>([^<]+)</g)].map(m=>m[1]),["Research","Scripts","Film","Course","Clients"]);
  assert.equal(nav.match(/(?:<a aria-current="page"[^>]*|<summary data-on="yes")>([^<]+)/)[1],on,q);
  const labels=name=>[...html.split('aria-label="'+name+'"')[1].split("</nav>")[0].matchAll(/<a [^>]*>(?:<b>)?([^<]+)/g)].map(m=>m[1]),all=q.includes("coverage")?[]:["All"];
  assert.deepEqual(labels("Program"),[...all,"Neck &amp; Shoulders","Lower Back",...(all.length?["Unassigned"]:[])],q);assert.deepEqual(labels("Sub-pillar"),[...all,"Listen","Lengthen","Strengthen"],q);
  assert.doesNotMatch(html.split("data-task")[0],/<select/,"no dropdowns above the cards");
 }
 // Research says whose work it is, and what only the jobs need sits behind More.
 for(const q of ["?tab=hooks","?tab=videos","?tab=creators"])assert.match(await x.page(q),/Other people’s work, kept with credit\. Clients never see it/);
 const menu=(await x.page("")).split('class="cb-menu"')[1].split("</div>")[0];assert.deepEqual([...menu.matchAll(/<a [^>]*>([^<]+)/g)].map(m=>m[1]),["Job settings","Job log","Results","Brief"]);
 assert.match(await x.page("?tab=scripts&program=lower_back"),/href="\/admin\/course\?program=lower_back"/);
 for(const q of ["?tab=creators","?tab=results","?tab=runs","?tab=brief","?tab=settings"]){const html=await x.page(q);assert.match(html,/class="cb-nav"/);assert.doesNotMatch(html,/cb-seg" aria/);}
 assert.equal((await x.page("")).match(/<button type="button" class="kanban-card-toggle cb-primary"/g).length,1,"Film has one main action");
});

test("pillar tabs filter cards, and lessons group by pillar then method",async()=>{
 const x=setup();
 assert.deepEqual(ids(await x.page("?tab=scripts&program=lower_back&pillar=strengthen")),["S-4"]);
 const only=await x.page("?tab=scripts&program=lower_back&sub=mobility&week=6");
 assert.deepEqual(ids(only),["S-3"]);assert.match(only,/Showing Lesson 6 <a href="\/admin\/content\?tab=scripts&amp;program=lower_back&amp;pillar=lengthen&amp;sub=mobility">Clear/);
 assert.doesNotMatch(await x.page("?tab=scripts&program=unassigned"),/aria-label="Sub-pillar"/);
 assert.deepEqual(ids(await x.page("?tab=hooks&program=all&q=nobody")),["H-2"]);
 const html=await x.page("?tab=scripts&program=lower_back&view=coverage&pillar=listen");
 assert.deepEqual([...html.matchAll(/<a (aria-current="true" )?href="[^"]+"><b>(\w+)<\/b><span>([^<]+)/g)].map(m=>[Boolean(m[1]),m[2],m[3]]),[[true,"Listen","0 of 20 filmed"],[false,"Lengthen","0 of 20 filmed"],[false,"Strengthen","0 of 12 filmed"]]);
 const lessons=html.split('class="cb-lessons"')[1];
 assert.deepEqual([...lessons.matchAll(/<summary><b>([^<]+)/g)].map(m=>m[1]),["Somatic awareness","Body scan","Breathwork","Self assessment","Anatomy"]);
});

test("the last view is remembered, an explicit address wins, and looking never writes",async()=>{
 const x=setup(),before=x.dump();
 const r=await x.get("?tab=scripts&program=lower_back&week=2"),cookie=r.headers.get("Set-Cookie");
 assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/Path=\/admin\/content/);
 const Cookie=cookie.split(";")[0];
 assert.deepEqual(tasks(await x.page("",{Cookie})).map(t=>t.id),["S-1","S-2","S-3","S-4"]);
 assert.deepEqual(ids(await x.page("?tab=scripts",{Cookie})),["S-1","S-2","S-3","S-4"]);
 assert.equal(ids(await x.page("?tab=scripts&program=all",{Cookie})).length,RECORDS.script.length);
 assert.match(await x.page("?tab=scripts",{Cookie}),/href="\/admin\/content\?tab=hooks&amp;program=lower_back"/);
 assert.equal((await x.get("",{Cookie:"content_view=%E0%A4%A"})).status,200);
 for(const q of ["?tab=scripts&view=coverage","?tab=scripts&view=film","?tab=videos","?tab=creators","?tab=results","?tab=runs","?tab=brief","?tab=settings"])assert.equal((await x.get(q)).status,200,q);
 assert.equal(x.dump(),before);
 assert.match(await x.page("?tab=runs"),/href="\/admin\/content\?tab=scripts&amp;view=film"/);
 const proof=decode((await x.page("?tab=scripts&program=lower_back&week=2")).match(/name="proof" value="([^"]+)"/)[1]);
 const back=await x.post({proof,published_url:""},{},"?tab=scripts&program=lower_back&week=2");
 assert.equal(back.headers.get("Location"),"/admin/content?tab=scripts&program=lower_back&week=2");
});

test("coverage lists every week, and an approved short counts as its lesson",async()=>{
 const x=setup(),html=(await Promise.all(["neck_shoulders","lower_back"].flatMap(p=>["listen","lengthen","strengthen"].map(k=>x.page("?tab=scripts&program="+p+"&view=coverage&pillar="+k))))).join("");
 assert.equal((html.match(/data-slot="/g)||[]).length,104);
 for(const [slot,state] of [["B06-mobility","approved"],["B01-somatic_awareness","approved"],["N02-somatic_awareness","filmed"],["N03-self_assessment","draft"],["N12-stability","empty"]])assert.match(html,new RegExp('data-slot="'+slot+'" data-state="'+state+'"'));
 assert.match(html,/1 of 20 filmed/);
});

test("drawer data keeps linked sources, aliases and unknown fields, and escapes everything",async()=>{
 const x=setup(),html=await x.page("?tab=scripts&program=all"),all=tasks(board(html)),of=id=>all.find(t=>t.id===id);
 const original=Object.fromEntries(of("S-1").board.original);
 assert.equal(original["Visual opening"],"Feet on the floor, camera at knee height");assert.equal(original["Spoken line check"],"Watched first 7 seconds");
 assert.deepEqual(of("S-1").board.links,["Hook H-1","Video “Why your back hates chairs”"]);
 assert.equal(of("S-2").board.mine.script.split("\n").length,2);assert.equal(of("S-2").board.mine.runtime,"40 seconds");
 assert.equal(of("S-7").stage,"NEEDS REVISION");assert.equal(of("S-7").source,null);assert.equal(of("S-7").board.badge,"Unassigned");
 assert.deepEqual(of("N01-1").board.extra,[["Custom note","unknown field stays"]]);
 assert.doesNotMatch(html,/<img src=x/);
 assert.equal(tasks(await x.page("?tab=hooks&program=universal")).find(t=>t.id==="H-2").source.trusted,false);
 assert.ok(tasks(await x.page("?tab=scripts&program=neck_shoulders")).length);
 for(const u of ["https://www.youtube.com/watch?v=x","https://m.tiktok.com/x"])assert.equal(trustedMedia(u),true);
 for(const u of ["http://youtube.com/x","https://youtube.com.evil.test/x","https://a@youtube.com/x","javascript:alert(1)","",null])assert.equal(trustedMedia(u),false);
 assert.doesNotThrow(()=>new Function(contentBoardScript));assert.doesNotMatch(contentBoardScript,/innerHTML/);
});

test("saving keeps alias fields and types, detects stale edits and accepts a repeated retry",async()=>{
 const x=setup(),t=await x.task("script","S-2");
 let r=await x.save(t,{f_script:"New words\r\nline two",f_caption:"Cap"});
 assert.equal(r.code,200);assert.equal(r.task.board.mine.script,"New words\nline two");
 assert.equal(x.saved("script","S-2").script_text,"New words\nline two");assert.equal(x.saved("script","S-2").script,undefined);
 assert.equal((await x.save(t,{f_script:"New words\nline two",f_caption:"Cap"})).code,200,"same words again after a lost reply");
 r=await x.save(t,{f_script:"Something else"});
 assert.equal(r.code,409);assert.equal(r.task.board.mine.caption,"Cap");assert.equal(x.saved("script","S-2").script_text,"New words\nline two");
 const s=await x.task("script","S-1");await x.save(s,{f_runtime:"45"});assert.strictEqual(x.saved("script","S-1").runtime,45);
 assert.equal((await x.save(await x.task("script","S-1"),{f_script:"x".repeat(8001)})).code,400);
 assert.equal((await x.save(await x.task("script","S-1"),{f_script:"é".repeat(8000)})).code,200);
 assert.equal((await x.save(await x.task("script","S-1"),{stage:"LOWER BACK"})).code,400);
 assert.equal((await x.post({op:"save",proof:"bad",stage:"FILMED"})).status,403);
 assert.equal((await x.post({op:"save",proof:s.board.proof,revision:s.board.revision,stage:"FILMED"},{Origin:"https://evil.test"})).status,403);
 assert.equal((await x.post({op:"save",proof:s.board.proof,revision:s.board.revision,stage:"FILMED"},{"Sec-Fetch-Site":"cross-site"})).status,403);
});

test("filmed changes one card, undo is version-safe, and neither publishes",async()=>{
 const x=setup(),t=await x.task("script","S-1"),others=()=>JSON.stringify(JSON.parse(x.dump()).filter(r=>r.key!=="S-1")),before=others();
 const film=await x.save(t,{stage:"FILMED"});
 assert.equal(film.task.stage,"FILMED");assert.equal(others(),before);assert.equal(x.saved("script","S-1").published_url,undefined);
 assert.equal((await x.save(film.task,{stage:"READY TO FILM"})).task.stage,"READY TO FILM");
 const again=await x.save(await x.task("script","S-1"),{stage:"FILMED"});
 await x.put("script",[{key:"S-1",caption:"job edit"}]);
 assert.equal((await x.save(again.task,{stage:"READY TO FILM"})).code,409);
});

test("owner mapping is validated, locked, clearable, and never rewrites the content pillar",async()=>{
 const x=setup({script:[{key:"S",title:"T",content_pillar:"Myth busting"}]}),map={m_program:"neck_shoulders",m_week:"1",m_sub:"body_scan",m_role:"client_lesson",m_state:"confirmed",m_lock:"1"};
 assert.equal((await x.save(await x.task("script","S"),{...map,m_sub:"stability"})).code,400);
 const r=await x.save(await x.task("script","S"),map);
 assert.equal(r.code,200);assert.equal(x.saved("script","S").slot_id,"N01-body_scan");assert.equal(x.saved("script","S").mapping_locked,true);assert.equal(x.saved("script","S").content_pillar,"Myth busting");
 assert.equal((await x.save(r.task,{client_url:"http://x",client_reviewed:"1"})).code,400);
 const ready=await x.save(r.task,{client_url:"https://x.test/v",client_reviewed:"1"});
 assert.equal(x.saved("script","S").client_asset_reviewed,true);
 await x.save(ready.task,{client_url:"",client_reviewed:"1"});assert.equal(x.saved("script","S").client_asset_reviewed,undefined);
 await x.save(await x.task("script","S"),{m_program:"",m_week:"",m_sub:"",m_role:"",m_state:"",m_lock:""});
 assert.deepEqual(x.saved("script","S"),{title:"T",content_pillar:"Myth busting"});
});

test("a pillar chosen by hand is saved in the fields jobs already use, and jobs cannot move it",async()=>{
 const x=setup({script:[{key:"S",title:"T",status:"DRAFT"}]});
 const r=await x.save(await x.task("script","S"),{m_program:"lower_back",m_pillar:"lengthen",m_week:"",m_sub:"",m_role:"social_short",m_state:"confirmed",m_lock:"1"});
 assert.equal(r.code,200);
 assert.deepEqual(x.saved("script","S"),{title:"T",status:"DRAFT",curriculum_version:1,program_id:"lower_back",pillar:"lengthen",asset_role:"social_short",classification_state:"confirmed",mapping_locked:true});
 assert.deepEqual(ids(await x.page("?tab=scripts&program=lower_back&pillar=lengthen")),["S"]);
 assert.equal((await x.save(r.task,{m_program:"lower_back",m_pillar:"listen",m_week:"",m_sub:"yoga",m_role:"",m_state:"confirmed",m_lock:"1"})).code,400);
 await x.put("config",[{key:"curriculum_mode",value:"live"},{key:"curriculum_backfill",value:"on"}]);
 const job=await x.put("script",[{key:"S",status:"READY TO FILM",script:"From the job",pillar:"listen",sub_pillar:"body_scan",program_id:"neck_shoulders"}]);
 assert.equal(job.code,200);assert.equal(x.saved("script","S").script,"From the job");assert.equal(x.saved("script","S").status,"READY TO FILM");
 assert.equal(x.saved("script","S").pillar,"lengthen");assert.equal(x.saved("script","S").program_id,"lower_back");
});

test("repackage makes one linked draft however often it is sent and leaves the source alone",async()=>{
 const x=setup(),t=await x.task("hook","H-1"),before=JSON.stringify(x.saved("hook","H-1")),draft_id=crypto.randomUUID();
 const body={op:"repackage",proof:t.board.proof,draft_id,title:"Mine",opening:"My own line",pattern:"Habit, then change",m_program:"lower_back",m_week:"3",m_sub:"body_scan",m_role:"social_short",m_state:"confirmed",m_lock:"1"};
 const all=await Promise.all([x.post(body),x.post(body),x.post(body)]);
 assert.deepEqual(all.map(r=>r.status),[200,200,200]);
 const made=JSON.parse(x.dump()).filter(r=>r.key.startsWith("REPACK-"));assert.equal(made.length,1);
 const s=JSON.parse(made[0].data);
 assert.equal(s.status,"DRAFT");assert.equal(s.source_hook_id,"H-1");assert.equal(s.slot_id,"B03-body_scan");assert.equal(s.repackaged_from,"hook:H-1");
 assert.doesNotMatch(made[0].data,/standing up wrong|Stop doing this/);assert.equal(JSON.stringify(x.saved("hook","H-1")),before);
 assert.equal((await x.post({...body,draft_id:"nope"})).status,400);assert.equal((await x.post({...body,draft_id:crypto.randomUUID(),opening:""})).status,400);
 const v=await x.task("video","V-1"),r=await (await x.post({op:"repackage",proof:v.board.proof,draft_id:crypto.randomUUID(),title:"From video",opening:"Line"})).json();
 assert.match(r.task.source.embed,/aqz-KE-bpKQ/);assert.equal(r.task.board.badge,"Unassigned");
});

test("job controls save only when the owner submits them",async()=>{
 const x=setup(),html=await x.page("?tab=settings"),proof=decode(html.match(/name="op" value="settings"><input type="hidden" name="proof" value="([^"]+)"/)[1]);
 assert.match(html,/Not set/);
 assert.equal((await x.post({op:"settings",proof,curriculum_mode:"off",curriculum_focus:"lower_back",curriculum_week_b:"99",curriculum_backfill:""})).status,303);
 assert.equal(x.saved("config","curriculum_mode").value,"off");assert.equal(x.saved("config","curriculum_focus").value,"lower_back");
 assert.deepEqual(JSON.parse(x.dump()).filter(r=>r.kind==="config").map(r=>r.key),["curriculum_focus","curriculum_mode","max_videos"]);
 assert.equal((await x.post({op:"settings",proof:"bad",curriculum_mode:"live"})).status,403);
 assert.equal(x.saved("config","curriculum_mode").value,"off");
});

test("turning the flag off restores the old board on the same records",async()=>{
 const x=setup();await x.save(await x.task("script","S-1"),{f_caption:"Edited in the new view"});
 for(const flag of [undefined,"disabled","true"]){
  const html=await (await x.get("?tab=scripts&program=lower_back",{},{...x.env,PRACTICE_CONTENT_CURRICULUM:flag})).text();
  assert.doesNotMatch(html,/data-content-board|cb-nav|cb-hero/);
  const all=tasks(html);assert.equal(all.length,RECORDS.script.length);assert.ok(all.every(t=>!t.board));
  assert.ok(all.find(t=>t.id==="S-1").sections.some(([,v])=>v==="Edited in the new view"));
  assert.match(html,/action="\/admin\/content" class="pipe-move"/);
 }
});

test("the real Worker keeps the board and its data owner-only",async t=>{
 const {worker,token,claim,env,fetch:stub}=await ownerWorker();t.mock.method(globalThis,"fetch",stub);
 const x=setup(),all={...env,...x.env},ask=(q,jwt)=>worker.fetch(new Request(origin+"/admin/content"+q,{headers:jwt?{"Cf-Access-Jwt-Assertion":jwt}:{}}),all,{waitUntil(){}});
 for(const q of ["","?card=script:S-1","?tab=scripts&view=coverage"])for(const jwt of [null,"a.b.c",claim({email:"client@example.test"}),claim({exp:1})])assert.equal((await ask(q,jwt)).status,403);
 const ok=await ask("?tab=scripts&program=all",token);
 assert.equal(ok.status,200);assert.match(ok.headers.get("Content-Security-Policy"),/frame-src 'self' https:\/\/www\.youtube-nocookie\.com/);assert.match(ok.headers.get("Set-Cookie"),/content_view=/);
 assert.equal((await (await ask("?card=script:S-1",token)).json()).ok,true);
});

test("video cards show a saved title, never the ID, and leave the record alone",async()=>{
 const id="V-YT-IN6v8I6D3Vk",name="Reverse Hyperextensions for Glutes, Hamstrings & Lower Back (3D Anatomy)";
 const video=[{key:id,title:name},{key:"V-YT-aaaaaaaaaaa",video_title:"V-YT-aaaaaaaaaaa",title:"Real name"},{key:"V-YT-bbbbbbbbbbb",creator_handle:"@movewell"},{key:"V-YT-ccccccccccc",original_on_screen_hook:"Try this at a wall"},{key:"V-YT-ddddddddddd"},{key:"V-1",video_title:"Kept first",title:"Other"}];
 for(const flag of ["enabled",""]){
  const x=setup({video},flag),before=x.dump(),html=await x.page("?tab=videos&program=all"),by=Object.fromEntries(tasks(html).map(t=>[t.id,t.name]));
  assert.deepEqual(by,{[id]:name,"V-YT-aaaaaaaaaaa":"Real name","V-YT-bbbbbbbbbbb":"Untitled video by @movewell","V-YT-ccccccccccc":"Try this at a wall","V-YT-ddddddddddd":"Untitled video","V-1":"Kept first"});
  if(flag){const t=await x.task("video",id);assert.equal(t.name,name);assert.deepEqual(t.board.extra.at(-1),["Video ID",id]);}
  assert.equal(x.dump(),before);
 }
 assert.equal(videoTitle({key:"V-2",video_title:"  "}),"Untitled video");
});

test("a new research video keeps its program, sub-pillar and method, with no week",async()=>{
 const x=setup();
 for(const [i,[program_id,pillar,sub_pillar]] of [["lower_back","listen","self_assessment"],["neck_shoulders","listen","anatomy"],["lower_back","lengthen","mobility"],["lower_back","strengthen","functional_strength"]].entries()){
  const key="V-YT-example000"+i,r=await x.put("video",[{key,video_title:"Example "+i,program_id,pillar,sub_pillar,asset_role:"source",classification_state:"proposed",classification_reason:"Shown in the clip"}]);
  assert.equal(r.skipped,undefined);
  const [item]=(await x.api("/api/leads?segment=records&kind=video&key="+key)).items;
  assert.deepEqual([item.program_id,item.pillar,item.sub_pillar,item.week_number,item.slot_id],[program_id,pillar,sub_pillar,undefined,undefined]);
 }
});

test("the whole card can be dragged on every board, and its own form can archive it",async()=>{
 const x=setup(),before=x.dump();
 for(const [tab,stage] of [["scripts","ARCHIVED"],["hooks","REJECTED"],["videos","REJECTED"]]){
  const html=board(await x.page("?tab="+tab)),cards=html.match(/<article class="pipe-card[\s\S]*?<\/article>/g)||[];
  assert.ok(cards.length,tab);
  for(const c of cards){assert.match(c,/^<article[^>]* draggable="true"/);assert.match(c,new RegExp('class="pipe-move"[\\s\\S]*<option value="'+stage+'"'));}
 }
 assert.doesNotMatch(await x.page("?tab=scripts&view=film"),/<article[^>]*draggable/);
 assert.equal(x.dump(),before);
 const t=await x.task("script","S-1"),done=await x.save(t,{stage:"ARCHIVED"});
 assert.equal(done.task.stage,"ARCHIVED");assert.equal(x.saved("script","S-1").status,"ARCHIVED");
 assert.equal((await x.save(done.task,{stage:t.stage})).task.stage,t.stage);
});

test("the method filter sits under the sub-pillar tabs, narrows cards and follows you around",async()=>{
 const x=setup(),methods=html=>[...(html.match(/<nav class="cb-methods"[\s\S]*?<\/nav>/)?.[0]||"").matchAll(/<a (aria-current="true" )?href="([^"]+)">([^<]+)/g)].map(([,on,href,name])=>({on:Boolean(on),href:decode(href),name}));
 const all=methods(await x.page("?tab=scripts&program=all"));
 assert.equal(all.length,14);assert.deepEqual(all.filter(m=>m.on).map(m=>m.name),["All methods"]);
 const pick=all.find(m=>m.name==="Functional strength"),html=await x.page(pick.href.split("/admin/content")[1]);
 assert.deepEqual(ids(html),["S-4"]);
 assert.deepEqual(methods(html).map(m=>m.name),["All methods","Stability","Muscle activation","Functional strength"]);
 assert.deepEqual(methods(html).filter(m=>m.on).map(m=>m.name),["Functional strength"]);
 const links=decode(html);
 assert.match(links,/href="\/admin\/content\?tab=scripts&program=neck_shoulders&pillar=strengthen&sub=functional_strength"/);
 assert.match(links,/href="\/admin\/content\?tab=scripts&program=all&pillar=listen"/);
 assert.match(links,/href="\/admin\/content\?tab=scripts&program=unassigned"/);
 assert.match(await x.page("?tab=videos&program=all&sub=breathwork"),/<input type="hidden" name="sub" value="breathwork">/);
 assert.equal(methods(await x.page("?tab=scripts&program=unassigned")).length,0);
 assert.equal(methods(await x.page("?tab=scripts&view=coverage")).length,0);
});
