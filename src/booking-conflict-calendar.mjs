import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";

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

export async function googleBusyWindows(env,googleToken,ids,from,to,{privateRead=false}={}){
 const unique=[...new Set(ids)];
 const token=await googleToken(env,privateRead?scope:undefined);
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
  return render(heading+(notice?'<p role="status">'+escape(notice)+'</p>':"")+
   '<section><p>'+ (current?'Connected: <strong>'+escape(current)+'</strong>':'No extra calendar connected.')+'</p>'+
   '<p>Appointments stay on your booking calendar. This calendar’s busy times block bookings; no event titles or details are imported.</p>'+
   '<details><summary>Share free/busy in Google Calendar</summary><ol><li>On the calendar you want to block, open Settings and sharing.</li><li>Under Share with specific people or groups, add <code>'+escape(account)+'</code> with <strong>See only free/busy (hide details)</strong>.</li><li>Copy the link or Calendar ID from Integrate calendar and paste it below. For a primary calendar, you can usually enter your Google email. Do not use the secret iCal address.</li></ol></details>'+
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
