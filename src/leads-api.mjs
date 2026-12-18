// One machine API for every lead type, for scheduled jobs. One bearer key
// (PRACTICE_LEADS_TOKEN) reads and writes; no admin browser sign-in needed.
//   GET  /api/leads?segment=b2b|b2c|facebook[&stage=&name=&limit=&offset=]
// segment=facebook is the B2C records that came from Facebook.
//   GET  /api/leads?segment=instagram&view=leads|handles|stats|queue
//   POST /api/leads {segment, action:"import"|"move"|"update", leads|updates}
// segment=facebook: import takes optional dm_draft; update takes {id|name, dm_draft?, notes?, facebook_url?} (1-50).
//   GET  /api/leads?segment=records&kind=script|hook|...[&status=&key=&limit=&offset=]
//   POST /api/leads {segment:"records", kind, action:"upsert", items:[{key,...}]}
//   Records POST also takes segment=records and kind in the query string.
import {importB2BLeads} from './b2b-lead-import.mjs';
import {instagramApi,addInstagramLeads} from './instagram-leads.mjs';
import {pipelineRows,movePipelineLead,isFacebookLead,isInstagramLead,INSTAGRAM_SOURCES,FACEBOOK_SOURCES} from './admin-lead-pipelines.mjs';
import {parseAdminLead} from './admin-social-leads.mjs';
import {bookingLeadInsertStatement,insertBookingLead} from './booking-lead-gate.mjs';
import {recordsList,recordsUpsert} from './job-records.mjs';
import {socialUrl} from './social-url.mjs';
import {ensureRevenueActions,stageRevenueReceipt} from './admin-revenue-actions.mjs';

