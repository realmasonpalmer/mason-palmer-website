// Free 15-minute phone calls. Kept apart from appointments on purpose: a call must
// never trigger intake, massage reminders, visit feedback, package credits or the
// daily client cap. The Google Calendar event is what blocks the time everywhere.
import {parseBookingLead,insertBookingLead} from "./booking-lead-gate.mjs";
import {leadCaptureReady} from "./checkout-leads.mjs";
import {PRACTICE_OPEN,PRACTICE_CLOSE,PRACTICE_DAYS} from "./practice-hours.mjs";

export const discoveryCallPath="/api/booking/call";
export const CALL_LENGTH=15*60000;
const GRID=30*60000,RESET=30*60000,NOTICE=24*3600000,DAYS=30;
const zone="America/Los_Angeles",SOURCE="discovery-call";
const partsFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const whenFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"});
const UUID=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

export const discoveryCallsEnabled=env=>env.PRACTICE_DISCOVERY_CALLS==="enabled"&&
 Boolean(env.PRACTICE_DB&&env.BOOKING_LOCK&&env.GOOGLE_SERVICE_ACCOUNT_JSON&&env.RESEND_API_KEY);

// Practice hours, 24 hours' notice, and the usual 30-minute reset around anything booked.
export function callSlotOk(t,busy,now){
 if(!Number.isSafeInteger(t)||t%GRID||t<now+NOTICE||t+CALL_LENGTH>now+DAYS*86400000)return false;
 const p=Object.fromEntries(partsFmt.formatToParts(new Date(t)).map(x=>[x.type,x.value])),m=Number(p.hour)*60+Number(p.minute);
 return PRACTICE_DAYS.includes(p.weekday)&&m>=PRACTICE_OPEN&&m+CALL_LENGTH/60000<=PRACTICE_CLOSE&&
  !busy.some(([from,to])=>from<t+CALL_LENGTH+RESET&&to>t-RESET);
}

const ensure=db=>db.prepare(`CREATE TABLE IF NOT EXISTS practice_discovery_calls(
 id TEXT PRIMARY KEY NOT NULL,starts_at TEXT NOT NULL,name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed','cancelled')),
 created_at TEXT NOT NULL,mail_state TEXT NOT NULL DEFAULT 'unsent')`).run();
const load=(db,id)=>db.prepare("SELECT * FROM practice_discovery_calls WHERE id=?").bind(id).first();
const setState=(db,id,state)=>db.prepare("UPDATE practice_discovery_calls SET state=? WHERE id=?").bind(state,id).run();
const live=e=>Boolean(e)&&e.status!=="cancelled";

function invite(call,sender){
 const z=t=>new Date(t).toISOString().replace(/[-:]|\.\d{3}/g,""),start=Date.parse(call.starts_at);
 return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Mason Palmer//Booking//EN","METHOD:REQUEST","BEGIN:VEVENT",
  "UID:"+call.id+"@masonpalmer.co","DTSTAMP:"+z(call.created_at),"DTSTART:"+z(start),"DTEND:"+z(start+CALL_LENGTH),
  "SUMMARY:Discovery call with Mason Palmer","LOCATION:Phone call","ORGANIZER;CN=Mason Palmer:mailto:"+sender,
  "ATTENDEE;CN="+call.name.replace(/[;:,]/g," ")+";RSVP=FALSE:mailto:"+call.email,"STATUS:CONFIRMED","END:VEVENT","END:VCALENDAR"].join("\r\n");
}
export function callEmail(call,sender){
 const when=whenFmt.format(new Date(call.starts_at))+" Pacific",first=call.name.split(" ")[0];
 const text=["Hi "+first+",","","Your free 15-minute discovery call with Mason is booked.","","When: "+when,
  "How: Mason will call you at "+call.phone,"","Need to change or cancel? Just reply to this email.","","Talk soon,","Mason"].join("\n");
 const html=`<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1d1f">
<p>Hi ${esc(first)},</p><p>Your free 15-minute discovery call with Mason is booked.</p>
<p><b>When:</b> ${esc(when)}<br><b>How:</b> Mason will call you at ${esc(call.phone)}</p>
<p>Need to change or cancel? Just reply to this email.</p><p>Talk soon,<br>Mason</p></div>`;
 return {to:call.email,subject:"Your discovery call: "+when,text,html,ics:invite(call,sender),ccOwner:true};
}

export async function callAvailability(env,{occupied,reply,now=Date.now()}){
 if(!discoveryCallsEnabled(env))return reply({enabled:false,slots:[]});
 const end=now+DAYS*86400000,busy=await occupied(env,now,end+RESET),slots=[];
 for(let t=Math.ceil((now+NOTICE)/GRID)*GRID;t<end;t+=GRID)if(callSlotOk(t,busy,now))slots.push(new Date(t).toISOString());
 return reply({enabled:true,slots,timeZone:zone,durationMinutes:15});
}

