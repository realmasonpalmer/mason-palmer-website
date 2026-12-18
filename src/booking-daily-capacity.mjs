import {wallTime} from "./admin-calendar-blocks.mjs";
import {pacificDay} from "./admin-quick-booking.mjs";

export const DAILY_CLIENT_CAP=4;
const cap="daily-client-cap";
const shiftDay=(day,n)=>new Date(Date.parse(day+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
const dayOf=t=>pacificDay(new Date(t));
export const capacityWindow=r=>r[2]===cap;
export const capacityBlocks=(r,start)=>capacityWindow(r)&&r[0]<=start&&start<r[1];
const calendarAppointment=e=>{
 const p=e?.extendedProperties?.private;
 return e?.status!=="cancelled"&&e?.start?.dateTime&&
   (["hold","paid"].includes(p?.booking)||p?.manualBooking===e?.id);
};
const sources=[
 ["practice_bookings",`SELECT id,starts_at FROM practice_bookings
 WHERE cancelled_at IS NULL AND julianday(starts_at)>=julianday(?) AND julianday(starts_at)<julianday(?)`],
 ["practice_manual_visits",`SELECT id,starts_at FROM practice_manual_visits
 WHERE state IN ('pending','confirmed') AND julianday(starts_at)>=julianday(?) AND julianday(starts_at)<julianday(?)`],
 ["practice_invite_checkout",`SELECT i.event_id AS id,i.starts_at FROM practice_invite_checkout i
 WHERE NOT EXISTS(SELECT 1 FROM practice_bookings b WHERE b.id=i.event_id)
 AND julianday(i.starts_at)>=julianday(?) AND julianday(i.starts_at)<julianday(?)`,"practice_bookings"],
 ["practice_schedule_actions",`SELECT booking_id AS id,target_start AS starts_at FROM practice_schedule_actions
 WHERE kind='reschedule' AND status='pending' AND julianday(target_start)>=julianday(?) AND julianday(target_start)<julianday(?)`],
 ["practice_manual_schedule_actions",`SELECT visit_id AS id,target_start AS starts_at FROM practice_manual_schedule_actions
 WHERE kind='move' AND state='pending' AND julianday(target_start)>=julianday(?) AND julianday(target_start)<julianday(?)`],
];
async function calendarRows(env,gcal,first,last){
 const q=new URLSearchParams({timeMin:first,timeMax:last,singleEvents:"true",showDeleted:"false",maxResults:"2500",
   fields:"nextPageToken,items(id,status,start(dateTime),extendedProperties(private))"});
 const rows=[],tokens=new Set();
 for(let page=0;page<12;page++){
  const result=await gcal(env,"?"+q);
  if(!result||typeof result!=="object"||(result.items!==undefined&&!Array.isArray(result.items)))throw Error("daily_capacity_calendar_unavailable");
  for(const e of result.items||[])if(calendarAppointment(e))rows.push({id:e.id,starts_at:e.start.dateTime});
  const token=result.nextPageToken;
  if(!token)return rows;
  if(typeof token!=="string"||tokens.has(token))break;
  tokens.add(token);q.set("pageToken",token);
 }
 throw Error("daily_capacity_calendar_incomplete");
}
async function ledgerRows(db,first,last){
 const names=(await db.prepare(`SELECT name,sql FROM sqlite_schema WHERE type='table' AND name IN
 ('practice_bookings','practice_manual_visits','practice_invite_checkout','practice_schedule_actions','practice_manual_schedule_actions')`).bind().all()).results;
 const available=new Map(names.map(x=>[x.name,x.sql]));
 const queries=sources.filter(([table,,dependency])=>available.has(table)&&(!dependency||available.has(dependency)));
 if(!queries.length)return [];
 const result=await db.prepare(queries.map(([name,sql])=>name==="practice_bookings"&&!/\bcancelled_at\b/i.test(available.get(name)||"")?sql.replace("cancelled_at IS NULL AND ",""):sql).join(" UNION ALL ")).bind(...queries.flatMap(()=>[first,last])).all();
 return result.results||[];
}
// Count appointment identity, not duration, headcount, or unrelated blocks. The booking lock
// serializes every mutation that uses this reader, so a fourth hold is visible to the next request.
export async function dailyCapacityWindows(env,from,to,gcal,{excludeId,exemptStart}={}){
 if(!env.PRACTICE_DB)return [];
 if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from)throw RangeError("Invalid daily capacity range");
 const first=dayOf(from),after=shiftDay(dayOf(to-1),1);
 const begin=wallTime(first,"00:00"),end=wallTime(after,"00:00");
 if(!begin||!end)throw RangeError("Invalid Pacific day");
 const exempt=exemptStart?dayOf(Date.parse(exemptStart)):null;
 const [events,ledger]=await Promise.all([calendarRows(env,gcal,begin,end),ledgerRows(env.PRACTICE_DB,begin,end)]);
 const days=new Map();
 for(const r of [...events,...ledger]){
  const time=Date.parse(r.starts_at);
  if(!r.id||r.id===excludeId||!Number.isFinite(time))continue;
  const day=dayOf(time);
  if(day<first||day>=after||day===exempt)continue;
  if(!days.has(day))days.set(day,new Set());
  days.get(day).add(r.id);
 }
 return Array.from(days).filter(([,ids])=>ids.size>=DAILY_CLIENT_CAP).map(([d])=>
   [Date.parse(wallTime(d,"00:00")),Date.parse(wallTime(shiftDay(d,1),"00:00")),cap]);
}
