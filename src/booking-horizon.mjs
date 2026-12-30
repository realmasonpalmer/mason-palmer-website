import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";

export const bookingHorizonPath="/admin/calendar/horizon";
export const DEFAULT_BOOKING_WEEKS=26;
export const MIN_BOOKING_WEEKS=4;
export const MAX_BOOKING_WEEKS=52;
export const DEFAULT_BOOKING_HORIZON_DAYS=DEFAULT_BOOKING_WEEKS*7;
const TABLE="practice_booking_horizon";
const escape=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const missing=e=>/no such table: (?:\w+\.)?practice_booking_horizon\b/i.test(e?.message||"");

export function clampBookingWeeks(value){
 const weeks=Number(value);
 return Number.isSafeInteger(weeks)&&weeks>=MIN_BOOKING_WEEKS&&weeks<=MAX_BOOKING_WEEKS?weeks:DEFAULT_BOOKING_WEEKS;
}
export function bookingHorizonDays(weeks=DEFAULT_BOOKING_WEEKS){
 return clampBookingWeeks(weeks)*7;
}
export function extendedAvailabilityRequest(value,horizonDays=DEFAULT_BOOKING_HORIZON_DAYS){
 return value==="90"||value==="full"||value===String(horizonDays);
}

async function ensureHorizonTable(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS ${TABLE}(id INTEGER PRIMARY KEY CHECK(id=1), weeks INTEGER NOT NULL)`).bind().run();
}

export async function readBookingHorizon(db){
 const fallback={weeks:DEFAULT_BOOKING_WEEKS,days:DEFAULT_BOOKING_HORIZON_DAYS};
 if(!db)return fallback;
 try{
  await ensureHorizonTable(db);
  const weeks=clampBookingWeeks((await db.prepare(`SELECT weeks FROM ${TABLE} WHERE id=1`).bind().first())?.weeks);
  return {weeks,days:weeks*7};
 }catch(err){
  if(missing(err))return fallback;
  return fallback;
 }
}

export async function saveBookingHorizon(db,weeks){
 const next=clampBookingWeeks(weeks);
 if(Number(weeks)!==next)return null;
 await ensureHorizonTable(db);
 await db.prepare(`INSERT INTO ${TABLE}(id,weeks) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET weeks=excluded.weeks`).bind(next).run();
 return {weeks:next,days:next*7};
}

export async function bookingHorizonSettings(req,env,{origin,render}){
 const db=env.PRACTICE_DB;
 const back='<p><a href="/admin">← Calendar</a></p>';
 const heading=back+"<h1>Booking horizon</h1>";
 if(!db)return render(heading+"<p>Practice records are unavailable.</p>",503);
 const current=await readBookingHorizon(db);
 const page=async(message="",status=200,draft=current.weeks)=>{
  const proof=await signAdminForm(req,{action:"calendar-horizon"});
  const url=new URL(req.url);
  const notice=message||(url.searchParams.has("saved")?"Booking horizon saved. Clients and staff can book through the new window.":"");
  return render(heading+(notice?'<p role="status">'+escape(notice)+'</p>':"")+
   '<section><p>Staff and clients can book <strong>'+current.weeks+' weeks</strong> ahead ('+current.days+' days, about '+(current.weeks===26?"6 months":Math.round(current.weeks/4.345)+' months')+').</p>'+
   '<p>The default is 26 weeks. Practice hours, the four-client daily cap, and the 4:00 p.m. latest 90-minute start stay the same.</p>'+
   '<form method="post" action="'+bookingHorizonPath+'"><input type="hidden" name="proof" value="'+escape(proof)+'">'+
   '<p><label>Weeks ahead <input name="weeks" type="number" min="'+MIN_BOOKING_WEEKS+'" max="'+MAX_BOOKING_WEEKS+'" step="1" required value="'+escape(draft)+'"></label></p>'+
   '<button>Save horizon</button></form></section>',status);
 };
 if(["GET","HEAD"].includes(req.method))return page();
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>4096)return render(heading+"<p>Form not available.</p>",403);
 const raw=await req.text();
 if(raw.length>4096)return render(heading+"<p>Form not available.</p>",413);
 const form=new URLSearchParams(raw);
 if(!await verifyAdminForm(req,form.get("proof"),"calendar-horizon"))return page("The form expired. Try again.",403);
 const saved=await saveBookingHorizon(db,form.get("weeks"));
 if(!saved)return page("Choose a whole number of weeks from "+MIN_BOOKING_WEEKS+" to "+MAX_BOOKING_WEEKS+".",400,current.weeks);
 return new Response(null,{status:303,headers:{Location:bookingHorizonPath+"?saved=1","Cache-Control":"no-store"}});
}
