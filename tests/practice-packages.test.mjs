import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { listActivePackages, recordVerifiedPackageGrant, adjustPackageCredits } from "../src/practice-packages.mjs";

const migrations = await Promise.all([
  "../migrations/0001_practice.sql", "../migrations/0011_practice_packages.sql"
].map(f=>readFile(new URL(f, import.meta.url), "utf8")));

const grant = Object.freeze({ clientId:"clientA", purchaseId:"packA", sourcePaymentIntentId:"pi_A",
  startsAt:"2026-12-08T00:00:00.000Z", expiresAt:"2027-03-15T00:00:00.000Z" });
const active = "2027-01-12T19:20:00.000Z";
const change = (id, delta=-1, extra={}) => ({
  clientId:"clientA", packageId:"packA", idempotencyKey:"test-adjustment-"+id,
  reason:"Manual correction", actor:"hello@masonpalmer.co", delta, now:active, ...extra,
});

function harness() {
  const sql = new DatabaseSync(":memory:");
  for (const m of migrations) sql.exec(m);
  sql.exec(`
    INSERT INTO clients(id,email,name) VALUES ('clientA','a@example.invalid','A'), ('clientB','b@example.invalid','B');
    INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES
      ('packA','clientA','cs_mockA','6-full',6),('packB','clientB','cs_mockB','3-full',3),
      ('liveA','clientA','cs_mockC','single',1),('badA','clientA','cs_mockD','6-full',3);
  `);
  const db = { prepare(query) { return { bind(...params) {
    return { first: async () => sql.prepare(query).get(...params),
      all: async () => ({results:sql.prepare(query).all(...params)}),
      run: async () => ({meta:{changes:sql.prepare(query).run(...params).changes}}) };
  }}; }};
  return {sql,db};
}
test("only explicitly granted paid package dates are displayed under the matching client",async()=>{
  const {db}=harness();
  assert.deepEqual(await listActivePackages(db,{clientId:"clientA",now:active}),[]);
  await recordVerifiedPackageGrant(db,grant);
  await recordVerifiedPackageGrant(db,{...grant,clientId:"clientB",purchaseId:"packB",sourcePaymentIntentId:"pi_B"});
  const rows=await listActivePackages(db,{clientId:"clientA",now:active});
  assert.deepEqual(rows.map(r=>({...r})),[{packageId:"packA",sessions:6,remaining:6,startsAt:grant.startsAt,expiresAt:grant.expiresAt}]);
  assert.deepEqual((await listActivePackages(db,{clientId:"clientB",now:active})).map(x=>x.packageId),["packB"]);
  assert.deepEqual(await listActivePackages(null,{clientId:"clientA",now:active}),[]);
  for(const now of ["2026-12-07T23:59:59.999Z",grant.expiresAt])
    assert.deepEqual(await listActivePackages(db,{clientId:"clientA",now}),[]);
});
test("rejects wrong client/single-session/mismatched count as source, and avoids duplicate payment grants",async()=>{
  const {db,sql}=harness();
  for (const purchaseId of ["packB","liveA","badA"]) await assert.rejects(
    recordVerifiedPackageGrant(db,{...grant,purchaseId}),{code:"unverified_package_purchase"});
  await assert.rejects(recordVerifiedPackageGrant(db,{...grant,expiresAt:grant.startsAt}),{code:"invalid_package_grant"});
  assert.deepEqual(await recordVerifiedPackageGrant(db,grant),await recordVerifiedPackageGrant(db,grant));
  await assert.rejects(recordVerifiedPackageGrant(db,{...grant,clientId:"clientB",purchaseId:"packB"}),{code:"package_grant_conflict"});
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_package_grants").get().n,1);
});
test("deduct and add back one credit with exact owner, reason and idempotency; no billing writes",async()=>{
  const {db,sql}=harness();
  await recordVerifiedPackageGrant(db,grant);
  await assert.rejects(adjustPackageCredits(db,change(1,1)),{code:"credit_limit"});
  const input=change(1);
  assert.deepEqual(await adjustPackageCredits(db,input),
    {entryId:input.idempotencyKey,packageId:"packA",delta:-1,remaining:5,replayed:false});
  assert.equal((await adjustPackageCredits(db,input)).replayed,true);
  for(const [override,code] of [
    [{reason:"Other correction"},"adjustment_conflict"],[{delta:1},"adjustment_conflict"],
    [{clientId:"clientB"},"adjustment_conflict"],[{actor:"other@example.invalid"},"invalid_adjustment"],
    [{reason:" "},"invalid_adjustment"],[{delta:-4},"invalid_adjustment"],
  ]) await assert.rejects(adjustPackageCredits(db,{...input,...override}),{code});
  const undone=await adjustPackageCredits(db,change(2,1));
  assert.equal(undone.remaining,6);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM purchases").get().n,4);
  assert.throws(()=>sql.exec("UPDATE practice_package_adjustments SET reason='rewrite'"),/append-only/);
  assert.throws(()=>sql.exec("DELETE FROM practice_package_adjustments"),/append-only/);
});
test("concurrent decrements cannot consume the same last credit twice; active zero is explicit",async()=>{
  const {db}=harness();
  await recordVerifiedPackageGrant(db,grant);
  for(let i=1;i<=5;i++) await adjustPackageCredits(db,change(i));
  const outcomes=await Promise.allSettled([adjustPackageCredits(db,change("left")),adjustPackageCredits(db,change("right"))]);
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(outcomes.find(x=>x.status==="rejected").reason.code,"credit_limit");
  assert.equal((await listActivePackages(db,{clientId:"clientA",now:active}))[0].remaining,0);
});
test("expired, future, revoked and other-client packages cannot be manually adjusted",async()=>{
  const {db,sql}=harness();
  await recordVerifiedPackageGrant(db,grant);
  await assert.rejects(adjustPackageCredits(db,change(1,-1,{clientId:"clientB"})),{code:"package_not_found"});
  for(const now of ["2026-12-07T23:59:59.999Z",grant.expiresAt])
    await assert.rejects(adjustPackageCredits(db,change(2,-1,{now})),{code:"package_inactive"});
  sql.exec("UPDATE practice_package_grants SET state='revoked' WHERE purchase_id='packA'");
  assert.deepEqual(await listActivePackages(db,{clientId:"clientA",now:active}),[]);
  await assert.rejects(adjustPackageCredits(db,change(3)),{code:"package_inactive"});
});
