/**
 * Builds a separate deployment from the website source without modifying it.
 * Run with the sandbox D1 UUID, never the production D1 binding.
 */
import {cp, mkdir, readdir, readFile, writeFile, rm} from 'node:fs/promises';
import {resolve,dirname,join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dest=join(root,'.sandbox');
const productionDb='eb6e9f17-2f93-4ad2-9cc9-ccdca215a560';
const sandboxDb=process.env.SANDBOX_D1_DATABASE_ID;
if(!/^[a-f0-9-]{36}$/i.test(sandboxDb||'')||sandboxDb===productionDb)throw Error('Provide a separate sandbox D1 database ID.');
const origin='https://sandbox.masonpalmer.co';
await rm(dest,{recursive:true,force:true});await mkdir(dest,{recursive:true});
await cp(join(root,'public'),join(dest,'public'),{recursive:true});
await cp(join(root,'src'),join(dest,'src'),{recursive:true});
await mkdir(join(dest,'sandbox'));
await cp(join(root,'sandbox','transport.mjs'),join(dest,'sandbox','transport.mjs'));
await cp(join(root,'sandbox','bootstrap.mjs'),join(dest,'sandbox','bootstrap.mjs'));
const textExtensions=new Set(['.mjs','.js','.html','.css','.json','.svg']);
async function walk(dir,fn){
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const f=join(dir,entry.name);
  if(entry.isDirectory())await walk(f,fn);else await fn(f);
 }
}
const replaceOrigin=s=>s.replaceAll('https://masonpalmer.co',origin)
 .replaceAll('https://www.masonpalmer.co',origin)
 .replaceAll('mailto:hello@masonpalmer.co','mailto:sandbox@example.invalid')
 .replaceAll('mailto:hello@bookings.masonpalmer.co','mailto:sandbox@example.invalid');
