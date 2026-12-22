import {defineRead} from "./db-reads.mjs";
import {safeAdminPost} from "./admin-action-forms.mjs";
import {dashboardDay} from "./admin-dashboard-data.mjs";

export const revenueActionsPath="/admin/api/revenue-actions";
export const revenueActionTypes=Object.freeze({
 call:"Calls",text:"Texts",email:"Emails",dm:"DMs",social:"Social touches",stage:"Stage moves",other:"Other"
});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const ready=new WeakMap();
export async function ensureRevenueActions(db){
 if(!ready.has(db))ready.set(db,db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS practice_revenue_actions (id TEXT PRIMARY KEY, category TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100), source TEXT NOT NULL CHECK(source IN ('manual','stage')), at INTEGER NOT NULL)"),
  db.prepare("CREATE INDEX IF NOT EXISTS practice_revenue_actions_at ON practice_revenue_actions(at)")
 ]).catch(err=>{ready.delete(db);throw err;}));
 await ready.get(db);
}
// Batch directly after an explicit outreach or owner stage write.
export function stageRevenueReceipt(db,now=Date.now()){
 return db.prepare("INSERT INTO practice_revenue_actions(id,category,quantity,source,at) SELECT ?,'stage',1,'stage',? WHERE changes()=1").bind(crypto.randomUUID(),now);
}
// The API update batch still returns its regular update count. Credit only a
// real transition into a stage that means a DM was already sent.
export function instagramOutreachReceipt(db,handle,stage,now=Date.now()){
 return db.prepare("INSERT INTO practice_revenue_actions(id,category,quantity,source,at) SELECT ?,'dm',1,'stage',? WHERE EXISTS(SELECT 1 FROM practice_instagram_leads WHERE handle=? AND stage<>?)")
  .bind(crypto.randomUUID(),now,handle,stage);
}