// Runs inside the booking lock, so a massage and a call can't claim the same time.
export async function bookCall(env,input,{occupied,gcal,sendMail,sender,parsePhone,reply,now=Date.now()}){
 if(!discoveryCallsEnabled(env))return reply({error:"Discovery calls aren’t available right now."},404);
 const lead=input&&UUID.test(input.id||"")?parseBookingLead({...input,source:SOURCE},parsePhone):null,t=Date.parse(input?.start);
 if(!lead||!Number.isFinite(t)||new Date(t).toISOString()!==input.start)
  return reply({error:"Choose a time and enter your first and last name, email, and a valid phone number."},400);
 const db=env.PRACTICE_DB,id=lead.id.replaceAll("-",""),name=lead.first+" "+lead.last;
 await ensure(db);
 const taken=()=>reply({error:"That time was just taken. Please choose another."},409);
 const free=async()=>callSlotOk(t,await occupied(env,t-RESET,t+CALL_LENGTH+RESET),now);
 let call=await load(db,id);
 if(call&&(call.state==="cancelled"||call.starts_at!==input.start||call.email!==lead.email||call.name!==name||call.phone!==lead.phone))
  return reply({error:"Reload this page and try again."},409);
 if(!call){
  const {results=[]}=await db.prepare("SELECT id FROM practice_discovery_calls WHERE email=? AND state='confirmed' AND starts_at>?")
   .bind(lead.email,new Date(now).toISOString()).all();
  for(const other of results){
   // A call Mason deleted from the calendar no longer counts.
   if(live(await gcal(env,"/"+other.id)))return reply({error:"You already have a call booked. To change it, reply to your confirmation email."},409);
   await setState(db,other.id,"cancelled");
  }
  if(!await free())return taken();
  await db.prepare("INSERT INTO practice_discovery_calls(id,starts_at,name,email,phone,created_at) VALUES(?,?,?,?,?,?)")
   .bind(id,input.start,name,lead.email,lead.phone,new Date(now).toISOString()).run();
  call=await load(db,id);
 }
 if(call.state==="pending"){
  // A retry first looks for the event an earlier attempt may have created.
  let event=await gcal(env,"/"+id);
  if(!event){
   if(!await free()){await setState(db,id,"cancelled");return taken();}
   const body={id,summary:"Discovery call · "+name,status:"confirmed",visibility:"private",location:"Phone: "+lead.phone,
    description:"Free 15-minute discovery call\nCall: "+lead.phone+"\nEmail: "+lead.email,
    start:{dateTime:input.start,timeZone:zone},end:{dateTime:new Date(t+CALL_LENGTH).toISOString(),timeZone:zone},
    extendedProperties:{private:{discoveryCall:id}}};
   try{event=await gcal(env,"","POST",body);}catch{event=await gcal(env,"/"+id);}
  }
  if(event?.id!==id||!live(event))return reply({error:"We couldn’t confirm the call yet. Please try again."},503);
  await setState(db,id,"confirmed");
  if(leadCaptureReady(env))try{
   await insertBookingLead(db,lead);
   await db.prepare("UPDATE practice_checkout_leads SET starts_at=? WHERE id=? AND entry_cta=?").bind(input.start,lead.id,SOURCE).run();
  }catch{console.error("Discovery call lead could not be saved");}
 }
 let emailed=call.mail_state==="accepted";
 if(!emailed)try{
  await sendMail(env,"discovery-call/"+id,callEmail(call,sender));emailed=true;
  await db.prepare("UPDATE practice_discovery_calls SET mail_state='accepted' WHERE id=?").bind(id).run();
 }catch{console.error("Discovery call confirmation email failed");}
 return reply({ok:true,start:call.starts_at,phone:call.phone,emailed});
}

// Names for the owner's calendar. Only calls still holding time in Google Calendar are shown.
export async function discoveryCallEvents(db,from,to,busy){
 try{
  const {results=[]}=await db.prepare("SELECT id,starts_at,name FROM practice_discovery_calls WHERE state='confirmed' AND starts_at>=? AND starts_at<? ORDER BY starts_at LIMIT 200")
   .bind(new Date(from).toISOString(),new Date(to).toISOString()).all();
  return results.flatMap(r=>{
   const start=Date.parse(r.starts_at),end=start+CALL_LENGTH;
   return busy.some(b=>b[0]<=start&&b[1]>=end)?[{id:r.id,uid:"",name:"Discovery call · "+r.name,start,end,allDay:false,blocks:true}]:[];
  });
 }catch{return [];}
}
