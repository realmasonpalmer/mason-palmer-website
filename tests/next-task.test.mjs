import test from "node:test";
import assert from "node:assert/strict";
import {nextTask,taskAttr} from "../src/next-task.mjs";
const id="a".repeat(32);
test("message first, then call, then follow up",()=>{
 const b2b=nextTask({kind:"b2b",id,name:"Ann Lee",stage:"new",email:"a@b.co",phone:"5035550100"});
 assert.equal(b2b.title,"Send the coffee invite");assert.equal(b2b.done,"contacted");assert.match(b2b.links[0].href,/draft=coffee/);
 const fb=nextTask({kind:"b2c",id,name:"Fay Book",stage:"engaged",phone:"5035550100",facebook:true});
 assert.equal(fb.title,"Text them");assert.match(fb.draft,/^Hey Fay!/);
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"contacted",phone:"5035550100"}).title,"Call them");
 assert.equal(nextTask({kind:"b2c",id,name:"Fay",stage:"contacted"}).title,"Send a follow-up");
 const ig=nextTask({kind:"instagram",id:"fay.b",handle:"fay.b",name:"@fay.b",stage:"new",dm_draft:"Hi Fay"});
 assert.equal(ig.draft,"Hi Fay");assert.equal(ig.done,"dmed");assert.match(ig.links[0].href,/instagram\.com\/fay\.b/);
 assert.equal(nextTask({kind:"b2c",id,name:"X",stage:"closed"}).title,"No task");
});
test("task data is escaped inside the card",()=>{
 assert.doesNotMatch(taskAttr({kind:"b2c",id,name:'"><script>',stage:"new"}),/<script>/);
});
