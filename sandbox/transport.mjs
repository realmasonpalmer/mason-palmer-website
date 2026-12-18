import {AsyncLocalStorage} from 'node:async_hooks';
import {applicationSchema} from './bootstrap.mjs';

const scope=new AsyncLocalStorage();
const outbound=globalThis.fetch.bind(globalThis);
const sandboxOrigin='https://sandbox.masonpalmer.co';
const testSecret=/^(?:sk|rk)_test_[A-Za-z0-9_]+$/;
const testPublic=/^pk_test_[A-Za-z0-9_]+$/;
const response=(value,status=200)=>Response.json(value,{status});
const denied=()=>response({error:'Sandbox provider request blocked'},403);
const uid=()=>crypto.randomUUID().replaceAll('-','');
const first=async(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const run=async(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];

export function checkSandboxConfig(env){
 if(env.SANDBOX_MODE!=='enabled'||env.STRIPE_BOOKING_MODE!=='test'||!env.PRACTICE_DB||!env.BOOKING_LOCK)
  throw Error('sandbox_not_configured');
 if(!testSecret.test(env.STRIPE_SECRET_KEY||'')||!testPublic.test(env.STRIPE_PUBLISHABLE_KEY||'')||
    !/^whsec_[A-Za-z0-9_]+$/.test(env.STRIPE_WEBHOOK_SECRET||''))throw Error('sandbox_test_stripe_required');
 // Only fixed dummy values may exist for simulated providers. Production credentials
 // are never necessary in the sandbox; reject a misconfigured deployment outright.
 if(env.RESEND_API_KEY!=='re_sandbox_fixture'||env.GOOGLE_SERVICE_ACCOUNT_JSON!=='{"client_email":"sandbox@example.invalid"}')throw Error('sandbox_provider_config_mismatch');
 for(const [name,value] of Object.entries(env)){
  if(typeof value!=='string')continue;
  if(/^(?:sk|rk|pk)_live_/.test(value))throw Error('sandbox_live_key_forbidden');
  if(/^(TWILIO_|GMAIL_|GOOGLE_)/.test(name)&&/(SECRET|TOKEN|PRIVATE_KEY|SERVICE_ACCOUNT_JSON)/.test(name)&&
      value!==''&&value!=='sandbox_fixture'&&!(name==='GOOGLE_SERVICE_ACCOUNT_JSON'&&value==='{"client_email":"sandbox@example.invalid"}'))
    throw Error('sandbox_external_credentials_forbidden');
 }
}
export async function verifySandboxDatabase(env){
 const marker=await first(env.PRACTICE_DB,'SELECT name FROM sandbox_environment WHERE id=1');
 if(marker?.name!=='mason-palmer-sandbox-v1')throw Error('sandbox_database_not_isolated');
}
async function initializeSchema(env){
 if(env.SANDBOX_AUTO_BOOTSTRAP!=='enabled')return true;
 const db=env.PRACTICE_DB;
 await run(db,'CREATE TABLE IF NOT EXISTS sandbox_bootstrap (id INTEGER PRIMARY KEY CHECK(id=1), next_statement INTEGER NOT NULL)');
 let state=await first(db,'SELECT next_statement FROM sandbox_bootstrap WHERE id=1'),next=state?.next_statement??0;
 if(next>=applicationSchema.length)return true;
 // Keep each request well below the D1 query budget. Statements are idempotent
 // and contain schema only. The marker was verified before touching anything.
 const end=Math.min(applicationSchema.length,next+20);
 await db.batch([...applicationSchema.slice(next,end).map(sql=>db.prepare(sql)),
  db.prepare('INSERT INTO sandbox_bootstrap(id,next_statement) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET next_statement=MAX(sandbox_bootstrap.next_statement,excluded.next_statement)').bind(end)]);
 return end===applicationSchema.length;
}
export async function withSandbox(env,fn){
 checkSandboxConfig(env);await verifySandboxDatabase(env);
 if(!await initializeSchema(env))throw Error('sandbox_initializing');
 return scope.run(env,fn);
}
export function isSandboxOrigin(input){
 try{return new URL(input).origin===sandboxOrigin}catch{return false}
}

function dateOf(value){return Date.parse(value?.dateTime??value?.date)}
function overlaps(event,from,to){return event.status!=='cancelled'&&dateOf(event.end)>from&&dateOf(event.start)<to}
async function records(db,id){return (await all(db,'SELECT event_json FROM sandbox_calendar_events WHERE calendar_id=?',id)).map(r=>JSON.parse(r.event_json))}
async function saveEvent(db,id,event){
 await run(db,'INSERT INTO sandbox_calendar_events(calendar_id,id,event_json) VALUES(?,?,?) ON CONFLICT(calendar_id,id) DO UPDATE SET event_json=excluded.event_json',id,event.id,JSON.stringify(event));
 return event;
}
async function calendar(req,u,db){
 if(u.pathname==='/calendar/v3/freeBusy'&&req.method==='POST'){
  const a=await req.json(),from=Date.parse(a.timeMin),to=Date.parse(a.timeMax),result={};
  for(const {id} of a.items||[]){const events=await records(db,id);result[id]={busy:events.filter(e=>e.transparency!=='transparent'&&overlaps(e,from,to)).map(e=>({start:new Date(dateOf(e.start)).toISOString(),end:new Date(dateOf(e.end)).toISOString()}))}}
  return response({calendars:result});
 }
 const m=u.pathname.match(/^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
 if(!m)return denied();const calendar=decodeURIComponent(m[1]),id=m[2]?decodeURIComponent(m[2]):null;
 if(!id&&req.method==='GET'){
  const from=Date.parse(u.searchParams.get('timeMin')||'1900-01-01'),to=Date.parse(u.searchParams.get('timeMax')||'2200-01-01');
  return response({items:(await records(db,calendar)).filter(e=>overlaps(e,from,to)).sort((a,b)=>dateOf(a.start)-dateOf(b.start))});
 }
 if(!id&&req.method==='POST'){
  const data=await req.json(),event={...data,id:data.id||uid(),status:data.status||'confirmed',etag:'"'+uid()+'"'};
  if(await first(db,'SELECT 1 AS found FROM sandbox_calendar_events WHERE calendar_id=? AND id=?',calendar,event.id))return response({error:'duplicate event'},409);
  return response(await saveEvent(db,calendar,event));
 }
 if(!id)return denied();
 const row=await first(db,'SELECT event_json FROM sandbox_calendar_events WHERE calendar_id=? AND id=?',calendar,id);
 if(!row)return response({error:'event not found'},404);
 const event=JSON.parse(row.event_json);
 if(req.method==='GET')return response(event);
 if(req.method==='DELETE'){await run(db,'DELETE FROM sandbox_calendar_events WHERE calendar_id=? AND id=?',calendar,id);return new Response(null,{status:204})}
 if(req.method==='PATCH'||req.method==='PUT'){
  if(req.headers.has('if-match')&&req.headers.get('if-match')!==event.etag)return response({error:'etag mismatch'},412);
  const patch=await req.json();
  return response(await saveEvent(db,calendar,{...event,...patch,id,etag:'"'+uid()+'"'}));
 }
 return denied();
}
async function receipt(req,db,provider,body){
 const key=req.headers.get('idempotency-key');
 const idem=key?provider+':'+key:null;
 if(idem){const existing=await first(db,'SELECT id FROM sandbox_provider_receipts WHERE idempotency=?',idem);if(existing)return existing.id}
 const id=provider==='resend'?crypto.randomUUID():'SM'+uid();
 await run(db,'INSERT INTO sandbox_provider_receipts(id,provider,idempotency,payload,created_ms) VALUES(?,?,?,?,?)',id,provider,idem,JSON.stringify(body),Date.now());
 return id;
}
async function resend(req,u,db){
 if(req.method==='POST'&&u.pathname==='/emails'){
  const body=await req.json();return response({id:await receipt(req,db,'resend',body)});
 }
 const id=u.pathname.match(/^\/emails\/([^/]+)$/)?.[1];
 if(id&&req.method==='GET'){
  const item=await first(db,'SELECT payload FROM sandbox_provider_receipts WHERE provider=? AND id=?','resend',decodeURIComponent(id));
  if(!item)return response({error:'not found'},404);
  return response({id,...JSON.parse(item.payload),last_event:'delivered'});
 }
 return denied();
}
async function twilio(req,u,db){
 if(req.method==='POST'&&/\/Messages\.json$/.test(u.pathname)){
  const form=Object.fromEntries(new URLSearchParams(await req.text()));
  return response({sid:await receipt(req,db,'twilio',form),status:'delivered'});
 }
 return denied(); // Never place a real call or request an actual recording.
}
export async function sandboxFetch(input,init){
 const env=scope.getStore();if(!env)return denied();
 const req=new Request(input,init);const u=new URL(req.url);
 if(u.protocol!=='https:')return denied();
 if(u.hostname==='api.stripe.com'){
  const auth=req.headers.get('authorization');
  if(auth!=='Bearer '+env.STRIPE_SECRET_KEY||!testSecret.test(env.STRIPE_SECRET_KEY)||!u.pathname.startsWith('/v1/'))return denied();
  // Existing application aliases are mapped to explicit test price IDs. No live
  // Stripe credentials or prices are inferred. Unknown aliases fail safely.
  let prices;try{prices=JSON.parse(env.SANDBOX_STRIPE_PRICE_MAP||'{}')}catch{return denied()}
  const aliases=Object.keys(prices),replacePrice=value=>aliases.reduce((out,alias)=>out.replaceAll(alias,prices[alias]),value);
  if(aliases.some(a=>!/^price_[A-Za-z0-9]+$/.test(a)||!/^price_[A-Za-z0-9]+$/.test(prices[a])))return denied();
  const url=replacePrice(req.url),body=['GET','HEAD'].includes(req.method)?undefined:replacePrice(await req.text());
  const result=await outbound(url,{method:req.method,headers:req.headers,body,redirect:'error'});
  const content=await result.text();
  let json;try{json=JSON.parse(content)}catch{return denied()}
  if(json.livemode===true)return denied();
  // Preserve application price aliases for internal quote and invoice checks.
  const normalized=aliases.reduce((out,alias)=>out.replaceAll(prices[alias],alias),JSON.stringify(json));
  return new Response(normalized,{status:result.status,headers:{'Content-Type':'application/json'}});
 }
 if(u.hostname==='www.googleapis.com')return calendar(req,u,env.PRACTICE_DB);
 if(u.hostname==='oauth2.googleapis.com'&&u.pathname==='/token')return response({access_token:'sandbox_fixture',expires_in:3600});
 if(u.hostname==='api.resend.com')return resend(req,u,env.PRACTICE_DB);
 if(u.hostname==='api.twilio.com')return twilio(req,u,env.PRACTICE_DB);
 // Auth verification is read-only and only for the configured Cloudflare Access issuer.
 if(env.ADMIN_ACCESS_ISSUER&&u.origin===env.ADMIN_ACCESS_ISSUER&&u.pathname==='/cdn-cgi/access/certs'&&req.method==='GET')return outbound(req,{redirect:'error'});
 return denied();
}
