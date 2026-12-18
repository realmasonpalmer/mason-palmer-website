import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {checkSandboxConfig,verifySandboxDatabase,withSandbox,sandboxFetch,isSandboxOrigin} from './transport.mjs';
function db(){
 const raw=new DatabaseSync(':memory:');raw.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 return {raw,prepare:s=>({bind:(...args)=>({first:async()=>raw.prepare(s).get(...args),run:async()=>raw.prepare(s).run(...args),all:async()=>({results:raw.prepare(s).all(...args)})})})};
}
function fixture(){return {SANDBOX_MODE:'enabled',STRIPE_BOOKING_MODE:'test',PRACTICE_DB:db(),BOOKING_LOCK:{},
 STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_PUBLISHABLE_KEY:'pk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',
 RESEND_API_KEY:'re_sandbox_fixture',GOOGLE_SERVICE_ACCOUNT_JSON:'{"client_email":"sandbox@example.invalid"}',
 TWILIO_AUTH_TOKEN:'sandbox_fixture'}};
test('strict deployment: sandbox requires test Stripe, fake providers and marked database',async()=>{
 const env=fixture();assert.doesNotThrow(()=>checkSandboxConfig(env));await verifySandboxDatabase(env);
 for(const patch of [{SANDBOX_MODE:'off'},{STRIPE_SECRET_KEY:'sk_live_fixture'},{STRIPE_PUBLISHABLE_KEY:'pk_live_fixture'},{RESEND_API_KEY:'re_real_provider'},{TWILIO_AUTH_TOKEN:'real-provider-token'}])assert.throws(()=>checkSandboxConfig({...env,...patch}));
 env.PRACTICE_DB.raw.exec('delete from sandbox_environment');await assert.rejects(verifySandboxDatabase(env),/not_isolated/);
 assert(isSandboxOrigin('https://sandbox.masonpalmer.co/book/'));assert(!isSandboxOrigin('https://masonpalmer.co/book/'));
});
test('sandbox calendar writes, queries, patch conflicts and deletes only isolated records',async()=>{
 const env=fixture();await withSandbox(env,async()=>{
 const base='https://www.googleapis.com/calendar/v3/calendars/sandbox%40example.invalid/events';
 const event={id:'test-event',status:'confirmed',start:{dateTime:'2027-01-04T18:00:00Z'},end:{dateTime:'2027-01-04T19:30:00Z'}};
 const made=await sandboxFetch(base,{method:'POST',body:JSON.stringify(event)});assert.equal(made.status,200);const saved=await made.json();assert.equal(saved.id,event.id);
 const busy=await sandboxFetch('https://www.googleapis.com/calendar/v3/freeBusy',{method:'POST',body:JSON.stringify({timeMin:'2027-01-04T00:00:00Z',timeMax:'2027-01-05T00:00:00Z',items:[{id:'sandbox@example.invalid'}]})});
 assert.equal((await busy.json()).calendars['sandbox@example.invalid'].busy.length,1);
 assert.equal((await sandboxFetch(base+'/'+event.id,{method:'PATCH',headers:{'If-Match':'wrong'},body:'{}'})).status,412);
 assert.equal((await sandboxFetch(base+'/'+event.id,{method:'DELETE'})).status,204);
 assert.equal((await sandboxFetch(base+'/'+event.id)).status,404);
 });
});
test('Resend and Twilio are simulated, test receipts retained, external network blocked',async()=>{
 const env=fixture();await withSandbox(env,async()=>{
 const payload={to:['synthetic@example.invalid'],subject:'Test',text:'Simulated'};
 const args={method:'POST',headers:{'Idempotency-Key':'one'},body:JSON.stringify(payload)};
 const a=await (await sandboxFetch('https://api.resend.com/emails',args)).json();
 const b=await (await sandboxFetch('https://api.resend.com/emails',args)).json();assert.equal(a.id,b.id);
 assert.equal((await(await sandboxFetch('https://api.resend.com/emails/'+a.id)).json()).last_event,'delivered');
 const sms=await(await sandboxFetch('https://api.twilio.com/2010-04-01/Accounts/AC00000000000000000000000000000000/Messages.json',{method:'POST',body:new URLSearchParams({To:'+15035550111',Body:'Test'})})).json();assert.match(sms.sid,/^SM[a-f0-9]{32}$/);
 assert.equal((await sandboxFetch('https://api.twilio.com/2010-04-01/Accounts/AC00000000000000000000000000000000/Calls.json',{method:'POST'})).status,403);
 assert.equal((await sandboxFetch('https://api.stripe.com/v1/charges',{method:'POST',headers:{Authorization:'Bearer sk_live_dont'}})).status,403);
 assert.equal((await sandboxFetch('https://masonpalmer.co/api/booking/checkout',{method:'POST'})).status,403);
 assert.equal(env.PRACTICE_DB.raw.prepare('select count(*) AS n from sandbox_provider_receipts').get().n,2);
 });
});
