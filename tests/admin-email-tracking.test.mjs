import test from "node:test";
import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {emailTrackingConfigured,readEmailTracking,resendTrackingWebhook} from "../src/admin-email-tracking.mjs";
const secret=Buffer.alloc(32,41);
const now=Date.parse("2026-12-12T00:00:00Z"), days=n=>n*86400000;
const url="https://masonpalmer.co/api/resend/tracking";
const key="whsec_"+secret.toString("base64");
const payload=(id,type,at=now-2000)=>{
 return {type,created_at:new Date(at).toISOString(),data:{
   created_at:"2025-01-01T00:00:00Z",email_id:id,message_id:"<privacy@example.test>",
   to:["recipient@example.test"],subject:"Provider subject not stored",
   click:{link:"https://masonpalmer.co/book?token=private",ipAddress:"198.51.100.2",userAgent:"not-stored"}
 }};
};
const signed=(kind,id,eventId,{timestamp=now/1000,at=now-2000,dest=url}={})=>{
 const body=JSON.stringify(payload(id,kind,at),null,2);
 const sig=createHmac("sha256",secret).update(eventId+"."+timestamp+"."+body).digest("base64");
 return new Request(dest,{method:"POST",body,headers:{"svix-id":eventId,"svix-timestamp":String(timestamp),"svix-signature":"v2,garbage v1,"+sig}});
};
function database(t){
 const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
 for(const file of ["0030_contact_activity","0001_practice","0008_admin_action_emails"])
   sql.exec(readFileSync(new URL("../migrations/"+file+".sql",import.meta.url),"utf8"));
 const db={prepare(text){
    const ready=values=>({
      all:async()=>({results:sql.prepare(text).all(...values)}),
      exec:()=>sql.prepare(text).run(...values),
    });
    return {...ready([]),bind:(...values)=>ready(values)};
   },batch:async operations=>{sql.exec("BEGIN");try{
     const out=operations.map(op=>op.exec());sql.exec("COMMIT");return out;
   }catch(e){sql.exec("ROLLBACK");throw e;}}};
 const sent=(id,at=now-5000,opts={})=>sql.prepare(`INSERT INTO practice_communications
    (id,kind,contact_id,channel,destination,subject,body,status,provider_id,created_at)
    VALUES (?, 'b2c', 'fixture', ?, 'private@example.test', 'CRM subject', 'private body', ?, ?, ?)`)
    .run(randomUUID(),opts.channel||"email",opts.status||"accepted",id,at);
 return {sql,env:{RESEND_TRACKING_WEBHOOK_SECRET:key,PRACTICE_DB:db},sent,db};
}

