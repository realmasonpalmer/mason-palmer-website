import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { saveEmailTemplate } from "../src/admin-templates.mjs";
import { dispatchActionEmail } from "../src/admin-action-emails.mjs";
import { signAdminForm } from "../src/admin-action-forms.mjs";

const source = (await readFile(new URL("../worker.js",import.meta.url),"utf8"))
  .replace(/from "\.\/src\/([^"]+)"/g,(_,x)=>'from "'+new URL("../src/"+x,import.meta.url).href+'"');
const {default:worker, BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const folder=new URL("../migrations/",import.meta.url);
const migrations=await Promise.all((await readdir(folder)).sort().map(x=>readFile(new URL(x,folder),"utf8")));
const booking="b".repeat(32), cancel="f".repeat(32), reschedule="c".repeat(32), refund="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const start="2027-01-11T17:00:00.000Z", next="2027-01-11T19:00:00.000Z";
function setup(){
  const sql=new DatabaseSync(":memory:");
  for(const m of migrations)sql.exec(m);
  sql.exec(`INSERT INTO clients(id,email,name) VALUES('al','customer@example.invalid','Alex');
    INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('pu','al','cs_live_mock','single',1);
    INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('${booking}','al','pu','${next}','confirmed');
    INSERT INTO practice_payments VALUES('pi_mock','${booking}',25000,'usd','2026-12-08');
    INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,target_start,status,notice_subject,notice_body)
      VALUES('${reschedule}','${booking}','reschedule','${start}','${next}','completed','Appointment rescheduled','Test updated time');
    INSERT INTO practice_admin_refunds(id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,attempted_ms,stripe_refund_id,stripe_status,updated_ms)
      VALUES('${refund}','pi_mock','ch_mock','${booking}','hello@masonpalmer.co',5000,'usd',1,1,2,'re_mock','pending',3);`);
  const db={sql,prepare(query){const st=sql.prepare(query);return {bind(...args){return {
    first:async()=>st.get(...args),run:async()=>st.columns().length ? {results:st.all(...args)} : {meta:st.run(...args)}
  };}};}};
  return db;
}
const sandbox={PRACTICE_ACTION_EMAILS:"sandbox",PRACTICE_ACTION_EMAIL_TEST_RECIPIENT:"owner@example.invalid",STRIPE_SECRET_KEY:"sk_test_mock",RESEND_API_KEY:"re_mock"};
const live={PRACTICE_ACTION_EMAILS:"live",STRIPE_SECRET_KEY:"sk_live_mock",RESEND_API_KEY:"re_mock"};
test("no mail for pending refunds, mismatched modes or superseded schedule notices; failures can retry with frozen contents only inside provider horizon",async()=>{
 const db=setup(), sendCalls=[];
 const sendMail=async(...args)=>{sendCalls.push(args);if(sendCalls.length===1)throw Error("unknown delivery");return "r-id";};
 assert.equal(await dispatchActionEmail({db,env:live,sendMail,now:0},"refund",refund),"not_applicable");
 assert.equal(await dispatchActionEmail({db,env:{...sandbox,STRIPE_SECRET_KEY:"sk_live_mock"},sendMail,now:0},"reschedule",reschedule),"disabled");
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:0},"reschedule",reschedule),"failed");
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:1},"reschedule",reschedule,{retry:true}),"failed");
 db.sql.exec("UPDATE clients SET email='new-customer@example.invalid'; UPDATE practice_schedule_actions SET notice_body='Changed copy';");
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:15_000},"reschedule",reschedule,{retry:true}),"accepted");
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:80_000},"reschedule",reschedule,{retry:true}),"accepted");
 assert.equal(sendCalls.length,2);
 assert.deepEqual(sendCalls[0],sendCalls[1]);
 assert.equal(sendCalls[0][1].to,"owner@example.invalid");
 db.sql.exec(`UPDATE practice_bookings SET cancelled_at='2026-12-08'; INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,status,notice_subject,notice_body)
      VALUES('${cancel}','${booking}','cancel','${next}','completed','Appointment canceled','Test canceled');`);
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail:async()=>{throw Error();},now:0},"cancel",cancel),"failed");
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:24*3600000},"cancel",cancel,{retry:true}),"expired");
 assert.equal(sendCalls.length,2);
});

