// Confirmed appointment times for the portal, read from the practice calendar and never changed here.
// Only the time leaves this file: no service, price, address or note. The portal's sign-in link has
// already proved the address, and this is off until Mason turns it on.
const has=async(db,table)=>Boolean(await db.prepare("SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name=?").bind(table).first());
export async function upcomingVisits(db,email,now){
 const from=new Date(now-2*3600000).toISOString(),out=[];
 const sources=[
  ["practice_bookings","practice_schedule_actions","v.calendar_status='confirmed'","a.booking_id=v.id AND a.status='pending'"],
  ["practice_manual_visits","practice_manual_schedule_actions","v.state='confirmed'","a.visit_id=v.id AND a.state='pending'"],
 ];
 if(!email||!await has(db,"clients"))return out;
 for(const [table,actions,confirmed,moving] of sources)if(await has(db,table)){
  // A visit in the middle of being moved is left out until its new time is settled.
  const skip=await has(db,actions)?` AND NOT EXISTS(SELECT 1 FROM ${actions} a WHERE ${moving})`:"";
  const {results=[]}=await db.prepare(`SELECT v.starts_at FROM ${table} v JOIN clients c ON c.id=v.client_id WHERE lower(c.email)=? AND ${confirmed} AND v.cancelled_at IS NULL AND datetime(v.starts_at)>=datetime(?)${skip} ORDER BY v.starts_at LIMIT 4`).bind(email.toLowerCase(),from).all();
  out.push(...results.map(r=>Date.parse(r.starts_at)).filter(Number.isFinite));
 }
 return out.sort((a,b)=>a-b).slice(0,4);
}
export const visitTime=(ms,zone)=>new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(ms);
