import {isOwner} from './access.mjs';
import {configured,syncCalendar} from './calendar.mjs';
const programs=new Set(['restore','music','business']);
const states=new Set(['new','reviewed','accepted','declined']);
const safeHeaders={'cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const reply=(v,status=200,extra={})=>new Response(JSON.stringify(v),{status,headers:{...safeHeaders,...extra,'content-type':'application/json; charset=utf-8'}});
const trim=(s,n)=>typeof s==='string'&&s.trim().length<=n?s.trim():'';
const getEmail=s=>{const v=trim(s,254).toLowerCase();return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?v:''};
async function input(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))throw new Error('Content type');
  let n=0; const rdr=req.body?.getReader(); const bytes=[];
  if(!rdr)throw new Error('Empty body');
  while(true){const b=await rdr.read();if(b.done)break;n+=b.value.byteLength;if(n>16384){await rdr.cancel();throw new Error('Too large')};bytes.push(b.value);}
  const all=new Uint8Array(n);let i=0;for(const b of bytes){all.set(b,i);i+=b.length;}
  const a=JSON.parse(new TextDecoder().decode(all));if(!a||typeof a!=='object'||Array.isArray(a))throw new Error('Object required');return a;
}
async function publicApplication(req,env,io){
  const cors={'access-control-allow-origin':env.PUBLIC_SITE_ORIGIN,'vary':'Origin'};
  if(env.APPLICATIONS_OPEN!=='1'||!env.DB||!env.PUBLIC_SITE_ORIGIN||!env.TURNSTILE_SECRET)return reply({error:'Applications are not open'},503);
  if(req.headers.get('origin')!==env.PUBLIC_SITE_ORIGIN)return reply({error:'Not allowed'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...safeHeaders,...cors,'access-control-allow-methods':'POST','access-control-allow-headers':'Content-Type'}});
  if(req.method!=='POST')return reply({error:'Not found'},404,cors);
  let data;try{data=await input(req)}catch{return reply({error:'Invalid application'},400,cors)}
  const name=trim(data.name,120), address=getEmail(data.email), goal=trim(data.goal,2000), token=trim(data.challenge,2048), program=data.program;
  const id=trim(data.requestId,36);
  if(!name||!address||!goal||!token||!programs.has(program)||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return reply({error:'Check all application fields'},400,cors);
  const challenge=await io('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,idempotency_key:id}),signal:AbortSignal.timeout(6000)});
  if(!challenge.ok)return reply({error:'Verification unavailable'},503,cors);
  const proof=await challenge.json();
  if(!proof.success||proof.hostname!==new URL(env.PUBLIC_SITE_ORIGIN).hostname||proof.action!=='crm_application')return reply({error:'Verification failed'},400,cors);
  const stamp=new Date().toISOString(), db=env.DB;
  await db.batch([
    db.prepare('INSERT INTO people(id,email,name,created_at) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name').bind(crypto.randomUUID(),address,name,stamp),
    db.prepare('INSERT INTO applications(id,person_id,program,submitted_name,goal,submitted_at) VALUES(?,(SELECT id FROM people WHERE email=?),?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,address,program,name,goal,stamp),
  ]);
  return reply({received:true},201,cors);
}
async function people(db,url){
  const q=trim(url.searchParams.get('q'),200).toLowerCase();
  const program=url.searchParams.get('program')||'';
  if(program&&!programs.has(program))return reply({error:'Unknown program'},400);
  const offset=Math.min(100000,Math.max(0,Number.parseInt(url.searchParams.get('offset')||'0',10)||0));
  const rows=(await db.prepare(`SELECT p.id,p.name,p.email, GROUP_CONCAT(DISTINCT a.program) AS programs,
    COUNT(DISTINCT a.id) AS applications,
    EXISTS(SELECT 1 FROM bookings b WHERE b.person_id=p.id AND b.status='booked') AS booked,
    (SELECT min(b.starts_at) FROM bookings b WHERE b.person_id=p.id AND b.status='booked' AND b.starts_at>=?) AS next_booking
    FROM people p LEFT JOIN applications a ON a.person_id=p.id
    WHERE (instr(lower(p.name),?)>0 OR instr(p.email,?)>0) AND
    (?='' OR EXISTS(SELECT 1 FROM applications x WHERE x.person_id=p.id AND x.program=?))
    GROUP BY p.id ORDER BY lower(p.name),p.id LIMIT 51 OFFSET ?`).bind(new Date().toISOString(),q,q,program,program,offset).all()).results;
  return reply({people:rows.slice(0,50),more:rows.length>50});
}
export function createWorker(io=fetch){
return {
 async fetch(req,env){
  const url=new URL(req.url);
  try{
    if(url.pathname==='/api/applications' && env.INGRESS_HOST && url.hostname===env.INGRESS_HOST)return await publicApplication(req,env,io);
    if(!env.CRM_HOST || url.hostname!==env.CRM_HOST || !url.pathname.startsWith('/admin/'))return reply({error:'Not found'},404);
    const route=url.pathname.slice('/admin'.length);
    if(!await isOwner(req,env,io))return reply({error:'Private workspace'},401);
    if(!env.DB)return reply({error:'Workspace not configured'},503);
    if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.get('origin')!==url.origin)return reply({error:'Not allowed'},403);
    if(req.method==='GET'&&route==='/api/people')return await people(env.DB,url);
    if(req.method==='GET'&&route==='/api/calendar'){
      const sync=await env.DB.prepare("SELECT value FROM integrations WHERE key='calendar_updated'").first();
      return reply({connected:configured(env),lastSync:sync?.value??null});
    }
    if(req.method==='POST'&&route==='/api/calendar/sync'){
      if(!configured(env))return reply({error:'Calendar is not connected'},409);
      try{return reply(await syncCalendar(env,io));}catch{return reply({error:'Calendar sync failed. Check the connection and retry.'},502);}
    }
    const person=route.match(/^\/api\/people\/([0-9a-f-]{36})$/i);
    if(req.method==='GET'&&person){
      const db=env.DB, id=person[1];
      const p=await db.prepare('SELECT id,name,email FROM people WHERE id=?').bind(id).first();
      if(!p)return reply({error:'Person not found'},404);
      const [applications,bookings]=await Promise.all([
        db.prepare('SELECT id,program,submitted_name,goal,status,submitted_at FROM applications WHERE person_id=? ORDER BY submitted_at DESC').bind(id).all(),
        db.prepare('SELECT event_id,starts_at,ends_at,status FROM bookings WHERE person_id=? ORDER BY starts_at DESC').bind(id).all()
      ]);
      return reply({person:p,applications:applications.results,bookings:bookings.results});
    }
    const application=route.match(/^\/api\/applications\/([0-9a-f-]{36})$/i);
    if(req.method==='PATCH'&&application){
      let data;try{data=await input(req)}catch{return reply({error:'Invalid status'},400)}
      if(!states.has(data.status))return reply({error:'Invalid status'},400);
      const res=await env.DB.prepare('UPDATE applications SET status=? WHERE id=?').bind(data.status,application[1]).run();
      return res.meta.changes?reply({status:data.status}):reply({error:'Application not found'},404);
    }
    if(route.startsWith('/api/'))return reply({error:'Not found'},404);
    if(!['GET','HEAD'].includes(req.method))return reply({error:'Not allowed'},405);
    if(!['/','/style.css','/app.js'].includes(route))return reply({error:'Not found'},404);
    const assetUrl=new URL(req.url);assetUrl.pathname=route;
    const res=await env.ASSETS.fetch(new Request(assetUrl,req)), headers=new Headers(res.headers);
    for(const [k,v] of Object.entries(safeHeaders))headers.set(k,v);
    return new Response(res.body,{status:res.status,headers});
  }catch{return reply({error:'The workspace is temporarily unavailable'},503);}
 },
 async scheduled(_event,env,ctx){
   if(env.DB && configured(env))ctx.waitUntil(syncCalendar(env,io));
 },
};
}
export default createWorker();
