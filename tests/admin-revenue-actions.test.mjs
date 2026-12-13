import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {ensureRevenueActions,readRevenueActions,revenueActionsApi} from "../src/admin-revenue-actions.mjs";
import {dashboardDay} from "../src/admin-dashboard-data.mjs";
import {movePipelineLead} from "../src/admin-lead-pipelines.mjs";
import {ensureInstagramTables,setInstagramStage} from "../src/instagram-leads.mjs";

const origin="https://masonpalmer.co",url=origin+"/admin/api/revenue-actions";
const now=Date.parse("2026-12-13T20:00:00Z");
const make=()=>{
 const sql=new DatabaseSync(":memory:");
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 const db={prepare:q=>stmt(q),batch:async items=>{sql.exec("BEGIN");try{const out=[];for(const item of items)out.push(await item.run());sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 return {sql,db};
};

test("daily actions count Pacific days, including 23-hour and 25-hour dates",()=>{
 for(const [stamp,hrs] of [["2026-03-08T19:30:00Z",23],["2026-11-01T19:30:00Z",25]]){
  const {start,end}=dashboardDay(Date.parse(stamp));
  assert.equal((end-start)/3600000,hrs);
 }
 assert.equal(dashboardDay(Date.parse("2026-12-13T07:59:59Z")).day,"2026-12-12");
 assert.equal(dashboardDay(Date.parse("2026-12-13T08:00:00Z")).day,"2026-12-13");
});

test("owner outreach and social completions count; incoming mail and automatic confirmations do not",async()=>{
 const {sql,db}=make();await ensureRevenueActions(db);
 sql.exec("CREATE TABLE practice_communications(channel,subject,status,provider_id,created_at); CREATE TABLE practice_lead_touches(channel,at); CREATE TABLE practice_lead_social_receipts(task,at)");
 const comm=sql.prepare("INSERT INTO practice_communications VALUES(?,?,?,?,?)");
 const t=new Date(now).toISOString(),{start,end}=dashboardDay(now);
 for(const row of [
  ["email",null,"accepted","email-1",start],["email",null,"received","gmail-1",now],
  ["email",null,"accepted","email-2",end],["sms","Booking confirmation","delivered","SM1",now],
  ["sms",null,"delivered","SM2",now],["sms",null,"failed","SM3",now],
  ["call",null,"busy","CA1",now],["call",null,"queued",null,now]
 ])comm.run(...row);
 for(const [table,val] of [["practice_lead_touches","call"],["practice_lead_social_receipts","dm"],["practice_lead_social_receipts","comment-1"]])
  sql.prepare("INSERT INTO "+table+" VALUES(?,?)").run(val,t);
 const result=await readRevenueActions(db,now);
 assert.deepEqual(result,{day:"2026-12-13",goal:100,total:6,breakdown:{call:2,text:1,email:1,dm:1,social:1,stage:0,other:0}});
});

test("manual logging saves the chosen quantity once, rejects cross-site writes, and resets the next day",async()=>{
 const {db}=make(),payload={id:"5e57841a-a79d-427b-8e92-4690728cd7eb",category:"dm",quantity:"7"};
 const send=(v=payload,from=origin)=>revenueActionsApi(new Request(url,{method:"POST",headers:{Origin:from},body:new URLSearchParams(v)}),db,origin,now);
 assert.equal((await send(payload,"https://invalid.test")).status,403);
 assert.equal((await send({...payload,quantity:"101"})).status,400);
 assert.equal((await send()).status,200);
 assert.equal((await (await send()).json()).breakdown.dm,7);
 assert.equal((await readRevenueActions(db,now+86400000)).total,0);
});

test("successful owner stage changes count once; no-op, stale, and API moves don't count",async()=>{
 const {sql,db}=make();
 sql.exec("CREATE TABLE practice_business_leads(id TEXT PRIMARY KEY); CREATE TABLE practice_lead_pipeline_stages(segment,lead_id,stage,revision,updated_at, PRIMARY KEY(segment,lead_id))");
 const id="5e57841aa79d427b8e924690728cd7eb";
 sql.prepare("INSERT INTO practice_business_leads VALUES(?)").run(id);
 const move=(stage,revision,creditFrom)=>movePipelineLead(db,{segment:"b2b",id,stage,revision,creditFrom});
 assert.equal(await move("contacted",0,"new"),true);
 assert.equal(await move("contacted",1,"contacted"),true);
 assert.equal(await move("won",0,"new"),false);
 assert.equal(await move("conversation",1),true);
 await ensureInstagramTables(db);
 sql.exec("INSERT INTO practice_instagram_leads(handle,stage) VALUES('fixture','new')");
 assert.equal(await setInstagramStage(db,"fixture","dmed",{owner:true,from:"new"}),true);
 assert.equal(await setInstagramStage(db,"fixture","dmed",{owner:true,from:"new"}),true);
 assert.equal(await setInstagramStage(db,"fixture","liked",{owner:true,from:"new"}),false);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_instagram_lead_events").get().n,1);
 assert.equal((await readRevenueActions(db)).breakdown.stage,2);
});
