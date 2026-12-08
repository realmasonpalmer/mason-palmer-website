import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { applySchedulingAction } from '../src/admin-scheduling.mjs';

const migrations=await Promise.all(['0001_practice.sql','0004_single_booking_admin.sql','0006_admin_scheduling.sql'].map(
  name=>readFile(new URL('../migrations/'+name,import.meta.url),'utf8')));
const eid='a'.repeat(32), original='2027-01-06T17:00:00.000Z', later='2027-01-06T19:00:00.000Z';
const move={actionId:'1'.repeat(32),action:'reschedule',bookingId:eid,expectedStart:original,nextStart:later};
const cancel={actionId:'2'.repeat(32),action:'cancel',bookingId:eid,expectedStart:original};
function mock() {
  const sql=new DatabaseSync(':memory:');
  for(const m of migrations) sql.exec(m);
  sql.exec(`INSERT INTO clients (id,email,name) VALUES ('c','fake@example.invalid','Test Client');
    INSERT INTO purchases (id,client_id,stripe_session_id,plan,sessions) VALUES ('p','c','cs_test_1','single',1);
    INSERT INTO practice_bookings (id,client_id,purchase_id,starts_at,calendar_status) VALUES ('${eid}','c','p','${original}','confirmed');
    INSERT INTO practice_payments (stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES ('pi_test','${eid}',25000,'usd','2026-12-29T15:00:00Z');`);
  const db={prepare(q){const st=sql.prepare(q);return{bind(...args){return{first:()=>st.get(...args),run:()=>st.run(...args)}}}},
    async batch(items){sql.exec('BEGIN');try{const r=await Promise.all(items.map(item=>item.run()));sql.exec('COMMIT');return r;}
      catch(e){sql.exec('ROLLBACK');throw e;}}};
  let calendar={status:'confirmed',etag:'"V1"',start:{dateTime:original},end:{dateTime:'2027-01-06T18:30:00.000Z'},
    extendedProperties:{private:{stripe:'cs_test_1',booking:'paid',clientSent:'yes'}}};
  const state={patches:0,busy:[],drop:false};
  const deps={db,env:{PRACTICE_SCHEDULING_MODE:'enabled'},now:Date.parse('2027-01-01T00:00:00Z'),
    slotOk:(t,b)=>t===Date.parse(later)&&b.length===0,busyTimes:async()=>state.busy,
    gcal:async(_e,p,method,body,o)=>{
      if(!method){assert.equal(p,'/'+eid);return calendar;}
      assert.equal(p,'/'+eid+'?sendUpdates=none'); assert.equal(o.ifMatch,'"V1"');assert.ok(['PATCH','DELETE'].includes(method));
      state.patches++;calendar=method==='DELETE'?null:{...calendar,...body}; if(state.drop){state.drop=false;throw Error('transport unavailable');}return calendar;
    }};
  return {sql,deps,state};
}
const fail=(p,code)=>assert.rejects(p,e=>e.message===code);
test('reschedule moves the same paid event, audits, returns only a draft, and repeats cleanly',async ()=>{
  const {sql,deps,state}=mock();
  const a=await applySchedulingAction(deps,move);
  assert.equal(a.status,'completed');assert.match(a.noticeDraft.body,/moved from/);
  assert.deepEqual(await applySchedulingAction(deps,move),a);
  assert.equal(state.patches,1);
  assert.deepEqual({...sql.prepare('SELECT starts_at,calendar_status,cancelled_at FROM practice_bookings').get()},
    {starts_at:later,calendar_status:'confirmed',cancelled_at:null});
  assert.equal(sql.prepare('SELECT count(*) AS count FROM practice_payments').get().count,1);
  await fail(applySchedulingAction(deps,{...move,nextStart:original.replace('17','21')}),'scheduling_idempotency_conflict');
  await fail(applySchedulingAction(deps,cancel),'booking_state_changed');
});
test('cancel changes only appointment state and never refunds',async ()=>{
  const {sql,deps,state}=mock();
  const a=await applySchedulingAction(deps,cancel);
  assert.equal(a.status,'completed');assert.match(a.noticeDraft.body,/does not confirm a refund/);
  assert.deepEqual(await applySchedulingAction(deps,cancel),a);assert.equal(state.patches,1);
  assert.ok(sql.prepare('SELECT cancelled_at FROM practice_bookings').get().cancelled_at);
  assert.equal(sql.prepare('SELECT amount_cents FROM practice_payments').get().amount_cents,25000);
});
test('reject wrong state, disabled gate, or busy slot; do not send Calendar changes',async ()=>{
  const {deps,state}=mock();
  await fail(applySchedulingAction({...deps,env:{}},move),'scheduling_not_enabled');
  await fail(applySchedulingAction(deps,{...move,nextStart:'2027-02-30T19:00:00Z'}),'invalid_scheduling_request');
  state.busy.push('occupied');
  await fail(applySchedulingAction(deps,move),'target_slot_unavailable');
  assert.equal(state.patches,0);
});
test('Calendar transport uncertainty leaves pending, then reconciles exactly once if applied',async ()=>{
  const {sql,deps,state}=mock();state.drop=true;
  await fail(applySchedulingAction(deps,move),'transport unavailable');
  assert.equal(sql.prepare('SELECT status FROM practice_schedule_actions').get().status,'pending');
  await fail(applySchedulingAction(deps,cancel),'booking_has_pending_change');
  assert.equal((await applySchedulingAction(deps,move)).status,'completed');assert.equal(state.patches,1);
});
