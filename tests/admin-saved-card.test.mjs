import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {checkoutSaveParameters,recordOptedInCard,cardSummary,revokeSavedCard,chargeAuthorizedOnce,consentVersion} from '../src/admin-saved-card.mjs';
const now = Date.now(), dbsql = readFileSync(new URL('../migrations/0017_saved_cards.sql',import.meta.url),'utf8');
const consent = {checked:true,version:consentVersion,id:'consent_001',clientId:'client_001',offer:'one_time',sessionId:'cs_001',at:now-1};
const session = {id:'cs_001',mode:'payment',payment_status:'paid',status:'complete',livemode:false,metadata:{saved_card_consent_id:consent.id},customer:'cus_Example',payment_intent:'pi_Example'};
const intent = {id:'pi_Example',livemode:false,customer:'cus_Example',payment_method:'pm_Example',status:'succeeded',setup_future_usage:'off_session'};
const method = {id:'pm_Example',livemode:false,type:'card',customer:'cus_Example',card:{brand:'visa',last4:'4242'}};
const req = {id:'request_001',clientId:consent.clientId,cardId:consent.id,purchaseRef:'purchase_001',amount:25000,currency:'usd',reviewed:true};
const authorization = {...req,verified:true,id:'authorization_001',at:now-1};
const dbFor = () => {
 const sqlite = new DatabaseSync(':memory:'); sqlite.exec(dbsql);
 return {prepare:s=>({bind:(...a)=>({first:async()=>sqlite.prepare(s).get(...a),all:async()=>({results:sqlite.prepare(s).all(...a)}),run:async()=>({meta:sqlite.prepare(s).run(...a)})})})};
};
const setup = async () => {const db=dbFor(); await recordOptedInCard({db,now,live:false},{consent,session,intent,method}); return db;};
const stripeIntent = {...intent,amount:req.amount,amount_received:req.amount,currency:'usd',metadata:{practice_saved_charge:req.id}};
test('no payment-method storage parameter without explicit one-time consent',()=>{
 assert.deepEqual(checkoutSaveParameters('installment',consent),{});
 assert.deepEqual(checkoutSaveParameters('one_time',{...consent,checked:false}),{});
 assert.equal(checkoutSaveParameters('one_time',consent)['payment_intent_data[setup_future_usage]'],'off_session');
});
test('association, environment, and exact payment provenance must match',async()=>{
 const db=dbFor();
 for (const override of [
 {session:{...session,customer:'cus_Other'}},
 {session:{...session,livemode:true}},
 {session:{...session,metadata:{}}},
 {consent:{...consent,offer:'installment'}},
 {method:{...method,card:{...method.card,wallet:{type:'apple_pay'}}}}
 ]) assert.equal(await recordOptedInCard({db,now,live:false},{consent,session,intent,method,...override}),false);
 assert.equal(await recordOptedInCard({db,now,live:false},{consent,session,intent,method}),true);
 assert.deepEqual((await cardSummary(db,consent.clientId)).map(x=>({...x})),[{id:consent.id,brand:'visa',last4:'4242'}]);
});
test('require standalone exact payment approval; replay never charges again',async()=>{
 const db=await setup(); let count=0;
 const ctx={db,now,ownerEmail:'owner@example.test',authorization,live:false,stripe:async(path,params,key)=>{
   count++;assert.equal(key,'saved-charge:request_001');assert.equal(params.off_session,'true');return stripeIntent;
 }};
 await assert.rejects(chargeAuthorizedOnce({...ctx,authorization:{...authorization,amount:10}},req));
 await assert.rejects(chargeAuthorizedOnce(ctx,{...req,reviewed:false}));
 assert.equal(await chargeAuthorizedOnce(ctx,req),'paid');
 assert.equal(await chargeAuthorizedOnce(ctx,req),'paid');
 await assert.rejects(chargeAuthorizedOnce(ctx,{...req,id:'request_002'}));
 assert.equal(count,1);
});
test('SCA allows hosted fallback strictly after prior intent is confirmed canceled',async()=>{
 const db=await setup(); const called=[];
 const ctx={db,now,ownerEmail:'owner@example.test',authorization,live:false,stripe:async(path,params)=>{
  called.push(path); 
  if(path==='payment_intents') return {...stripeIntent,status:'requires_action',amount_received:0};
  if(path.endsWith('/cancel')) return {};
  return {...stripeIntent,status:'canceled',amount_received:0};
 }};
 assert.equal(await chargeAuthorizedOnce(ctx,req),'fallback_allowed');
 assert.deepEqual(called,['payment_intents','payment_intents/pi_Example/cancel','payment_intents/pi_Example']);
});
test('unresolved payment never grants fallback and never retries after safe idempotency window',async()=>{
 const db=await setup(); let count=0;
 const ctx={db,now,ownerEmail:'owner@example.test',authorization,live:false,stripe:async()=>{count++;throw new Error('lost response');}};
 assert.equal(await chargeAuthorizedOnce(ctx,req),'in_review');
 assert.equal(await chargeAuthorizedOnce({...ctx,now:now+21*3600_000},req),'in_review');
 assert.equal(count,1);
});
test('revocation hides card and prevents new off-session attempts',async()=>{
 const db=await setup();
 await revokeSavedCard(db,{now,clientId:consent.clientId,cardId:consent.id});
 assert.deepEqual(await cardSummary(db,consent.clientId),[]);
 await assert.rejects(chargeAuthorizedOnce({db,now,ownerEmail:'owner@example.test',authorization,live:false,stripe:async()=>assert.fail()},req));
});
