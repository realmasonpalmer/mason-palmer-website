// Contact log per lead: every DM, call, text and email. Site emails, calls and
// texts come from practice_communications; DMs and off-site touches are logged
// here only after the owner explicitly taps a "Log" button. Owner-only routes.
import {safeAdminPost} from "./admin-action-forms.mjs";
import {ensureInstagramTables} from "./instagram-leads.mjs";
const KINDS=["b2b","b2c","instagram"],CHANNELS=["dm","call","text","email"];
const SOCIAL_TASKS=Object.freeze({
 dm:"DM completed",followup:"Follow-up DM completed",reply:"Reply completed",
 "comment-1":"Comment 1 completed","comment-2":"Comment 2 completed"
});
const SLOT_TASK=/^slot-(\d{13})$/;
const ID=/^[A-Za-z0-9._-]{1,128}$/;
const j=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const ready=new WeakMap();
async function ensure(db){
 if(!ready.has(db))ready.set(db,db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS practice_lead_touches (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, lead_id TEXT NOT NULL, channel TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))"),
  db.prepare("CREATE INDEX IF NOT EXISTS practice_lead_touches_lead ON practice_lead_touches(kind,lead_id,at)"),
  db.prepare("CREATE TABLE IF NOT EXISTS practice_lead_social_receipts (kind TEXT NOT NULL, lead_id TEXT NOT NULL, task TEXT NOT NULL, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), PRIMARY KEY (kind,lead_id,task))")]).catch(err=>{ready.delete(db);throw err;}));
 return ready.get(db);
}
const iso=n=>new Date(Number(n)>1e12?Number(n):Number(n)*1000).toISOString();
export async function leadLog(db,kind,id){
 await ensure(db);
 const {results:touches=[]}=await db.prepare("SELECT channel,note,at FROM practice_lead_touches WHERE kind=? AND lead_id=? ORDER BY at DESC LIMIT 200").bind(kind,id).all();
 let site=[];
 if(kind==="instagram"){
  try{site=((await db.prepare("SELECT body,received_at FROM practice_instagram_inbound_sms WHERE handle=? ORDER BY received_at DESC,sid DESC LIMIT 200").bind(id).all()).results||[]).map(r=>({channel:"text",note:"Incoming · "+r.body,at:iso(r.received_at)}));}catch{}
 }else{
  try{site=((await db.prepare("SELECT channel,subject,body,status,created_at FROM practice_communications WHERE kind=? AND contact_id=? ORDER BY created_at DESC LIMIT 200").bind(kind,id).all()).results||[])
   .map(r=>({channel:r.channel==="sms"?"text":r.channel,note:r.status==="received"?["Incoming",r.subject,r.body].filter(Boolean).join(" · "):[r.subject,r.status].filter(Boolean).join(" · ")+" (sent from site)",at:iso(r.created_at)}));}catch{}
 }
 const {results:receipts=[]}=await db.prepare("SELECT task,at FROM practice_lead_social_receipts WHERE kind=? AND lead_id=? ORDER BY at,task").bind(kind,id).all();
 const manual=receipts.map(({task,at})=>({channel:task.startsWith("comment-")?"comment":"dm",note:SOCIAL_TASKS[task]||(SLOT_TASK.test(task)?"Opening invite completed":""),at,task}));
 const log=[...touches,...site,...manual].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
 const counts=Object.fromEntries(CHANNELS.map(c=>[c,log.filter(x=>x.channel===c).length]));
 return {counts,total:log.length,log,completedTasks:receipts.map(r=>r.task)};
}
export async function leadLogApi(req,env,origin){
 const db=env.PRACTICE_DB;if(!db)return j({error:"Unavailable"},503);
 const u=new URL(req.url);
 if(req.method==="GET"){
  const kind=u.searchParams.get("kind"),id=u.searchParams.get("id")||"";
  if(!KINDS.includes(kind)||!ID.test(id))return j({error:"Bad lead"},400);
  return j(await leadLog(db,kind,id));
 }
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>2000)return j({error:"Not allowed"},403);
 const f=new URLSearchParams(await req.text());
 const kind=f.get("kind"),id=f.get("id")||"",channel=f.get("channel"),note=(f.get("note")||"").slice(0,200);
 if(f.get("action")==="social-complete"){
  const task=f.get("task");
  const slot=SLOT_TASK.exec(task||""), time=slot?Number(slot[1]):0;
  const validSlot=time>Date.now()-3*60*60*1000&&time<Date.now()+90*86400000&&time%1800000===0;
  if(!["b2c","instagram"].includes(kind)||!ID.test(id)||!Object.hasOwn(SOCIAL_TASKS,task)&&!validSlot)return j({error:"Bad social task"},400);
  if(kind==="instagram")await ensureInstagramTables(db);
  await ensure(db);
  const target=kind==="instagram"?"SELECT 1 FROM practice_instagram_leads WHERE handle=?":
   "SELECT 1 FROM practice_checkout_leads WHERE id=? AND entry_cta IN ('admin-facebook','admin-facebook-engaged')";
  const receipt=db.prepare("INSERT INTO practice_lead_social_receipts(kind,lead_id,task) SELECT ?,?,? WHERE EXISTS ("+target+") ON CONFLICT(kind,lead_id,task) DO NOTHING").bind(kind,id,task,id);
  // A manual first-DM completion also moves an early Instagram lead. Keep both
  // writes together, and never change stage on a replay or add a second credit.
  const [saved,moved]=kind==="instagram"&&task==="dm"?await db.batch([
   receipt,
   db.prepare("UPDATE practice_instagram_leads SET stage='dmed',updated_at=CURRENT_TIMESTAMP,last_touch_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE handle=? AND stage IN ('new','liked','commented') AND changes()=1").bind(id),
   db.prepare("INSERT INTO practice_instagram_lead_events(handle,stage) SELECT ?,'dmed' WHERE changes()=1").bind(id)
  ]):[await receipt.run()];
  const completed=Number(saved.meta?.changes)===1;
  if(!completed&&!(await db.prepare(target).bind(id).first()))return j({error:"Lead not found"},404);
  return j({...await leadLog(db,kind,id),completed,...(Number(moved?.meta?.changes)===1?{movedToContacted:true}:{})});
 }
 if(f.get("action")==="contact"){
  // Add or fix a phone number or email the owner found.
  const email=(f.get("email")||"").trim().toLowerCase(),phone=(f.get("phone")||"").trim();
  if(!KINDS.includes(kind)||!ID.test(id)||(email&&!/^[^\s@<>,;]{1,64}@[^\s@<>,;]{1,190}\.[^\s@<>,;]{2,}$/.test(email))||(phone&&!/^[0-9+(). -]{7,30}$/.test(phone))||(!email&&!phone))return j({error:"Check the phone or email"},400);
  if(kind==="instagram")await ensureInstagramTables(db);
  const table=kind==="b2b"?"practice_business_leads":kind==="b2c"?"practice_checkout_leads":"practice_instagram_leads",col=kind==="instagram"?"handle":"id";
  const sets=[],args=[];
  if(email){sets.push("email=?");args.push(email);}
  if(phone){sets.push("phone=?");args.push(phone);}
  const r=await db.prepare(`UPDATE ${table} SET ${sets.join(",")} WHERE ${col}=?`).bind(...args,id).run();
  return Number(r.meta?.changes)===1?j({ok:true}):j({error:"Lead not found"},404);
 }
 if(!KINDS.includes(kind)||!ID.test(id)||!CHANNELS.includes(channel))return j({error:"Bad touch"},400);
 await ensure(db);
 await db.prepare("INSERT INTO practice_lead_touches(kind,lead_id,channel,note) VALUES(?,?,?,?)").bind(kind,id,channel,note).run();
 return j(await leadLog(db,kind,id));
}
