import {test} from "node:test";
import assert from "node:assert/strict";
import {createGmailReader,gmailPlainBody,resolveGmailContact,syncGmailPage} from "../src/gmail-sync.mjs";
const contact={kind:"b2c",id:"lead-1",email:"visitor@example.test"};
const headers=(from,refer)=>[{name:"From",value:"Visitor <"+from+">"},...(refer?[{name:"In-Reply-To",value:refer}]:[])];
const msg=(id,from,ref)=>({id,threadId:"th1",labelIds:["INBOX"],internalDate:"1797013383123",payload:{headers:headers(from,ref)}});
test("Gmail sync verifies the mailbox, matches a reply, and never requests unrelated bodies",async()=>{
 const requests=[];
 const fetcher=async (input,opts)=>{
  const u=new URL(input);
  assert.equal(u.origin,"https://gmail.googleapis.com");assert.equal(opts.redirect,"manual");requests.push(u);
  if(u.pathname.endsWith("/profile"))return Response.json({emailAddress:"hello@masonpalmer.co",historyId:"200"});
  if(u.pathname.endsWith("/history"))return Response.json({history:[{messagesAdded:["reply","ordinary","unknown","reply"].map(id=>({message:{id}}))}],historyId:"220"});
  const id=u.pathname.split("/").at(-1);
  if(u.searchParams.get("format")==="full")return Response.json({id,payload:{mimeType:"text/plain",body:{data:Buffer.from("Morning works").toString("base64url")}}});
  return Response.json(id==="reply"?msg(id,contact.email,"<outbound@example.test>"):id==="ordinary"?msg(id,contact.email):msg(id,"private@example.test"));
 };
 const reader=await createGmailReader("fixture-token",fetcher), inserted=[];
 const state=await syncGmailPage(reader,"200",null,{hasMessage:async id=>inserted.some(x=>x.envelope.id===id),byMessageIds:async ids=>ids.includes("<outbound@example.test>")?[contact]:[],
 bySender:async from=>from===contact.email?[contact]:[],insertMatched:async r=>inserted.push(r)});
 assert.equal(state.imported,2);assert.equal(state.unmatched,1);assert.equal(state.checkpoint,"220");
 assert.deepEqual(inserted.map(x=>x.body),["Morning works","Morning works"]);
 assert.deepEqual(requests.filter(u=>u.searchParams.get("format")==="full").map(u=>u.pathname.split("/").at(-1)),["reply","ordinary"]);
});
test("a mismatched or ambiguous email identity is never attached",async()=>{
 const candidate={from:contact.email,replyIds:["<id@example.test>"],references:[]};
 const method=async()=>{throw new Error("must not fall back to sender")};
 assert.equal(await resolveGmailContact(candidate,{byMessageIds:async()=>[{...contact,email:"different@example.test"}],bySender:method}),null);
 assert.equal(await resolveGmailContact(candidate,{byMessageIds:async()=>[contact,{...contact,id:"other"}],bySender:method}),null);
 assert.equal(gmailPlainBody({mimeType:"text/html",body:{data:"eA"}}),null);
 assert.equal(gmailPlainBody({mimeType:"text/plain",filename:"private.txt",body:{data:"eA"}}),null);
});
test("wrong mailbox is rejected and history cursors advance only at the end",async()=>{
 await assert.rejects(()=>createGmailReader("token",async()=>Response.json({emailAddress:"personal@example.test",historyId:"1"})),/not the business mailbox/);
 const reader=await createGmailReader("token",async input=>new URL(input).pathname.endsWith("profile")?Response.json({emailAddress:"hello@masonpalmer.co",historyId:"1"}):
 new URL(input).searchParams.get("startHistoryId")==="2"?new Response(null,{status:404}):Response.json({nextPageToken:"page2",historyId:"3"}));
 assert.equal((await reader.history("1")).checkpoint,null);
 assert.deepEqual(await reader.history("2"),{expired:true});
});
test("matched mail is persisted once and the Resend reply key resolves the original recipient",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const {readFile}=await import("node:fs/promises");
 const {gmailCrmStore,readResendMessageId}=await import("../src/gmail-crm-store.mjs");
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0013_checkout_leads.sql","0021_lead_pipelines.sql","0030_contact_activity.sql","0037_gmail_reply_index.sql"])
  sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 const db={prepare(q){const s=sql.prepare(q);return {bind(...v){return {first:async()=>s.get(...v),all:async()=>({results:s.all(...v)}),run:async()=>({meta:{changes:s.run(...v).changes}})};}};}};
 sql.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,status,created_at) VALUES(?,?,?,'email',?,'accepted',?)").run("out","b2c",contact.id,contact.email,1);
 const receipt="12345678-1234-1234-1234-123456789abc";
 const rfc=await readResendMessageId("fixture",receipt,async()=>Response.json({id:receipt,message_id:"message@example.test"}));
 const store=gmailCrmStore(db);
 await store.saveOutgoingId("out",rfc);
 const keys=await store.byMessageIds([rfc]);
 assert.equal(keys.length,1);assert.equal(keys[0].id,contact.id);
 const inbound={contact,envelope:{id:"in1",from:contact.email,subject:"Reply",createdAt:2},body:"Thanks"};
 assert.equal(await store.insertMatched(inbound),1);
 assert.equal(await store.insertMatched(inbound),0);
 assert.equal(await store.hasMessage("in1"),true);
});
test("a shared address resolves only to the one record emailed there recently",async()=>{
 const from="shared@example.test",client={kind:"client",id:"c1",email:from},lead={kind:"b2c",id:"l1",email:from,phone:null};
 const envelope={from,replyIds:[],references:[],createdAt:1_000_000_000_000};
 const base={byMessageIds:async()=>[],bySender:async()=>[client,lead]};
 assert.equal(await resolveGmailContact(envelope,base),null);
 assert.deepEqual(await resolveGmailContact(envelope,{...base,recentRecipients:async()=>[client]}),{kind:"client",id:"c1"});
 assert.equal(await resolveGmailContact(envelope,{...base,recentRecipients:async()=>[client,lead]}),null);
 assert.equal(await resolveGmailContact(envelope,{...base,recentRecipients:async()=>[{kind:"client",id:"stranger",email:from}]}),null);
 assert.equal(await resolveGmailContact({...envelope,from:"other@example.test"},{...base,bySender:async()=>[],recentRecipients:async()=>[client]}),null);
});
test("recent recipients come only from accepted outbound email at that exact address",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const {readFile}=await import("node:fs/promises");
 const {gmailCrmStore}=await import("../src/gmail-crm-store.mjs");
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0013_checkout_leads.sql","0021_lead_pipelines.sql","0030_contact_activity.sql","0037_gmail_reply_index.sql"])
  sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 const db={prepare(q){const s=sql.prepare(q);return {bind(...v){return {first:async()=>s.get(...v),all:async()=>({results:s.all(...v)}),run:async()=>({meta:{changes:s.run(...v).changes}})};}};}};
 const now=2_000_000_000_000,day=86400000,add=(id,kind,contact,dest,status,at)=>sql.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,status,created_at) VALUES(?,?,?,'email',?,?,?)").run(id,kind,contact,dest,status,at);
 add("a","client","c1","Shared@Example.test","accepted",now-day);
 add("b","b2c","l1","shared@example.test","failed",now-day);
 add("c","b2c","l2","shared@example.test","accepted",now-40*day);
 add("d","b2c","l3","other@example.test","accepted",now-day);
 add("e","b2c","l4","shared@example.test","accepted",now+day);
 const rows=await gmailCrmStore(db).recentRecipients("shared@example.test",now);
 assert.deepEqual(rows.map(r=>r.kind+":"+r.id),["client:c1"]);
});
test("a per-message reply address routes a reply to its own conversation even when records share an address",async()=>{
 const {gmailEnvelope,crmReplyAddress}=await import("../src/gmail-sync.mjs");
 const id="0b6a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d", from="shared@example.test";
 const raw={id:"m1",threadId:"t1",labelIds:["INBOX"],internalDate:"1797013383123",payload:{headers:[
  {name:"From",value:"Shared <"+from+">"},{name:"To",value:"Mason Palmer <"+crmReplyAddress(id)+">"}]}};
 const envelope=gmailEnvelope(raw);
 assert.deepEqual(envelope.replyTokens,[id]);
 const client={kind:"client",id:"c1",email:from},lead={kind:"b2c",id:"l1",email:from,phone:null};
 const base={byMessageIds:async()=>[],bySender:async()=>[client,lead],recentRecipients:async()=>[client,lead]};
 assert.equal(await resolveGmailContact(envelope,base),null);
 assert.deepEqual(await resolveGmailContact(envelope,{...base,byReplyTokens:async t=>t[0]===id?[lead]:[]}),{kind:"b2c",id:"l1"});
 // A different sender using the reply address is never attached or rerouted.
 const fallback=async()=>{throw new Error("must not fall back")};
 assert.equal(await resolveGmailContact({...envelope,from:"intruder@example.test"},{byReplyTokens:async()=>[lead],byMessageIds:fallback,bySender:fallback}),null);
 // Look-alike addresses are ignored.
 assert.deepEqual(gmailEnvelope({...raw,payload:{headers:[raw.payload.headers[0],{name:"To",value:"xhello+c-"+id+"@masonpalmer.co.evil"}]}}).replyTokens,[]);
});
test("reply tokens resolve the original recipient from the communication row",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const {readFile}=await import("node:fs/promises");
 const {gmailCrmStore}=await import("../src/gmail-crm-store.mjs");
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0013_checkout_leads.sql","0021_lead_pipelines.sql","0030_contact_activity.sql"])
  sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
 const db={prepare(q){const s=sql.prepare(q);return {bind(...v){return {first:async()=>s.get(...v),all:async()=>({results:s.all(...v)})};}};}};
 const id="0B6A1C2D-3E4F-4A5B-8C6D-7E8F9A0B1C2D";
 sql.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,status,created_at) VALUES(?,?,?,'email',?,'accepted',?)").run(id,"b2c","l1","shared@example.test",1);
 sql.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,status,created_at) VALUES(?,?,?,'sms',?,'accepted',?)").run("1b6a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d","b2c","l2","+15035550000",1);
 const store=gmailCrmStore(db);
 assert.deepEqual((await store.byReplyTokens([id.toLowerCase()])).map(r=>r.id),["l1"]);
 assert.deepEqual(await store.byReplyTokens(["1b6a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d"]),[]);
 assert.deepEqual(await store.byReplyTokens(["not-a-token"]),[]);
});
