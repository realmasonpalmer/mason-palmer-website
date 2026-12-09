import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {parseReferrer,registerReferrer,validReferralFor,recordReferral,visitForOwner,fullyPaidUnrefunded,awardReferral,useReferralReward,referralDashboard,claimReferralInvite} from "../src/practice-referrals.mjs";
const id=(n)=>n.toString(16).padStart(32,"0"), now="2026-12-10T19:00:00Z";
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const file of ["0001_practice","0004_single_booking_admin","0005_admin_refunds","0006_admin_scheduling","0020_practice_referrals"])
   sql.exec(readFileSync(new URL("../migrations/"+file+".sql",import.meta.url),"utf8"));
 return {sql,db:{prepare(q){return{bind(...args){return{run:async()=>({meta:{changes:sql.prepare(q).run(...args).changes}}), first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)})};}};}}};
}
function visit(sql,n,email,paid,start,cancel=null){
 const key=id(n);sql.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").run(key,email,"Fictional client");
 const client=sql.prepare("SELECT id FROM clients WHERE email=?").get(email).id;
 sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES(?,?,?,'single',1)").run(key,client,"cs_"+key);
 sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status,cancelled_at) VALUES(?,?,?,?,'confirmed',?)").run(key,client,key,start,cancel);
 if(paid)sql.prepare("INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES(?,?,25000,'usd',?)").run("pi_"+key,key,paid);
 return key;
}
test("signup normalizes inputs, does not expose existing links and rejects self-referrals",async()=>{
 const {db}=fixture(),data=parseReferrer({name:" Demo  Referrer ",email:"DEMO@EXAMPLE.COM"});
 assert.deepEqual(data,{name:"Demo Referrer",email:"demo@example.com"});
 assert.equal(parseReferrer({...data,website:"filled honeypot"}),null);
 assert.equal(await registerReferrer(db,data,id(99)),id(99));
 assert.equal(await registerReferrer(db,data,id(98)),null);
 assert.equal(await validReferralFor(db,id(99),"Demo@Example.com"),null);
 assert.equal(await validReferralFor(db,id(99),"friend@example.com"),id(99));
});
test("only the first paid visit can count; attendance and refund guards are enforced", async()=>{
 const {db,sql}=fixture(),code=await registerReferrer(db,{name:"Demo",email:"demo@example.com"},id(99));
 const old=visit(sql,1,"p@example.com","2026-12-01T19:00:00Z","2026-12-04T19:00:00Z");
 const later=visit(sql,2,"p@example.com","2026-12-04T19:00:00Z","2026-12-06T19:00:00Z");
 const future=visit(sql,3,"f@example.com","2026-12-03T19:00:00Z","2026-12-11T19:00:00Z");
 const unpaid=visit(sql,4,"u@example.com",null,"2026-12-08T19:00:00Z");
 const cancelled=visit(sql,5,"c@example.com","2026-12-03T19:00:00Z","2026-12-08T19:00:00Z",now);
 assert.equal(await recordReferral(db,code,later),false);
 assert.equal(await recordReferral(db,code,unpaid),false);
 assert.equal(await recordReferral(db,code,cancelled),false);
 assert.equal(await recordReferral(db,code,old),true);
 assert.equal(await recordReferral(db,code,old),false);
 assert.equal(await recordReferral(db,code,future),true);
 assert.equal(await awardReferral(db,future,now),false);
 assert.equal(await awardReferral(db,old,now),true);
 assert.equal(await awardReferral(db,old,now),false);
 sql.prepare("INSERT INTO practice_admin_refunds(id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,stripe_status,updated_ms) VALUES('rf',?,?,?,'owner',25000,'usd',1,1,'succeeded',2)").run("pi_"+old,"ch_"+old,old);
 assert.equal(await visitForOwner(db,old,now),undefined);
 assert.equal((await referralDashboard(db,now)).people[0].available,0);
});
test("five eligible visits can fund a session; the same reward cannot be spent twice",async()=>{
 const {db,sql}=fixture(),code=await registerReferrer(db,{name:"Demo",email:"demo@example.com"},id(98));
 for(let n=1;n<=5;n++){
   const b=visit(sql,n,"person"+n+"@example.com","2026-12-02T19:00:00Z","2026-12-07T19:00:00Z");
   assert.equal(await recordReferral(db,code,b),true);
   assert.equal(await awardReferral(db,b,now),true);
 }
 assert.equal((await referralDashboard(db,now)).people[0].available,5);
 assert.equal(await useReferralReward(db,id(60),code,"upgrade",2,"Fake appointment"),false);
 assert.equal(await useReferralReward(db,id(61),code,"credit",5,"Fake appointment"),true);
 assert.equal(await useReferralReward(db,id(62),code,"credit",1,"Fake appointment"),false);
 assert.equal((await referralDashboard(db,now)).people[0].available,0);
 assert.equal(await claimReferralInvite(db,id(1)),true);
 assert.equal(await claimReferralInvite(db,id(1)),false);
});
test("rejects test payments, refunds, disputes and ambiguous charges",()=>{
 const base={livemode:true,status:"succeeded",currency:"usd",amount_received:25000,latest_charge:{paid:true,refunded:false,amount_refunded:0,disputed:false}};
 assert.equal(fullyPaidUnrefunded(base,25000),true);
 assert.equal(fullyPaidUnrefunded({...base,livemode:false},25000),false);
 assert.equal(fullyPaidUnrefunded({...base,latest_charge:{...base.latest_charge,amount_refunded:100}},25000),false);
 assert.equal(fullyPaidUnrefunded({...base,latest_charge:"ch_unknown"},25000),false);
});

test("worker signup only accepts same-origin, explicit registrations; the owner dashboard remains private",async()=>{
 const {db}=fixture();
 const app=(await import("../worker.js")).default;
 const base="https://masonpalmer.co", env={PRACTICE_DB:db,PRACTICE_REFERRALS:"enabled"};
 const data={name:"Test Referrer",email:"fixture@example.com"};
 const req=(origin)=>new Request(base+"/api/referrals/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(data)});
 let r=await app.fetch(req("https://example.com"),env);assert.equal(r.status,403);
 r=await app.fetch(req(base),{...env,PRACTICE_REFERRALS:"disabled"});assert.equal(r.status,503);
 r=await app.fetch(req(base),env);assert.equal(r.status,201);
 assert.match((await r.json()).code,/^[0-9a-f]{32}$/);
 r=await app.fetch(req(base),env);assert.equal(r.status,409);assert.equal((await r.json()).code,undefined);
 r=await app.fetch(new Request(base+"/admin/referrals"),env);assert.equal(r.status,403);
});
