import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {leadsApi} from "../src/leads-api.mjs";
import {contentPage,messagesPage,youtubeId} from "../src/job-records.mjs";
const origin="https://masonpalmer.co",key="a".repeat(64);
function d1(){
 const sql=new DatabaseSync(":memory:");
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {sql,prepare:q=>stmt(q),batch:async items=>{const out=[];for(const x of items)out.push(await x.run());return out;}};
}
const env={PRACTICE_DB:d1(),PRACTICE_LEADS_TOKEN:key};
const api=async(path,body,token=key)=>{
 const r=await leadsApi(new Request(origin+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},body:body&&JSON.stringify(body)}),env,origin);
 return {status:r.status,...await r.json()};
};
const headers={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin};
const render=(body,status=200)=>new Response(body,{status});
const page=async q=>(await contentPage(new Request(origin+"/admin/content"+q,{headers}),env,origin,render)).text();

test("jobs save records with the key and updates merge",async()=>{
 const put=items=>api("/api/leads",{segment:"records",kind:"script",action:"upsert",items});
 assert.equal((await api("/api/leads?segment=records&kind=script",null,"b".repeat(64))).status,401);
 assert.equal((await put([{key:"S-01",title:"Hips <b>",spoken_hook:"Stop",status:"DRAFT"}])).saved,1);
 await put([{key:"S-01",status:"READY TO FILM",quality_score:88}]);
 const got=await api("/api/leads?segment=records&kind=script&status=READY%20TO%20FILM");
 assert.equal(got.total,1);assert.equal(got.items[0].title,"Hips <b>");assert.equal(got.items[0].quality_score,88);
 assert.equal((await put([{key:"S-02","Bad Name":"x"}])).status,400);
 assert.equal((await api("/api/leads",{segment:"records",kind:"nope",action:"upsert",items:[{key:"1"}]})).status,400);
});
test("Content tab shows scripts safely, moves them and lists other tabs",async()=>{
 const board=await page("");
 assert.match(board,/Hips &lt;b&gt;/);assert.match(board,/Ready to film/);
 const proof=board.match(/name="proof" value="([^"]+)"/)[1];
 const post=body=>contentPage(new Request(origin+"/admin/content",{method:"POST",headers,body:new URLSearchParams(body)}),env,origin,render);
 assert.equal((await post({proof,stage:"PUBLISHED"})).status,303);
 assert.equal((await post({proof,published_url:"https://youtube.com/shorts/x"})).status,303);
 const item=(await api("/api/leads?segment=records&kind=script&key=S-01")).items[0];
 assert.equal(item.status,"PUBLISHED");assert.equal(item.published_url,"https://youtube.com/shorts/x");
 assert.equal((await post({proof,published_url:"javascript:alert(1)"})).status,403);
 await api("/api/leads",{segment:"records",kind:"hook",action:"upsert",items:[{key:"H-1",adapted_hook:"Try this"}]});
 assert.match(await page("?tab=hooks"),/Try this/);
 await api("/api/leads",{segment:"records",kind:"outreach",action:"upsert",items:[{key:"Fay Book",status:"Sent"}]});
 assert.match(await (await messagesPage(new Request(origin+"/admin/leads/facebook/messages",{headers}),env,render)).text(),/Sent/);
});
test("scripts with loosely written statuses land in the matching column",async()=>{
 await api("/api/leads",{segment:"records",kind:"script",action:"upsert",items:[{key:"S-LOOSE",title:"Loose status",status:"ready_to_film"}]});
 const board=await page("");
 const lane=board.split('data-drop-stage="READY TO FILM"')[1].split("</section>")[0];
 assert.match(lane,/Loose status/);assert.match(lane,/Open script to film/);
});

test("Results offers a concrete empty state and keeps existing performance records",async()=>{
 const empty=await page("?tab=results");
 assert.match(empty,/No performance results yet/);
 assert.match(empty,/Published scripts with tracked metrics will show here/);
 assert.match(empty,/<a href="\/admin\/content\?tab=scripts">See scripts<\/a>/);
 await api("/api/leads",{segment:"records",kind:"performance",action:"upsert",items:[{key:"perf-test",views:42,post_title:"Result <strong>"}]});
 const filled=await page("?tab=results");
 assert.doesNotMatch(filled,/No performance results yet/);
 assert.match(filled,/Result &lt;strong&gt;/);
 assert.match(filled,/<td>42<\/td>/);
});

