import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {twilioCallback} from "../src/admin-communications.mjs";
import {leadLog} from "../src/lead-log.mjs";
import {readLeadPrioritySignals,rankLeadPriorities} from "../src/admin-lead-priority.mjs";
test("signed inbound texts link to exact known B2B, B2C, Client and Instagram records; only unknown numbers create a placeholder",async()=>{
 const sql=new DatabaseSync(":memory:");
 sql.exec(`
 CREATE TABLE practice_business_leads(id TEXT PRIMARY KEY,email TEXT,phone TEXT);
 CREATE TABLE practice_checkout_leads(id TEXT PRIMARY KEY,plan TEXT,starts_at TEXT,name TEXT,email TEXT,phone TEXT,stripe_session_id TEXT);
 CREATE TABLE purchases(stripe_session_id TEXT,client_id TEXT);
 CREATE TABLE clients(id TEXT PRIMARY KEY,name TEXT,email TEXT);
 CREATE TABLE practice_manual_visits(client_id TEXT,phone_e164 TEXT,starts_at TEXT);
 CREATE TABLE practice_booking_sms_consent(booking_id TEXT,phone_e164 TEXT,consented_at INT);
 CREATE TABLE practice_bookings(id TEXT,client_id TEXT);
 CREATE TABLE practice_instagram_leads(handle TEXT PRIMARY KEY,display_name TEXT,email TEXT,phone TEXT);
 CREATE TABLE practice_contact_sms_consent(phone TEXT PRIMARY KEY,evidence TEXT,consented_at INT,revoked_at INT);
 CREATE TABLE practice_inbound_sms_receipts(sid TEXT PRIMARY KEY,sender_suffix TEXT,received_at INT,state TEXT,kind TEXT,contact_id TEXT);
 CREATE TABLE practice_communications(id TEXT PRIMARY KEY,kind TEXT,contact_id TEXT,channel TEXT,destination TEXT,subject TEXT,body TEXT,status TEXT,provider_id TEXT,created_at INT);
 INSERT INTO practice_business_leads VALUES('b2b','studio@example.test','503.555.0101'),('shared-business','studio2@example.test','5035550105');
 INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES('b2c','browse','','Past Client','past@example.test','(503) 555-0102'),('shared-lead','browse','','Other','different@example.test','5035550105');
 INSERT INTO clients VALUES('client','Booked Client','client@example.test');
 INSERT INTO practice_manual_visits VALUES('client','+15035550103','2026-12-21');
 INSERT INTO practice_instagram_leads VALUES('known.ig','Known Instagram Lead','','503-555-0104');
 `);
 const wrap=(q,args=[])=>({query:q,bind:(...a)=>wrap(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 const db={prepare:wrap,batch:async stmts=>{sql.exec("BEGIN");try{const rs=[];for(const s of stmts)rs.push(await (/^\s*(SELECT|WITH|PRAGMA)/i.test(s.query)?s.all():s.run()));sql.exec("COMMIT");return rs}catch(e){sql.exec("ROLLBACK");throw e}}};
 const env={PRACTICE_DB:db,PRACTICE_TWILIO_SMS:"enabled",PRACTICE_TWILIO_INBOUND_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),TWILIO_AUTH_TOKEN:"fixture",TWILIO_MESSAGING_SERVICE_SID:"MG"+"a".repeat(32),TWILIO_FROM_NUMBER:"+15035550999"};
 const origin="https://masonpalmer.co",url=origin+"/api/twilio/inbound-sms";
 const incoming=(phone,num,body="Fixture incoming")=>{
  const params={AccountSid:env.TWILIO_ACCOUNT_SID,To:env.TWILIO_FROM_NUMBER,From:phone,MessagingServiceSid:env.TWILIO_MESSAGING_SERVICE_SID,MessageSid:"SM"+String(num).padStart(32,"0"),Body:body};
  const sig=createHmac("sha1",env.TWILIO_AUTH_TOKEN).update(url+Object.keys(params).sort().map(k=>k+params[k]).join("")).digest("base64");
  return twilioCallback(new Request(url,{method:"POST",headers:{"X-Twilio-Signature":sig},body:new URLSearchParams(params)}),env,origin);
 };
 for(const [i,kind,id] of [[1,"b2b","b2b"],[2,"b2c","b2c"],[3,"client","client"]]){
  assert.equal((await incoming("+1503555010"+i,i)).status,200);
  assert.deepEqual({...sql.prepare("SELECT kind,contact_id FROM practice_communications WHERE provider_id=?").get("SM"+String(i).padStart(32,"0"))},{kind,contact_id:id});
 }
 await incoming("+15035550104",4,"Instagram text");await incoming("+15035550104",4,"Instagram text");
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_instagram_inbound_sms").get().n,1);
 assert.equal((await leadLog(db,"instagram","known.ig")).log[0].note,"Incoming · Instagram text");
 assert.match((await leadLog(db,"b2c","b2c")).log[0].note,/Incoming · Fixture incoming/);
 const data=await readLeadPrioritySignals(db);
 const item=rankLeadPriorities([{kind:"instagram",id:"known.ig",stage:"contacted",name:"Known Instagram Lead"}],data.signals,data.asOf).find(x=>x.contactKind==="instagram");
 assert.equal(item.preview.body,"Instagram text");
 await incoming("+15035550105",5);
 assert.equal(sql.prepare("SELECT state FROM practice_inbound_sms_receipts WHERE sid=?").get("SM"+String(5).padStart(32,"0")).state,"shared");
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_checkout_leads WHERE name='Unnamed lead'").get().n,0);
 await incoming("+15035550106",6);await incoming("+15035550106",7);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_checkout_leads WHERE name='Unnamed lead'").get().n,1);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_communications WHERE contact_id=(SELECT id FROM practice_checkout_leads WHERE name='Unnamed lead')").get().n,2);
});
