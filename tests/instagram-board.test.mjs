import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {instagramPage} from "../src/instagram-leads.mjs";
const origin="https://masonpalmer.co";
function d1(){
 const sql=new DatabaseSync(":memory:");
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {sql,prepare:q=>stmt(q),batch:async items=>{const out=[];for(const x of items)out.push(await x.run());return out;}};
}
const headers={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin};
const render=(body,status=200)=>new Response(body,{status});
test("Instagram has Today, List and Kanban tabs and a card can change stage",async()=>{
 const db=d1(),env={PRACTICE_DB:db};
 const get=async q=>(await instagramPage(new Request(origin+"/admin/leads/instagram"+q,{headers}),env,origin,render)).text();
 await get("");
 db.sql.exec("INSERT INTO practice_instagram_leads(handle,dm_draft,stage) VALUES('fay.book','Hi <there>','client')");
 for(const q of ["","?view=list","?view=kanban"])for(const tab of ["Today","List","Kanban"])assert.match(await get(q),new RegExp(">"+tab+"</a>"));
 assert.match(await get("?view=list"),/fay\.book/);
 const board=await get("?view=kanban");
 assert.match(board,/pipe-board/);assert.match(board,/Hi &lt;there&gt;/);
 const proof=board.match(/name="proof" value="([^"]+)"/)[1];
 const moved=await instagramPage(new Request(origin+"/admin/leads/instagram?view=kanban",{method:"POST",headers,body:new URLSearchParams({proof,stage:"dmed"})}),env,origin,render);
 assert.equal(moved.status,303);assert.equal(moved.headers.get("Location"),"/admin/leads/instagram?view=kanban");
 assert.equal(db.sql.prepare("SELECT stage FROM practice_instagram_leads").get().stage,"dmed");
});
