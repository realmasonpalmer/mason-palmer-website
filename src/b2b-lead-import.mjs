import {parseBusinessLead} from './admin-lead-pipelines.mjs';
import {ensureRevenueActions,stageRevenueReceipt} from './admin-revenue-actions.mjs';
const json=(status,body,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const enc=new TextEncoder();
async function sameSecret(a,b){
 const digest=x=>crypto.subtle.digest('SHA-256',enc.encode(x));
 const [left,right]=await Promise.all([digest(a),digest(b)]);
 let diff=0;
 const l=new Uint8Array(left),r=new Uint8Array(right);
 for(let i=0;i<l.length;i++)diff|=l[i]^r[i];
 return diff===0;
}
const field=(v,max)=>typeof v==='string'&&v.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
function web(v){
 const s=field(v,750);
 if(!s)return s;
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')?u.href:null;}catch{return null;}
}
function parse(x){
 if(!x||Array.isArray(x)||typeof x!=='object')return null;
 const known=new Set(['name','company','email','phone','company_website','job_title','city','source_url','fit_reason','stage']);
 if(Object.keys(x).some(k=>!known.has(k))||(x.stage!==undefined&&!['new','contacted'].includes(x.stage)))return null;
 const lead=parseBusinessLead(x);
 const website=web(x.company_website??''), title=field(x.job_title??'',120), city=field(x.city??'',100);
 const source=web(x.source_url), fit=field(x.fit_reason,300);
 if(!lead||(!lead.email&&!lead.phone)||!source||!fit||[website,title,city].includes(null))return null;
 return {...lead,website,title,city,source,fit,contacted:x.stage==="contacted"};
}
async function boundedJSON(req){
 const limit=24_576;
 if(Number(req.headers.get('Content-Length'))>limit)return {error:413};
 const reader=req.body?.getReader();
 if(!reader)return {error:400};
 const buf=new Uint8Array(limit);
 let size=0;
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   if(size+value.length>limit){void reader.cancel().catch(()=>{});return {error:413};}
   buf.set(value,size);size+=value.length;
  }
  return {data:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,size)))};
 }catch{return {error:400};}
}
export async function importB2BLeads(req,env){
 if(req.method!=='POST')return json(405,{error:'POST required'},{Allow:'POST'});
 const rawKey=env.PRACTICE_B2B_IMPORT_TOKEN;
 const key=typeof rawKey==='string'?rawKey.trim():'';
 if(!/^[a-f0-9]{64}$/.test(key??'')||!env.PRACTICE_DB)return json(503,{error:'Import not configured'});
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(auth)||!await sameSecret(auth.slice(7),key))return json(401,{error:'Unauthorized'});
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return json(415,{error:'JSON required'});
 const {data,error}=await boundedJSON(req);
 if(error)return json(error,{error:'Invalid or oversized JSON'});
 if(!data||Object.keys(data).length!==1||!Array.isArray(data.leads)||!data.leads.length||data.leads.length>10)
  return json(400,{error:'Expected 1–10 leads'});
 const leads=data.leads.map(parse);
 const invalid=leads.flatMap((x,i)=>x?[]:[i+1]);
 if(invalid.length)return json(400,{error:'Invalid lead fields',rows:invalid});
 const db=env.PRACTICE_DB;
 try{
  const statements=[];
  if(leads.some(l=>l.contacted))await ensureRevenueActions(db);
  for(const l of leads){
   const id=crypto.randomUUID();
   statements.push(db.prepare(`INSERT INTO practice_business_leads(id,name,company,email,phone)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM practice_business_leads
    WHERE (?<>'' AND lower(trim(email))=?) OR (lower(trim(name))=lower(?) AND lower(trim(company))=lower(?)))`)
    .bind(id,l.name,l.company,l.email,l.phone,l.email,l.email,l.name,l.company));
   if(l.contacted){
    statements.push(db.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) SELECT 'b2b',?,'contacted',1 WHERE changes()=1").bind(id),stageRevenueReceipt(db));
   }
   statements.push(db.prepare(`INSERT INTO practice_business_lead_sources(lead_id,company_website,job_title,city,source_url,fit_reason)
    SELECT id,?,?,?,?,? FROM practice_business_leads WHERE id=?`).bind(l.website,l.title,l.city,l.source,l.fit,id));
  }
  await db.batch(statements);
  // No IDs, stored data, or duplicate signal: a submitter cannot look up a lead.
  return json(200,{ok:true,submitted:leads.length});
 }catch{return json(503,{error:'Import temporarily unavailable'});}
}