test("Job log scans stored outcomes and keeps technical data behind per-run details",async()=>{
 assert.match(await page("?tab=runs"),/No job runs yet/);
 await api("/api/leads",{segment:"records",kind:"run",action:"upsert",items:[
  {key:"run-42",job_id:42,run_date:"2026-12-11",status:"COMPLETE",started_at:"2026-12-11 20:33 UTC",finished_at:"2026-12-11 20:40 UTC",prerequisite_job:"3 COMPLETE",notes:"Private <strong>technical notes</strong>\nsecond line",records_processed:"5 scripts (S-06 to S-10)",retry_reason:"Operator review"},
  {key:"run-43",job_name:"Collect hooks",status:"SKIPPED",notes:"This is a technical note, not an outcome"},
  {key:"run-44",job_name:"Count",status:"COMPLETE",records_processed:0}
 ]});
 const html=await page("?tab=runs");
 assert.match(html,/<span>Run<\/span><span>Status<\/span><span>Outcome<\/span>/);
 const run=html.split("<b>Job 42</b>")[1].split("</li>")[0];
 const [summary,details]=run.split("<details>");
 assert.match(summary,/2026-12-11 20:33 UTC/);
 assert.match(summary,/COMPLETE/);
 assert.match(summary,/5 scripts \(S-06 to S-10\)/);
 assert.doesNotMatch(summary,/2026-12-11 20:40 UTC|technical notes|Operator review|3 COMPLETE/);
 assert.match(details,/<summary>View details/);
 assert.match(details,/<dt>Finished at<\/dt><dd>2026-12-11 20:40 UTC<\/dd>/);
 assert.match(details,/<dt>Prerequisite job<\/dt><dd>3 COMPLETE<\/dd>/);
 assert.match(details,/Private &lt;strong&gt;technical notes&lt;\/strong&gt;\nsecond line/);
 assert.match(details,/<dt>Retry reason<\/dt><dd>Operator review<\/dd>/);
 const skipped=html.split("<b>Collect hooks</b>")[1].split("<details>")[0];
 assert.match(skipped,/No outcome recorded/);
 assert.doesNotMatch(skipped,/technical note/);
 assert.match(html.split("<b>Count</b>")[1].split("<details>")[0],/Outcome: <\/span>0<\/span>/);
});

test("Instagram job can save and read its 20 sources and run log with query selectors",async()=>{
 const items=Array.from({length:20},(_,i)=>({key:"ig-source-"+i,handle:"example"+i,city:"Portland"}));
 const source="/api/leads?segment=records&kind=ig_source";
 const run="/api/leads?segment=records&kind=run";
 assert.equal((await api(source,{action:"upsert",items})).saved,20);
 assert.equal((await api(source,{segment:"records",kind:"ig_source",action:"upsert",items:[{key:items[0].key,checked:true}]})).saved,1);
 assert.equal((await api(source)).total,20);
 assert.equal((await api(source+"&key="+items[0].key)).items[0].handle,"example0");
 assert.equal((await api(run,{action:"upsert",items:[{key:"ig-portland-test-run",job_name:"Instagram Portland leads",status:"BLOCKED",records_processed:0}]})).saved,1);
 assert.equal((await api(run+"&key=ig-portland-test-run")).items[0].records_processed,0);
 assert.match(await page("?tab=runs"),/Instagram Portland leads/);
 assert.equal((await api(source,{segment:"instagram",action:"upsert",items})).status,400);
 assert.equal((await api(source,{kind:"run",action:"upsert",items})).status,400);
 assert.equal((await api(source,{action:"upsert",items}, "b".repeat(64))).status,401);
});

