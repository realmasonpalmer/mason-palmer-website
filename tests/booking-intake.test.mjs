import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, createPublicKey, sign, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createIntakeToken, verifyIntakeToken } from '../src/booking-intake.mjs';
globalThis.crypto ??= webcrypto;
const source=(await readFile(new URL('../worker.js',import.meta.url),'utf8')).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL('../src/'+f,import.meta.url).href+'"');
const {default:worker,BookingLock,recordSingleBooking}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {recordSingleBooking};').toString('base64'));
const migrations=await Promise.all(['0001_practice.sql','0004_single_booking_admin.sql','0005_admin_refunds.sql','0006_admin_scheduling.sql','0007_confirmation_copy.sql','0008_admin_action_emails.sql','0010_booking_intake.sql','0012_booking_intake_v2.sql'].map(x=>readFile(new URL('../migrations/'+x,import.meta.url),'utf8')));
const origin='https://masonpalmer.co', now=Date.now(), id='a'.repeat(32);
const session={id:'cs_live_mock', livemode:true, mode:'payment', status:'complete',payment_status:'paid',
 amount_total:25000,currency:'usd',created:Math.floor(now/1000)-10,payment_intent:'pi_mock',
 metadata:{flow:'masonpalmer-co-massage-v1',plan:'single',event:id,start:new Date(now+86400000).toISOString(),name:'Fictional Person',email:'test@example.invalid'}};
function dbMock(){
 const sql=new DatabaseSync(':memory:');for(const mig of migrations)sql.exec(mig);
 const run=(st,a)=>st.columns().length?{results:st.all(...a)}:{meta:st.run(...a)};
 return {sql,prepare(q){const st=sql.prepare(q);return {exec:()=>run(st,[]),bind(...a){return {run:async()=>run(st,a),first:async()=>st.get(...a),exec:()=>run(st,a)};}};},async batch(q){return q.map(x=>x.exec());}};
}
const answers={visit:'first',focus:'relaxation',pressure:'light'};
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
 let event={id,status:'confirmed',start:{dateTime:session.metadata.start},extendedProperties:{private:{booking:'paid',stripe:session.id}}};const mail=[];
 t.mock.method(globalThis,'fetch',async(u,opts={})=>{
   if(u===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[{...createPublicKey(privateKey).export({format:'jwk'}),kid:'fixture'}]});
   if(u.includes('oauth2.googleapis.com'))return Response.json({access_token:'mock'});
   if(u.includes('/freeBusy')){const cal=JSON.parse(opts.body).items[0].id;return Response.json({calendars:{[cal]:{busy:[]}}});}
   if(u.includes('/events/')){if(opts.method==='PATCH')event={...event,...JSON.parse(opts.body)};return Response.json(event);}
   if(u.includes('/checkout/sessions/'))return Response.json(session);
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
 assert.ok(mail[0].text.includes(x.intake));assert.ok(mail[0].html.includes(x.intake));
 assert.doesNotMatch(mail[0].text,/cs_live/);
 assert.doesNotMatch(mail[1].text,/\/book\/intake/);
 const intake=await worker.fetch(new Request(origin+'/api/booking/intake',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({proof:x.intake.split('#')[1],answers})}),env);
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
 const dash=await worker.fetch(new Request(origin+'/admin',{headers:token}),env);
 assert.equal(dash.status,200);
 const fromToday='/admin/clients/'+client+'/intake/'+id+'?from=today';
 const today=(await dash.text()).split('<section id="today">')[1].split('<h3>Upcoming')[0];
 assert.ok(today.includes(fromToday));assert.match(today,/View intake/);
 const detail=await worker.fetch(new Request(origin+fromToday,{headers:token}),env);
 assert.equal(detail.status,200);
 const shown=await detail.text();
 assert.match(shown,/href="\/admin#today"/);
 assert.match(shown,/No, this is my first visit.*Relaxation.*Light/s);
 const stale=origin+'/admin/clients/another-client/intake/'+id+'?from=today';
 assert.equal((await worker.fetch(new Request(stale,{headers:token}),env)).status,404);
 const profile=await worker.fetch(new Request(origin+'/admin/clients/'+client+'?tab=appointments',{headers:token}),{...env,PRACTICE_ADMIN_REFUNDS:"enabled"});
 assert.equal(profile.status,200);
 const view=await profile.text();
 assert.match(view,/Paid \$250\.00/);
 assert.match(view,/Moved from/);
 assert.match(view,/name="kind" value="reschedule"/);
 assert.match(view,/name="kind" value="cancel"/);
 assert.match(view,/name="kind" value="refund"/);


});

test('signed intake v2 keeps answers private, permits blanks after first, and retries exactly once',async()=>{
 const db=dbMock(),env={PRACTICE_DB:db,PRACTICE_INTAKE:"enabled",PRACTICE_INTAKE_SECRET:"af".repeat(32),PRACTICE_INTAKE_V2:"enabled",PRACTICE_INTAKE_V2_KEY:"e1".repeat(32)};
 const proof=await createIntakeToken(env,id,now,now,"intake-v2");
 const legacy=await createIntakeToken(env,id,now);
 const send=(data,{token=proof,originHeader=origin,flags=env}={})=>worker.fetch(new Request(origin+"/api/booking/intake-v2",{method:"POST",headers:{Origin:originHeader,"Content-Type":"application/json"},body:JSON.stringify({proof:token,...data})}),flags);
 const data={answers:["Fictional soreness","","","",""],intent:true,signature:{type:"typed",value:"Fictional Person"}};
 assert.equal((await send(data)).status,409);
 await recordSingleBooking(db,session,{...session.metadata,createdAt:session.created*1000},"confirmed");
 assert.equal((await send({action:"context"},{token:legacy})).status,404);
 assert.equal((await send({action:"context"},{originHeader:"https://example.invalid"})).status,404);
 assert.equal((await send(data,{flags:{...env,PRACTICE_INTAKE_V2:"disabled"}})).status,404);
 assert.deepEqual(await (await send({action:"context"})).json(),{name:"Fictional Person",start:session.metadata.start});
 assert.equal((await send({...data,answers:["","","","",""]})).status,400);
 assert.equal((await send({...data,intent:false})).status,400);
 assert.deepEqual(await (await send(data)).json(),{ok:true,saved:true});
 assert.deepEqual(await (await send({...data,answers:["Replacement","","","",""]})).json(),{ok:true,saved:true});
 assert.deepEqual(await (await send({action:"context"})).json(),{ok:true,saved:true});
 const rows=db.sql.prepare("SELECT * FROM practice_booking_intake_v2").all();
 assert.equal(rows.length,1);assert.doesNotMatch(rows[0].sealed,/Fictional/);
 const {readV2}=await import("../src/booking-intake-v2.mjs");
 const unpacked=await readV2(env,id,rows[0].sealed);
 assert.deepEqual(unpacked.answers,data.answers);assert.deepEqual(unpacked.signature,data.signature);
 assert.match(unpacked.agreement,/Assumption of risk/);
 await assert.rejects(readV2(env,"b".repeat(32),rows[0].sealed));
 assert.equal((await worker.fetch(new Request(origin+"/admin/clients/"+id+"/intake/"+id),env)).status,403);
});