test("signed events dedupe retries per Svix ID and aggregate unique engagement by matched Resend ID",async t=>{
 const {sql,db,env,sent}=database(t);
 const mailA=randomUUID(),mailB=randomUUID(),mailC=randomUUID(),unrelated=randomUUID(),old=randomUUID();
 sent(mailA);sent(mailA.toUpperCase());sent(mailB);sent(mailC,now-5000,{status:"received"});sent(old,now-days(60));
 assert.equal(emailTrackingConfigured(env),true);
 assert.equal(emailTrackingConfigured({}),false);
 const never=await readEmailTracking(db,{now});
 assert.equal(never.status,"ready");assert.equal(never.sent,2);assert.equal(never.opened,0);assert.equal(never.lastEventAt,null);
 const save=(type,id,eventId,opts)=>resendTrackingWebhook(signed(type,id,eventId,opts),env,{now});
 for(const [type,id,msg] of [
   ["email.opened",mailA,"msg_openA1"],["email.opened",mailA,"msg_openA1"],
   ["email.opened",mailA,"msg_openA2"],["email.clicked",mailA,"msg_clickA1"],
   ["email.clicked",mailB,"msg_clickB1"],["email.clicked",mailC,"msg_clickC1"],
   ["email.opened",unrelated,"msg_noReceipt"],["email.delivered",mailA,"msg_delivery"],["email.opened",old,"msg_old"],
 ]){
   assert.equal((await save(type,id,msg)).status,200);
 }
 const report=await readEmailTracking(db,{now});
 assert.deepEqual([report.sent,report.opened,report.clicked,report.openEvents,report.clickEvents],[2,1,2,2,2]);
 assert.equal(report.lastEventAt,now-2000);
 const after=await readEmailTracking(db,{days:7,now:now+days(8)});
 assert.equal(after.opened,0);assert.equal(after.lastEventAt,now-2000);
 const wide=await readEmailTracking(db,{days:90,now});
 assert.deepEqual([wide.sent,wide.opened,wide.clickEvents],[3,2,2]);
 assert.deepEqual(sql.prepare("SELECT email_id FROM practice_email_engagement WHERE email_id=?").all(unrelated),[]);
 const a=report.rows.find(r=>r.id===mailA);
 assert.deepEqual(a,{id:mailA,kind:"CRM email",subject:"CRM subject",sentAt:now-5000,opens:2,clicks:1,lastAt:now-2000});
 const all=sql.prepare("SELECT * FROM practice_email_engagement").all();
 assert.equal(all.length,5);
 assert.ok(all.every(r=>Object.keys(r).sort().join(",")==="email_id,event_at,event_id,kind"));
 assert.doesNotMatch(JSON.stringify({all,report}),/example\.test|not-stored|private body|Provider subject|token=|198\.51/);
});

test("signature requires raw untampered bytes, live domain, fresh timestamp and shared secret",async t=>{
 const {sql,env,sent}=database(t);
 const mail=randomUUID();sent(mail);
 const req=signed("email.opened",mail,"msg_valid");
 const modified=new Request(url,{method:"POST",headers:req.headers,body:(await req.text())+" "});
 for(const input of [modified,signed("email.opened",mail,"msg_stale",{timestamp:now/1000-301}),signed("email.opened",mail,"msg_future",{timestamp:now/1000+301})])
   assert.equal((await resendTrackingWebhook(input,env,{now})).status,400);
 assert.equal((await resendTrackingWebhook(signed("email.opened",mail,"msg_altHost",{dest:"https://other.site/api/resend/tracking"}),env,{now})).status,404);
 assert.equal((await resendTrackingWebhook(signed("email.opened",mail,"msg_noSecret"),{...env,RESEND_TRACKING_WEBHOOK_SECRET:""}, {now})).status,404);
 assert.equal((await resendTrackingWebhook(new Request(url,{method:"POST",body:"x".repeat(32*1024+1)}),env,{now})).status,413);
 assert.deepEqual(sql.prepare("SELECT name FROM sqlite_schema WHERE name='practice_email_engagement'").all(),[]);
 assert.equal((await resendTrackingWebhook(signed("email.opened",mail,"msg_live"),env,{now})).status,200);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_email_engagement").get().n,1);
});

test("a matching transactional receipt can count but sandbox sends do not",async t=>{
 const {sql,db,env}=database(t);
 const good=randomUUID(),bad=randomUUID();
 const put=(kind,id,mode)=>sql.prepare(`INSERT INTO practice_action_emails
   (kind,operation_id,recipient,subject,body,delivery_mode,status,created_ms,provider_id)
   VALUES (?,?,'private@example.test','hidden transactional subject','private body',?,'accepted',?,?)`)
   .run(kind,randomUUID(),mode,now-5000,id);
 put("cancel",good,"live");put("refund",bad,"sandbox");
 for(const [index,id] of [good,bad].entries())
   assert.equal((await resendTrackingWebhook(signed("email.clicked",id,"msg_action"+index),env,{now})).status,200);
 const report=await readEmailTracking(db,{now});
 assert.equal(report.sent,1);
 assert.equal(report.clicked,1);
 assert.equal(report.rows[0].kind,"Cancellation notice");
 assert.equal(report.rows[0].subject,"");
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_email_engagement").get().n,1);
 assert.equal((await readEmailTracking(null,{now})).status,"unavailable");
});
