// Private storage for the client portal: who has access, sign-in links, sessions and progress.
// Kept apart from course content and from practice_job_records, so no scheduled job, course
// tool or AI request can read a client. Links and sessions are stored only as hashes.
import {REMOVED,localDay,shiftAfter} from "./portal-rules.mjs";
const ready=new WeakMap();
const TABLES=[
 "CREATE TABLE IF NOT EXISTS practice_portal_clients (id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE, name TEXT NOT NULL, program_id TEXT NOT NULL, stage TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL DEFAULT '', dates TEXT NOT NULL, time_zone TEXT NOT NULL, link_sent_ms INTEGER, created_ms INTEGER NOT NULL, updated_ms INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS practice_portal_keys (hash TEXT PRIMARY KEY NOT NULL, client_id TEXT NOT NULL, kind TEXT NOT NULL, created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL, used_ms INTEGER)",
 "CREATE INDEX IF NOT EXISTS practice_portal_keys_client ON practice_portal_keys(client_id,kind,created_ms)",
 "CREATE TABLE IF NOT EXISTS practice_portal_marks (client_id TEXT NOT NULL, mark TEXT NOT NULL, at_ms INTEGER NOT NULL, PRIMARY KEY(client_id,mark))",
 "CREATE TABLE IF NOT EXISTS practice_portal_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at_ms INTEGER NOT NULL, subject TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '')",
 "CREATE INDEX IF NOT EXISTS practice_portal_log_subject ON practice_portal_log(subject,id)",
 "CREATE TABLE IF NOT EXISTS practice_portal_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS practice_portal_payments (id TEXT PRIMARY KEY NOT NULL, client_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, source TEXT NOT NULL, at_ms INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS practice_portal_outbox (id TEXT PRIMARY KEY NOT NULL, client_id TEXT NOT NULL, kind TEXT NOT NULL, week INTEGER NOT NULL, status TEXT NOT NULL, at_ms INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS practice_portal_limits (bucket TEXT PRIMARY KEY NOT NULL, starts_ms INTEGER NOT NULL, count INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS practice_portal_plans (client_id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL, set_on TEXT NOT NULL, at_ms INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS practice_portal_checkins (client_id TEXT NOT NULL, sunday TEXT NOT NULL, answers TEXT NOT NULL, at_ms INTEGER NOT NULL, PRIMARY KEY(client_id,sunday))",
 "CREATE TABLE IF NOT EXISTS practice_portal_handled (client_id TEXT NOT NULL, key TEXT NOT NULL, at_ms INTEGER NOT NULL, PRIMARY KEY(client_id,key))",
 "CREATE TABLE IF NOT EXISTS practice_portal_away (client_id TEXT PRIMARY KEY NOT NULL, days INTEGER NOT NULL)",
];
export async function ensurePortalTables(db){
 if(!ready.has(db))ready.set(db,db.batch(TABLES.map(t=>db.prepare(t))).catch(err=>{ready.delete(db);throw err;}));
 return ready.get(db);
}
const rows=async s=>(await s.all()).results||[];
const client=r=>r?{...r,dates:JSON.parse(r.dates)}:null;
export const hashOf=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(x))),b=>b.toString(16).padStart(2,"0")).join("");
export const KEY=/^[A-Za-z0-9_-]{43}$/;
const newKey=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
export const cleanEmail=x=>String(x||"").trim().toLowerCase();
export const isEmail=x=>x.length<=254&&/^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/.test(x);

export const listClients=async db=>(await rows(db.prepare("SELECT c.*,COALESCE((SELECT days FROM practice_portal_away w WHERE w.client_id=c.id),0) AS days_away FROM practice_portal_clients c ORDER BY created_ms DESC"))).map(client);
export const readClient=async(db,id)=>client(await db.prepare("SELECT c.*,COALESCE((SELECT days FROM practice_portal_away w WHERE w.client_id=c.id),0) AS days_away FROM practice_portal_clients c WHERE id=?").bind(id).first());
export const clientByEmail=async(db,email)=>client(await db.prepare("SELECT c.*,COALESCE((SELECT days FROM practice_portal_away w WHERE w.client_id=c.id),0) AS days_away FROM practice_portal_clients c WHERE email=?").bind(email).first());
export const log=(db,subject,action,detail,now)=>db.prepare("INSERT INTO practice_portal_log(at_ms,subject,action,detail) VALUES(?,?,?,?)").bind(now,subject,action,detail?JSON.stringify(detail):"");
export const readLog=async(db,subject,limit=10)=>(await rows(db.prepare("SELECT id,at_ms,action,detail FROM practice_portal_log WHERE subject=? ORDER BY id DESC LIMIT ?").bind(subject,limit))).map(r=>({...r,detail:r.detail?JSON.parse(r.detail):null}));