test("content drawer hides metadata without deleting it and resolves exact saved source copy",async()=>{
 const put=(kind,items)=>api("/api/leads",{segment:"records",kind,action:"upsert",items});
 await put("hook",[
   {key:"H-SOURCE",original_on_screen_hook:"Original on screen <strong>",original_spoken_hook:"Original audio line",adapted_hook:"Adapted line"},
   {key:"H-OTHER",original_spoken_hook:"Wrong original"}
 ]);
 await put("script",[
   {key:"S-SOURCE",title:"Source script",full_script:"Earlier saved script"},
   {key:"S-DRAWER",title:"Drawer fixture",script_id:"S-SOURCE",source_hook_id:"H-SOURCE",script_text:"Draft script line",spoken_hook:"Adapted spoken line",revision_note:"Hidden QA",quality_score:84,created_date:"2026-12-13"},
   {key:"S-MISSING",title:"Missing source",source_hook_id:"H-MISSING",script_id:"S-MISSING",script_body:"Still visible"}
 ]);
 const raw=await page("");
 function drawer(id){
   for(const [,attr] of raw.matchAll(/data-task="([^"]+)"/g)){
    const obj=JSON.parse(attr.replace(/&(?:quot|amp|lt|gt|#39);/g,x=>({"&quot;":'"',"&amp;":"&","&lt;":"<","&gt;":">","&#39;":"'"}[x])));
    if(obj.id===id)return obj.sections;
   }
 }
 const sections=drawer("S-DRAWER");
 assert.deepEqual(sections.map(x=>x[0]),["Script","Spoken hook","Original script","Original spoken hook","Original on-screen hook"]);
 assert.equal(sections.find(([k])=>k==="Original spoken hook")[1],"Original audio line");
 assert.equal(sections.find(([k])=>k==="Original on-screen hook")[1],"Original on screen <strong>");
 assert.equal(sections.find(([k])=>k==="Original script")[1],"Earlier saved script");
 assert.doesNotMatch(raw,/Hidden QA|Original on screen <strong>/);
 assert.deepEqual(drawer("S-MISSING"),[["Script","Still visible"]]);
 const stored=(await api("/api/leads?segment=records&kind=script&key=S-DRAWER")).items[0];
 assert.equal(stored.script_id,"S-SOURCE");assert.equal(stored.source_hook_id,"H-SOURCE");
 assert.equal(stored.revision_note,"Hidden QA");assert.equal(stored.quality_score,84);assert.equal(stored.created_date,"2026-12-13");
});

const decode=s=>s.replace(/&(?:quot|amp|lt|gt|#39);/g,x=>({"&quot;":'"',"&amp;":"&","&lt;":"<","&gt;":">","&#39;":"'"}[x]));
const tasks=html=>[...html.matchAll(/data-task="([^"]+)"/g)].map(([,attr])=>JSON.parse(decode(attr)));
test("script cards show the original clip saved on their hook and stay selectable",async()=>{
 const put=(kind,items)=>api("/api/leads",{segment:"records",kind,action:"upsert",items});
 await put("hook",[{key:"H-CLIP",source_url:"https://www.youtube.com/shorts/abcDEF12345",creator:"@maker",views:124000,outlier_ratio:"8.2",visual_opening:"Spine overlay"}]);
 await put("script",[{key:"S-CLIP",title:"Clip script",source_hook_id:"H-CLIP",full_script:"Mine"},{key:"S-NOCLIP",title:"No clip"}]);
 const html=await page(""),all=tasks(html),clip=all.find(t=>t.id==="S-CLIP");
 assert.deepEqual(clip.source,{url:"https://www.youtube.com/shorts/abcDEF12345",embed:"https://www.youtube-nocookie.com/embed/abcDEF12345",facts:"@maker · 124,000 views · 8.2x the creator’s median"});
 assert.deepEqual(clip.sections.find(([k])=>k==="Original visual opening"),["Original visual opening","Spine overlay"]);
 assert.equal(all.find(t=>t.id==="S-NOCLIP").source,null);
 assert.doesNotMatch(html,/<article[^>]*draggable/);assert.match(html,/data-drag-grip draggable="true"/);
 assert.match(html,/data-records-export="copy"/);
 assert.equal(tasks(await page("?tab=hooks")).find(t=>t.id==="H-CLIP").source.embed,clip.source.embed);
});
test("saving the original text from a script stores it on the source hook",async()=>{
 const card=(await page("")).split("<article").find(x=>x.includes("Clip script"));
 const proof=decode(card.match(/name="proof" value="([^"]+)"/)[1]);
 const post=body=>contentPage(new Request(origin+"/admin/content",{method:"POST",headers,body:new URLSearchParams({proof,...body})}),env,origin,render);
 assert.equal((await post({original_spoken_hook:"First line",original_script:"Whole <i>transcript</i>"})).status,303);
 const hook=(await api("/api/leads?segment=records&kind=hook&key=H-CLIP")).items[0];
 assert.equal(hook.original_script,"Whole <i>transcript</i>");assert.equal(hook.creator,"@maker");
 const html=await page(""),clip=tasks(html).find(t=>t.id==="S-CLIP");
 assert.equal(clip.sections.find(([k])=>k==="Original script")[1],"Whole <i>transcript</i>");
 assert.equal(clip.sections.find(([k])=>k==="Original spoken hook")[1],"First line");
 assert.doesNotMatch(html,/<i>transcript/);
 assert.equal((await post({original_spoken_hook:"",original_script:"x".repeat(8001)})).status,400);
 assert.equal((await post({proof:"bad",original_spoken_hook:"",original_script:"x"})).status,403);
});
test("only real YouTube links become embeds",()=>{
 for(const u of ["https://youtu.be/abcDEF12345","https://m.youtube.com/watch?v=abcDEF12345&t=3","https://www.youtube.com/shorts/abcDEF12345?feature=share"])assert.equal(youtubeId(u),"abcDEF12345");
 for(const u of ["http://youtu.be/abcDEF12345","https://youtube.com.evil.test/shorts/abcDEF12345","https://youtu.be/../x","nope",null])assert.equal(youtubeId(u),"");
});
