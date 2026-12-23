// Read-only projection for the B2C board. A conversation is a real received
// message, not a sent text, delivery receipt, payment, or a credit import.
import {dialPhone} from "./admin-communications.mjs";

const rowsOf=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const contactKey=(email,phone)=>{
 const address=String(email||"").trim().toLowerCase(), number=dialPhone(phone);
 return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)&&number?JSON.stringify([address,number]):"";
};
const stageTime=stamp=>{
 if(!stamp)return 0;
 // The pipeline records CURRENT_TIMESTAMP to whole seconds (UTC). An explicit
 // move takes precedence over every message known when that second was saved.
 const raw=String(stamp).replace(" ","T"),parsed=Date.parse(/Z|[+-]\d\d:\d\d$/.test(raw)?raw:raw+"Z");
 return Number.isFinite(parsed)?parsed+(/\.\d+/.test(raw)?0:999):0;
};
const batches=async(db,table,ids,read)=>{
 const all=[];
 for(let i=0;i<ids.length;i+=75){
  const part=ids.slice(i,i+75), q=part.map(()=>"?").join(",");
  all.push(...await rowsOf(db,read(table,q),...part));
 }
 return all;
};
const replySql=(kind,marks)=>`SELECT contact_id,MAX(created_at) AS received_at FROM practice_communications
 WHERE kind='${kind}' AND contact_id IN (${marks}) AND status='received'
 AND ((channel='sms' AND id LIKE 'inbound-%' AND trim(COALESCE(body,''))<>''
       AND lower(trim(body)) NOT IN ('stop','stopall','unsubscribe','cancel','end','quit','revoke','optout','help','start','unstop'))
      OR (channel='email' AND id LIKE 'gmail-%'))
 GROUP BY contact_id`;

export async function projectB2cEngagement(db,groups){
 if(!groups.length)return groups;
 const tables=new Set((await rowsOf(db,`SELECT name FROM sqlite_schema WHERE type='table'
  AND name IN ('practice_communications','practice_contact_sms_consent','clients','practice_client_phones')`)).map(r=>r.name));
 if(!tables.has("practice_communications"))return groups;
 const candidates=groups.filter(row=>["new","past","contacted"].includes(row.stage)
  && !["Paid","Checkout created"].includes(row.status));
 if(!candidates.length)return groups;
 const ids=Array.from(new Set(candidates.flatMap(r=>(r.activity||[r]).map(a=>a.id))));
 const replies=new Map((await batches(db,"b2c",ids,replySql)).map(r=>[r.contact_id,Number(r.received_at)]));
 // Imported accounts can have the exact same email and phone as a former
 // lead. Only that verified pair (not a similar name or shared number) can
 // surface a reply stored on the client account instead of its lead copy.
 const keys=new Set(candidates.map(r=>contactKey(r.email,r.phone)).filter(Boolean));
 const clientByKey=new Map();
 if(keys.size&&tables.has("clients")&&tables.has("practice_client_phones")){
  const emails=Array.from(new Set(candidates.map(r=>String(r.email||"").trim().toLowerCase()).filter(Boolean)));
  const matches=await batches(db,"clients",emails,(_kind,marks)=>`SELECT c.id,c.email,ph.phone FROM clients c
   JOIN practice_client_phones ph ON ph.client_id=c.id WHERE lower(trim(c.email)) IN (${marks})`);
  for(const r of matches){
   const key=contactKey(r.email,r.phone);
   if(!keys.has(key))continue;
   // Ambiguous matches remain separate.
   if(clientByKey.has(key))clientByKey.set(key,null);else clientByKey.set(key,r.id);
  }
 }
 const clientReplies=new Map((await batches(db,"client",Array.from(new Set([...clientByKey.values()].filter(Boolean))),replySql)).map(r=>[r.contact_id,Number(r.received_at)]));
 const phones=Array.from(new Set(candidates.map(r=>dialPhone(r.phone)).filter(Boolean)));
 const blocked=new Set(tables.has("practice_contact_sms_consent")?(await batches(db,"consent",phones,(_table,marks)=>`SELECT phone FROM practice_contact_sms_consent WHERE phone IN (${marks}) AND revoked_at IS NOT NULL`)).map(r=>r.phone):[]);
 const candidateIds=new Set(candidates.map(r=>r.id));
 return groups.map(row=>{
  if(!candidateIds.has(row.id)||blocked.has(dialPhone(row.phone)))return row;
  const received=Math.max(0,...(row.activity||[row]).map(a=>replies.get(a.id)||0),
   clientReplies.get(clientByKey.get(contactKey(row.email,row.phone)))||0);
  const explicitMove=Math.max(0,...(row.activity||[row]).map(a=>stageTime(a.stageUpdated)));
  return received>explicitMove?{...row,stage:"engaged",b2cReply:true}:row;
 });
}