const FIELDS=["email","name","program_id","stage","starts_on","ends_on","dates","time_zone"];
// Saves one client. The history says what changed, but never repeats a name or an email address.
export async function saveClient(db,id,x,now){
 const old=await readClient(db,id),other=await clientByEmail(db,x.email);
 if(other&&other.id!==id)return {error:other.stage===REMOVED?"You removed someone with that email. Restore them under Removed clients to bring their progress back.":"Someone with that email is already on the list."};
 if(old?.stage===REMOVED)return {error:"Restore this client first."};
 const flat=(c,k)=>k==="dates"?JSON.stringify(c.dates):c[k];
 const changed=old?FIELDS.filter(k=>flat(old,k)!==flat(x,k)):FIELDS;
 if(!changed.length)return {client:old};
 const seen=k=>["email","name"].includes(k)?true:old?[old[k],x[k]]:x[k];
 const todo=[db.prepare("INSERT INTO practice_portal_clients(id,email,name,program_id,stage,starts_on,ends_on,dates,time_zone,created_ms,updated_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,name=excluded.name,program_id=excluded.program_id,stage=excluded.stage,starts_on=excluded.starts_on,ends_on=excluded.ends_on,dates=excluded.dates,time_zone=excluded.time_zone,updated_ms=excluded.updated_ms")
  .bind(id,...FIELDS.map(k=>flat(x,k)),now,now),
  log(db,id,old?"changed":"added",Object.fromEntries(changed.map(k=>[k,seen(k)])),now)];
 // A new address means a new inbox, so everything sent to or opened from the old one stops working.
 if(old&&changed.includes("email"))todo.push(db.prepare("DELETE FROM practice_portal_keys WHERE client_id=?").bind(id));
 // Pause days belong to the old start date.
 if(old&&changed.includes("starts_on"))todo.push(db.prepare("DELETE FROM practice_portal_away WHERE client_id=?").bind(id));
 await db.batch(todo);
 return {client:await readClient(db,id)};
}
const setStage=(db,id,from,to,now)=>[db.prepare("UPDATE practice_portal_clients SET stage=?,updated_ms=? WHERE id=?").bind(to,now,id),log(db,id,"changed",{stage:[from,to]},now)];
// The stage someone was in before they were last moved to `to`, and when that happened.
async function before(db,id,to){
 for(const r of await readLog(db,id,200)){const s=r.detail?.stage;if(Array.isArray(s)&&s[1]===to)return {stage:s[0],at:r.at_ms};}
 return null;
}
// Pausing hides everything on their next tap. Progress, dates and sign-in stay as they are.
export async function pauseClient(db,c,now){if(!["trial","continuing"].includes(c.stage))return {error:"They aren’t active."};await db.batch(setStage(db,c.id,c.stage,"paused",now));return {};}
export const pausedSince=async(db,c)=>{const b=c.stage==="paused"?await before(db,c.id,"paused"):null;return b?localDay(b.at,c.time_zone):"";};
export async function resumeClient(db,c,{shift,now}){
 if(c.stage!=="paused")return {error:"They aren’t paused."};
 const was=await before(db,c.id,"paused"),stage=was&&was.stage!=="paused"&&was.stage!==REMOVED?was.stage:c.ends_on?"trial":"continuing";
 const from=was?localDay(was.at,c.time_zone):"",days=from?Math.round((Date.parse(localDay(now,c.time_zone))-Date.parse(from))/86400000):0;
 const moved=shift&&days>0?shiftAfter(c,from,days):c;
 await db.batch([db.prepare("UPDATE practice_portal_clients SET stage=?,dates=?,ends_on=?,updated_ms=? WHERE id=?").bind(stage,JSON.stringify(moved.dates),moved.ends_on,now,c.id),
  // Counted so their program week waits for them too.
  ...(moved!==c?[db.prepare("INSERT INTO practice_portal_away(client_id,days) VALUES(?,?) ON CONFLICT(client_id) DO UPDATE SET days=days+excluded.days").bind(c.id,days)]:[]),
  log(db,c.id,"changed",{stage:["paused",stage],...(moved!==c?{dates:[JSON.stringify(c.dates),JSON.stringify(moved.dates)],ends_on:[c.ends_on,moved.ends_on]}:{})},now)]);
 return {client:await readClient(db,c.id),days:moved!==c?days:0};
}
// Removing signs them out everywhere and stops every link. Nothing about them is deleted.
export async function removeClient(db,c,now){
 if(c.stage===REMOVED)return {error:"They’re already removed."};
 await db.batch([db.prepare("DELETE FROM practice_portal_keys WHERE client_id=?").bind(c.id),...setStage(db,c.id,c.stage,REMOVED,now)]);return {};
}
export async function restoreClient(db,c,now){
 if(c.stage!==REMOVED)return {error:"They’re already on the list."};
 const stage=(await before(db,c.id,REMOVED))?.stage||"paused";
 await db.batch(setStage(db,c.id,REMOVED,stage,now));return {stage};
}

