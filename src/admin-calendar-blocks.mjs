import {ownerForm,signAdminForm} from "./admin-action-forms.mjs";
import {pacificDay,quickRange} from "./admin-quick-booking.mjs";
import {DEFAULT_BOOKING_HORIZON_DAYS} from "./booking-horizon.mjs";

const escape=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const details=form=>({name:String(form.get("name")||"").trim().slice(0,100),description:String(form.get("description")||"").trim().slice(0,1000)});
const TZ="America/Los_Angeles";
const clock=new Intl.DateTimeFormat("en-GB",{timeZone:TZ,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const label=new Intl.DateTimeFormat("en-US",{timeZone:TZ,hour:"numeric",minute:"2-digit"});
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const eventId=/^[0-9a-f]{32}$/;
const atNoon=d=>Date.parse(d+"T12:00:00Z");
const shift=(d,n)=>new Date(atNoon(d)+n*86400000).toISOString().slice(0,10);
const validDay=d=>typeof d==="string"&&dayPattern.test(d)&&Number.isFinite(atNoon(d))&&shift(d,0)===d;
// Reject repeated or nonexistent wall times rather than silently shifting a block.
export function wallTime(day,time){
 if(!validDay(day)||typeof time!=="string"||!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))return null;
 const base=Date.parse(day+"T"+time+":00Z");
 const matches=[7,8].map(h=>new Date(base+h*3600000)).filter(t=>pacificDay(t)===day&&clock.format(t)===time);
 return matches.length===1?matches[0].toISOString():null;
}

export function buildTimeBlock(form,now=Date.now(),horizonDays=DEFAULT_BOOKING_HORIZON_DAYS){
 const day=form.get("day"),mode=form.get("mode"),range=quickRange(now,day,"day",horizonDays);
 if(!validDay(day)||day<range.today||day>range.max||!["hours","day"].includes(mode))return null;
 if(mode==="day")return {day,start:{date:day},end:{date:shift(day,1)}};
 const start=wallTime(day,form.get("start")),end=wallTime(day,form.get("end"));
 if(!start||!end||start>=end||Date.parse(end)<=now)return null;
 return {day,start:{dateTime:start,timeZone:TZ},end:{dateTime:end,timeZone:TZ}};
}

export async function timeBlockControl(req,range){
 const proof=await signAdminForm(req,{action:"time-block",id:crypto.randomUUID().replaceAll("-","")});
 return '<details class="quick-time-block"><summary>Block time</summary>'+ownerForm("time-block",proof,
  '<label>Date <input type="date" name="day" value="'+range.first+'" min="'+range.today+'" max="'+range.max+'" required></label>'+
  '<label>Block <select name="mode"><option value="hours">Time range</option><option value="day">All day</option></select></label>'+
  '<div class="quick-block-hours"><label>Starts <input type="time" name="start"></label><label>Ends <input type="time" name="end"></label></div>'+
  '<label>Name (optional) <input name="name" maxlength="100" placeholder="Blocked time"></label>'+
  '<label>Description (optional) <textarea name="description" rows="2" maxlength="1000"></textarea></label>'+
  '<button type="submit">Save block</button><p>Pacific time. Existing appointments won’t change.</p>')+'</details>';
}

const privateFields={private:{practiceTimeBlock:"1"}};
const isTimeBlock=e=>Boolean(e&&eventId.test(e.id||"")&&e.status!=="cancelled"&&e.extendedProperties?.private?.practiceTimeBlock==="1");
const holder=(block,id)=>({id,summary:block.name||"Blocked time",...(block.description?{description:block.description}:{}),start:block.start,end:block.end,transparency:"opaque",visibility:"private",extendedProperties:privateFields});
const same=(event,block)=>event.start?.date===block.start.date&&event.end?.date===block.end.date&&
 (block.start.date||Date.parse(event.start?.dateTime)===Date.parse(block.start.dateTime)&&Date.parse(event.end?.dateTime)===Date.parse(block.end.dateTime));

export async function saveTimeBlock(env,gcal,form,id,now=Date.now(),horizonDays=DEFAULT_BOOKING_HORIZON_DAYS){
 const times=buildTimeBlock(form,now,horizonDays);
 const block=times&&{...times,...details(form)};
 if(!block||!eventId.test(id||""))return null;
 const find=()=>gcal(env,"/"+id);
 let event=await find();
 if(!event){
  try{event=await gcal(env,"","POST",holder(block,id));}
  catch{event=await find();if(!event)throw Error("block_not_saved");}
 }
 if(!isTimeBlock(event)||!same(event,block)||(event.transparency??"opaque")!=="opaque"||
  (event.summary||"Blocked time")!==(block.name||"Blocked time")||(event.description||"")!==block.description)throw Error("block_not_confirmed");
 return block.day;
}

export async function removeTimeBlock(env,gcal,id){
 if(!eventId.test(id||""))return false;
 const event=await gcal(env,"/"+id);
 if(!event||event.status==="cancelled")return true;
 if(!isTimeBlock(event)||!event.etag)return false;
 await gcal(env,"/"+id,"DELETE",undefined,{ifMatch:event.etag});
 const after=await gcal(env,"/"+id);
 return !after||after.status==="cancelled";
}

export async function timeBlockList(req,env,gcal,day){
 if(!validDay(day))return "";
 const midnight=d=>wallTime(d,"00:00");
 const q=new URLSearchParams({privateExtendedProperty:"practiceTimeBlock=1",singleEvents:"true",timeMin:midnight(day),timeMax:midnight(shift(day,1)),maxResults:"50"});
 const events=((await gcal(env,"?"+q))?.items||[]).filter(isTimeBlock);
 if(!events.length)return "";
 const blocks=await Promise.all(events.map(async e=>{
  const bounds=[Date.parse(e.start?.dateTime),Date.parse(e.end?.dateTime)];
  const text=e.start?.date?"All day":bounds.every(Number.isFinite)?bounds.map(t=>label.format(t)).join(" to "):"Blocked time";
  const proof=await signAdminForm(req,{action:"time-unblock",id:e.id,day});
  return '<li><div><strong>'+escape(e.summary||"Blocked time")+'</strong> · '+text+(e.description?'<div class="block-description">'+escape(e.description)+'</div>':"")+'</div>'+ownerForm("time-unblock",proof,'<button>Remove block</button>')+'</li>';
 }));
 return '<details class="quick-time-block-list"><summary>Manage blocks for this day</summary><ul>'+blocks.join("")+'</ul></details>';
}

export const timeBlockStyles=`
.quick-time-block{margin:.65rem 0 1rem}.quick-time-block>summary{width:max-content;list-style:none;cursor:pointer;background:#efe8dd;color:#493524;border:1px solid #c8b8a3;border-radius:7px;padding:8px 13px;font-weight:650;min-height:44px}.quick-time-block>summary::-webkit-details-marker{display:none}
.quick-time-block form{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:.65rem;align-items:end;padding:.85rem;margin-top:.5rem;background:#f6f1e8;border-radius:10px}
.quick-time-block label{display:grid;gap:.16rem;font-size:.83rem}.quick-time-block input,.quick-time-block select,.quick-time-block textarea,.quick-time-block button,.quick-time-block-list button{font:inherit;padding:8px;border:1px solid #d3c8b9;border-radius:7px;max-width:100%;background:#fffefa}.quick-time-block button{background:#69452e;color:#fffdf8;cursor:pointer;min-height:42px}.quick-time-block p{margin:0;grid-column:1/-1;font-size:.82rem;color:#655d51}
.quick-time-block textarea{width:100%;resize:vertical}.block-description{white-space:pre-wrap;overflow-wrap:anywhere}
.quick-block-hours{display:contents}.quick-time-block form:has(option[value=day]:checked) .quick-block-hours{display:none}
.quick-time-block-list{margin:.7rem 0}.quick-time-block-list li{display:flex;gap:.75rem;align-items:center;margin:.4rem 0}
`;