// One event definition and one time-window rule for the daily counter and all history ranges.
async function readActionRange(db,tables,start,end,includeIdentity=false){
 const parts=[],args=[];
 const add=(table,select,identity,where,values)=>{if(tables.has(table)){parts.push("SELECT "+select+","+(includeIdentity?identity:"NULL")+" AS person FROM "+table+" WHERE "+where);args.push(...values);}};
 add("practice_revenue_actions","category,quantity","NULL","at>=? AND at<?",[start,end]);
 add("practice_communications","CASE channel WHEN 'sms' THEN 'text' ELSE channel END,1","kind||':'||contact_id",`created_at>=? AND created_at<? AND ${tables.has("practice_appointment_reminder_receipts")?"NOT EXISTS(SELECT 1 FROM practice_appointment_reminder_receipts r WHERE r.id=practice_communications.id) AND":""}
 ((channel='email' AND status='accepted' ${tables.has("practice_confirmation_resends")?"AND NOT EXISTS(SELECT 1 FROM practice_confirmation_resends r WHERE r.id=practice_communications.id)":""}) OR
 (channel='sms' AND status IN ('accepted','sent','delivered') AND COALESCE(subject,'')<>'Booking confirmation') OR
 (channel='call' AND provider_id GLOB 'CA*' AND status IN ('initiated','ringing','in-progress','completed','busy','no-answer','canceled')))`,[start,end]);
 add("practice_lead_touches","channel,1","kind||':'||lead_id","unixepoch(at)>=? AND unixepoch(at)<? AND channel IN ('call','text','email','dm')",[start/1000,end/1000]);
 add("practice_lead_social_receipts","CASE WHEN task GLOB 'comment-*' THEN 'social' ELSE 'dm' END,1","kind||':'||lead_id","unixepoch(at)>=? AND unixepoch(at)<?",[start/1000,end/1000]);
 const breakdown=Object.fromEntries(Object.keys(revenueActionTypes).map(k=>[k,0]));
 let knownContacts=0,unattributed=0;
 if(parts.length){
  const {results=[]}=await db.prepare("WITH events(category,quantity,person) AS ("+parts.join(" UNION ALL ")+") SELECT category,SUM(quantity) n,0 known,0 unlinked FROM events GROUP BY category UNION ALL SELECT '__summary',0,COUNT(DISTINCT person),COALESCE(SUM(CASE WHEN person IS NULL THEN quantity ELSE 0 END),0) FROM events").bind(...args).all();
  for(const r of results){if(r.category==="__summary"){knownContacts=Number(r.known);unattributed=Number(r.unlinked);}else if(Object.hasOwn(breakdown,r.category))breakdown[r.category]=Number(r.n);}
 }
 return {total:Object.values(breakdown).reduce((a,b)=>a+b,0),breakdown,knownContacts,unattributed};
}
const todayRead=defineRead("revenue-today",["practice_revenue_actions","practice_communications","practice_lead_touches","practice_lead_social_receipts","practice_confirmation_resends","practice_appointment_reminder_receipts"]);
export const readRevenueActions=(db,now=Date.now())=>todayRead(db,()=>loadRevenueActions(db,now),{tag:dashboardDay(now).day});
async function loadRevenueActions(db,now){
 const {day,start,end}=dashboardDay(now);
 const tables=new Set((await db.prepare(`SELECT name FROM sqlite_schema WHERE type='table' AND name IN
 ('practice_revenue_actions','practice_communications','practice_lead_touches','practice_lead_social_receipts','practice_confirmation_resends','practice_appointment_reminder_receipts')`).all()).results.map(r=>r.name));
 const {total,breakdown}=await readActionRange(db,tables,start,end);
 return {day,goal:100,total,breakdown};
}
// Historical aggregate of the same receipts behind today's counter.
// Identity is a CRM record key, not an inferred unique human across pipelines.
export async function readRevenueHistory(db,period="30",now=Date.now(),loadCash){
 const days={today:1,"7":7,"30":30,"90":90,all:null};
 if(!Object.hasOwn(days,period))throw new RangeError("Invalid history period");
 const today=dashboardDay(now),date=Date.parse(today.day+"T12:00:00Z");
 const start=days[period]===null?0:dashboardDay(date-(days[period]-1)*86400000).start;
 const end=today.end;
 const tables=new Set((await db.prepare(`SELECT name FROM sqlite_schema WHERE type='table' AND name IN
 ('practice_revenue_actions','practice_communications','practice_lead_touches','practice_lead_social_receipts','practice_confirmation_resends','practice_appointment_reminder_receipts','practice_manual_visits','practice_manual_visit_type_origin','practice_bookings','practice_payments','purchases','practice_credit_topups','practice_appointment_checkouts')`).all()).results.map(r=>r.name));
 const {total,breakdown,knownContacts,unattributed}=await readActionRange(db,tables,start,end,true);
 let freeBookings=null,freeCanceled=null,manualBookings=null,manualCanceled=null,paidBookings=null,paidCanceled=null,packagesSold=null,packageVisitBookings=null,verifiedPaidBookings=null,manualPaidBookings=0,paidManualNonIntroBookings=0;
 if(tables.has("practice_manual_visits")){
  const columns=new Set((await db.prepare("PRAGMA table_info(practice_manual_visits)").all()).results.map(r=>r.name));
  if(["duration_minutes","package_id","booked_at","state","cancelled_at"].every(c=>columns.has(c))){
   const paidManual=tables.has("practice_appointment_checkouts")?"EXISTS(SELECT 1 FROM practice_appointment_checkouts a WHERE a.visit_id=practice_manual_visits.id AND a.status='paid' AND a.amount_cents>0)":"0";
   const introOrigin=tables.has("practice_manual_visit_type_origin")?`EXISTS(SELECT 1 FROM practice_manual_visit_type_origin o WHERE o.visit_id=practice_manual_visits.id AND o.original_minutes=30)`:"0";
   const upgradeColumn=tables.has("practice_appointment_checkouts")&&(await db.prepare("PRAGMA table_info(practice_appointment_checkouts)").all()).results.some(c=>c.name==="upgrade_minutes");
   const exactIntroUpgrade=upgradeColumn?`EXISTS(SELECT 1 FROM practice_appointment_checkouts a WHERE a.visit_id=practice_manual_visits.id AND ((a.upgrade_minutes=60 AND a.amount_cents IN (7500,17500)) OR (a.upgrade_minutes=90 AND a.amount_cents IN (15000,25000))))`:"0";
   const freeManual=`package_id IS NULL AND (${introOrigin} OR (duration_minutes=30 AND (NOT (${paidManual}) OR ${exactIntroUpgrade})))`;
   const row=await db.prepare(`SELECT COUNT(*) n,
    COALESCE(SUM(CASE WHEN cancelled_at IS NOT NULL OR state<>'confirmed' THEN 1 ELSE 0 END),0) canceled,
    COALESCE(SUM(CASE WHEN (${freeManual}) THEN 1 ELSE 0 END),0) free,
    COALESCE(SUM(CASE WHEN package_id IS NOT NULL THEN 1 ELSE 0 END),0) package_visits,
    COALESCE(SUM(CASE WHEN (${freeManual}) AND (cancelled_at IS NOT NULL OR state<>'confirmed') THEN 1 ELSE 0 END),0) free_canceled,
    COALESCE(SUM(CASE WHEN package_id IS NULL AND NOT (${freeManual}) AND (${paidManual}) THEN 1 ELSE 0 END),0) paid_non_intro
    FROM practice_manual_visits WHERE state IN ('confirmed','released') AND unixepoch(booked_at)>=? AND unixepoch(booked_at)<?`).bind(start/1000,end/1000).first();
   manualBookings=Number(row.n);manualCanceled=Number(row.canceled);freeBookings=Number(row.free);freeCanceled=Number(row.free_canceled);packageVisitBookings=Number(row.package_visits);paidManualNonIntroBookings=Number(row.paid_non_intro);
   // A checkout paid after a free appointment can post on a different day.
   // Report its paid milestone on the receipt date, without rewriting the intro or adding an appointment.
   if(tables.has("practice_appointment_checkouts")){
    const paid=await db.prepare(`SELECT COUNT(*) n FROM practice_appointment_checkouts a
     JOIN practice_manual_visits v ON v.id=a.visit_id
     WHERE a.status='paid' AND a.amount_cents>0 AND v.state IN ('confirmed','released')
     AND v.booked_at IS NOT NULL AND v.package_id IS NULL AND unixepoch(a.paid_at)>=? AND unixepoch(a.paid_at)<?`).bind(start/1000,end/1000).first();
    manualPaidBookings=Number(paid.n);
   }
  }
 }else{manualBookings=manualCanceled=freeBookings=freeCanceled=packageVisitBookings=0;}
 if(tables.has("practice_bookings")){
  const columns=new Set((await db.prepare("PRAGMA table_info(practice_bookings)").all()).results.map(r=>r.name));
  if(["calendar_status","created_at","cancelled_at"].every(c=>columns.has(c))){
   const row=await db.prepare(`SELECT COUNT(*) n,COALESCE(SUM(CASE WHEN cancelled_at IS NOT NULL THEN 1 ELSE 0 END),0) canceled
    FROM practice_bookings WHERE calendar_status='confirmed' AND unixepoch(created_at)>=? AND unixepoch(created_at)<?`).bind(start/1000,end/1000).first();
   paidBookings=Number(row.n);paidCanceled=Number(row.canceled);
   if(tables.has("practice_payments")){
    const paid=await db.prepare(`SELECT COUNT(*) n FROM practice_bookings b WHERE b.calendar_status='confirmed' AND unixepoch(b.created_at)>=? AND unixepoch(b.created_at)<? AND EXISTS(SELECT 1 FROM practice_payments q WHERE q.booking_id=b.id AND q.amount_cents>0)`).bind(start/1000,end/1000).first();
    verifiedPaidBookings=Number(paid.n);
   }
  }
 }else{paidBookings=paidCanceled=verifiedPaidBookings=0;}
 if(["practice_bookings","practice_payments","purchases"].every(t=>tables.has(t))){
  const row=await db.prepare(`SELECT COUNT(DISTINCT p.id) n FROM purchases p JOIN practice_bookings b ON b.purchase_id=p.id
    JOIN practice_payments q ON q.booking_id=b.id WHERE p.sessions>1 AND q.amount_cents>0 AND unixepoch(q.paid_at)>=? AND unixepoch(q.paid_at)<?`).bind(start/1000,end/1000).first();
  packagesSold=Number(row.n);
 }else{packagesSold=0;}
 if(tables.has("practice_credit_topups")){
  const row=await db.prepare(`SELECT COUNT(*) n FROM practice_credit_topups t JOIN purchases p ON p.id=t.purchase_id
    WHERE p.sessions>1 AND t.state='active' AND unixepoch(t.paid_at)>=? AND unixepoch(t.paid_at)<?`).bind(start/1000,end/1000).first();
  packagesSold+=Number(row.n);
 }
 let cashCents=null;
 if(loadCash)try{const cash=await loadCash({start,end});if(cash?.status==="ready"&&Number.isSafeInteger(cash.cashCents))cashCents=cash.cashCents;}catch{}
 const appointmentsBooked=manualBookings===null||paidBookings===null?null:manualBookings+paidBookings;
 const appointmentsCanceled=manualCanceled===null||paidCanceled===null?null:manualCanceled+paidCanceled;
 const otherBookings=[appointmentsBooked,freeBookings,verifiedPaidBookings,packageVisitBookings].every(Number.isSafeInteger)?Math.max(0,appointmentsBooked-freeBookings-verifiedPaidBookings-paidManualNonIntroBookings-packageVisitBookings):null;
 if(verifiedPaidBookings!==null)verifiedPaidBookings+=manualPaidBookings;
 return {period,from:days[period]===null?null:dashboardDay(start+12*3600000).day,through:today.day,total,breakdown,knownContacts,unattributed,freeBookings,freeCanceled,appointmentsBooked,appointmentsCanceled,verifiedPaidBookings,packageVisitBookings,otherBookings,packagesSold,cashCents};
}