// ---------- settings ----------
export const SETTINGS=Object.freeze({appointments:["off","on"],reminders:["off","on"],digest:["off","on"]});
// `confirmed` lists what the owner has actually chosen. Everything else is only a default.
export async function readSettings(db){
 const saved=Object.fromEntries((await rows(db.prepare("SELECT key,value FROM practice_portal_settings"))).filter(r=>SETTINGS[r.key]?.includes(r.value)).map(r=>[r.key,r.value]));
 return {appointments:"off",reminders:"off",digest:"off",...saved,confirmed:Object.keys(saved)};
}
export async function saveSettings(db,x,now){
 const old=await readSettings(db),set=Object.entries(x).filter(([k,v])=>SETTINGS[k]?.includes(v));
 await db.batch([...set.map(([k,v])=>db.prepare("INSERT INTO practice_portal_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(k,v)),log(db,"settings","changed",Object.fromEntries(set.map(([k,v])=>[k,[old[k],v]])),now)]);
}

// ---------- payment notes ----------
// A record of money, kept apart from access. Nothing here charges anyone, and no payment changes what a
// client can open. The id is the event's own, so the same event arriving twice counts once.
export const TRIAL_PRICE=Object.freeze({amount_cents:100000,currency:"usd"});
export const PAYMENT_STATES=Object.freeze({paid:"Paid",cleared:"Not paid",failed:"Failed",refunded:"Refunded",disputed:"Disputed"});
export async function recordPayment(db,{id,client_id,status,source,amount_cents=TRIAL_PRICE.amount_cents,currency=TRIAL_PRICE.currency},now){
 if(!id||!PAYMENT_STATES[status]||!["manual","test"].includes(source)||!Number.isSafeInteger(amount_cents)||amount_cents<=0)return {error:"That payment note isn’t valid."};
 const r=await db.prepare("INSERT INTO practice_portal_payments(id,client_id,kind,status,amount_cents,currency,source,at_ms) VALUES(?,?,'trial',?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,client_id,status,amount_cents,currency,source,now).run();
 return {fresh:r.meta.changes===1};
}
export const payments=async db=>new Map((await rows(db.prepare("SELECT client_id,status,amount_cents,source,at_ms FROM practice_portal_payments ORDER BY at_ms,rowid"))).map(r=>[r.client_id,r]));

// ---------- links and sessions ----------
export async function makeKey(db,client_id,kind,ms,now){
 const key=newKey();
 await db.batch([db.prepare("DELETE FROM practice_portal_keys WHERE expires_ms<?").bind(now-86400000),
  db.prepare("INSERT INTO practice_portal_keys(hash,client_id,kind,created_ms,expires_ms) VALUES(?,?,?,?,?)").bind(await hashOf(key),client_id,kind,now,now+ms)]);
 return key;
}
export const dropKey=async(db,key)=>{if(KEY.test(key||""))await db.prepare("DELETE FROM practice_portal_keys WHERE hash=?").bind(await hashOf(key)).run();};
// One statement, so two taps on the same link can never both open a session.
export async function spendLink(db,key,now){
 if(!KEY.test(key||""))return null;
 const r=await db.prepare("UPDATE practice_portal_keys SET used_ms=? WHERE hash=? AND kind='link' AND used_ms IS NULL AND expires_ms>? RETURNING client_id").bind(now,await hashOf(key),now).first();
 const c=r?await readClient(db,r.client_id):null;return c&&c.stage!==REMOVED?c:null;
}
export async function sessionClient(db,key,now){
 if(!KEY.test(key||""))return null;
 return client(await db.prepare("SELECT c.*,COALESCE((SELECT days FROM practice_portal_away w WHERE w.client_id=c.id),0) AS days_away FROM practice_portal_keys k JOIN practice_portal_clients c ON c.id=k.client_id WHERE k.hash=? AND k.kind='session' AND k.expires_ms>? AND c.stage<>?").bind(await hashOf(key),now,REMOVED).first());
}
// True while a bucket is under its cap for this period.
export async function underLimit(db,bucket,cap,period,now){
 const start=Math.floor(now/period)*period,r=await db.prepare("INSERT INTO practice_portal_limits(bucket,starts_ms,count) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET starts_ms=excluded.starts_ms,count=CASE WHEN starts_ms=excluded.starts_ms THEN count+1 ELSE 1 END WHERE starts_ms<excluded.starts_ms OR count<?").bind(bucket,start,cap).run();
 return r.meta.changes===1;
}
export const clearLimits=(db,now)=>db.prepare("DELETE FROM practice_portal_limits WHERE starts_ms<?").bind(now-86400000).run();

// ---------- progress ----------
// Marks: "seen:<item>", "done:<item>", "did:<date>:<1 or 2>:<movement>" for one checked off in a
// daily plan, and "day:<date>" for a day practiced, from before plans had check-offs.
export const readMarks=async(db,client_id)=>new Map((await rows(db.prepare("SELECT mark,at_ms FROM practice_portal_marks WHERE client_id=?").bind(client_id))).map(r=>[r.mark,r.at_ms]));
export const setMark=(db,client_id,mark,now)=>db.prepare("INSERT INTO practice_portal_marks(client_id,mark,at_ms) VALUES(?,?,?) ON CONFLICT(client_id,mark) DO UPDATE SET at_ms=excluded.at_ms").bind(client_id,mark,now).run();
export const clearMark=(db,client_id,mark)=>db.prepare("DELETE FROM practice_portal_marks WHERE client_id=? AND mark=?").bind(client_id,mark).run();
export async function allMarks(db){
 const out=new Map();
 for(const r of await rows(db.prepare("SELECT client_id,mark,at_ms FROM practice_portal_marks"))){if(!out.has(r.client_id))out.set(r.client_id,new Map());out.get(r.client_id).set(r.mark,r.at_ms);}
 return out;
}

// ---------- daily plan and weekly check-in ----------
const planRow=r=>r?{...JSON.parse(r.data),set_on:r.set_on}:null;
const checkinRow=r=>({sunday:r.sunday,answers:JSON.parse(r.answers)});
export async function readCoach(db,id){
 const [plan,checkins,handled]=await Promise.all([db.prepare("SELECT data,set_on FROM practice_portal_plans WHERE client_id=?").bind(id).first(),
  rows(db.prepare("SELECT sunday,answers FROM practice_portal_checkins WHERE client_id=? ORDER BY sunday DESC LIMIT 4").bind(id)),rows(db.prepare("SELECT key FROM practice_portal_handled WHERE client_id=?").bind(id))]);
 return {plan:planRow(plan),checkins:checkins.map(checkinRow),handled:new Set(handled.map(r=>r.key))};
}
// Everyone at once, for the owner's list and the timer. Returns a lookup by client.
export async function allCoach(db){
 const [plans,checkins,handled]=await Promise.all([rows(db.prepare("SELECT * FROM practice_portal_plans")),rows(db.prepare("SELECT * FROM practice_portal_checkins ORDER BY sunday DESC")),rows(db.prepare("SELECT client_id,key FROM practice_portal_handled"))]);
 const by=new Map(),at=id=>{if(!by.has(id))by.set(id,{plan:null,checkins:[],handled:new Set()});return by.get(id);};
 for(const r of plans)at(r.client_id).plan=planRow(r);for(const r of checkins)at(r.client_id).checkins.push(checkinRow(r));for(const r of handled)at(r.client_id).handled.add(r.key);
 return at;
}
// The first answer stands, so what Mason reviewed can't change under him.
export const saveCheckin=(db,id,sunday,answers,now)=>db.prepare("INSERT INTO practice_portal_checkins(client_id,sunday,answers,at_ms) VALUES(?,?,?,?) ON CONFLICT(client_id,sunday) DO NOTHING").bind(id,sunday,JSON.stringify(answers),now).run();
export async function saveCoach(db,id,{plan,handled,mail},{today,now}){
 const old=await readCoach(db,id),todo=handled.map(k=>db.prepare("INSERT INTO practice_portal_handled(client_id,key,at_ms) VALUES(?,?,?) ON CONFLICT(client_id,key) DO NOTHING").bind(id,k,now));
 todo.push(mail?db.prepare("DELETE FROM practice_portal_handled WHERE client_id=? AND key='nomail'").bind(id):db.prepare("INSERT INTO practice_portal_handled(client_id,key,at_ms) VALUES(?,'nomail',?) ON CONFLICT(client_id,key) DO NOTHING").bind(id,now));
 const flat=p=>JSON.stringify({items:p?.items||[],note:p?.note||"",paused:p?.paused||[]});
 if(flat(old.plan)!==flat(plan))todo.push(db.prepare("INSERT INTO practice_portal_plans(client_id,data,set_on,at_ms) VALUES(?,?,?,?) ON CONFLICT(client_id) DO UPDATE SET data=excluded.data,set_on=excluded.set_on,at_ms=excluded.at_ms").bind(id,flat(plan),today,now),log(db,id,"plan",{before:flat(old.plan),after:flat(plan)},now));
 await db.batch(todo);
}
