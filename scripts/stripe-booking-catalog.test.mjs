import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, installmentSchedule, provisionSandbox } from './stripe-booking-catalog.mjs';
const ids={customerId:'cus_test123',paymentMethodId:'pm_test123',priceId:'price_test123'};
test('seven options match published amounts, counts and totals',()=> {
 assert.deepEqual(catalog.map(o=>[o.sessions,o.cents,o.payments,o.total]),[[1,22500,1,22500],[6,108000,1,108000],[6,60000,2,120000],[6,40000,3,120000],[12,216000,1,216000],[12,120000,2,240000],[12,80000,3,240000]]);
 assert.equal(new Set(catalog.map(o=>o.key)).size,7);
 assert.ok(catalog.every(o=>o.cents*o.payments===o.total));
});
test('all four installment schedules end after the quoted number of monthly payments',()=> {
 for (const o of catalog.filter(o=>o.recurring)) {
   const s=installmentSchedule(o.key,ids);
   assert.equal(s.end_behavior,'cancel');
   assert.equal(s['phases[0][duration][interval]'],'month');
   assert.equal(s['phases[0][duration][interval_count]'],o.payments);
 }
 assert.throws(()=>installmentSchedule('massage_single',ids));
});
test('live keys are rejected before network activity',async()=> {
 let calls=0;
 await assert.rejects(provisionSandbox('sk_live_notarealkey',()=>{calls++}),/live keys/);
 assert.equal(calls,0);
});
test('sandbox provisioning reuses matching prices, rejects drift and sends no charge requests',async()=> {
 const seen=new Map(); let posts=0;
 const fetcher=async (path,init)=> {
  const url=new URL(path); assert.equal(url.origin,'https://api.stripe.com'); assert.equal(url.pathname,'/v1/prices');
  if(init.method==='GET') {const k=url.searchParams.get('lookup_keys[0]');return Response.json({data:seen.has(k)?[seen.get(k)]:[]});}
  posts++;
  const b=init.body,k=b.get('lookup_key');assert.equal(init.headers['Idempotency-Key'],k);
  const p={id:'price_test'+posts,active:true,livemode:false,lookup_key:k,currency:b.get('currency'),unit_amount:Number(b.get('unit_amount')),recurring:b.has('recurring[interval]')?{interval:'month',interval_count:1}:null,metadata:{payment_count:b.get('metadata[payment_count]'),total_cents:b.get('metadata[total_cents]')}};
  seen.set(k,p);return Response.json(p);
 };
 const first=await provisionSandbox('rk_test_notarealkey',fetcher);
 assert.equal(first.length,7);assert.equal(posts,7);
 assert.deepEqual(await provisionSandbox('rk_test_notarealkey',fetcher),first);assert.equal(posts,7);
 for (const p of seen.values()) p.metadata = {}; // Stripe Dashboard creates prices without script metadata.
 assert.deepEqual(await provisionSandbox('rk_test_notarealkey',fetcher),first);assert.equal(posts,7);
 seen.values().next().value.unit_amount=1;
 await assert.rejects(provisionSandbox('rk_test_notarealkey',fetcher),/differs/);
});