// Transform provider mode checks only in the generated test copy; the live source is untouched.
function providerTestMode(s){
 return replaceOrigin(s).replace(/cs_live_/g,'cs_test_').replace(/pk_live_/g,'pk_test_')
 .replace(/\((\?:)?sk\|rk\)_live_/g,(_,q)=>'('+(q||'')+'sk|rk)_test_')
 .replace(/\bSTRIPE_BOOKING_MODE\s*([=!]==)\s*"live"/g,'STRIPE_BOOKING_MODE$1"test"')
 .replace(/(\blivemode\s*(?:===|!==)\s*)(true|false)/g,(_,p,b)=>p+(b==='true'?'false':'true'))
 .replace(/\blive\s*:\s*true\b/g,'live:false')
 .replace(/\blivemode\s*=\s*1\b/g,'livemode=0');
}
await walk(join(dest,'src'),async f=>{
 if(extname(f)!=='.mjs')return;
 let data=providerTestMode(await readFile(f,'utf8'));
 // Each server-side network call resolves to the guarded transport. JavaScript
 // embedded in HTML remains browser-side and uses the sandbox origin.
 if(/\bfetch\s*\(/.test(data))data="import {sandboxFetch as fetch} from '../sandbox/transport.mjs';\n"+data;
 await writeFile(f,data);
});
await walk(join(dest,'public'),async f=>{
 if(!textExtensions.has(extname(f))&&!['_redirects','_headers'].includes(f.split('/').at(-1)))return;
 let data=replaceOrigin(await readFile(f,'utf8'));
 if(/\.html$/i.test(f))data=data.replace(/<title>/i,'<title>Sandbox · ');
 await writeFile(f,data);
});
let app=providerTestMode(await readFile(join(root,'worker.js'),'utf8'));
const tokenStart=app.indexOf('async function googleToken('),tokenEnd=app.indexOf('async function gcal(',tokenStart);
if(tokenStart<0||tokenEnd<0)throw Error('Google token implementation changed; review sandbox transformation.');
app=app.slice(0,tokenStart)+'async function googleToken(){return "sandbox_fixture";}\n\n'+app.slice(tokenEnd);
app=app.replace('actionEmailSettings(env)?.mode==="live"','actionEmailSettings(env)?.mode==="sandbox"');
app="import {sandboxFetch as fetch} from './sandbox/transport.mjs';\n"+app;
await writeFile(join(dest,'app.mjs'),app);
await writeFile(join(dest,'worker.mjs'),`import application,{BookingLock as AppBookingLock} from './app.mjs';
import {withSandbox,isSandboxOrigin} from './sandbox/transport.mjs';
const unavailable=()=>new Response('Sandbox is not fully configured.',{status:503,headers:{'Cache-Control':'no-store'}});
function label(res){
 if(!res.headers.get('content-type')?.includes('text/html'))return res;
 return new HTMLRewriter().on('body',{element(e){e.prepend('<aside role="note" style="padding:.55rem 1rem;background:#6d4b25;color:white;font:600 14px system-ui;text-align:center">SANDBOX · Test payments, appointments and messages only</aside>',{html:true})}}).transform(res);
}
export class BookingLock {
 constructor(state,env){this.env=env;this.inner=new AppBookingLock(state,env)}
 async fetch(req){try{return await withSandbox(this.env,()=>this.inner.fetch(req))}catch{return unavailable()}}
}
export default {
 async fetch(req,env,ctx){
  if(!isSandboxOrigin(req.url))return new Response('Not found',{status:404});
  try{return label(await withSandbox(env,()=>application.fetch(req,env,ctx)))}catch{return unavailable()}
 },
 async scheduled(event,env,ctx){try{await withSandbox(env,()=>application.scheduled(event,env,ctx))}catch{console.error('Sandbox not configured')}}
};`);
const prod=JSON.parse(await readFile(join(root,'sandbox','source-config.json'),'utf8'));
const flags={...prod.vars,STRIPE_BOOKING_MODE:'test',SANDBOX_MODE:'enabled',
 RESEND_API_KEY:'re_sandbox_fixture',GOOGLE_SERVICE_ACCOUNT_JSON:'{"client_email":"sandbox@example.invalid"}',
 SANDBOX_AUTO_BOOTSTRAP:'enabled',PRACTICE_GMAIL_READONLY:'disabled',PRACTICE_GIFT_PURCHASE:'enabled',PRACTICE_SHORT_BOOKING:'enabled',PRACTICE_TWILIO_INBOUND_SMS:'disabled',PRACTICE_TWILIO_INBOUND_VOICE:'disabled',
 PRACTICE_ADMIN_ACTIONS:'enabled',PRACTICE_ADMIN_REFUNDS:'enabled',PRACTICE_QUICK_BOOKING:'enabled',
 PRACTICE_QUICK_CHANGES:'enabled',PRACTICE_ADMIN_HOSTED_CHECKOUT:'enabled',PRACTICE_ACTION_EMAILS:'sandbox',
 PRACTICE_ACTION_EMAIL_TEST_RECIPIENT:'owner@example.invalid',PRACTICE_SMS_OPT_IN:'enabled',
 PRACTICE_TWILIO_SMS:'enabled',PRACTICE_TWILIO_VOICE:'disabled',
 TWILIO_ACCOUNT_SID:'AC00000000000000000000000000000000',TWILIO_AUTH_TOKEN:'sandbox_fixture',
 TWILIO_MESSAGING_SERVICE_SID:'MG00000000000000000000000000000000'};
delete flags.GMAIL_OAUTH_CLIENT_ID;
const config={name:'mason-palmer-sandbox',main:'worker.mjs',compatibility_date:prod.compatibility_date,
 compatibility_flags:['nodejs_compat'],assets:{directory:'./public',binding:'ASSETS',run_worker_first:true},workers_dev:false,
 routes:[{pattern:'sandbox.masonpalmer.co',custom_domain:true}],durable_objects:prod.durable_objects,migrations:prod.migrations,
 ratelimits:prod.ratelimits,keep_vars:true,observability:{enabled:true},triggers:prod.triggers,
 d1_databases:[{binding:'PRACTICE_DB',database_name:'mason-palmer-sandbox',database_id:sandboxDb}],vars:flags};
await writeFile(join(dest,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n');
console.log('Generated isolated sandbox deployment at .sandbox/wrangler.jsonc');
