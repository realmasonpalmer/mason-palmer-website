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
