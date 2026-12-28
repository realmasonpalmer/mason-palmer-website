import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {movePipelineLead,pipelineRows,pipelineStages,businessLeads} from "../src/admin-lead-pipelines.mjs";
import {ALL_BOARD_GROUPS,allBoardGroup} from "../src/admin-all-leads.mjs";
import {nextTask} from "../src/next-task.mjs";

const migration=name=>readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8");
const wrap=sql=>{
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {prepare:q=>stmt(q),batch:async items=>{const out=[];for(const i of items)out.push(await i.run());return out;}};
};
test("the migration keeps every saved stage and then allows cold on both boards",async()=>{
 const sql=new DatabaseSync(":memory:"),db=wrap(sql);
 for(const m of ["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0047_past_clients"])sql.exec(migration(m));
 const b="b".repeat(32),c="c".repeat(32);
 sql.exec("INSERT INTO practice_business_leads(id,name,company) VALUES('"+b+"','Biz','Acme');INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('"+c+"','browse','','Pat','p@example.com','')");
 const save=sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision,updated_at) VALUES(?,?,?,?,'2026-12-01 00:00:00')");
 save.run("b2b",b,"contacted",3);save.run("b2c",c,"past",2);
 const read=()=>sql.prepare("SELECT * FROM practice_lead_pipeline_stages ORDER BY segment").all().map(r=>({...r})),before=read();
 await assert.rejects(movePipelineLead(db,{segment:"b2c",id:c,stage:"cold",revision:2}));
 sql.exec(migration("0049_cold_leads"));
 assert.deepEqual(read(),before);
 assert.equal(await movePipelineLead(db,{segment:"b2c",id:c,stage:"cold",revision:2}),true);
 assert.equal(await movePipelineLead(db,{segment:"b2b",id:b,stage:"cold",revision:3}),true);
 assert.equal((await pipelineRows(db,"b2b",await businessLeads(db,-1)))[0].stage,"cold");
 assert.equal(await movePipelineLead(db,{segment:"b2b",id:b,stage:"new",revision:4}),true);
 assert.throws(()=>save.run("b2b","x","past",1));
});
test("Cold leads sits just before the renamed New stage",()=>{
 for(const board of ["b2b","b2c","facebook"])assert.deepEqual(pipelineStages(board).slice(0,2),[["cold","Cold leads"],["new","New - warm website leads"]]);
 assert.deepEqual(ALL_BOARD_GROUPS.slice(0,2).map(g=>g[1]),["Cold leads","To Contact"]);
 assert.equal(allBoardGroup("cold"),"cold_group");
 assert.equal(nextTask({kind:"b2c",id:"x",name:"Pat",stage:"cold",phone:"+15035550125"}).title,"Text them");
});
