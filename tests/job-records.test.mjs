import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {leadsApi} from "../src/leads-api.mjs";
import {contentPage,messagesPage} from "../src/job-records.mjs";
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