test("owner-only admin confirmation triggers sandbox notice once and rejects unauthenticated or cross-site requests",async t=>{
 const db=setup(), origin="https://masonpalmer.co", issuer="https://test.cloudflareaccess.com", audience="test-audience";
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const head=pack({alg:"RS256",kid:"k"})+"."+pack({iss:issuer,aud:[audience],email:"hello@masonpalmer.co",exp:Date.now()/1000+60});
 const jwt=head+"."+sign("RSA-SHA256",Buffer.from(head),privateKey).toString("base64url");
 const env={...sandbox,PRACTICE_DB:db,PRACTICE_ADMIN_ACTIONS:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience};
 const lock=new BookingLock(null,env);
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const mail=[];
 t.mock.method(globalThis,"fetch",async (url,opts)=>{
   if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"k"}]});
   assert.equal(url,"https://api.resend.com/emails"); mail.push(JSON.parse(opts.body)); return Response.json({id:"resend-1"});
 });
 const path=origin+"/admin/actions/confirm";
 const proof=await signAdminForm(new Request(path,{headers:{"Cf-Access-Jwt-Assertion":jwt}}),
   {action:"confirm",kind:"reschedule",actionId:reschedule,bookingId:booking,expectedStart:start,nextStart:next});
 const submit=(headers={})=>worker.fetch(new Request(path,{method:"POST",headers:{Origin:origin,...headers},
   body:new URLSearchParams({proof,confirm:"yes"})}),env);
 assert.equal((await submit()).status,403);
 assert.equal((await submit({"Cf-Access-Jwt-Assertion":jwt,Origin:"https://evil.example.invalid"})).status,403);
 for(let i=0;i<2;i++){
   const r=await submit({"Cf-Access-Jwt-Assertion":jwt}); assert.equal(r.status,200);assert.match(await r.text(),/accepted by Resend/);
 }
 assert.equal(mail.length,1);assert.deepEqual(mail[0].to,["owner@example.invalid"]);assert.match(mail[0].subject,/^\[Test\]/);
});

test("only authenticated verified Stripe success releases pending admin refund notice, with exact amount and one send",async t=>{
 const db=setup(), env={...live,PRACTICE_DB:db,STRIPE_WEBHOOK_SECRET:"whsec_mock"}, lock=new BookingLock(null,env);
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const refundObject={id:"re_mock",status:"succeeded",livemode:true,charge:"ch_mock",payment_intent:"pi_mock",
  amount:5000,currency:"usd",metadata:{practice_admin_refund:refund}};
 const mail=[];
 t.mock.method(globalThis,"fetch",async (url,opts)=>{
   if(url==="https://api.stripe.com/v1/refunds/re_mock")return Response.json(refundObject);
   assert.equal(url,"https://api.resend.com/emails");mail.push(JSON.parse(opts.body));return Response.json({id:"resend-2"});
 });
 const submit=(object,valid=true)=>{
   const body=JSON.stringify({type:"refund.updated",livemode:true,data:{object}});
   const timestamp=Math.floor(Date.now()/1000),sig=createHmac("sha256","whsec_mock").update(timestamp+"."+body).digest("hex");
   return worker.fetch(new Request("https://masonpalmer.co/api/stripe/webhook",{method:"POST",
     headers:{"Stripe-Signature":"t="+timestamp+",v1="+(valid?sig:"bad")},body}),env);
 };
 assert.equal((await submit(refundObject,false)).status,400);
 assert.equal((await submit({...refundObject,status:"pending"})).status,200);
 assert.equal(mail.length,0);
 assert.equal((await submit(refundObject)).status,200);
 assert.equal((await submit(refundObject)).status,200);
 assert.equal(mail.length,1);assert.match(mail[0].text,/\$50\.00/);assert.deepEqual(mail[0].to,["customer@example.invalid"]);
});

test("custom notices render only for new queue entries and keep confirmed Stripe amounts",async()=>{
 const db=setup(), mail=[];
 const sendMail=async(...args)=>{mail.push(args);if(mail.length===1)throw Error("unknown result");return "receipt";};
 await saveEmailTemplate(db,"reschedule_confirmation",{subject:"New time confirmed",body:"Time: {{appointment_date}}"});
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:0},"reschedule",reschedule),"failed");
 await saveEmailTemplate(db,"reschedule_confirmation",{subject:"New copy should not retry",body:"Time: {{appointment_date}}"});
 assert.equal(await dispatchActionEmail({db,env:sandbox,sendMail,now:16000},"reschedule",reschedule,{retry:true}),"accepted");
 assert.deepEqual(mail[0],mail[1]);
 assert.match(mail[0][1].subject,/New time confirmed/);
 assert.match(mail[0][1].text,/11:00 AM Pacific/);
 db.sql.exec("UPDATE practice_admin_refunds SET stripe_status='succeeded'");
 await saveEmailTemplate(db,"refund_confirmation",{subject:"Verified refund",body:"Issued {{refund_amount}}."});
 assert.equal(await dispatchActionEmail({db,env:live,sendMail,now:17000},"refund",refund),"accepted");
 assert.equal(mail[2][1].text,"Issued $50.00.");
});
