import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
globalThis.crypto ??= webcrypto;
const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
const {sendResendConfirmation,notify} = await import("data:text/javascript;base64,"+Buffer.from(source+"\nexport {sendResendConfirmation,notify};").toString("base64"));
const env = {STRIPE_BOOKING_MODE:'sandbox', SANDBOX_TEST_EMAIL:'test@example.invalid', RESEND_API_KEY:'re_fake'};
const mail = {to:'test@example.invalid', subject:'You’re booked', text:'Confirmed!', html:'<p>Confirmed!</p>', ics:'BEGIN:VCALENDAR\r\nEND:VCALENDAR'};
test('Resend gets one sandbox confirmation, an attachment, and Workspace reply routing',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{calls.push({url,options});return Response.json({id:'mock-message'});});
  await sendResendConfirmation(env,'cs_test_A',mail);
  await sendResendConfirmation(env,'cs_test_A',mail);
  await sendResendConfirmation(env,'cs_test_B',mail);
  const {url,options}=calls[0];
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.headers.Authorization,'Bearer re_fake');
  const body=JSON.parse(options.body);
  assert.equal(body.from,'Mason Palmer <hello@bookings.masonpalmer.co>');
  assert.equal(body.reply_to,'hello@masonpalmer.co');
  assert.deepEqual(body.to,[mail.to]);
  assert.equal(body.subject,'[Sandbox] '+mail.subject);
  assert.equal(Buffer.from(body.attachments[0].content,'base64').toString(),mail.ics);
  assert.match(options.headers['Idempotency-Key'],/^sandbox-booking-client\/[a-f0-9]{64}$/);
  assert.equal(options.headers['Idempotency-Key'],calls[1].options.headers['Idempotency-Key']);
  assert.notEqual(options.headers['Idempotency-Key'],calls[2].options.headers['Idempotency-Key']);
});
test('Resend refuses live mode, live sessions, other recipients, and bad keys before fetching',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>assert.fail('Unexpected outbound request'));
  await assert.rejects(sendResendConfirmation({...env,STRIPE_BOOKING_MODE:'live'},'cs_test_A',mail),/resend_sandbox_only/);
  await assert.rejects(sendResendConfirmation(env,'cs_live_A',mail),/resend_sandbox_only/);
  await assert.rejects(sendResendConfirmation(env,'cs_test_A',{...mail,to:'other@example.invalid'}),/sandbox_recipient_denied/);
  await assert.rejects(sendResendConfirmation({...env,RESEND_API_KEY:'invalid'},'cs_test_A',mail),/resend_key_not_configured/);
  assert.equal(fetch.mock.callCount(),0);
});
test('Resend confirms a sandbox booking without requiring Gmail and never sends the intake note to Resend',async t=>{
  const calls=[];
  t.mock.method(console,'error',()=>{});
  t.mock.method(globalThis,'fetch',async (url,options)=>{calls.push({url,options});return Response.json({id:'mock-message'});});
  await notify(env,{session:'cs_test_A',plan:'single',start:'2027-01-05T17:00:00Z',event:'mock',name:'Sandbox Pilot',email:mail.to,note:'Do not share'});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://api.resend.com/emails');
  assert.ok(!calls[0].options.body.includes('Do not share'));
});
test('Provider errors are sanitized',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('sensitive upstream text',{status:403}));
  await assert.rejects(sendResendConfirmation(env,'cs_test_A',mail),/^Error: resend_send_403$/);
});
