import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, createPublicKey, sign, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createIntakeToken, verifyIntakeToken } from '../src/booking-intake.mjs';
import {createFullIntakeTable} from '../src/public-full-intake.mjs';
import {bookingSmsDefault,saveBookingText} from '../src/appointment-confirmation-sms.mjs';
globalThis.crypto ??= webcrypto;
const source=(await readFile(new URL('../worker.js',import.meta.url),'utf8')).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL('../src/'+f,import.meta.url).href+'"');
const {default:worker,BookingLock,recordSingleBooking,manualVisitMessage}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {recordSingleBooking,manualVisitMessage};').toString('base64'));
const migrations=await Promise.all(['0001_practice.sql','0004_single_booking_admin.sql','0005_admin_refunds.sql','0006_admin_scheduling.sql','0007_confirmation_copy.sql','0008_admin_action_emails.sql','0010_booking_intake.sql'].map(x=>readFile(new URL('../migrations/'+x,import.meta.url),'utf8')));
const origin='https://masonpalmer.co', now=Date.now(), id='a'.repeat(32);
const session={id:'cs_live_mock', livemode:true, mode:'payment', status:'complete',payment_status:'paid',
 amount_total:25000,currency:'usd',created:Math.floor(now/1000)-10,payment_intent:'pi_mock',
 metadata:{flow:'masonpalmer-co-massage-v1',plan:'single',event:id,start:new Date(now+86400000).toISOString(),name:'Fictional Person',email:'test@example.invalid'}};
