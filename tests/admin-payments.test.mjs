import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";

const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk={...publicKey.export({format:"jwk"}),kid:"payments"};
const issuer="https://owner.cloudflareaccess.com",audience="payments-audit",origin="https://masonpalmer.co";
const request=(path="/admin/payments",method="GET",email="hello@masonpalmer.co")=>{
  const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  const base=encode({alg:"RS256",kid:jwk.kid})+"."+encode({iss:issuer,aud:[audience],email,exp:Date.now()/1000+300});
  return new Request(origin+path,{method,headers:email?{"Cf-Access-Jwt-Assertion":base+"."+sign("RSA-SHA256",Buffer.from(base),privateKey).toString("base64url")}:{}});
};
async function setup(t,extra=[]){
  const sql=new DatabaseSync(":memory:");
  for(const migration of ["0001_practice.sql","0004_single_booking_admin.sql",...extra])
    sql.exec(await readFile(new URL("../migrations/"+migration,import.meta.url),"utf8"));
  const queries=[];
  const db={prepare(q){assert.match(q,/^SELECT\b/i,"Payments never writes");queries.push(q);return {bind:(...a)=>({run:async()=>({results:sql.prepare(q).all(...a)})})};}};
  t.mock.method(globalThis,"fetch",async url=>{
    assert.equal(url,issuer+"/cdn-cgi/access/certs","No call to Stripe, Google Calendar, or other services");
    return Response.json({keys:[jwk]});
  });
  return {sql,queries,env:{PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience,PRACTICE_ADMIN_ACTIONS:"enabled",PRACTICE_ADMIN_REFUNDS:"enabled"}};
}
test("owner reads paid booking and gift rows, with mixed payments included once and no redeemable data",async t=>{
  const {sql,env}=await setup(t,["0005_admin_refunds.sql","0025_gift_card_ledger.sql"]);
  sql.exec(`INSERT INTO clients(id,email,name) VALUES('a','test@example.invalid','Ava <script>');
    INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('p1','a','cs_live_normal','single',1),('p2','a','cs_live_mixed','6-3',6),('p3','a','cs_unpaid','single',1);
    INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('b1','a','p1','2026-12-25T17:00:00Z','confirmed'),('b2','a','p2','2026-12-30T17:00:00Z','confirmed'),('b3','a','p3','2026-12-31T17:00:00Z','pending');
    INSERT INTO practice_payments VALUES('pi_normal','b1',25000,'usd','2026-12-23 01:00:00'),('pi_mixed','b2',75000,'usd','2026-12-24T01:00:00Z');
    INSERT INTO practice_admin_refunds(id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,stripe_status,updated_ms)
      VALUES('r1','pi_normal','not_exposed','b1','owner',5000,'usd',1,1,'succeeded',1),
            ('r2','pi_normal','not_exposed','b1','owner',9000,'usd',0,1,'succeeded',1),
            ('r3','pi_normal','not_exposed','b1','owner',8500,'usd',1,1,'pending',1);
    INSERT INTO practice_gift_cards(stripe_session_id,stripe_intent_id,gift_sku,value_cents,remaining_cents,booking_cents,booking_refunded_cents,gift_refunded_cents,code,purchaser_email,paid_at)
      VALUES('cs_live_gift','pi_gift','250',25000,25000,0,0,0,'PRIVATE-CODE-1','giftbuyer@example.invalid','2026-12-24 23:00:00'),
      ('cs_live_mixed','pi_mixed','250',25000,25000,50000,10000,0,'PRIVATE-CODE-2','giftbuyer@example.invalid','2026-12-24 01:00:00');`);
  const res=await worker.fetch(request(),env);
  assert.equal(res.status,200);assert.match(res.headers.get("Cache-Control"),/private, no-store/);
  const html=await res.text();
  for(const value of ["Ava &lt;script&gt;","Gift card purchase","6 sessions + gift card","Partial refund recorded","$50.00","$100.00","$750.00","/admin/clients/a?tab=appointments","https://dashboard.stripe.com/payments/pi_gift","later installments"])assert.ok(html.includes(value),value);
  assert.equal(html.match(/cs_live_mixed/g)?.length,1);
  assert.ok(html.indexOf("cs_live_gift")<html.indexOf("cs_live_mixed")&&html.indexOf("cs_live_mixed")<html.indexOf("cs_live_normal"));
  assert.doesNotMatch(html,/PRIVATE-CODE|giftbuyer@|not_exposed|cs_unpaid|<script>|Review refund|method="post"|\$90\.00|\$85\.00/);
});
test("empty and unavailable states are distinct and unauthorized or write requests never read the ledger",async t=>{
  const {env,queries}=await setup(t);
  for(const [r,code] of [[request("/admin/payments","GET",""),403],[request("/admin/payments","GET","other@example.invalid"),403],[request("/admin/payments","POST"),405]]){
    assert.equal((await worker.fetch(r,env)).status,code);
  }
  assert.equal(queries.length,0);
  const available=await worker.fetch(request("/admin/payments/"),env);
  assert.equal(available.status,200);
  const empty=await available.text();
  assert.match(empty,/<h2>No website payments yet<\/h2><p>Paid website checkouts will appear here\.<\/p>/);
  assert.match(empty,/href="https:\/\/dashboard\.stripe\.com\/"[^>]*>Open Stripe<\/a>/);
  assert.match(empty,/<details class="payment-scope"><summary>What appears here<\/summary>.*Complimentary visits.*later installments.*<\/details>/);
  assert.doesNotMatch(empty,/<form|<details[^>]+ open|See what clients paid/);
  const unavailable=await worker.fetch(request("/admin/payments"),{...env,PRACTICE_DB:null});
  assert.equal(unavailable.status,503);assert.match(await unavailable.text(),/Payment records unavailable/);
});
