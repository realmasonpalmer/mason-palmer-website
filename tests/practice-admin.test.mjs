import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, sign, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const { default:worker, BookingLock, recordSingleBooking, recordConfirmation, visibleCalendarAppointments } = await import('data:text/javascript;base64,'+
 Buffer.from(source+'\nexport {recordSingleBooking,recordConfirmation,visibleCalendarAppointments};').toString('base64'));
globalThis.crypto ??= webcrypto;
const migrations=await Promise.all(["0001_practice.sql","0004_single_booking_admin.sql"].map(x=>readFile(new URL("../migrations/"+x,import.meta.url),"utf8")));
const origin='https://masonpalmer.co';
function dbMock() {
 const sql=new DatabaseSync(':memory:');
 for(const m of migrations) sql.exec(m);
 const run=(stmt,args)=>stmt.columns().length ? {results:stmt.all(...args)} : {success:true,meta:stmt.run(...args)};
 return {sql, prepare(query){ const st=()=>sql.prepare(query);return {bind(...args){return {exec:()=>run(st(),args),run:async()=>run(st(),args),first:async()=>st().get(...args)}},exec:()=>run(st(),[])}},
  async batch(items){sql.exec('BEGIN');try{const results=items.map(x=>x.exec());sql.exec('COMMIT');return results;}
   catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const session = { id:'cs_live_mock', livemode:true, mode:'payment', status:'complete', payment_status:'paid',
 amount_total:25000,currency:'usd',created:1796760000,payment_intent:'pi_mock',
 metadata:{flow:'masonpalmer-co-massage-v1',plan:'single',event:'a'.repeat(32),start:'2027-01-05T17:00:00Z',
 name:'Example <Name>',email:'TEST@example.invalid',note:'SECRET DO NOT STORE'} };
const sample={...session.metadata,createdAt:session.created*1000};
test('SQLite ledger replays paid pending and confirmed states once, preserving successful email status',async()=>{
 const db=dbMock();
 await recordSingleBooking(db,session,sample,'pending');
 const start=db.sql.prepare('SELECT id,calendar_status FROM practice_bookings').get();
 assert.equal(start.calendar_status,'pending');
 await recordSingleBooking(db,session,sample,'confirmed');
 await recordSingleBooking(db,session,sample,'pending');
 const x=db.sql.prepare('SELECT * FROM practice_bookings').all();
 assert.equal(x.length,1);assert.equal(x[0].calendar_status,'confirmed');
 assert.equal(db.sql.prepare('SELECT email FROM clients').get().email,'test@example.invalid');
 assert.equal(db.sql.prepare('SELECT amount_cents FROM practice_payments').get().amount_cents,25000);
 await assert.rejects(recordSingleBooking(db,{...session,id:'cs_live_fork'}, {...sample,event:'b'.repeat(32)},'confirmed'));
 assert.equal(db.sql.prepare('SELECT count(*) AS n FROM purchases').get().n,1);
 await recordConfirmation(db,sample.event,'clientSent','failed');
 await recordConfirmation(db,sample.event,'clientSent','accepted','message-1');
 await recordConfirmation(db,sample.event,'clientSent','failed');
 const mail=db.sql.prepare('SELECT status,provider_message_id FROM email_attempts').get();
 assert.equal(mail.status,'accepted');assert.equal(mail.provider_message_id,'message-1');
});
test('authorized admin is private, searchable and escapes user fields',async t=>{
 const db=dbMock();
 await recordSingleBooking(db,session,sample,'confirmed');
 await recordConfirmation(db,sample.event,'clientSent','accepted','message-1');
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const issuer='https://test.cloudflareaccess.com', audience='admin-example';
 const signJWT=(email)=>{
   const pack=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
   const p=pack({alg:'RS256',kid:'k'})+'.'+pack({iss:issuer,aud:[audience],email,exp:Date.now()/1000+100});
   return p+'.'+sign('RSA-SHA256',Buffer.from(p),privateKey).toString('base64url');
 };
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience};
 t.mock.method(globalThis,'fetch',async u=>{
   assert.equal(u,issuer+'/cdn-cgi/access/certs');
   return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'k'}]});
 });
 const own={'Cf-Access-Jwt-Assertion':signJWT('hello@masonpalmer.co')};
 assert.equal((await worker.fetch(new Request(origin+'/admin'),env)).status,403);
 assert.equal((await worker.fetch(new Request(origin+'/admin',{headers:{'Cf-Access-Jwt-Assertion':signJWT('other@example.invalid')}}),env)).status,403);
 assert.equal((await worker.fetch(new Request('https://alt.example.invalid/admin',{headers:own}),env)).status,403);
 const resp=await worker.fetch(new Request(origin+'/admin',{headers:own}),env);
 assert.equal(resp.status,200);
 assert.match(resp.headers.get('cache-control'),/no-store/);
 assert.equal((await worker.fetch(new Request(origin+'/admin/automations'),env)).status,403);
 const automations=await worker.fetch(new Request(origin+'/admin/automations',{headers:own}),env);
 assert.equal(automations.status,200);
 assert.match(automations.headers.get('Cache-Control'),/no-store/);
 assert.match(await automations.text(),/<h1>Templates<[/]h1><section><h2>No reusable templates yet/);
 const confirmations=await worker.fetch(new Request(origin+'/admin/automations/confirmations',{headers:own}),{...env,PRACTICE_ADMIN_ACTIONS:'enabled'});
 const confirmationHtml=await confirmations.text();
 assert.match(confirmationHtml,/<h1>Confirmations<[/]h1>/);
 for(const title of ["Booking confirmation","Reschedule confirmation","Refund confirmation","Gift Card confirmation"])
   assert.ok(confirmationHtml.includes("<h2>"+title+"</h2>"));
 assert.equal((confirmationHtml.match(/Preview changes/g)||[]).length,4);
 const panels=[...confirmationHtml.matchAll(/id="confirmation-panel-([^"]+)" role="tabpanel" aria-labelledby="confirmation-tab-[^"]+"( hidden)?>/g)];
 assert.deepEqual(panels.map(([,id,hidden])=>[id,Boolean(hidden)]),[
   ["booking_confirmation",false],["reschedule_confirmation",true],["refund_confirmation",true],["gift_card_confirmation",true]
 ]);
 assert.match(confirmationHtml,/role="tablist" aria-label="Confirmation templates"/);
 const refundTab=await worker.fetch(new Request(origin+'/admin/automations/confirmations?template=refund_confirmation',{headers:own}),{...env,PRACTICE_ADMIN_ACTIONS:'enabled'});
 assert.match(await refundTab.text(),/id="confirmation-panel-refund_confirmation" role="tabpanel" aria-labelledby="confirmation-tab-refund_confirmation">/);

 const textPage=await worker.fetch(new Request(origin+'/admin/automations/confirmations?template=booking_confirmation&channel=sms',{headers:own}),{...env,PRACTICE_ADMIN_ACTIONS:'enabled'});
 assert.equal(textPage.status,200);
 const textHtml=await textPage.text();
 assert.match(textHtml,/Booking text confirmation/);
 assert.match(textHtml,/aria-current="page">Text<\/a>/);
 assert.match(textHtml,/id="booking-sms-body"[^>]*>[\s\S]*?Intake: https:\/\/masonpalmer\.co\/intake<\/textarea>/);
 assert.doesNotMatch(textHtml,/Added to the text sent through Twilio/);
 assert.match(textHtml,/name="enabled" value="yes" disabled/);
 assert.doesNotMatch(textHtml,/name="subject"/);
 const textProof=textHtml.match(/name="proof" value="([^"]+)"/)[1];
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,{...env,PRACTICE_ADMIN_ACTIONS:"enabled"})};
 const saveTxt=(extra,headers=own)=>worker.fetch(new Request(origin+"/admin/actions/booking-sms-save",{method:"POST",headers:{...headers,Origin:origin},body:new URLSearchParams({proof:textProof,body:"Mason Palmer: Booked for {{appointment_date}}.",...extra})}),{...env,PRACTICE_ADMIN_ACTIONS:"enabled"});
 assert.equal((await saveTxt({},{})).status,403);
 assert.equal((await saveTxt({enabled:"yes"})).status,409);
 assert.equal((await saveTxt({})).status,303);
 assert.deepEqual({...db.sql.prepare("SELECT body,enabled_at FROM practice_booking_sms_settings WHERE id=1").get()},{body:"Mason Palmer: Booked for {{appointment_date}}.\nIntake: https://masonpalmer.co/intake",enabled_at:null});
 assert.match(confirmationHtml,/Example &lt;Name&gt;.*Accepted by Resend/);
 db.sql.exec(await readFile(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
 const sequenceUrl=origin+'/admin/automations/sequences';
 const sequenceList=await worker.fetch(new Request(sequenceUrl,{headers:own}),env);
 assert.match(await sequenceList.text(),/New sequence/);
 const sequences=await worker.fetch(new Request(sequenceUrl+"?new=1",{headers:own}),env);
 const draftHtml=await sequences.text();
 assert.match(draftHtml,/Workflow/);
 assert.match(sequences.headers.get("Content-Security-Policy"),/script-src 'nonce-/);
 const proof=draftHtml.match(/name="proof" value="([^"]+)"/)[1];
 const id=draftHtml.match(/&quot;id&quot;:&quot;([^&]+)&quot;/)[1];
 const draft=JSON.stringify({id,revision:0,name:"Fictional workflow",trigger:"lead_created",steps:[{type:"wait",amount:1,unit:"days"}]});
 const submit=(site,token=proof)=>worker.fetch(new Request(sequenceUrl,{method:"POST",headers:{...own,Origin:site},body:new URLSearchParams({proof:token,draft})}),env);
 assert.equal((await submit("https://other.example.invalid")).status,403);
 assert.equal((await submit(origin,proof+"x")).status,400);
 const saved=await submit(origin);
 assert.equal(saved.status,303);
 assert.match(saved.headers.get("Location"),/[?]id=.*saved=1/);
 const reload=await worker.fetch(new Request(origin+saved.headers.get("Location"),{headers:own}),env);
 assert.match(await reload.text(),/Draft saved\./);
 assert.equal(db.sql.prepare("SELECT count(*) AS n FROM practice_sequence_drafts").get().n,1);
 assert.equal((await submit(origin)).status,409);
 const html=await resp.text();
 assert.match(html,/<summary>Automations<[/]summary><a href="[/]admin[/]automations[/]templates"/);
 assert.doesNotMatch(html,/<section id="(?:email|clients|today)">/);
 assert.match(html,/href="[/]admin[/]clients">Clients/);
 assert.match(html,/href="[/]admin[/]appointments">Appointment records/);
 assert.doesNotMatch(html,/Example &lt;Name&gt;|Verified paid checkouts/);
 const payments=await worker.fetch(new Request(origin+'/admin/payments',{headers:own}),env);
 assert.equal(payments.status,200);
 const paidHtml=await payments.text();
 assert.match(paidHtml,/Example &lt;Name&gt;/); assert.doesNotMatch(paidHtml,/<Name>/);
 assert.match(paidHtml,/\$250\.00/); assert.doesNotMatch(paidHtml,/SECRET DO NOT STORE/);
 const r=await worker.fetch(new Request(origin+'/admin/clients',{headers:own,method:'POST',body:new URLSearchParams({q:'nOtFoUnD'})}),env);
 assert.match(await r.text(),/No clients match that search/);
});
import {ensureInstagramTables} from '../src/instagram-leads.mjs';
test('owner-only Leads page shows the selected payment variant without exposing contact information publicly',async t=>{
 const db=dbMock();
 db.sql.exec(await readFile(new URL("../migrations/0013_checkout_leads.sql",import.meta.url),"utf8"));
 db.sql.exec(await readFile(new URL("../migrations/0036_facebook_lead_dm_draft.sql",import.meta.url),"utf8"));
 db.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone) VALUES(?,?,?,?,?,?)").run(
  'test-lead','6-2','2027-01-05T17:00:00Z','Casey <Example>','casey@example.invalid','+15035550109');
 db.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,created_at) VALUES(?,?,?,?,?,?,datetime('now','-31 days'))").run(
  'old-lead','6-3','2027-01-05T17:00:00Z','Historical Lead','old@example.invalid','+15035550110');
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const issuer='https://leads.cloudflareaccess.com', audience='lead-admin-example';
 const own={'Cf-Access-Jwt-Assertion':jwt('hello@masonpalmer.co')};
 function jwt(email) {
   const pack=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
   const p=pack({alg:'RS256',kid:'lead-k'})+'.'+pack({iss:issuer,aud:[audience],email,exp:Date.now()/1000+100});
   return p+'.'+sign('RSA-SHA256',Buffer.from(p),privateKey).toString('base64url');
 }
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience,PRACTICE_CHECKOUT_LEADS:'enabled'};
 t.mock.method(globalThis,'fetch',async u=>{
   assert.equal(u,issuer+'/cdn-cgi/access/certs');
   return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'lead-k'}]});
 });
 const original=db.prepare.bind(db);
 db.prepare=(q)=>{
   const core=original(q);
   return {...core,all:async()=>core.exec()};
 };
 for(const headers of [{},{'Cf-Access-Jwt-Assertion':jwt('other@example.invalid')}]) {
   const response=await worker.fetch(new Request(origin+'/admin/leads',{headers}),env);
   assert.equal(response.status,403);
   assert.doesNotMatch(await response.text(),/casey@example/);
 }
 const homepage=await worker.fetch(new Request(origin+'/admin',{headers:own}),env);
 const homeHtml=await homepage.text();
 assert.match(homeHtml,/Calendar<[/]a>.*Clients<[/]a>.*Payments<[/]a>.*href="[/]admin[/]leads">Leads<[/]a>/);
 const sidebar=homeHtml.match(/<nav class="desktop-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0];
 assert.ok(sidebar);assert.doesNotMatch(sidebar,/segment=b2[bc]|leads\/facebook|leads\/instagram/);
 const request=new Request(origin+'/admin/leads',{headers:own});
 const response=await worker.fetch(request,env);
 assert.equal(response.status,200);
 assert.match(response.headers.get('Cache-Control'),/no-store/);
 const html=await response.text();
 assert.match(html,/Casey &lt;Example&gt;/);
 assert.match(html,/<th scope="col">Client Name<[/]th><th scope="col">Email<[/]th><th scope="col">Phone Number<[/]th>/);
 assert.match(html,/<td>casey@example\.invalid<[/]td><td class="money">[+]15035550109<[/]td>/);
 assert.match(html,/6 sessions · 2 monthly payments · [$]645 each/);
 assert.match(html,/Details submitted/);
 assert.doesNotMatch(html,/Casey <Example>|Historical Lead/);
 assert.match(await (await worker.fetch(request,{...env,PRACTICE_CHECKOUT_LEADS:'off'})).text(),/lead capture is off/);
 db.sql.exec(await readFile(new URL("../migrations/0018_public_booking_lead_gate.sql",import.meta.url),"utf8"));
 db.sql.exec(await readFile(new URL("../migrations/0033_checkout_lead_social_urls.sql",import.meta.url),"utf8"));
 const originalWithAll=db.prepare.bind(db);
 db.prepare=q=>{const h=originalWithAll(q);return {...h,bind:(...args)=>{
  const bound=h.bind(...args);return {...bound,all:async()=>bound.exec(),first:async()=>bound.exec().results[0],run:async()=>{const r=bound.exec();return {...r,meta:r.meta||{changes:0}};}};
 }};};
 const manualEnv={...env,PRACTICE_BOOKING_LEAD_GATE:"enabled"};
 const leadPage=origin+'/admin/leads/new';
 assert.equal((await worker.fetch(new Request(leadPage),manualEnv)).status,403);
 const leadForm=await worker.fetch(new Request(leadPage,{headers:own}),manualEnv);
 const signedLead=(await leadForm.text()).match(/name="proof" value="([^"]+)"/)[1];
 const submitLead=(site,proof)=>worker.fetch(new Request(leadPage,{method:"POST",headers:{...own,Origin:site},
   body:new URLSearchParams({proof,first:"Fictional",last:"Lead",email:"fixture-manual@example.invalid",phone:"5035550112"})}),manualEnv);
 assert.equal((await submitLead("https://other.invalid",signedLead)).status,403);
 assert.equal((await submitLead(origin,signedLead+"x")).status,400);
 assert.equal((await submitLead(origin,signedLead)).status,303);
 assert.equal((await submitLead(origin,signedLead)).status,303);
 assert.deepEqual({...db.sql.prepare("SELECT plan,entry_cta,starts_at,stripe_session_id FROM practice_checkout_leads WHERE email=?").get("fixture-manual@example.invalid")},
   {plan:"browse",entry_cta:"admin-manual",starts_at:"",stripe_session_id:null});
 assert.equal(db.sql.prepare("SELECT count(*) n FROM clients").get().n,0);
 const manualList=await worker.fetch(request,manualEnv);
 assert.match(await manualList.text(),/Fictional Lead.*Added in Admin/s);
 db.sql.exec(await readFile(new URL("../migrations/0021_lead_pipelines.sql",import.meta.url),"utf8"));
 db.sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta) VALUES(?,?,'',?,'','',?)").run('e'.repeat(32),'browse','Fay Book','admin-facebook');
 const boardEnv={...manualEnv,PRACTICE_LEAD_PIPELINES:"enabled"};
 const fbPage=await worker.fetch(new Request(origin+'/admin/leads/facebook',{headers:own}),boardEnv);
 assert.equal(fbPage.status,200);
 const fbHtml=await fbPage.text();
 assert.match(fbHtml,/Fay Book/);assert.match(fbHtml,/pipe-board/);assert.doesNotMatch(fbHtml,/Fictional Lead/);
 const moveProof=fbHtml.match(/name="proof" value="([^"]+)"/)[1];
 const moved=await worker.fetch(new Request(origin+'/admin/leads/facebook?view=kanban',{method:"POST",headers:{...own,Origin:origin},body:new URLSearchParams({proof:moveProof,stage:"contacted"})}),boardEnv);
 assert.equal(moved.status,303);assert.equal(moved.headers.get("Location"),"/admin/leads/facebook?view=kanban");
 assert.equal(db.sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE segment='b2c'").get().stage,"contacted");
 db.sql.exec(await readFile(new URL("../migrations/0022_b2b_lead_import.sql",import.meta.url),"utf8"));
 db.sql.exec(await readFile(new URL("../migrations/0034_business_lead_social_urls.sql",import.meta.url),"utf8"));
 db.sql.prepare("INSERT INTO practice_business_leads(id,name,company) VALUES(?,?,?)").run('d'.repeat(32),'Bo Biz','Acme');
 const prep=db.prepare.bind(db);
 db.prepare=q=>{const h=prep(q);return {...h,bind:(...a)=>{const b=h.bind(...a);return {...b,run:async()=>{const r=b.exec();return {...r,meta:r.meta||{changes:0}};}};}};};
 // This mock compiles SQL early, so build the Instagram tables one statement at a time first.
 const lazy=q=>({bind(){return this;},run:async()=>db.sql.exec(q)});
 await ensureInstagramTables({prepare:lazy,batch:async items=>{for(const x of items)await x.run();}});
 db.sql.exec("INSERT INTO practice_instagram_leads(handle,stage) VALUES('ina.gram','dmed')");
 db.sql.exec("INSERT INTO practice_instagram_leads(handle,stage,dm_draft) VALUES('stuck.gram','new','DM fixture')");
 const everything=await worker.fetch(new Request(origin+'/admin/leads',{headers:own}),boardEnv);
 assert.equal(everything.status,200);
 const allHtml=await everything.text();
 for(const n of ['Bo Biz','Fay Book','Fictional Lead','@ina.gram','All leads Kanban board'])assert.ok(allHtml.includes(n),n);
 const newLane=allHtml.match(/data-drop-stage="new"[\s\S]*?<\/section>/)[0];
 const stuck=newLane.split("<article").find(x=>x.includes("@stuck.gram"));
 assert.match(stuck,/<option value="contacted">Contacted<\/option>/);
 const unstick=await worker.fetch(new Request(origin+"/admin/leads",{method:"POST",headers:{...own,Origin:origin},body:new URLSearchParams({proof:stuck.match(/name="proof" value="([^"]+)"/)[1],stage:"contacted"})}),boardEnv);
 assert.equal(unstick.status,303);
 assert.equal(db.sql.prepare("SELECT stage FROM practice_instagram_leads WHERE handle='stuck.gram'").get().stage,"dmed");
 const afterMove=await (await worker.fetch(new Request(origin+"/admin/leads",{headers:own}),boardEnv)).text();
 const contactedLane=afterMove.match(/data-drop-stage="contacted"[\s\S]*?<\/section>/)[0];
 assert.match(contactedLane,/@stuck\.gram/);
 assert.match(contactedLane,/@ina\.gram/);
 assert.doesNotMatch(afterMove,/data-drop-stage="dmed"/);
 const card=allHtml.split('<article').find(x=>x.includes('@ina.gram'));
 const igMove=await worker.fetch(new Request(origin+'/admin/leads',{method:"POST",headers:{...own,Origin:origin},body:new URLSearchParams({proof:card.match(/name="proof" value="([^"]+)"/)[1],stage:"closed"})}),boardEnv);
 assert.equal(igMove.status,303);
 assert.equal(db.sql.prepare("SELECT stage FROM practice_instagram_leads WHERE handle='ina.gram'").get().stage,"not_now");
 const revenue=origin+"/admin/api/revenue-actions";
 assert.equal((await worker.fetch(new Request(revenue),boardEnv)).status,403);
 const counts=await worker.fetch(new Request(revenue,{headers:own}),boardEnv);
 assert.equal(counts.status,200);
 assert.equal((await counts.json()).breakdown.stage,3);
 const b2cHtml=await (await worker.fetch(new Request(origin+'/admin/leads?segment=b2c&view=kanban',{headers:own}),boardEnv)).text();
 assert.doesNotMatch(b2cHtml,/Fay Book/);assert.match(b2cHtml,/Fictional Lead/);

});
test('verified duplicate sandbox-shaped mock of live Stripe webhook persists one booking and two accepted receipts',async t=>{
 const db=dbMock();
 for (const file of ["0006_admin_scheduling.sql","0020_practice_referrals.sql"]) db.sql.exec(await readFile(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const code="b".repeat(32);
 db.sql.prepare("INSERT INTO practice_referrers(code,email,name) VALUES(?,?,?)").run(code,"referrer@example.invalid","Test referrer");
 const referredSession={...session,metadata:{...session.metadata,referral:code}};
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
 let event={id:sample.event,status:'tentative',extendedProperties:{private:{booking:'hold',stripe:session.id}}};
 const env={PRACTICE_DB:db,PRACTICE_REFERRALS:'enabled',STRIPE_WEBHOOK_SECRET:'whsec_fake',RESEND_API_KEY:'re_fake',
  GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:'example@example.invalid'})};
 const lock=new BookingLock(null,env);
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 let deliveries=0;
 t.mock.method(globalThis,'fetch',async (u,i={})=>{
  if(u.includes('oauth2.googleapis.com'))return Response.json({access_token:'fake'});
  if(u.includes('/events/')){
   if(i.method==='PATCH')event={...event,...JSON.parse(i.body)};
   return Response.json(event);
  }
  if(u==='https://api.resend.com/emails'){++deliveries;return Response.json({id:'mock-'+deliveries});}
  assert.fail('Unexpected outbound call');
 });
 const body=JSON.stringify({type:'checkout.session.completed',livemode:true,data:{object:referredSession}});
 const now=Math.floor(Date.now()/1000);
 const sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(now+'.'+body).digest('hex');
 const req=()=>new Request(origin+'/api/stripe/webhook',{method:'POST',body,headers:{'stripe-signature':`t=${now},v1=${sig}`}});
 const rr=await Promise.all([worker.fetch(req(),env),worker.fetch(req(),env)]);
 assert.deepEqual(rr.map(x=>x.status),[200,200]);
 assert.equal(db.sql.prepare('SELECT count(*) AS n FROM practice_bookings').get().n,1);
 assert.equal(db.sql.prepare('SELECT count(*) AS n FROM practice_payments').get().n,1);
 assert.equal(db.sql.prepare("SELECT count(*) AS n FROM email_attempts WHERE status='accepted'").get().n,2);
 assert.equal(deliveries,2);
 const referrals=db.sql.prepare("SELECT referrer_code,earned_at FROM practice_referral_attributions").all();
 assert.equal(referrals.length,1);
 assert.equal(referrals[0].referrer_code,code);
 assert.equal(referrals[0].earned_at,null);
});

test('calendar cards contain only the requested owner-visible appointment data',async()=>{
 const db=dbMock();
 db.sql.exec("ALTER TABLE practice_bookings ADD COLUMN cancelled_at TEXT; CREATE TABLE practice_manual_visits (id TEXT,client_id TEXT,starts_at TEXT,state TEXT,duration_minutes INTEGER DEFAULT 90)");
 await recordSingleBooking(db,session,sample,'confirmed');
 const from=Date.parse(sample.start)-60000, to=from+86400000;
 const result=await visibleCalendarAppointments(db,{from,to});
 assert.equal(result.length,1);
 assert.match(result[0].href,/^[/]admin[/]clients[/].+\?appointment=[0-9a-f]{32}$/);
 assert.equal(Date.parse(result[0].end)-Date.parse(result[0].start),90*60000);
 assert.doesNotMatch(JSON.stringify(result),/test@example|SECRET DO NOT STORE|pi_mock/);
 db.sql.exec("UPDATE practice_bookings SET cancelled_at='2027-01-04T17:00:00.000Z'");
 assert.deepEqual(await visibleCalendarAppointments(db,{from,to}),[]);
});
