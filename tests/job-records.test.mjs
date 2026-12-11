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
