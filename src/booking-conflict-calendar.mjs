import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";
import {wallTime} from "./admin-calendar-blocks.mjs";

export const conflictCalendarPath="/admin/calendar/conflicts";
const scope="https://www.googleapis.com/auth/calendar.events.freebusy";
const validId=/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
// Accept published Google Calendar link formats as an identifier only. Never
// fetch a pasted URL or accept an iCal secret, event link, or other host.
export function parseConflictCalendarId(input){
 const value=String(input??"").trim();
 if(value.length>2048)return "";
 if(value.length<=254&&validId.test(value))return value;
 try{
  const u=new URL(value);
  if(u.origin!=="https://calendar.google.com"||u.username||u.password||u.hash||
    !/^\/calendar(?:\/embed|\/u\/[0-9]+)?\/?$/.test(u.pathname))return "";
  const sources=[...u.searchParams.getAll("src"),...u.searchParams.getAll("cid")];
  if(sources.length!==1)return "";
  const raw=sources[0];
  if(raw.length<=254&&validId.test(raw))return raw;
  if(u.searchParams.has("cid")&&/^[A-Za-z0-9_-]{1,344}={0,2}$/.test(raw)){
   const decoded=atob(raw.replace(/-/g,"+").replace(/_/g,"/"));
   if(decoded.length<=254&&validId.test(decoded))return decoded;
  }
 }catch{}
 return "";
}
const escape=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const readSql="SELECT calendar_id FROM practice_booking_conflict_calendar WHERE id=1";
const missing=e=>/no such table: (?:\w+\.)?practice_booking_conflict_calendar\b/i.test(e?.message||"");
export async function configuredConflictCalendar(db){
 if(!db)return "";
 try{return (await db.prepare(readSql).bind().first())?.calendar_id||"";}
 catch(err){if(missing(err))return "";throw err;}
}

// Google free/busy rejects ranges longer than about three months. Keep each
// request inside a conservative 60-day window and merge the busy intervals.
const FREEBUSY_CHUNK_MS=60*86400000;
const mergeBusyWindows=windows=>{
 const sorted=windows.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),out=[];
 for(const [start,end] of sorted){
  const last=out.at(-1);
  if(last&&start<=last[1])last[1]=Math.max(last[1],end);
  else out.push([start,end]);
 }
 return out;
};
async function googleBusyWindowsOnce(token,unique,from,to){
 const r=await fetch("https://www.googleapis.com/calendar/v3/freeBusy",{
  method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
  body:JSON.stringify({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),items:unique.map(id=>({id}))}),
 });
 if(!r.ok)throw Error("calendar_http_"+r.status);
 const calendars=(await r.json()).calendars;
 return unique.flatMap(id=>{
  const c=calendars?.[id];
  if(!c||c.errors?.length||!Array.isArray(c.busy))throw Error("calendar_access_or_response");
  return c.busy.map(interval=>{
   const start=Date.parse(interval?.start),end=Date.parse(interval?.end);
   if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error("calendar_invalid_interval");
   return [start,end];
  });
 });
}
export async function googleBusyWindows(env,googleToken,ids,from,to,{privateRead=false}={}){
 const unique=[...new Set(ids)];
 if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from)throw RangeError("Invalid free/busy range");
 const token=await googleToken(env,privateRead?scope:undefined);
 if(to-from<=FREEBUSY_CHUNK_MS)return googleBusyWindowsOnce(token,unique,from,to);
 const chunks=[];
 for(let start=from;start<to;start+=FREEBUSY_CHUNK_MS)chunks.push([start,Math.min(to,start+FREEBUSY_CHUNK_MS)]);
 return mergeBusyWindows((await Promise.all(chunks.map(([start,end])=>googleBusyWindowsOnce(token,unique,start,end)))).flat());
}

// Event names for the owner-only appointment calendar. Read live, never stored,
// and never used to decide availability: free/busy above stays authoritative.
// access: "names", "busy" (shared as free/busy only) or "unavailable".
const eventFields="accessRole,nextPageToken,items(id,iCalUID,summary,status,visibility,transparency,eventType,start,end,attendees(self,responseStatus))";
export async function conflictCalendarEvents(env,googleToken,id,from,to){
 const events=[];
 try{
  const token=await googleToken(env,"https://www.googleapis.com/auth/calendar.events.readonly",undefined,AbortSignal.timeout(5000));
  let pageToken="";
  for(let page=0;page<5;page++){
   const q=new URLSearchParams({singleEvents:"true",orderBy:"startTime",timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),
    maxResults:"250",maxAttendees:"1",fields:eventFields,...(pageToken?{pageToken}:{})});
   const r=await fetch("https://www.googleapis.com/calendar/v3/calendars/"+encodeURIComponent(id)+"/events?"+q,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(5000)});
   if(r.status===403||r.status===404)return {access:"busy",events:[]};
   if(!r.ok)throw Error("calendar_http_"+r.status);
   const body=await r.json();
   if(!["reader","writer","owner"].includes(body.accessRole))return {access:"busy",events:[]};
   events.push(...(body.items||[]).flatMap(conflictEvent));
   pageToken=body.nextPageToken||"";
   if(!pageToken)return {access:"names",events};
  }
  return {access:"names",events};
 }catch{return {access:"unavailable",events:[]};}
}
function conflictEvent(e){
 if(!e||e.status==="cancelled"||e.eventType==="workingLocation"||e.attendees?.some(a=>a.self&&a.responseStatus==="declined"))return [];
 const allDay=Boolean(e.start?.date),time=x=>Date.parse(allDay?wallTime(x?.date,"00:00"):x?.dateTime);
 const start=time(e.start),end=time(e.end);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return [];
 const name=String(e.summary||"").trim().slice(0,200)||(["private","confidential"].includes(e.visibility)?"Private event":"(No title)");
 return [{id:String(e.id||""),uid:String(e.iCalUID||""),name,start,end,allDay,blocks:e.transparency!=="transparent"}];
}
// What is left of each window after removing the given intervals.
export const subtractWindows=(windows,cuts)=>cuts.reduce((ranges,[start,end])=>ranges.flatMap(([from,to])=>
 to<=start||from>=end?[[from,to]]:[[from,Math.min(to,start)],[Math.max(from,end),to]].filter(([a,b])=>a<b)),windows);

