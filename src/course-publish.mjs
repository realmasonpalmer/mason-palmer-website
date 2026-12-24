// Draft and published are separate copies. Everything the owner, an upload or Claude changes is a
// draft. Publishing a week copies it to `live`, and clients are only ever shown `live`.
import {loadEvery,readRecord,writeRecord} from "./job-record-store.mjs";
import {WEEK_TEXT,WEEKS,weekItems} from "./course-plan.mjs";
import {ITEM,WEEK} from "./course-media.mjs";
import {log,readLog,ensurePortalTables} from "./portal-store.mjs";

const SHOWN=["media","media_id","youtube","title","description","role","program_id","pillar","sub_pillar","week_number","lesson_id","slot_id","position","duration","files"];
const pick=(x,names)=>JSON.stringify(Object.fromEntries(names.filter(k=>(x?.[k]??null)!==null).map(k=>[k,x[k]])));
export const itemCopy=x=>pick(x,SHOWN);
export const weekCopy=x=>pick(x,Object.keys(WEEK_TEXT));
export const itemState=x=>!x.live?"draft":x.live===itemCopy(x)?"published":"changed";
export const filesOf=x=>{try{const f=JSON.parse(x?.files||"[]");return Array.isArray(f)?f:[];}catch{return [];}};
const live=x=>({...JSON.parse(x.live),key:x.key,created_at:x.created_at,state:"placed"});
export const liveItems=items=>items.filter(x=>x.live&&x.state!=="removed").map(live);
export const liveWeeks=weeks=>new Map(weeks.filter(w=>w.live).map(w=>[w.key,JSON.parse(w.live)]));
export async function loadLive(db){
 const [items,weeks]=await Promise.all([loadEvery(db,ITEM),loadEvery(db,WEEK)]);
 return {items:liveItems(items),texts:liveWeeks(weeks)};
}
// Published in this week, but since moved somewhere else. Publishing this week again takes them out of it.
const placeOfLive=x=>x.live?JSON.parse(x.live).lesson_id:"";
const movedAway=(items,id)=>items.filter(x=>x.state!=="removed"&&x.lesson_id!==id&&placeOfLive(x)===id);
// What the Publish button would do for one week. A guess waiting for a check is never published.
export function weekStatus(items,text,id){
 const here=weekItems(items,id).filter(x=>!x.unsure),pending=here.filter(x=>itemState(x)!=="published"),live=Boolean(text?.live),leaving=movedAway(items,id).length;
 return {live,pending:pending.length,leaving,changed:!live||text.live!==weekCopy(text)||pending.length>0||leaving>0,count:here.length};
}
export async function publishWeek(db,id,now){
 const w=WEEKS.find(w=>w.id===id);if(!w)return {error:{status:400,message:"Unknown week."}};
 const [items,text]=await Promise.all([loadEvery(db,ITEM),readRecord(db,WEEK,id)]);
 const pending=weekItems(items,id).filter(x=>!x.unsure&&itemState(x)!=="published"),leaving=movedAway(items,id);
 const next=new Map(items.filter(x=>x.state!=="removed"&&placeOfLive(x)===id).map(x=>[x.key,x.live]));
 for(const x of leaving)next.delete(x.key);for(const x of pending)next.set(x.key,itemCopy(x));
 await ensurePortalTables(db);
 // Both sides are kept: what was replaced, and the whole week as it now stands, so it can be restored.
 await log(db,"week:"+id,"published",{before:text?.live||"",items:[...pending,...leaving].map(x=>[x.key,x.live||""]),after:{week:weekCopy(text),items:[...next]}},now).run();
 for(const x of pending)await writeRecord(db,ITEM,x.key,{live:itemCopy(x)});
 for(const x of leaving)await writeRecord(db,ITEM,x.key,{live:null});
 await writeRecord(db,WEEK,id,{live:weekCopy(text)});
 return {published:pending.length};
}
export async function hideWeek(db,id,now){
 const text=await readRecord(db,WEEK,id);if(!text?.live)return {error:{status:404,message:"That week isn’t published."}};
 await ensurePortalTables(db);
 const items=(await loadEvery(db,ITEM)).filter(x=>placeOfLive(x)===id);
 await log(db,"week:"+id,"hidden",{before:text.live,items:items.map(x=>[x.key,x.live])},now).run();
 for(const x of items)await writeRecord(db,ITEM,x.key,{live:null});
 await writeRecord(db,WEEK,id,{live:null});
 return {};
}

// ---------- earlier versions ----------
const whole=r=>r.action==="hidden"?{week:r.detail.before,items:r.detail.items}:r.detail?.after||null;
export async function weekVersions(db,id){
 if(!WEEKS.some(w=>w.id===id))return [];
 await ensurePortalTables(db);
 const seen=new Set(),out=[];
 for(const r of await readLog(db,"week:"+id,60)){
  const v=whole(r),is=v&&JSON.stringify([v.week,[...v.items].sort()]);
  if(!v||seen.has(is))continue;seen.add(is);
  let title="";try{title=JSON.parse(v.week).title||"";}catch{/* An untitled week. */}
  out.push({id:r.id,at_ms:r.at_ms,title,items:v.items.map(([,x])=>JSON.parse(x).title||"Untitled"),version:v});
 }
 return out;
}
// Puts back what clients saw. Drafts are left alone, so nothing Mason has written since is lost.
export async function restoreWeek(db,id,version,now){
 const v=(await weekVersions(db,id)).find(x=>x.id===version)?.version;if(!v)return {error:{status:404,message:"That version isn’t available any more."}};
 const [items,text]=await Promise.all([loadEvery(db,ITEM),readRecord(db,WEEK,id)]),by=new Map(items.map(x=>[x.key,x])),want=new Map();let skipped=0;
 // Something removed, or now published in another week, stays where Mason last put it.
 for(const [key,copy] of v.items){const x=by.get(key),at=x&&placeOfLive(x);if(!x||x.state==="removed"||at&&at!==id)skipped++;else want.set(key,copy);}
 const here=items.filter(x=>placeOfLive(x)===id),change=[...new Set([...here.map(x=>x.key),...want.keys()])].filter(k=>(by.get(k).live||"")!==(want.get(k)||""));
 await log(db,"week:"+id,"restored",{before:text?.live||"",items:change.map(k=>[k,by.get(k).live||""]),after:{week:v.week,items:[...want]}},now).run();
 for(const k of change)await writeRecord(db,ITEM,k,{live:want.get(k)||null});
 await writeRecord(db,WEEK,id,{live:v.week});
 return {skipped};
}
