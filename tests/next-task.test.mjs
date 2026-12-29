import test from "node:test";
import assert from "node:assert/strict";
import {nextTask,taskAttr} from "../src/next-task.mjs";
const id="a".repeat(32);
test("message first, then call, then follow up",()=>{
 const b2b=nextTask({kind:"b2b",id,name:"Ann Lee",stage:"new",email:"a@b.co",phone:"5035550100"});
 assert.equal(b2b.title,"Send the coffee invite");assert.equal(b2b.done,"contacted");assert.match(b2b.links[0].href,/draft=coffee/);
 const fb=nextTask({kind:"b2c",id,name:"Fay Book",stage:"social",phone:"5035550100",facebook:true});
 assert.equal(fb.title,"Text them");assert.match(fb.draft,/^Hey Fay!/);
 assert.equal(nextTask({kind:"b2c",id,name:"Fay Book",stage:"engaged",phone:"5035550100",facebook:true}).title,"Answer their reply and book them");
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"contacted",phone:"5035550100"}).title,"Call them");
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"contacted"}).title,"Send a follow-up");
 const ig=nextTask({kind:"instagram",id:"fay.b",handle:"fay.b",name:"@fay.b",stage:"new",dm_draft:"Hi Fay"});
 assert.equal(ig.draft,"Hi Fay");assert.equal(ig.done,"dmed");assert.match(ig.links[0].href,/instagram\.com\/fay\.b/);
 assert.equal(nextTask({kind:"b2c",id,name:"X",stage:"closed"}).title,"No task");
});
test("task data is escaped inside the card",()=>{
 assert.doesNotMatch(taskAttr({kind:"b2c",id,name:'"><script>',stage:"new"}),/<script>/);
});
import {DatabaseSync} from "node:sqlite";
import {leadLogApi} from "../src/lead-log.mjs";
test("copy target opens the right profile and the log counts touches",async()=>{
 assert.match(nextTask({kind:"instagram",id:"fay.b",handle:"fay.b",name:"Fay",stage:"dmed",followup_draft:"Hi again"}).target.href,/instagram\.com\/fay\.b/);
 assert.equal(nextTask({kind:"b2c",id,name:"Fay Book",stage:"new",facebook:true}).target,null);
 assert.match(nextTask({kind:"b2c",id,name:"Fay",stage:"new",facebook:true,facebook_url:"https://facebook.com/fay.book"}).target.href,/facebook\.com\/fay\.book/);
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"new",phone:"5035550100"}).target.href,"sms:+15035550100");
 const sql=new DatabaseSync(":memory:");
 const stmt=(q,a=[])=>({bind:(...x)=>stmt(q,x),all:async()=>({results:sql.prepare(q).all(...a)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...a).changes)}})});
 const env={PRACTICE_DB:{prepare:q=>stmt(q),batch:async xs=>{for(const x of xs)await x.run();}}};
 const origin="https://masonpalmer.co";
 const post=body=>leadLogApi(new Request(origin+"/admin/api/lead-log",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(body)}),env,origin);
 await post({kind:"instagram",id:"fay.b",channel:"dm",note:"Send the DM"});
 const r=await (await post({kind:"instagram",id:"fay.b",channel:"call",note:"x"})).json();
 assert.equal(r.counts.dm,1);assert.equal(r.counts.call,1);assert.equal(r.total,2);
 assert.equal((await post({kind:"instagram",id:"fay.b",channel:"fax"})).status,400);
 assert.equal((await leadLogApi(new Request(origin+"/admin/api/lead-log",{method:"POST",headers:{Origin:"https://evil.example","Content-Type":"application/x-www-form-urlencoded"},body:"kind=b2c"}),env,origin)).status,403);
});
test("call uses the phone, else Instagram or Facebook",()=>{
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"new",phone:"5035550100",facebook:true}).call.label,"Call");
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"new",facebook:true}).call,null);
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"new",facebook:true,facebook_url:"https://facebook.com/fay.book"}).call.label,"Call on Facebook");
 assert.equal(nextTask({kind:"instagram",id:"fay.b",handle:"fay.b",name:"Fay",stage:"new"}).call.label,"Call on Instagram");
});
test("owner can add a phone and email to an Instagram lead",async()=>{
 const sql=new DatabaseSync(":memory:");
 const stmt=(q,a=[])=>({bind:(...x)=>stmt(q,x),all:async()=>({results:sql.prepare(q).all(...a)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...a).changes)}})});
 const env={PRACTICE_DB:{prepare:q=>stmt(q),batch:async xs=>{for(const x of xs)await x.run();}}};
 const origin="https://masonpalmer.co";
 const post=body=>leadLogApi(new Request(origin+"/admin/api/lead-log",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(body)}),env,origin);
 assert.equal((await post({action:"contact",kind:"instagram",id:"fay.b",phone:"503-555-0100"})).status,404);
 const {ensureInstagramTables}=await import("../src/instagram-leads.mjs");await ensureInstagramTables(env.PRACTICE_DB);
 sql.exec("INSERT INTO practice_instagram_leads(handle) VALUES('fay.b')");
 assert.equal((await post({action:"contact",kind:"instagram",id:"fay.b",phone:"503-555-0100",email:"Fay@Ex.com"})).status,200);
 assert.deepEqual({...sql.prepare("SELECT phone,email FROM practice_instagram_leads").get()},{phone:"503-555-0100",email:"fay@ex.com"});
 assert.equal((await post({action:"contact",kind:"instagram",id:"fay.b",email:"nope"})).status,400);
});
