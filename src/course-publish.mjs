// Draft and published are separate copies. Everything the owner, an upload or Claude changes is a
// draft. Publishing a week copies it to `live`, and clients are only ever shown `live`.
import {loadEvery,readRecord,writeRecord} from "./job-record-store.mjs";
import {WEEK_TEXT,WEEKS,weekItems} from "./course-plan.mjs";
import {ITEM,WEEK} from "./course-media.mjs";
import {log,ensurePortalTables} from "./portal-store.mjs";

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
// What the Publish button would do for one week. A guess waiting for a check is never published.
export function weekStatus(items,text,id){
 const here=weekItems(items,id).filter(x=>!x.unsure),pending=here.filter(x=>itemState(x)!=="published"),live=Boolean(text?.live);
 return {live,pending:pending.length,changed:!live||text.live!==weekCopy(text)||pending.length>0,count:here.length};
}
export async function publishWeek(db,id,now){
 const w=WEEKS.find(w=>w.id===id);if(!w)return {error:{status:400,message:"Unknown week."}};
 const [items,text]=await Promise.all([loadEvery(db,ITEM),readRecord(db,WEEK,id)]);
 const pending=weekItems(items,id).filter(x=>!x.unsure&&itemState(x)!=="published");
 await ensurePortalTables(db);
 // The replaced copies stay in the history, so nothing published is ever lost.
 await log(db,"week:"+id,"published",{before:text?.live||"",items:pending.map(x=>[x.key,x.live||""])},now).run();
 for(const x of pending)await writeRecord(db,ITEM,x.key,{live:itemCopy(x)});
 await writeRecord(db,WEEK,id,{live:weekCopy(text)});
 return {published:pending.length};
}
export async function hideWeek(db,id,now){
 const text=await readRecord(db,WEEK,id);if(!text?.live)return {error:{status:404,message:"That week isn’t published."}};
 await ensurePortalTables(db);
 const items=(await loadEvery(db,ITEM)).filter(x=>x.live&&JSON.parse(x.live).lesson_id===id);
 await log(db,"week:"+id,"hidden",{before:text.live,items:items.map(x=>[x.key,x.live])},now).run();
 for(const x of items)await writeRecord(db,ITEM,x.key,{live:null});
 await writeRecord(db,WEEK,id,{live:null});
 return {};
}