export async function revenueActionsApi(req,db,origin,now=Date.now(),loadCash){
 if(!db)return reply({error:"Revenue actions are unavailable."},503);
 if(req.method==="GET"){
  const period=new URL(req.url).searchParams.get("history");
  if(period!==null){if(!["today","7","30","90","all"].includes(period))return reply({error:"Choose a valid date range."},400);return reply(await readRevenueHistory(db,period,now,loadCash));}
  return reply(await readRevenueActions(db,now));
 }
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>1024)return reply({error:"Not allowed."},403);
 const raw=await req.text();
 if(raw.length>1024)return reply({error:"Invalid action."},400);
 const f=new URLSearchParams(raw),id=f.get("id"),category=f.get("category"),quantity=f.get("quantity");
 if(!UUID.test(id||"")||!Object.hasOwn(revenueActionTypes,category)||!/^(?:[1-9][0-9]?|100)$/.test(quantity||""))
  return reply({error:"Choose an action and a count from 1 to 100."},400);
 await ensureRevenueActions(db);
 await db.prepare("INSERT INTO practice_revenue_actions(id,category,quantity,source,at) VALUES(?,?,?,'manual',?) ON CONFLICT(id) DO NOTHING").bind(id,category,Number(quantity),now).run();
 return reply(await readRevenueActions(db,now));
}