function dbMock(){
 const sql=new DatabaseSync(':memory:');for(const mig of migrations)sql.exec(mig);
 const run=(st,a)=>st.columns().length?{results:st.all(...a)}:{meta:st.run(...a)};
 return {sql,prepare(q){const st=sql.prepare(q);return {first:async()=>st.get(),exec:()=>run(st,[]),bind(...a){return {run:async()=>run(st,a),first:async()=>st.get(...a),all:async()=>({results:st.all(...a)}),exec:()=>run(st,a)};}};},async batch(q){return q.map(x=>x.exec());}};
}
const answers={visit:'first',focus:'relaxation',pressure:'light'};
test('complimentary confirmation has policy, referral and the public full intake at no charge',async()=>{
 const db=dbMock();
 for(const file of ['0015_admin_quick_booking.sql','0016_admin_manual_changes.sql','0028_manual_visit_intake.sql'])
    db.sql.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const v={id:'b'.repeat(32),email:'complimentary@example.invalid',created_at:new Date(now).toISOString(),starts_at:new Date(now+86400000).toISOString()};
 db.sql.prepare('INSERT INTO clients(id,email,name) VALUES(?,?,?)').run('client-b',v.email,'Fixture Client');
 db.sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at) VALUES(?,?,?,'confirmed',?)").run(v.id,'client-b',v.starts_at,v.created_at);
 const env={PRACTICE_DB:db,PRACTICE_INTAKE:'enabled',PRACTICE_INTAKE_SECRET:'cf'.repeat(32),PRACTICE_REFERRALS:'enabled'};
 const base={subject:'Complimentary booking',text:'No card was charged.',to:v.email,ics:'fixture invite'};
 const msg=await manualVisitMessage(env,v,base);
 assert.match(msg.text,/24 hours’ notice/);assert.match(msg.text,/Cancellation and refund policy: https:\/\/masonpalmer.co\/massage-therapy-portland-oregon\/#cancellation/);
 assert.match(msg.text,/Refer a friend: https:\/\/masonpalmer.co\/refer\//);
 assert.match(msg.text,/Complete your intake before your visit: https:\/\/masonpalmer.co\/intake/);
 assert.match(msg.html,/href="https:\/\/masonpalmer.co\/intake"/);
 assert.doesNotMatch(msg.text,/\/book\/intake\/#/);
 const proof=await createIntakeToken(env,v.id,now,now,'manual-intake');
 assert.equal(await verifyIntakeToken(env,proof),null);
 assert.equal(await verifyIntakeToken(env,proof,now,'reschedule'),null);
 assert.equal(msg.ics,base.ics);
 const submit=(token,answers)=>worker.fetch(new Request(origin+'/api/booking/intake',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({proof:token,answers})}),env);
 const wrong=await createIntakeToken(env,v.id,now);
 assert.equal((await submit(wrong,answers)).status,409);
 assert.deepEqual(await (await submit(proof,answers)).json(),{ok:true});
 assert.deepEqual(await (await submit(proof,{...answers,pressure:'firm'})).json(),{ok:true});
 assert.equal(db.sql.prepare('SELECT pressure FROM practice_manual_visit_intake WHERE visit_id=?').get(v.id).pressure,'light');
 assert.equal(db.sql.prepare('SELECT count(*) AS n FROM practice_payments').get().n,0);
 const retry=await manualVisitMessage({...env,PRACTICE_REFERRALS:'off'},{...v,mail_attempted_at:now},base);
 assert.deepEqual(retry,msg);
 const missing={...v,id:'c'.repeat(32)};
 db.sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at) VALUES(?,?,?,'released',?)").run(missing.id,'client-b',v.starts_at,v.created_at);
 const stale=await createIntakeToken(env,missing.id,now,now,'manual-intake');
 assert.equal((await submit(stale,answers)).status,409);
 assert.deepEqual(await manualVisitMessage(env,{...missing,mail_attempted_at:now},base),base);
});
test('only verified paid bookings can save one intake; do not echo answers',async()=>{
 const db=dbMock(), env={PRACTICE_SELF_RESCHEDULE:"enabled",PRACTICE_DB:db,PRACTICE_INTAKE:'enabled',PRACTICE_INTAKE_SECRET:'af'.repeat(32)};
 const proof=await createIntakeToken(env,id,now);
 assert.equal(await createIntakeToken({...env,PRACTICE_INTAKE:'off'},id,now),null);
 assert.equal(await verifyIntakeToken(env,proof,now+61*86400000),null);
 const submit=(p,a=answers,from=origin)=>worker.fetch(new Request(origin+'/api/booking/intake',{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify({proof:p,answers:a})}),env);
 assert.equal((await submit(proof,answers,'https://example.invalid')).status,404);
 assert.equal((await submit(proof.slice(0,-1)+'X')).status,404);
 assert.equal((await submit(proof,{...answers,medical:'not collected'})).status,400);
 assert.equal((await submit(proof)).status,409);
 await recordSingleBooking(db,session,{...session.metadata,createdAt:session.created*1000},'confirmed');
 const r=await submit(proof);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
 assert.equal((await submit(proof,{...answers,pressure:'firm'})).status,200);
 assert.equal(db.sql.prepare('SELECT pressure FROM practice_booking_intake').get().pressure,'light');
 assert.equal((await worker.fetch(new Request(origin+'/admin'),env)).status,403);
 assert.equal((await worker.fetch(new Request(origin+'/api/booking/intake'),env)).status,404);
});
test('paid client reschedules from email without paying again; original visit intake is linked directly from Today',async t=>{
 const db=dbMock(),{privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
 const issuer='https://fixture-intake.cloudflareaccess.com',aud='test-intake';
 const env={ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,PRACTICE_SELF_RESCHEDULE:"enabled",PRACTICE_DB:db,PRACTICE_INTAKE:'enabled',PRACTICE_INTAKE_SECRET:'af'.repeat(32),PRACTICE_ADMIN_ACTIONS:'enabled',PRACTICE_ACTION_EMAILS:'live',
 STRIPE_WEBHOOK_SECRET:'whsec_mock',STRIPE_SECRET_KEY:'sk_live_mock',RESEND_API_KEY:'re_mock',
 GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:'fake@example.invalid'})};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 db.sql.exec(await readFile(new URL('../migrations/0009_booking_sms_consent.sql',import.meta.url),'utf8'));
 db.sql.exec(await readFile(new URL("../migrations/0030_contact_activity.sql",import.meta.url),"utf8"));
 Object.assign(env,{PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"fixture-only"});
 await saveBookingText(env,{body:bookingSmsDefault,enabled:true},session.created*1000-5000);
 let event={id,status:'confirmed',start:{dateTime:session.metadata.start},extendedProperties:{private:{booking:'paid',stripe:session.id,smsVersion:'booking-sms-v2',smsAt:new Date(session.created*1000-1000).toISOString(),smsPhone:'+15035550123'}}};const mail=[],sms=[];
 t.mock.method(globalThis,'fetch',async(u,opts={})=>{
   if(u===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[{...createPublicKey(privateKey).export({format:'jwk'}),kid:'fixture'}]});
   if(u.includes('oauth2.googleapis.com'))return Response.json({access_token:'mock'});
   if(u.includes("/events?")&&u.includes("nextPageToken%2Citems"))return Response.json({items:[]});
   if(u.includes('/freeBusy')){const cal=JSON.parse(opts.body).items[0].id;return Response.json({calendars:{[cal]:{busy:[]}}});}
   if(u.includes('/events/')){if(opts.method==='PATCH')event={...event,...JSON.parse(opts.body)};return Response.json(event);}
   if(u.includes('/checkout/sessions/'))return Response.json(session);
   if(u.startsWith('https://api.twilio.com/')){sms.push(opts.body.get("Body"));return Response.json({sid:"SM"+"1".repeat(32)});}
   if(u==='https://api.resend.com/emails'){mail.push(JSON.parse(opts.body));return Response.json({id:'mock-'+mail.length});}
   throw Error('Unexpected fetch');
 });
 const body=JSON.stringify({type:'checkout.session.completed',livemode:true,data:{object:session}});
 const ts=Math.floor(Date.now()/1000), sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(ts+'.'+body).digest('hex');
 const request=()=>new Request(origin+'/api/stripe/webhook',{method:'POST',headers:{'stripe-signature':`t=${ts},v1=${sig}`},body});
 assert.equal((await worker.fetch(request(),env)).status,200);
 assert.equal((await worker.fetch(request(),env)).status,200);
 assert.equal(mail.length,2);
 const r=await worker.fetch(new Request(origin+'/api/booking/confirm?session_id='+session.id),env);assert.equal(r.status,200);
 const x=await r.json();
 assert.equal(x.status,'confirmed');
 assert.match(x.intake,/\/book\/intake\/#v1\./);
 assert.ok(mail[0].text.includes(origin+'/intake'));assert.ok(mail[0].html.includes(origin+'/intake'));
 assert.ok(!mail[0].text.includes(x.intake));assert.ok(!mail[0].html.includes(x.intake));
 assert.equal(sms.length,1);
 assert.ok(sms[0].includes(origin+'/intake'));
 assert.doesNotMatch(db.sql.prepare("SELECT body FROM practice_communications WHERE channel='sms'").get().body,/book\/intake\/|v1\./);
 assert.doesNotMatch(mail[0].text,/cs_live/);
 assert.doesNotMatch(mail[1].text,/\/book\/intake/);
 const staffJwt=([ {alg:'RS256',kid:'fixture'}, {iss:issuer,aud:[aud],email:'hello@masonpalmer.co',exp:Date.now()/1000+60} ]).map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
 const staffHeaders={'Cf-Access-Jwt-Assertion':staffJwt+'.'+sign('RSA-SHA256',Buffer.from(staffJwt),privateKey).toString('base64url')};
 const listUrl=origin+'/admin/intake-form', openUrl=listUrl+'/open?type=paid&appointment='+id;
 assert.equal((await worker.fetch(new Request(openUrl),env)).status,403);
 const listing=await worker.fetch(new Request(listUrl,{headers:staffHeaders}),env);
 assert.equal(listing.status,200);
 const html=await listing.text();
 assert.match(html,/Fictional Person/);
 assert.match(html,/href="\/admin\/intake-form\?form=full">Open blank form/);
 assert.match(html,/target="_blank" rel="noopener noreferrer".*Open form/);
 const blankUrl=listUrl+'?form=full';
 assert.equal((await worker.fetch(new Request(blankUrl),env)).status,403);
 const blank=await worker.fetch(new Request(blankUrl,{headers:staffHeaders}),env);
 assert.equal(blank.status,200);
 assert.match(blank.headers.get('Cache-Control'),/private, no-store/);
 assert.match(blank.headers.get('Content-Security-Policy'),/form-action 'none'/);
 const blankHtml=await blank.text();
 assert.match(blankHtml,/<h1>Massage intake form<\/h1>/);
 assert.equal((blankHtml.match(/<textarea id="goal/g)||[]).length,4);
 assert.match(blankHtml,/Consent to massage/);
 assert.match(blankHtml,/Cancellation, rescheduling &amp; refunds/);
 assert.match(blankHtml,/<canvas id="pad"/);
 assert.match(blankHtml,/Print form/);
 assert.doesNotMatch(blankHtml,/<form\b|fetch\(|Jordan Lee|Fictional Person|Complete intake|Simulate a failed submit/);
 assert.equal((await worker.fetch(new Request(blankUrl,{method:'POST',headers:staffHeaders}),env)).status,405);

 assert.doesNotMatch(html,/v1\.[0-9a-f]{32}/);
 const opened=await worker.fetch(new Request(openUrl,{headers:staffHeaders}),env);
 assert.equal(opened.status,200);
 assert.match(opened.headers.get("Cache-Control"),/no-store/);
 const openedHtml=await opened.text();
 assert.equal((openedHtml.match(/<textarea id="goal/g)||[]).length,4);
 assert.match(openedHtml,/id="client-name" value="Fictional Person"/);
 assert.match(openedHtml,/id="client-email" value="test@example.invalid"/);
 assert.match(openedHtml,/id="client-phone" value="\+15035550123"/);
 assert.match(openedHtml,/fetch\(location\.href,\{method:"POST",credentials:"same-origin"/);
 assert.doesNotMatch(openedHtml,/"\/api\/intake"|What pressure/);
 const full={id:'12345678-1234-4abc-abcd-0123456789ab',version:3,agreed:true,signature:{mode:'type',value:'New Name'},name:'New Name',email:'changed@example.invalid',phone:'503-555-0199',date:'',company:'',issues:[{area:'Low back',score:6},{area:'',score:null},{area:'',score:null}],goals:['a','b','c','d']};
 const save=(headers,from=origin)=>worker.fetch(new Request(openUrl,{method:'POST',headers:{...headers,Origin:from,'Content-Type':'application/json'},body:JSON.stringify(full)}),env);
 db.sql.exec(createFullIntakeTable);
 assert.equal((await save({})).status,403);
 assert.equal((await save(staffHeaders,'https://other.example.invalid')).status,404);
 for(let j=0;j<2;j++){const saved=await save(staffHeaders);assert.equal(saved.status,200);assert.deepEqual(await saved.json(),{ok:true});}
 const bookedClient=db.sql.prepare('SELECT client_id FROM practice_bookings WHERE id=?').get(id).client_id;
 const stored=db.sql.prepare('SELECT client_id,name FROM practice_full_intakes').all();
 assert.equal(stored.length,1);assert.equal(stored[0].client_id,bookedClient);assert.equal(stored[0].name,'New Name');
 const after=await (await worker.fetch(new Request(listUrl,{headers:staffHeaders}),env)).text();
 assert.match(after,/No upcoming appointments are waiting for intake/);
 assert.match(after.split('<h2>Intake received</h2>')[1],/Fictional Person.*View intake form/s);
 const record=await (await worker.fetch(new Request(origin+'/admin/clients/'+bookedClient+'?tab=intake',{headers:staffHeaders}),env)).text();
 assert.match(record,/<details open><summary>Full intake form · New Name/);
 assert.match(record,/Low back/);
 const reopened=await worker.fetch(new Request(openUrl,{headers:staffHeaders}),env);
 assert.equal(reopened.status,303);assert.equal(reopened.headers.get('Location'),'/admin/clients/'+bookedClient+'?tab=intake');
 const staffProof=x.intake.split('#')[1];
 const intake=await worker.fetch(new Request(origin+'/api/booking/intake',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({proof:staffProof,answers})}),env);
 assert.equal((await worker.fetch(new Request(openUrl,{headers:staffHeaders}),env)).status,409);
 assert.equal(intake.status,200);
 const before=db.sql.prepare('SELECT * FROM practice_booking_intake WHERE booking_id=?').get(id);
 const changeLink=mail[0].text.match(/https:\/\/masonpalmer\.co\/book\/reschedule\/#([a-z0-9.]+)/)[1];
 assert.doesNotMatch(mail[1].text,/\/book\/reschedule/);
 const post=(body,from=origin)=>worker.fetch(new Request(origin+'/api/booking/reschedule',{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
 assert.equal((await post({action:'view',proof:x.intake.split('#')[1]})).status,404);
 assert.equal((await post({action:'view',proof:changeLink},'https://other.example.invalid')).status,404);
 const choices=await (await post({action:'view',proof:changeLink})).json();
 assert.ok(choices.slots.length>0);
 const next=choices.slots.find(z=>z!==choices.current);
 const change={proof:changeLink,action:'change',expected:choices.current,target:next,operation:'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1'};
 assert.equal((await post({...change,target:new Date(0).toISOString()})).status,409);
 assert.equal(event.start.dateTime,choices.current);
 for(let j=0;j<2;j++){
   const res=await post(change);assert.equal(res.status,200);assert.equal((await res.json()).start,next);
 }
 assert.equal(event.start.dateTime,next);
 assert.equal(mail.length,3);assert.match(mail[2].subject,/rescheduled/);
 assert.equal(db.sql.prepare('select count(*) as n from practice_schedule_actions').get().n,1);
 assert.equal(db.sql.prepare('select count(*) as n from practice_payments').get().n,1);
 assert.deepEqual(db.sql.prepare('SELECT * FROM practice_booking_intake WHERE booking_id=?').get(id),before);
 const client=db.sql.prepare('SELECT client_id FROM practice_bookings WHERE id=?').get(id).client_id;
 const fakeClock=new Date(Date.parse(next)-20*60000);
 t.mock.timers.enable({apis:['Date'],now:fakeClock});
 const jwtChunks=[{alg:'RS256',kid:'fixture'},{iss:issuer,aud:[aud],email:'hello@masonpalmer.co',exp:Date.now()/1000+60}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
 const jwt=jwtChunks+'.'+sign('RSA-SHA256',Buffer.from(jwtChunks),privateKey).toString('base64url');
 const token={'Cf-Access-Jwt-Assertion':jwt};
 const dash=await worker.fetch(new Request(origin+'/admin/appointments',{headers:token}),env);
 assert.equal(dash.status,200);
 const fromToday='/admin/clients/'+client+'/intake/'+id+'?from=today';
 const today=(await dash.text()).split('<section id="today">')[1].split('<h3>Upcoming')[0];
 assert.ok(today.includes(fromToday));assert.match(today,/View intake/);
 const detail=await worker.fetch(new Request(origin+fromToday,{headers:token}),env);
 assert.equal(detail.status,200);
 const shown=await detail.text();
 assert.match(shown,/href="\/admin\/appointments#today"/);
 assert.match(shown,/No, this is my first visit.*Relaxation.*Light/s);
 const stale=origin+'/admin/clients/another-client/intake/'+id+'?from=today';
 assert.equal((await worker.fetch(new Request(stale,{headers:token}),env)).status,404);
 const profile=await worker.fetch(new Request(origin+'/admin/clients/'+client+'?tab=appointments',{headers:token}),{...env,PRACTICE_ADMIN_REFUNDS:"enabled"});
 assert.equal(profile.status,200);
 const view=await profile.text();
 assert.match(view,/Paid \$250\.00/);
 assert.match(view,/Moved from/);
 assert.match(view,/>Resend confirmation<\/button>/);
 assert.doesNotMatch(view,/name="kind" value="(?:reschedule|cancel|refund)"/);
 const billing=await worker.fetch(new Request(origin+'/admin/clients/'+client+'?tab=billing',{headers:token}),{...env,PRACTICE_ADMIN_REFUNDS:"enabled"});
 assert.match(await billing.text(),/name="kind" value="refund"/);
 const forms=await worker.fetch(new Request(origin+'/admin/clients/'+client+'?tab=intake',{headers:token}),env);
 assert.match(await forms.text(),/Submitted intake forms.*No, this is my first visit.*Relaxation.*Light/s);
 const otherForms=await worker.fetch(new Request(origin+'/admin/clients/another-client?tab=intake',{headers:token}),env);
 assert.equal(otherForms.status,404);


});

for(const legacy of [false,true])test(`prepaid checkout finalizes a signed ${legacy?"legacy":"v2"} payment exactly once after the plan closes`,async t=>{
 const db=dbMock(),{privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const env={STRIPE_BOOKING_MODE:'live',PRACTICE_PREPAID_MODE:'verified',PRACTICE_PREPAID_PLANS:'3-full,6-full,12-full,6-2',PRACTICE_INSTALLMENT_MODE:'disabled',
 PRACTICE_DB:db,STRIPE_WEBHOOK_SECRET:'whsec_mock',STRIPE_SECRET_KEY:'sk_live_mock',RESEND_API_KEY:'re_mock',
 GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:'fake@example.invalid'})};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 let event,checkout=null;const mail=[];
 const prices={
   price_1UkclV1iTSsvutijanmrYhJq:75000,
   price_1Ukckd1iTSsvutijwExhdEdz:135000,
   price_1Ukckw1iTSsvutijtukOFwjm:240000
 };
 t.mock.method(globalThis,'fetch',async(u,opts={})=>{
   if(u.includes('oauth2.googleapis.com'))return Response.json({access_token:'mock'});
   if(u.includes("/events?")&&u.includes("nextPageToken%2Citems"))return Response.json({items:[]});
   if(u.includes('/freeBusy')){const cal=JSON.parse(opts.body).items[0].id;return Response.json({calendars:{[cal]:{busy:[]}}});}
   if(u.includes('/prices/'))return Response.json({active:true,livemode:true,currency:'usd',type:'one_time',unit_amount:prices[u.split('/').at(-1)]});
   if(u.endsWith('/events')&&opts.method==='POST'){event=JSON.parse(opts.body);return Response.json(event);}
   if(u.includes('/events/')){if(opts.method==='PATCH')event={...event,...JSON.parse(opts.body)};return Response.json(event);}
   if(u.endsWith('/checkout/sessions')){
     const form=new URLSearchParams(opts.body);assert.equal(form.get('mode'),'payment');
     assert.equal(form.get('line_items[0][price]'),'price_1Ukckd1iTSsvutijwExhdEdz');
     const metadata={};for(const [k,v] of form)if(k.startsWith('metadata['))metadata[k.slice(9,-1)]=v;
     checkout={id:'cs_live_packFixture',livemode:true,status:'complete',payment_status:'paid',currency:'usd',mode:'payment',
      payment_intent:'pi_packFixture',amount_total:135000,metadata,created:Math.floor(Date.now()/1000)};
     return Response.json({...checkout,url:'https://checkout.stripe.com/c/pay/fixture'});
   }
   if(u.includes('/checkout/sessions/'))return Response.json(checkout);
   if(u==='https://api.resend.com/emails'){mail.push(JSON.parse(opts.body));return Response.json({id:'mock-'+mail.length});}
   throw Error('Unexpected fake provider route:'+u);
 });
 const av=await(await worker.fetch(new Request(origin+'/api/booking/availability'),env)).json();
 assert.deepEqual(av.plans.filter(x=>x.available).map(x=>x.id),['single','6-full','12-full']);
 assert.ok(!av.plans.some(p=>p.id==="3-full"));
 const request=plan=>new Request(origin+"/api/booking/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   pricingVersion:av.pricingVersion,plan,start:av.slots[0],first:"Sample",last:"Package",email:"package@example.invalid",phone:"5035550123"
 })});
 assert.equal((await worker.fetch(request("3-full"),env)).status,400);
 assert.equal(checkout,null);
 const r=await worker.fetch(request("6-full"),env);assert.equal(r.status,200,await r.clone().text());
 assert.equal(checkout.metadata.plan,'6-full');
 assert.equal(checkout.metadata.care_pricing,'care-plan-v3');
 if(legacy){delete checkout.metadata.care_pricing;checkout.amount_total=120000;}
 env.PRACTICE_PREPAID_MODE='off';
 const body=JSON.stringify({type:'checkout.session.completed',livemode:true,data:{object:checkout}});
 const ts=Math.floor(Date.now()/1000), sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(ts+'.'+body).digest('hex');
 const webhook=()=>new Request(origin+'/api/stripe/webhook',{method:'POST',headers:{'stripe-signature':`t=${ts},v1=${sig}`},body});
 assert.equal((await worker.fetch(webhook(),env)).status,200);
 assert.equal((await worker.fetch(webhook(),env)).status,200);
 assert.equal(event.status,'confirmed');
 assert.equal(db.sql.prepare("SELECT sessions FROM purchases").get().sessions,6);
 assert.equal(db.sql.prepare("SELECT count(*) AS n FROM practice_payments").get().n,1);
 assert.deepEqual(Array.from(db.sql.prepare("SELECT delta FROM session_ledger").all(),x=>x.delta),[-1]);
 assert.equal(mail.length,2);
 assert.match(mail[0].text,/5 session credits/);
 assert.match(mail[0].text,/expires six months after your first visit/);
 const confirm=await worker.fetch(new Request(origin+'/api/booking/confirm?session_id='+checkout.id),env);
 assert.equal((await confirm.json()).status,'confirmed');
});
