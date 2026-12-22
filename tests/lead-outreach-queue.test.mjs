import test from "node:test";
import assert from "node:assert/strict";
import {outreachEligible,outreachIdentity,nextOutreachRow} from "../src/lead-outreach-queue.mjs";
import {taskScript} from "../src/next-task.mjs";
const lead=(id,props={})=>({id,type:"B2C",kind:"b2c",stage:"new",tools:"/admin/contact?kind=b2c&id="+id,phone:"+1 503 555 "+id,email:id+"@example.test",...props});
test("outreach remains in view and skips duplicate contacts, pending replies and other sources",()=>{
 const start=lead("0001"),expected=lead("0009"),seen=lead("0010");
 const rows=[
  {record:lead("0000")},{record:start,current:true},
  {record:lead("0002"),hidden:true},
  {record:lead("0003",{phone:"(503) 555-0001"})},
  {record:lead("0004",{stage:"replied"})},
  {record:lead("0005",{stage:"closed"})},
  {record:lead("0006",{type:"Facebook"})},
  {record:lead("0007",{type:"B2B",kind:"b2b"})},
  {record:lead("0008",{email:"0010@EXAMPLE.TEST",phone:""})},
  {record:expected}
 ];
 assert.equal(nextOutreachRow(rows,start,"email",new Set(outreachIdentity(seen))).record,expected);
 assert.equal(nextOutreachRow(rows.map(r=>({...r,current:r.record===expected})),expected,"email"),null);
 assert.equal(nextOutreachRow([{record:start},{record:expected,current:true}],expected,"text"),null);
});
test("channels reject missing tools, ineligible stages and invalid endpoints",()=>{
 assert.equal(outreachEligible(lead("0001",{phone:"123"}),"call"),false);
 assert.equal(outreachEligible(lead("0001",{email:""}),"text"),true);
 assert.equal(outreachEligible(lead("0001",{email:"wrong"}),"email"),false);
 assert.equal(outreachEligible(lead("0001",{tools:""}),"email"),false);
 assert.equal(outreachEligible(lead("0001",{stage:"booked"}),"email"),false);
 assert.equal(outreachEligible(lead("0001",{stage:"engaged",b2cReply:true}),"text"),false);
 assert.equal(outreachEligible(lead("0001",{stage:"engaged",b2cReply:false}),"text"),true);
});
test("shared drawer binds advancement to an accepted event and keeps the channel",()=>{
 assert.doesNotThrow(()=>new Function(taskScript));
 assert.match(taskScript,/crm-outreach-accepted/);
 assert.match(taskScript,/queueMode:continued\?\.mode/);
 assert.match(taskScript,/slotWork/);
 assert.match(taskScript,/exitDrawer\(\);if\(d\.open\)/);
});