const json=(status,body,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const enc=new TextEncoder();
async function sameSecret(a,b){
 const digest=async x=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x)));
 const [l,r]=await Promise.all([digest(a),digest(b)]);
 let diff=0;
 for(let i=0;i<l.length;i++)diff|=l[i]^r[i];
 return diff===0;
}
const SQL={
 b2b:`SELECT l.id,l.name,l.company,l.email,l.phone,l.created_at FROM practice_business_leads l`,
 b2c:`SELECT l.id,l.name,l.email,l.phone,l.entry_cta,l.facebook_url,l.instagram_url,l.dm_draft,l.notes,l.created_at,
  CASE WHEN EXISTS(SELECT 1 FROM purchases p LEFT JOIN practice_bookings b ON b.purchase_id=p.id LEFT JOIN practice_payments y ON y.booking_id=b.id WHERE p.stripe_session_id=l.stripe_session_id AND (y.booking_id IS NOT NULL OR p.id LIKE 'topup:%')) THEN 'Paid'
  WHEN l.stripe_session_id IS NOT NULL THEN 'Checkout created' ELSE 'Details submitted' END status
  FROM practice_checkout_leads l`,
};
async function list(db,segment,params,only){
 const name=(params.get('name')||'').trim().toLowerCase(),stage=params.get('stage');
 const limit=Math.min(500,Math.max(1,Number(params.get('limit'))||100)),offset=Math.max(0,Math.floor(Number(params.get('offset'))||0));
 const {results=[]}=await db.prepare(`${SQL[segment]} ${name?'WHERE lower(l.name)=?':''} ORDER BY l.created_at DESC,l.id DESC`).bind(...(name?[name]:[])).all();
 let rows=await pipelineRows(db,segment,only?results.filter(only):results);
 if(stage)rows=rows.filter(r=>r.stage===stage);
 return {leads:rows.slice(offset,offset+limit).map(({stageUpdated,...r})=>r),total:rows.length};
}
// {id, stage, from?}: "from" only moves a lead still in that stage.
async function move(db,segment,updates,only){
 const moved=[],skipped=[];
 for(const x of updates){
  const found=await db.prepare(`${SQL[segment]} WHERE l.id=?`).bind(String(x?.id||'')).all();
  const [row]=await pipelineRows(db,segment,only?(found.results||[]).filter(only):found.results||[]);
  const ok=row&&row.stage!=='paid'&&(!x.from||row.stage===x.from)&&await movePipelineLead(db,{segment,id:row.id,stage:x.stage,revision:row.revision,creditFrom:x.stage==='contacted'?row.stage:undefined});
  (ok?moved:skipped).push(x?.id??null);
 }
 return {ok:true,moved,skipped};
}
// Facebook-only text fields, capped like the Instagram funnel.
export const FACEBOOK_TEXT=Object.freeze({dm_draft:600,notes:1000});
const cleanText=(v,max)=>typeof v==='string'&&v.length<=max?v.trim():null;
// {id|name, dm_draft?, notes?}: unknown fields reject the whole call.
async function updateFacebook(db,updates){
 const parsed=updates.map(x=>{
  if(!x||typeof x!=='object'||Array.isArray(x))return null;
  const {id,name,...rest}=x,fields={};
  if((id==null)===(name==null))return null;
  if(id!=null&&(typeof id!=='string'||!id))return null;
  if(name!=null&&(typeof name!=='string'||!name.trim()))return null;
  for(const [k,v] of Object.entries(rest)){
   if(k==='facebook_url'){const f=socialUrl(v,'facebook');if(!f)return null;fields[k]=f;continue;}
   if(!Object.hasOwn(FACEBOOK_TEXT,k))return null;
   const t=cleanText(v,FACEBOOK_TEXT[k]);if(t===null)return null;
   fields[k]=t;
  }
  return Object.keys(fields).length?{id,name:name?.trim(),fields}:null;
 });
 const bad=parsed.flatMap((x,i)=>x?[]:[i+1]);
 if(bad.length)return json(400,{error:'Each update needs id or name and only '+Object.keys(FACEBOOK_TEXT).concat('facebook_url').join(', ')+' (dm_draft up to 600 chars, notes up to 1000, facebook_url a facebook.com link)',rows:bad});
 const updated=[],missing=[],ambiguous=[];
 for(const u of parsed){
  const key=u.id??u.name;
  const {results=[]}=await db.prepare(`SELECT l.id,l.entry_cta FROM practice_checkout_leads l WHERE ${u.id!=null?'l.id=?':'lower(l.name)=lower(?)'}`).bind(key).all();
  const hits=results.filter(isFacebookLead);
  if(!hits.length){missing.push(key);continue;}
  if(hits.length>1){ambiguous.push(key);continue;}
  const cols=Object.keys(u.fields);
  await db.prepare(`UPDATE practice_checkout_leads SET ${cols.map(c=>c+'=?').join(',')} WHERE id=?`).bind(...cols.map(c=>u.fields[c]),hits[0].id).run();
  updated.push(hits[0].id);
 }
 return json(200,{ok:true,updated,missing,ambiguous});
}
// Skips anyone whose full name is already a B2C lead.
async function importB2C(db,leads,phoneParser,drafts=[]){
 // Instagram sources never become B2C records: they go to the Instagram funnel.
 const ig=leads.filter(x=>INSTAGRAM_SOURCES.includes(x?.source));
 if(ig.length){
  if(ig.length!==leads.length)return json(400,{error:'Send Instagram leads (source '+INSTAGRAM_SOURCES.join(' or ')+') separately from B2C leads'});
  if(ig.some(x=>!parseAdminLead({...x,id:crypto.randomUUID()},phoneParser)))return json(400,{error:'Invalid lead fields'});
  const done=await addInstagramLeads(db,ig);
  return done?json(200,{ok:true,funnel:'instagram',...done}):json(400,{error:'Instagram leads need instagram_url (or handle)'});
 }
 const parsed=leads.map(x=>parseAdminLead({...x,id:crypto.randomUUID()},phoneParser));
 const contacted=leads.map(x=>x?.stage==="contacted");
 if(contacted.some(Boolean))await ensureRevenueActions(db);
 const bad=parsed.flatMap((x,i)=>x?[]:[i+1]);
 if(bad.length)return json(400,{error:'Invalid lead fields',rows:bad});
 const inserted=[],skipped=[];
 for(const [index,l] of parsed.entries()){
  const name=l.first+' '+l.last;
  const {results=[]}=await db.prepare('SELECT id FROM practice_checkout_leads WHERE lower(name)=lower(?) LIMIT 1').bind(name).all();
  if(results.length){skipped.push({name,id:results[0].id});continue;}
  if(contacted[index]){
   await db.batch([
    bookingLeadInsertStatement(db,l),
    db.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) SELECT 'b2c',?,'contacted',1 WHERE changes()=1").bind(l.id),
    stageRevenueReceipt(db)
   ]);
  }else await insertBookingLead(db,l);
  const draft=drafts[index];
  if(draft)await db.prepare('UPDATE practice_checkout_leads SET dm_draft=? WHERE id=?').bind(draft,l.id).run();
  inserted.push({name,id:l.id});
 }
 return json(200,{ok:true,inserted,skipped});
}
export async function leadsApi(req,env,origin,phoneParser){
 if(!['GET','POST'].includes(req.method))return json(405,{error:'GET or POST required'},{Allow:'GET, POST'});
 const key=typeof env.PRACTICE_LEADS_TOKEN==='string'?env.PRACTICE_LEADS_TOKEN.trim():'';
 const db=env.PRACTICE_DB;
 if(!/^[a-f0-9]{64}$/.test(key)||!db)return json(503,{error:'Not configured'});
 const auth=req.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer ')||!await sameSecret(auth.slice(7),key))return json(401,{error:'Unauthorized'});
 try{
  const u=new URL(req.url);
  if(req.method==='GET'){
   const segment=u.searchParams.get('segment');
   if(segment==='records')return await recordsList(db,u.searchParams);
   if(segment==='instagram'){
    const view=u.searchParams.get('view')||'leads';
    if(!['leads','handles','stats','queue'].includes(view))return json(400,{error:'Unknown view'});
    return await instagramApi(new Request(origin+'/admin/api/instagram/'+view+u.search),env,origin);
   }
   if(segment==='facebook')return json(200,await list(db,'b2c',u.searchParams,isFacebookLead));
   if(segment!=='b2b'&&segment!=='b2c')return json(400,{error:'segment must be b2b, b2c, facebook, instagram or records'});
   return json(200,await list(db,segment,u.searchParams,segment==='b2c'?r=>!isInstagramLead(r):undefined));
  }
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return json(415,{error:'JSON required'});
  const raw=await req.text();
  if(raw.length>120_000)return json(413,{error:'Too large'});
  let data;
  try{data=JSON.parse(raw);}catch{return json(400,{error:'Invalid JSON'});}
  const {segment,action,...rest}=data||{};
  const querySegment=u.searchParams.get('segment'),queryKind=u.searchParams.get('kind');
  if(segment==='records'||querySegment==='records'){
   if((segment!=null&&segment!=='records')||(querySegment!=null&&querySegment!=='records'))
    return json(400,{error:'Conflicting segment selectors'});
   const kind=rest.kind;
   if(kind!=null&&queryKind!=null&&kind!==queryKind)
    return json(400,{error:'Conflicting kind selectors'});
   return await recordsUpsert(db,{action,kind:kind??queryKind,items:rest.items});
  }
  if(segment==='instagram'){
   return await instagramApi(new Request(origin+'/admin/api/instagram/leads',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({action,...rest})}),env,origin);
  }
  if(!['b2b','b2c','facebook'].includes(segment))return json(400,{error:'segment must be b2b, b2c, facebook, instagram or records'});
  if(segment==='facebook'&&action==='update'){
   const updates=rest.updates;
   if(!Array.isArray(updates)||!updates.length||updates.length>50)return json(400,{error:'Send action update (updates) with 1-50 items'});
   return await updateFacebook(db,updates);
  }
  const items=action==='import'?rest.leads:action==='move'?rest.updates:null;
  if(!Array.isArray(items)||!items.length||items.length>25)return json(400,{error:'Send action import (leads) or move (updates) with 1-25 items'+(segment==='facebook'?', or update (updates) with 1-50':'')});
  if(segment==='facebook'){
   if(action==='move')return json(200,await move(db,'b2c',items,isFacebookLead));
   const drafts=items.map(x=>x?.dm_draft==null?'':cleanText(x.dm_draft,FACEBOOK_TEXT.dm_draft));
   if(drafts.some(x=>x===null))return json(400,{error:'dm_draft must be text up to 600 chars',rows:drafts.flatMap((x,i)=>x===null?[i+1]:[])});
   const leads=items.map(x=>{const {dm_draft,...l}=x||{};return {...l,source:l.source||'admin-facebook'};});
   if(leads.some(x=>!FACEBOOK_SOURCES.includes(x.source)))return json(400,{error:'source must be '+FACEBOOK_SOURCES.join(' or ')});
   return await importB2C(db,leads,phoneParser,drafts);
  }
  if(action==='move')return json(200,await move(db,segment,items));
  if(segment==='b2c')return await importB2C(db,items,phoneParser);
  // Same validation and dedupe as the original B2B import (max 10).
  return await importB2BLeads(new Request(origin+'/api/b2b/leads/import',{method:'POST',headers:{'Content-Type':'application/json',Authorization:auth},body:JSON.stringify({leads:items})}),{PRACTICE_DB:db,PRACTICE_B2B_IMPORT_TOKEN:key});
 }catch{return json(503,{error:'Temporarily unavailable'});}
}
