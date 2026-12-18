import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHmac} from 'node:crypto';
const origin='https://sandbox.masonpalmer.co';
test('generated application runs a test-mode booking and simulated notifications against isolated data',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2027-01-04T19:00:00Z')});
  const sessionId='cs_test_sandboxfixture';let session,requests=0;const now=Math.floor(Date.now()/1000);
  const prices={'price_1UkEOK1iTSsvutijxtyYEIht':25000,'price_1Ukckd1iTSsvutijwExhdEdz':135000,'price_1Ukckw1iTSsvutijtukOFwjm':240000,'price_1Ukcss1iTSsvutijPA2vxEHN':50000,'price_1Ukcxe1iTSsvutijSXRNfvpI':100000,'price_1UkrhS1iTSsvutijXaw15oQM':17500,'price_1Ukrhk1iTSsvutijtGn6tHCr':95000,'price_1UkriM1iTSsvutijNubs2oor':35000};
  t.mock.method(globalThis,'fetch',async (url,params={})=>{
   assert(new URL(url).hostname==='api.stripe.com');
   assert.equal(params.headers.get('authorization'),'Bearer sk_test_fixture');
   const u=new URL(url);
   if(u.pathname.startsWith('/v1/prices/')){
    const id=u.pathname.split('/').at(-1),unit_amount=prices[id];if(!unit_amount)return Response.json({error:{code:'missing_fixture'}},{status:404});
    const recurring=[50000,100000,35000].includes(unit_amount);
    return Response.json({id,active:true,livemode:false,currency:'usd',unit_amount,type:recurring?'recurring':'one_time',...(recurring?{recurring:{interval:'month',interval_count:1}}:{})});
   }
   if(u.pathname==='/v1/checkout/sessions'&&params.method==='POST'){
    requests++;const form=new URLSearchParams(params.body);assert.equal(form.get('customer_email'),'sample@example.invalid');
    const metadata=Object.fromEntries([...form].filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v]));
    session={id:sessionId,livemode:false,ui_mode:'embedded',mode:'payment',status:'open',payment_status:'unpaid',amount_total:25000,currency:'usd',created:now,metadata,client_secret:sessionId+'_secret_fixture'};
    return Response.json(session);
   }
   if(u.pathname==='/v1/checkout/sessions/'+sessionId)return Response.json(session);
   throw Error('Unexpected test Stripe request: '+u.pathname);
  });
  const {default:app,BookingLock}=await import('../.sandbox/app.mjs');
  const {withSandbox}=await import('../.sandbox/sandbox/transport.mjs');
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  for(const f of readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
  sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const db={prepare:s=>{const bind=(...p)=>({first:async()=>sql.prepare(s).get(...p)||null,all:async()=>({results:sql.prepare(s).all(...p)}),run:async()=>({meta:{changes:sql.prepare(s).run(...p).changes}})});return {...bind(),bind}},
   batch:async qs=>{sql.exec('BEGIN');try{const out=[];for(const q of qs)out.push(await q.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
  const vars=JSON.parse(readFileSync(new URL('../.sandbox/wrangler.jsonc',import.meta.url),'utf8')).vars;
  const env={...vars,STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_PUBLISHABLE_KEY:'pk_test_'+ 'x'.repeat(40),STRIPE_WEBHOOK_SECRET:'whsec_fixture',PRACTICE_INTAKE_SECRET:'a'.repeat(64),PRACTICE_DB:db};
  env.SANDBOX_AUTO_BOOTSTRAP='disabled';
  const {saveBookingText,bookingSmsDefault}=await import('../.sandbox/src/appointment-confirmation-sms.mjs');
  await saveBookingText(env,{body:bookingSmsDefault,enabled:true},Date.now()-5000);
  const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>({fetch:r=>withSandbox(env,()=>lock.fetch(r))})};
  const invoke=r=>withSandbox(env,()=>app.fetch(r,env,{waitUntil(){}}));
  const post=(path,data)=>invoke(new Request(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(data)}));
  const leadId=crypto.randomUUID(),contact={first:'Sample',last:'Client',email:'sample@example.invalid',phone:'+15035550111'},start='2027-01-11T18:00:00.000Z';
  const lead=await post('/api/booking/lead-entry',{...contact,id:leadId,source:'booking-direct',option:'single',clicks:[['single',0]]});
  assert.equal(lead.status,200,await lead.clone().text());assert.equal((await lead.json()).saved,true);
  const checkout=await post('/api/booking/checkout',{...contact,leadId,plan:'single',start,smsOptIn:true,embedded:true});
  const body=await checkout.json();assert.equal(checkout.status,200,JSON.stringify(body));assert.equal(body.checkout.clientSecret,session.client_secret);assert.equal(requests,1);
  const record=JSON.parse(sql.prepare('SELECT event_json FROM sandbox_calendar_events').get().event_json);assert.equal(record.status,'tentative');
  session={...session,status:'complete',payment_status:'paid',payment_intent:'pi_fixture'};
  const event=JSON.stringify({livemode:false,type:'checkout.session.completed',data:{object:session}});
  const signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(now+'.'+event).digest('hex');
  for(let i=0;i<2;i++){
   const result=await invoke(new Request(origin+'/api/stripe/webhook',{method:'POST',body:event,headers:{'stripe-signature':'t='+now+',v1='+signature}}));
   assert.equal(result.status,200,await result.clone().text());
  }
  assert.equal(sql.prepare('SELECT count(*) n FROM practice_bookings').get().n,1);
  assert.equal(JSON.parse(sql.prepare('SELECT event_json FROM sandbox_calendar_events').get().event_json).status,'confirmed');
  assert.equal(sql.prepare("SELECT count(*) n FROM sandbox_provider_receipts WHERE provider='resend'").get().n,1);
  assert.equal(sql.prepare("SELECT count(*) n FROM sandbox_provider_receipts WHERE provider='twilio'").get().n,1);
  const confirmed=await invoke(new Request(origin+'/api/booking/confirm?session_id='+sessionId+'&intake_handoff=thank-you-v2'));
  assert.equal((await confirmed.json()).status,'confirmed');
});