export async function conflictCalendarSettings(req,env,{origin,bookingCalendar,googleToken,render}){
 const db=env.PRACTICE_DB;
 const back='<p><a href="/admin">← Calendar</a></p>';
 const heading=back+"<h1>Conflict calendar</h1>";
 let account="";
 try{const found=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON||"{}")?.client_email;if(validId.test(found||""))account=found;}catch{}
 if(!db||!account)return render(heading+"<p>Google Calendar isn’t configured.</p>",503);
 const current=await configuredConflictCalendar(db);
 const page=async(message="",status=200,draft=current)=>{
  const proof=await signAdminForm(req,{action:"calendar-conflicts"});
  const hidden='<input type="hidden" name="proof" value="'+escape(proof)+'">';
  const url=new URL(req.url);
  const notice=message||(url.searchParams.has("saved")?"Conflict calendar connected. Busy times now block booking.":url.searchParams.has("removed")?"Conflict calendar disconnected.":"");
  const access=current&&["GET","HEAD"].includes(req.method)?(await conflictCalendarEvents(env,googleToken,current,Date.now(),Date.now()+86400000)).access:"";
  const names=access==="names"?'<p>Event names are showing on your appointment calendar.</p>':
   access==="busy"?'<p>Only busy times are shared, so events show as “Busy”. To see names, change the sharing below to <strong>See all event details</strong>.</p>':
   access?'<p>Event names couldn’t be checked right now. Busy times still block bookings.</p>':"";
  return render(heading+(notice?'<p role="status">'+escape(notice)+'</p>':"")+
   '<section><p>'+ (current?'Connected: <strong>'+escape(current)+'</strong>':'No extra calendar connected.')+'</p>'+names+
   '<p>Appointments stay on your booking calendar. This calendar’s busy times block bookings. Event names show only on your private admin calendar. Clients never see them, and they aren’t saved.</p>'+
   '<details><summary>Share in Google Calendar</summary><ol><li>On the calendar you want to block, open Settings and sharing.</li><li>Under Share with specific people or groups, add <code>'+escape(account)+'</code> with <strong>See all event details</strong> to show event names. With <strong>See only free/busy (hide details)</strong>, events still block bookings but show as “Busy”.</li><li>Copy the link or Calendar ID from Integrate calendar and paste it below. For a primary calendar, you can usually enter your Google email. Do not use the secret iCal address.</li></ol></details>'+
   '<form method="post" action="'+conflictCalendarPath+'">'+hidden+'<p><label>Google Calendar link or ID <input name="calendar_id" autocapitalize="off" maxlength="2048" required value="'+escape(draft)+'"></label></p><button name="mode" value="connect">Verify and connect</button></form>'+
   (current?'<details><summary>Disconnect this calendar</summary><p>Busy times from this calendar will no longer block new bookings.</p><form method="post" action="'+conflictCalendarPath+'">'+hidden+'<button name="mode" value="disconnect">Disconnect calendar</button></form></details>':"")+"</section>",status);
 };
 if(["GET","HEAD"].includes(req.method))return page();
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>4096)return render(heading+"<p>Form not available.</p>",403);
 const raw=await req.text();
 if(raw.length>4096)return render(heading+"<p>Form not available.</p>",413);
 const form=new URLSearchParams(raw);
 if(!await verifyAdminForm(req,form.get("proof"),"calendar-conflicts"))return page("The form expired. Try again.",403);
 const mode=form.get("mode");
 const redirect=result=>new Response(null,{status:303,headers:{Location:conflictCalendarPath+"?"+result+"=1","Cache-Control":"no-store"}});
 if(mode==="disconnect"){
  if(current)await db.prepare("DELETE FROM practice_booking_conflict_calendar WHERE id=1").bind().run();
  return redirect("removed");
 }
 const value=form.get("calendar_id"),id=parseConflictCalendarId(value);
 if(mode!=="connect"||!id||id.toLowerCase()===bookingCalendar.toLowerCase())
  return page("Enter a Google Calendar link or ID for a different calendar.",400,current);
 const now=Date.now();
 try{await googleBusyWindows(env,googleToken,[bookingCalendar,id],now,now+86400000,{privateRead:true});}
 catch{return page("Couldn’t verify free/busy access. Check that you shared the calendar with the account shown above. Your current settings were not changed.",409,id);}
 await db.prepare("CREATE TABLE IF NOT EXISTS practice_booking_conflict_calendar(id INTEGER PRIMARY KEY CHECK(id=1),calendar_id TEXT NOT NULL)").bind().run();
 await db.prepare("INSERT INTO practice_booking_conflict_calendar(id,calendar_id) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET calendar_id=excluded.calendar_id").bind(id).run();
 return redirect("saved");
}
