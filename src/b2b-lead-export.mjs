// Read side for B2B leads, used by the coffee-invite job. Uses its own token
// (PRACTICE_B2B_READ_TOKEN) so the write-only import token never gains read access.
const json=(status,body,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const enc=new TextEncoder();
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function sameSecret(a,b){
 const digest=x=>crypto.subtle.digest('SHA-256',enc.encode(x));
 const [left,right]=await Promise.all([digest(a),digest(b)]);
 let diff=0;
 const l=new Uint8Array(left),r=new Uint8Array(right);
 for(let i=0;i<l.length;i++)diff|=l[i]^r[i];
 return diff===0;
}
async function authorize(req,env){
 const raw=env.PRACTICE_B2B_READ_TOKEN;
 const key=typeof raw==='string'?raw.trim():'';
 if(!/^[a-f0-9]{64}$/.test(key)||!env.PRACTICE_DB)return json(503,{error:'Not configured'});
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(auth)||!await sameSecret(auth.slice(7),key))return json(401,{error:'Unauthorized'});
 return null;
}
// GET: B2B leads that still have stage "new" and a published email.
export async function exportB2BLeads(req,env){
 if(req.method!=='GET')return json(405,{error:'GET required'},{Allow:'GET'});
 const denied=await authorize(req,env);
 if(denied)return denied;
 const n=Number(new URL(req.url).searchParams.get('limit')||25);
 const limit=Number.isInteger(n)&&n>=1&&n<=50?n:25;
 try{
  const r=await env.PRACTICE_DB.prepare(`SELECT l.id,l.name,l.company,l.email,l.phone,l.created_at
   FROM practice_business_leads l
   LEFT JOIN practice_lead_pipeline_stages s ON s.segment='b2b' AND s.lead_id=l.id
   WHERE l.email<>'' AND COALESCE(s.stage,'new')='new'
   ORDER BY l.created_at,l.id LIMIT ?`).bind(limit).all();
  return json(200,{leads:r.results||[]});
 }catch{return json(503,{error:'Export temporarily unavailable'});}
}
// POST {ids:[...]}: move "new" leads to "contacted" so nobody is invited twice.
export async function markB2BContacted(req,env){
 if(req.method!=='POST')return json(405,{error:'POST required'},{Allow:'POST'});
 const denied=await authorize(req,env);
 if(denied)return denied;
 let data;
 try{data=await req.json();}catch{return json(400,{error:'Invalid JSON'});}
 const ids=data?.ids;
 if(!Array.isArray(ids)||!ids.length||ids.length>25||ids.some(x=>typeof x!=='string'||!UUID.test(x)))return json(400,{error:'Expected 1 to 25 lead ids'});
 try{
  const db=env.PRACTICE_DB;
  await db.batch(ids.map(id=>db.prepare(`INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision)
   SELECT 'b2b',l.id,'contacted',1 FROM practice_business_leads l WHERE l.id=?
   ON CONFLICT(segment,lead_id) DO UPDATE SET stage='contacted',revision=practice_lead_pipeline_stages.revision+1,updated_at=CURRENT_TIMESTAMP
   WHERE practice_lead_pipeline_stages.stage='new'`).bind(id)));
  return json(200,{ok:true,requested:ids.length});
 }catch{return json(503,{error:'Update temporarily unavailable'});}
}
