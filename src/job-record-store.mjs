// Storage for practice_job_records. Every write is one SQL statement that merges at
// commit time, so a status change and a tagging run that overlap both survive.
import {CURRICULUM_FIELDS,OWNER_FIELDS,PLACEMENT_FIELDS} from "./content-curriculum.mjs";

const ready=new WeakMap();
export async function ensureRecordTables(db){
 if(!ready.has(db))ready.set(db,db.batch([db.prepare("CREATE TABLE IF NOT EXISTS practice_job_records (kind TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(kind,key))")]).catch(err=>{ready.delete(db);throw err;}));
 return ready.get(db);
}
// A fingerprint of the saved content, so conflict checks need no new column
// and still notice writes from callers that know nothing about revisions.
export async function revisionOf(data){
 const d=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data)));
 return Array.from(d.slice(0,12),b=>b.toString(16).padStart(2,"0")).join("");
}
const fromRow=r=>({...JSON.parse(r.data),key:r.key,created_at:r.created_at,updated_at:r.updated_at});
const encodeCursor=r=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([r.created_at,r.key])))).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
export function decodeCursor(value){
 try{
  const x=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))));
  return Array.isArray(x)&&x.length===2&&x.every(v=>typeof v==="string")?x:null;
 }catch{return null;}
}
// Newest first. Offset still works; a cursor stays put while new records arrive.
export async function pageRecords(db,kind,{key,status,limit=500,offset=0,cursor=null,total=true}={}){
 const where=["kind=?"],args=[kind];
 if(key){where.push("key=?");args.push(key);}
 if(status){where.push("json_extract(data,'$.status')=?");args.push(status);}
 const count=total?Number((await db.prepare("SELECT COUNT(*) n FROM practice_job_records WHERE "+where.join(" AND ")).bind(...args).all()).results?.[0]?.n||0):null;
 if(cursor){where.push("(created_at<? OR (created_at=? AND key<?))");args.push(cursor[0],cursor[0],cursor[1]);}
 const {results=[]}=await db.prepare("SELECT key,data,created_at,updated_at FROM practice_job_records WHERE "+where.join(" AND ")+" ORDER BY created_at DESC,key DESC LIMIT ? OFFSET ?").bind(...args,limit+1,cursor?0:offset).all();
 const rows=results.slice(0,limit);
 return {rows,total:count,next:results.length>limit?encodeCursor(rows.at(-1)):null};
}
export async function loadEvery(db,kind){
 const out=[];
 for(let cursor=null;;){
  const {rows,next}=await pageRecords(db,kind,{cursor,total:false});
  for(const r of rows)out.push({...fromRow(r),raw:r.data});
  if(!next)return out;
  cursor=decodeCursor(next);
 }
}
export async function readRecord(db,kind,key){
 const {results=[]}=await db.prepare("SELECT key,data,created_at,updated_at FROM practice_job_records WHERE kind=? AND key=?").bind(kind,key).all();
 return results[0]?{...fromRow(results[0]),raw:results[0].data}:null;
}
export const publicRow=async r=>({...fromRow(r),record_revision:await revisionOf(r.data)});

const without=(fields,names)=>Object.fromEntries(Object.entries(fields).filter(([k])=>!names.includes(k)));
const paths=names=>names.map(n=>"'$."+n+"'").join(",");
// Merges fields into a record. A null removes that field.
//  revision  only write if the record still has this revision ("new": only if absent)
//  job       a scheduled job is writing: a locked mapping, or an older record that was
//            never classified (unless backfill), keeps its curriculum fields as they are
// Returns {ok,data,revision} or {ok:false,conflict:true,current}.
export async function writeRecord(db,kind,key,fields,{revision,job=false,backfill=false}={}){
 const fresh=JSON.stringify(Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==null)));
 const patch=JSON.stringify(fields),args=[];
 let merged="json_patch(practice_job_records.data,?)";
 if(job&&CURRICULUM_FIELDS.some(k=>k in fields)){
  // Placement moves as a unit, so a new method can never keep an old slot.
  const base=PLACEMENT_FIELDS.some(k=>k in fields)?"json_remove(practice_job_records.data,"+paths(PLACEMENT_FIELDS)+")":"practice_job_records.data";
  merged="CASE WHEN json_extract(practice_job_records.data,'$.mapping_locked')=1"+(backfill?"":" OR json_extract(practice_job_records.data,'$.curriculum_version') IS NULL")
   +" THEN json_patch(practice_job_records.data,?) ELSE json_patch("+base+",?) END";
  args.push(JSON.stringify(without(fields,CURRICULUM_FIELDS)),patch);
 }else args.push(patch);
 const done=async data=>({ok:true,data:JSON.parse(data),revision:await revisionOf(data)});
 const conflict=async()=>({ok:false,conflict:true,current:await readRecord(db,kind,key)});
 if(revision==="new"){
  const {results=[]}=await db.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?) ON CONFLICT(kind,key) DO NOTHING RETURNING data").bind(kind,key,fresh).all();
  return results[0]?done(results[0].data):conflict();
 }
 if(revision!==undefined){
  const row=await readRecord(db,kind,key);
  if(!row||await revisionOf(row.raw)!==revision)return {ok:false,conflict:true,current:row};
  // The WHERE compares the full saved text, so a write landing in between still loses nothing.
  const {results=[]}=await db.prepare("UPDATE practice_job_records SET data="+merged+",updated_at=CURRENT_TIMESTAMP WHERE kind=? AND key=? AND data=? RETURNING data").bind(...args,kind,key,row.raw).all();
  return results[0]?done(results[0].data):conflict();
 }
 const {results=[]}=await db.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?) ON CONFLICT(kind,key) DO UPDATE SET data="+merged+",updated_at=CURRENT_TIMESTAMP RETURNING data").bind(kind,key,fresh,...args).all();
 return done(results[0].data);
}
export const splitJobFields=(fields,allowCurriculum)=>{
 const kept=without(fields,allowCurriculum?OWNER_FIELDS:[...OWNER_FIELDS,...CURRICULUM_FIELDS]);
 return {kept,dropped:Object.keys(fields).filter(k=>!(k in kept))};
};
