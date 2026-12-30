import {ensureScheduleOwnerCopies,scheduleOwnerCopyReceipt,scheduleOwnerCopy} from "./admin-schedule-owner-cc.mjs";
import { approvedBookingGuest, inviteBookingGuest } from "./booking-calendar-invite.mjs";
import {shortPackageId} from "./short-booking.mjs";
import {encodeInviteCash,manualVisitMinutes} from "./invite-cash.mjs";
import {ensureDurationOverride,storedVisitDuration} from "./admin-appointment-type.mjs";
import {PRACTICE_OPEN,PRACTICE_CLOSE,PRACTICE_DAYS} from "./practice-hours.mjs";
import {DEFAULT_BOOKING_HORIZON_DAYS} from "./booking-horizon.mjs";
const ID = /^[A-Za-z0-9-]{1,128}$/;
const OP = /^[a-f0-9]{32}$/;
const DAY = 86400000;
const visitLength=(visit,fallback)=>manualVisitMinutes(visit)===90?fallback:manualVisitMinutes(visit)*60000;
const dayFmt = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});
const labelDay = new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"});
const timeFmt = new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",minute:"2-digit"});
const clean = (input,n)=>String(input??"").trim().replace(/\s+/g," ").slice(0,n);
const esc = x => String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const canonical = input => {const t=Date.parse(input||"");return Number.isFinite(t)&&new Date(t).toISOString()===input ? t : NaN;};
const assert = (valid,code)=>{if(!valid)throw Object.assign(Error(code),{code});};
const dateShift=(day,n)=>new Date(Date.parse(day+"T12:00:00Z")+n*DAY).toISOString().slice(0,10);
const tokens=x=>clean(x,128).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const quickBookingEnabled=env=>env.PRACTICE_QUICK_BOOKING==="enabled"&&Boolean(env.PRACTICE_DB);
export const pacificDay=date=>dayFmt.format(date);

const horizonOrDefault=days=>Number.isSafeInteger(days)&&days>0?days:DEFAULT_BOOKING_HORIZON_DAYS;
export function quickRange(now,start,mode,horizonDays=DEFAULT_BOOKING_HORIZON_DAYS){
  const today=pacificDay(new Date(now)), span=horizonOrDefault(horizonDays), max=dateShift(today,span-1);
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(start||"")&&Number.isFinite(Date.parse(start+"T12:00:00Z"))&&dateShift(start,0)===start;
  const first=valid&&start>=today&&start<=max?start:today, view=["day","week","month"].includes(mode)?mode:"week";
  const month=first.slice(0,7)+"-01", nextMonth=new Date(month+"T12:00:00Z");nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
  const after=nextMonth.toISOString().slice(0,10);
  const days=view==="day"?1:view==="month"?Math.round((Date.parse(after)-Date.parse(month))/DAY):7;
  const weekday=new Date(first+"T12:00:00Z").getUTCDay();
  const fromDay=view==="month"?month:view==="week"?dateShift(first,-((weekday+6)%7)):first;
  const last=view==="month"?after:dateShift(fromDay,days);
  const prev=view==="month"?today:view==="week"?(fromDay>today?dateShift(fromDay,-7)<today?today:dateShift(fromDay,-7):first):dateShift(first,-days)<today?first:dateShift(first,-days);
  const next=view==="month"?after<=max?after:first:view==="week"?last<=max?last:first:dateShift(first,days)>max?first:dateShift(first,days);
  return {today,first,max,mode:view,days:Array.from({length:days},(_,i)=>dateShift(fromDay,i)).filter(x=>view==="week"||x<=max),prev,next,
    from:Date.parse(fromDay+"T00:00:00Z"),to:Date.parse(dateShift(last,1)+"T00:00:00Z"),horizonDays:span};
}

const pacificClock=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Los_Angeles",hourCycle:"h23",hour:"2-digit",minute:"2-digit"});
const localMinute=t=>{const [h,m]=pacificClock.format(new Date(t)).split(":").map(Number);return h*60+m;};
const utcDate=d=>new Date(d+"T12:00:00Z");
// The automatic week follows appointments, not a fixed Wednesday cutoff.
// Empty weeks remain visible during the usual working days. Explicit dates
// (including Today and previous/next navigation) never auto-advance.
export function nextDefaultQuickWeek(now,range,appointments){
  if(range.mode!=="week"||range.first!==range.today||!Array.isArray(appointments)||range.next===range.first)return range;
  const active=appointments.filter(a=>{
    if(!["confirmed","pending"].includes(a?.status))return false;
    const start=Date.parse(a.start),end=Date.parse(a.end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return false;
    return range.days.includes(pacificDay(new Date(start)))||
      range.days.includes(pacificDay(new Date(end-1)));
  });
  if(active.some(a=>Date.parse(a.end)>now))return range;
  const weekday=d=>new Intl.DateTimeFormat("en-US",{weekday:"short",timeZone:"UTC"}).format(utcDate(d));
  const lastWorkingDay=range.days.filter(d=>PRACTICE_DAYS.includes(weekday(d))).at(-1);
  if(!active.length&&(!lastWorkingDay||range.today<lastWorkingDay||range.today===lastWorkingDay&&localMinute(now)<PRACTICE_CLOSE))return range;
  return quickRange(now,range.next,"week",range.horizonDays);
}

// Read the actual displayed appointment records before choosing a week.
// If the read fails, do not mistake missing records for an empty/completed week.
export async function loadQuickCalendarRange(now,start,mode,readAppointments,horizonDays=DEFAULT_BOOKING_HORIZON_DAYS){
  let range=quickRange(now,start,mode,horizonDays);
  const automatic=!start&&range.mode==="week";
  const read=async r=>{
    try{const rows=await readAppointments(r);return Array.isArray(rows)?rows:null;}catch{return null;}
  };
  let appointments=await read(range);
  if(automatic){
    const next=nextDefaultQuickWeek(now,range,appointments);
    if(next!==range){
      const nextAppointments=await read(next);
      if(nextAppointments){range=next;appointments=nextAppointments;}
    }
  }
  return {range:{...range,automatic},appointments:appointments||[]};
}

const privateCalendarLink=input=>{
  if(typeof input!=="string"||!/^\/admin(?:[/?#]|$)/.test(input)||/[\\\s]/.test(input))return "";
  try{const u=new URL(input,"https://admin.invalid");return u.origin==="https://admin.invalid"&&/^\/admin(?:\/|$)/.test(u.pathname)?input:"";}catch{return "";}
};

export const quickBookingCalendarCss=`
.quick-toolbar{display:flex;align-items:center;justify-content:space-between;gap:.55rem 1rem;flex-wrap:wrap;margin:.7rem 0 .9rem}
.quick-toolbar .quick-title,.quick-toolbar .quick-nav{margin:0}.quick-toolbar .quick-nav{gap:.28rem}
.quick-toolbar .quick-nav [aria-disabled]{padding:5px 9px;color:#6f6a60}
.quick-grid-scroll{border:1px solid #e9e2d8;border-radius:12px;background:#fffdf8}
.quick-time-grid{--quick-hour:56px;display:grid;grid-template-columns:64px repeat(var(--quick-days),minmax(92px,1fr));min-width:0}
.quick-time-grid.quick-is-week{min-width:710px}.quick-clock-head,.quick-day-head{align-content:center;min-height:48px;padding:.32rem .5rem;border-bottom:1px solid #e9e2d8}
.quick-clock-head{color:#685e50;font-size:.7rem;text-align:center;font-weight:650}
.quick-day-head{display:grid;text-align:center;border-left:1px solid #eee7dd;font-size:.74rem;text-decoration:none;color:#554c40}
.quick-day-head span{font-size:.96rem;font-weight:650;color:#2b261d}.quick-day-head[aria-current]{background:#f0e9dd}
.quick-clock-axis,.quick-hour-canvas{position:relative;height:calc(var(--quick-hours) * var(--quick-hour))}
.quick-clock-axis{background:#fcf9f3}.quick-clock-axis span{position:absolute;display:block;left:.3rem;right:.3rem;text-align:right;top:var(--quick-top);font-size:.67rem;color:#6d6456;transform:translateY(3px);white-space:nowrap}
.quick-hour-canvas{border-left:1px solid #eee7dd;background:repeating-linear-gradient(to bottom,#ede7dd 0 1px,transparent 1px calc(var(--quick-hour) / 2 - 1px),#f6f2eb calc(var(--quick-hour) / 2 - 1px) calc(var(--quick-hour) / 2),transparent calc(var(--quick-hour) / 2) var(--quick-hour))}
.quick-hour-canvas.quick-closed{background-color:#f8f5ef}.quick-no-times{position:absolute;inset:.65rem .3rem auto;text-align:center;color:#695f50;font-size:.72rem;pointer-events:none}
.quick-time-grid .quick-entry{position:absolute;top:var(--quick-top);height:max(22px,var(--quick-length));left:calc(var(--quick-left,0%) + 3px);width:calc(var(--quick-width,100%) - 6px);overflow:hidden;text-align:left;display:block;box-sizing:border-box;padding:.25rem .3rem;border-radius:6px;font:inherit;font-size:.74rem;line-height:1.21;z-index:1;margin:0;box-shadow:none;text-decoration:none}
.quick-entry strong,.quick-entry small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.quick-entry small{font-size:.66rem;margin-top:.1rem}
.quick-time-grid .quick-open{color:#2e492f;background:#e9f1e4;border:1px dashed #92a787;cursor:pointer}
.quick-time-grid .quick-open:hover{background:#dcebd4}.quick-time-grid .quick-event{color:#3a3042;background:#eee6f4;border:1px solid #dcd1e8;z-index:2}
.quick-time-grid .quick-event.is-pending{background:#fbecd0;border-color:#edd9ac;color:#664a20}
.quick-time-grid .quick-event.is-busy{background:#efebe4;border-color:#dfd7cb;color:#555047}
.quick-time-grid .quick-event.is-free{background:#fffdf8;border-style:dashed}
.quick-all-day{display:grid;gap:3px;align-content:start;padding:4px 3px;border-left:1px solid #eee7dd;border-bottom:1px solid #e9e2d8;min-width:0}
.quick-all-day span,.quick-all-day-agenda span{box-sizing:border-box;border:1px dashed #dfd7cb;border-radius:6px;background:#fffdf8;color:#555047}
.quick-all-day span{padding:.1rem .3rem;font-size:.72rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.quick-all-day-label{min-height:0}
.quick-all-day-agenda{display:none}
.quick-time-grid :is(a,button):focus-visible{outline:2px solid #634323;outline-offset:-2px;z-index:3}
@media(max-width:700px){.quick-time-grid{--quick-hour:52px}.quick-toolbar .quick-nav{margin-bottom:.35rem}}
.quick-agenda-heading{display:none}
.quick-mobile-heading,.quick-mobile-date,.quick-mobile-next,.quick-mobile-search{display:none}
.quick-agenda-controls{display:contents}
@media(max-width:680px){
 .side > .quick-mini,#quick-booking .quick-layout > .quick-mini,
 #quick-booking .quick-page-header,#quick-booking .quick-booking-intro{display:none}
 .quick-mobile-heading{display:block;margin:0 0 .45rem;font-size:1.25rem}
 .quick-agenda-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.45rem;align-items:start}
 .quick-mobile-date,.quick-mobile-next,.quick-mobile-search{display:block}
 .quick-mobile-date[open],.quick-agenda-controls .quick-time-block[open],.quick-agenda-controls [role="status"]{grid-column:1/-1}
 .quick-agenda-controls .quick-time-block{margin:0;max-width:none}
 .quick-mobile-date > summary,.quick-mobile-search > summary,.quick-agenda-controls .quick-time-block > summary{
  box-sizing:border-box;min-height:44px;padding:.58rem .65rem;border:1px solid #d9cebf;border-radius:8px;
  background:#f5efe6;color:#523e2d;font-size:.87rem;cursor:pointer;line-height:1.75
 }
 .quick-agenda-controls .quick-time-block > summary{width:100%}
 .quick-mobile-date .quick-mini{margin-top:.35rem;max-width:none}
 .quick-mobile-date .mini-dates a{display:grid;place-items:center;min-height:40px;box-sizing:border-box}
 .quick-mobile-next{padding:.5rem .65rem;margin:.45rem 0 0;border-radius:8px;background:#f5efe6;color:#523e2d;font-size:.87rem}
 .quick-mobile-next strong{display:block}
 .quick-mobile-next a{display:block;padding:.15rem 0;min-height:44px;box-sizing:border-box}
 .quick-mobile-search{margin:.7rem 0 0}
 .quick-mobile-search form{margin-top:.4rem}
 .quick-mobile-search input{width:0;flex:1;font-size:16px;min-height:44px}
 .quick-mobile-search button{min-height:44px}
 .quick-time-grid .quick-hour-canvas.quick-earlier-empty{display:none}
 .quick-grid-scroll{overflow:visible}
 .quick-time-grid.quick-is-week,.quick-time-grid{display:block;min-width:0}
 .quick-time-grid :is(.quick-clock-head,.quick-clock-axis,.quick-day-head,.quick-all-day){display:none}
 .quick-all-day-agenda{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;font-size:.85rem}.quick-all-day-agenda span{padding:.25rem .5rem;overflow-wrap:anywhere}
 .quick-time-grid .quick-hour-canvas{height:auto;min-height:0;border:0;background:none;padding:.55rem .7rem .75rem;display:grid;gap:.4rem}
 .quick-time-grid .quick-hour-canvas+.quick-hour-canvas{border-top:1px solid #e9e2d8}
 .quick-agenda-heading{display:block;margin:0;font-size:1rem;line-height:1.3}
 .quick-time-grid .quick-entry{position:static;width:100%;height:auto;min-height:44px;padding:.5rem .65rem;font-size:.9rem;overflow-wrap:anywhere}
 .quick-time-grid .quick-entry strong,.quick-time-grid .quick-entry small{white-space:normal}
 .quick-time-grid .quick-entry small{font-size:.78rem}
 .quick-time-grid .quick-no-times{position:static;text-align:left}
 .quick-toolbar .quick-nav a{display:inline-grid;place-items:center;min-height:44px}
 .quick-toolbar .quick-nav :is(a,[aria-disabled]){padding-inline:.38rem;font-size:.84rem}
 .quick-toolbar .quick-nav :is([aria-label="Previous dates"],[aria-label="Next dates"]){min-width:30px;text-align:center;box-sizing:border-box}
 .quick-toolbar .quick-title{font-size:.98rem}
}

`;

function appointmentGrid(range,open,appointments,externalBusy,url,events=[]){
  const perDay=new Map(range.days.map(d=>[d,[]]));
  function add(item,busy,slot){
    const start=Date.parse(slot?item:item?.start), end=slot?start+30*60_000:Date.parse(item?.end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||(!busy&&!slot&&["cancelled","canceled","released"].includes(String(item?.status||"").toLowerCase())))return;
    const startDay=pacificDay(new Date(start)),endDay=pacificDay(new Date(end));
    if(slot&&(startDay<range.today||startDay>range.max))return;
    for(const [day,entries] of perDay){
      if(day<startDay||day>endDay)continue;
      const a=Math.max(day===startDay?localMinute(start):0,busy?min*60:0),b=Math.min(day===endDay?localMinute(end):1440,busy?max*60:1440);
      if(b<=a)continue;
      const name=busy?clean(item.name,200)||"Busy":slot?"Open":clean(item?.name,100)||"Appointment";
      entries.push({a,b,name,clientName:!slot&&!busy?item?.clientName:"",appointmentId:!slot&&!busy?item?.appointmentId:"",slot:slot?item:null,busy,href:busy||slot?"":privateCalendarLink(item?.href),
        at:item?.allDay?"All day":"",free:Boolean(busy&&item.free),tone:busy?(item.free?"is-busy is-free":"is-busy"):String(item?.status||"").toLowerCase()==="pending"?"is-pending":""});
    }
  }
  for(const item of appointments||[])add(item,false,false);
  for(const item of open)add(item,false,true);
  // Show early and evening events too, instead of cutting them off at practice hours.
  const named=(events||[]).filter(e=>Number.isFinite(e?.start)&&Number.isFinite(e?.end)&&e.end>e.start);
  const timed=named.filter(e=>!e.allDay&&range.days.includes(pacificDay(new Date(e.start)))&&pacificDay(new Date(e.start))===pacificDay(new Date(e.end-1)))
    .map(e=>({a:localMinute(e.start),b:localMinute(e.end)||1440}));
  const all=[...perDay.values()].flat().concat(timed), min=Math.min(PRACTICE_OPEN/60,...all.map(e=>Math.floor(e.a/60))),max=Math.max(PRACTICE_CLOSE/60,...all.map(e=>Math.ceil(e.b/60)));
  for(const [start,end] of externalBusy||[])if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)add({start:new Date(start).toISOString(),end:new Date(end).toISOString()},true,false);
  for(const e of named)if(!e.allDay||e.blocks)add({start:new Date(e.start).toISOString(),end:new Date(e.end).toISOString(),name:e.name,allDay:e.allDay,free:!e.blocks},true,false);
  // All-day events marked Free (birthdays, reminders) don't take up bookable hours.
  const notes=new Map(range.days.map(d=>[d,named.filter(e=>e.allDay&&!e.blocks&&pacificDay(new Date(e.start))<=d&&pacificDay(new Date(e.end-1))>=d)]));
  const noteList=d=>notes.get(d).map(e=>`<span title="${esc(e.name)}">${esc(e.name)}</span>`).join("");
  const allDayRow=range.days.some(d=>notes.get(d).length)?`<div class="quick-clock-head quick-all-day-label">All day</div>${range.days.map(d=>`<div class="quick-all-day">${noteList(d)}</div>`).join("")}`:"";
  const percent=m=>((m-min*60)/((max-min)*60)*100).toFixed(5)+"%";
  const time=m=>`${Math.floor(m/60)%12||12}:${String(m%60).padStart(2,"0")} ${m>=720&&m<1440?"PM":"AM"}`;
  const headers=range.days.map(d=>{
    const stamp=utcDate(d), weekday=stamp.toLocaleDateString("en-US",{weekday:"short",timeZone:"UTC"});
    const head=`${esc(weekday)}<span>${stamp.getUTCDate()}</span>`;
    const attr=`class="quick-day-head" aria-label="${esc(labelDay.format(stamp))}"${d===range.today?' aria-current="date"':''}`;
    return d<range.today||d>range.max?`<div ${attr}>${head}</div>`:`<a ${attr} href="${url(d,"day")}">${head}</a>`;
  }).join("");
  const axis=Array.from({length:max-min},(_,i)=>`<span style="--quick-top:${percent((min+i)*60)}">${time((min+i)*60)}</span>`).join("");
  const canvas=range.days.map(d=>{
    const weekday=utcDate(d).getUTCDay(), closed=![1,2,3].includes(weekday);
    const entries=perDay.get(d).sort((a,b)=>a.a-b.a||a.b-b.b);
    const groups=[];
    for(const e of entries){
      const g=groups.at(-1);
      if(!g||g.end<=e.a)groups.push({end:e.b,entries:[e]});
      else{g.end=Math.max(g.end,e.b);g.entries.push(e);}
    }
    const blocks=groups.map(g=>{
      const lanes=[];
      for(const e of g.entries){let lane=lanes.findIndex(x=>x<=e.a);if(lane<0)lane=lanes.length;lanes[lane]=e.b;e.lane=lane;}
      return g.entries.map(e=>{
        const style=`--quick-top:${percent(e.a)};--quick-length:${((e.b-e.a)/((max-min)*60)*100).toFixed(5)}%;--quick-left:${e.lane/lanes.length*100}%;--quick-width:${100/lanes.length}%`;
        const at=(e.at||`${time(e.a)}–${time(e.b)}`)+(e.free?" · Free":"");
        const content=e.slot?`<strong>${esc(time(e.a))} <span aria-hidden="true">+</span></strong>`:`<strong>${esc(e.name)}</strong><small>${esc(at)}</small>`;
        if(e.slot)return `<button class="quick-entry quick-open" name="slot" value="${esc(e.slot)}" style="${style}" aria-label="Book ${esc(labelDay.format(utcDate(d)))} at ${time(e.a)}">${content}</button>`;
        const attrs=`class="quick-entry quick-event ${e.tone}" style="${style}"${e.busy&&e.name!=="Busy"?` title="${esc(e.name+" · "+at)}"`:""}`;
        return e.href?`<a ${attrs} href="${esc(e.href)}"${e.appointmentId?` data-client-appointment="${esc(e.appointmentId)}" data-client-name="${esc(e.clientName||e.name)}"`:""}>${content}</a>`:`<div ${attrs}>${content}</div>`;
      }).join("");
    }).join("");
    return `<div class="quick-hour-canvas${closed?' quick-closed':''}${d<range.today&&!entries.length&&!notes.get(d).length?' quick-earlier-empty':''}" role="group" aria-label="${esc(labelDay.format(utcDate(d)))}"><h3 class="quick-agenda-heading">${esc(labelDay.format(utcDate(d)))}</h3>${notes.get(d).length?`<div class="quick-all-day-agenda"><strong>All day</strong>${noteList(d)}</div>`:""}${blocks||`<span class="quick-no-times">${closed?"Closed":"No openings"}</span>`}</div>`;
  }).join("");
  return `<div class="quick-scroll quick-grid-scroll" tabindex="0" aria-label="Appointment times, Pacific time"><div class="quick-time-grid${range.mode==="week"?' quick-is-week':''}" style="--quick-days:${range.days.length};--quick-hours:${max-min}"><div class="quick-clock-head">Pacific</div>${headers}${allDayRow}<div class="quick-clock-axis" aria-hidden="true">${axis}</div>${canvas}</div></div>`;
}

export function quickBookingCalendar(range,open,proof,inSidebar=false,{appointments=[],busy=[],events=[],blockControl="",customForm="",now=Date.now()}={}){
  const url=(day,view)=>"/admin?quickDate="+encodeURIComponent(day)+"&quickView="+view+"#quick-booking";
  const monthStart=range.first.slice(0,7)+"-01", monthStamp=new Date(monthStart+"T12:00:00Z");
  const monthFmt=new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric",timeZone:"UTC"});
  const monthStep=n=>{const date=new Date(monthStamp);date.setUTCMonth(date.getUTCMonth()+n);return date.toISOString().slice(0,10);};
  const titles=["S","M","T","W","T","F","S"].map(name=>`<span class="mini-label">${name}</span>`).join("");
  const days=(view)=>Array.from({length:42},(_,i)=>{
    const d=dateShift(monthStart,i-monthStamp.getUTCDay()), date=new Date(d+"T12:00:00Z"), n=date.getUTCDate();
    if(!d.startsWith(monthStart.slice(0,7)))return '<span aria-hidden="true"></span>';
    if(d<range.today||d>range.max)return `<span class="mini-off">${n}</span>`;
    return `<a href="${url(d,view)}" aria-label="${esc(labelDay.format(date))}"${d===range.first?' aria-current="date"':""}>${n}</a>`;
  }).join("");
  const after=monthStep(1);
  const corner=range.mode==="month"?monthFmt.format(monthStamp):range.mode==="day"?labelDay.format(new Date(range.first+"T12:00:00Z")):labelDay.format(utcDate(range.days[0]||range.first))+" – "+labelDay.format(utcDate(range.days.at(-1)||range.first));
  const monthly=`<div class="quick-scroll" tabindex="0" aria-label="Monthly appointments"><div class="quick-month">${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(x=>`<strong>${x}</strong>`).join("")}${
    Array.from({length:42},(_,i)=>{
      const d=dateShift(monthStart,i-monthStamp.getUTCDay()),n=new Date(d+"T12:00:00Z").getUTCDate();
      if(!d.startsWith(monthStart.slice(0,7)))return '<span aria-hidden="true"></span>';
      const count=open.filter(iso=>pacificDay(new Date(iso))===d).length;
      if(d<range.today||d>range.max)return `<span class="mini-off">${n}</span>`;
      return `<a href="${url(d,"day")}" aria-label="${esc(labelDay.format(new Date(d+"T12:00:00Z")))}: ${count} open slots">${n}<small>${count?count+" open":"No openings"}</small></a>`;
    }).join("")}</div></div>`;
  const datePicker=(view)=>`<div class="quick-mini"><div class="mini-nav"><b>${esc(monthFmt.format(monthStamp))}</b>
   ${monthStart>range.today?`<a href="${url(range.today,range.mode)}" aria-label="Previous month">‹</a>`:""}
   ${after<=range.max?`<a href="${url(after,range.mode)}" aria-label="Next month">›</a>`:""}</div>
   <div class="mini-dates" aria-label="Choose booking date">${titles}${days(view)}</div></div>`;
  const searchForm=`<form class="admin-client-lookup" role="search" action="/admin/clients" method="post"><input type="search" name="q" placeholder="Search by client name" aria-label="Search by client name" maxlength="100" required autocomplete="off"><button>Search</button></form>`;
  const nextAppointment=appointments.filter(item=>{
    const start=Date.parse(item?.start);
    return item?.status==="confirmed"&&start>=now&&range.days.includes(pacificDay(new Date(start)));
  }).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
  const nextHref=privateCalendarLink(nextAppointment?.href);
  const nextLabel=nextAppointment?`${esc(clean(nextAppointment.name,100)||"Appointment")} · ${esc(labelDay.format(utcDate(pacificDay(new Date(nextAppointment.start)))))} at ${esc(timeFmt.format(new Date(nextAppointment.start)))}`:"";
  const nextLink=nextHref?`<a href="${esc(nextHref)}"${nextAppointment.appointmentId?` data-client-appointment="${esc(nextAppointment.appointmentId)}" data-client-name="${esc(nextAppointment.clientName||nextAppointment.name)}"`:""}>${nextLabel}</a>`:nextLabel;
  const mobileNext=nextAppointment?`<div class="quick-mobile-next"><strong>Next appointment in this view</strong>${nextLink}</div>`:"";
  const calendar=`<section id="quick-booking" aria-label="Quick booking" data-calendar-date="${esc(range.first)}" data-calendar-view="${esc(range.mode)}"${range.automatic?' data-calendar-auto="true"':""}><div class="quick-page-header"><h2>Book a client</h2>${searchForm}</div><p class="quick-booking-intro">Click an open start, then choose the session length and find or add a client. Pacific time. No card charge to reserve a package visit.</p>
   <h2 class="quick-mobile-heading">${range.first===range.today?"Today’s agenda":"Calendar agenda"}</h2>
   <div class="quick-agenda-controls"><details class="quick-mobile-date"><summary>Choose date</summary>${datePicker("day")}</details>${blockControl}${customForm}</div>${mobileNext}
   <div class="quick-layout${inSidebar?" quick-layout-sidebar":""}">${inSidebar?"":datePicker(range.mode)}
   <div class="quick-schedule"><div class="quick-toolbar"><div class="quick-title"><strong>${esc(corner)}</strong></div>
   <nav aria-label="Booking calendar controls" class="quick-nav">
    <a href="${url(range.today,range.mode)}">Today</a>
    <a href="${url(range.first,"day")}"${range.mode==="day"?' aria-current="true"':""}>Day</a>
    <a href="${range.automatic?"/admin#quick-booking":url(range.first,"week")}"${range.mode==="week"?' aria-current="true"':""}>Week</a>
    <a href="${url(range.first,"month")}"${range.mode==="month"?' aria-current="true"':""}>Month</a>
    ${range.prev===range.first?'<span aria-disabled="true" aria-label="Previous dates">‹</span>':`<a href="${url(range.prev,range.mode)}" aria-label="Previous dates">‹</a>`}
    ${range.next===range.first?'<span aria-disabled="true" aria-label="Next dates">›</span>':`<a href="${url(range.next,range.mode)}" aria-label="Next dates">›</a>`}
   </nav></div>${range.mode==="month"?monthly:`<form action="/admin/actions/quick-client" method="post"><input type="hidden" name="proof" value="${esc(proof)}">${appointmentGrid(range,open,appointments,busy,url,events)}</form>`}</div></div><details class="quick-mobile-search"><summary>Find a client</summary>${searchForm}</details></section>`;
  return inSidebar?{calendar,datePicker:datePicker(range.mode)}:calendar;
}

const editDistance=(a,b)=>{
  let rows=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const next=[i];
    for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,rows[j]+1,rows[j-1]+(a[i-1]===b[j-1]?0:1));
    rows=next;
  }
  return rows.at(-1);
};
// "Jhon" for "John": one adjacent pair typed in the wrong order.
const swappedLetters=(a,b)=>{
  if(a.length!==b.length)return false;
  const i=[...a].findIndex((c,n)=>c!==b[n]);
  return i>=0&&a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
};
export function rankQuickClients(rows, query) {
  const terms=tokens(query).slice(0,8);
  if(!terms.length)return [];
  return rows.map(row=>{
    const names=tokens(row.name), email=tokens(row.email), all=[...names,...email];
    const scores=terms.map(term=>Math.max(0,...all.map(w=>w===term?8:w.startsWith(term)?6:w.includes(term)?4:
      term.length>=3 && Math.abs(w.length-term.length)<=1 && (editDistance(w,term)<=1||swappedLetters(w,term))?2:0)));
    return {row,score:scores.every(Boolean)?scores.reduce((a,b)=>a+b,0):0};
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score||a.row.name.localeCompare(b.row.name)).slice(0,12).map(x=>x.row);
}
export async function findQuickClients(db,query){
  const q=clean(query,100);
  if(q.length<2)return [];
  // Candidate set: full text matches first, then initial-character/name or email matches.
  const prefix=tokens(q)[0]?.slice(0,1)||"-";
  const base=q.toLowerCase();
  const {results=[]}=await db.prepare(`SELECT id,name,email FROM clients
    WHERE instr(lower(name),?)>0 OR instr(lower(email),?)>0 OR instr(lower(name),?)>0
    ORDER BY (instr(lower(name),?)>0 OR instr(lower(email),?)>0) DESC, created_at DESC,id LIMIT 500`)
    .bind(base,base,prefix,base,base).all();
  return rankQuickClients(results,q);
}
export async function loadQuickClient(db,id){
  return ID.test(id||"")?await db.prepare("SELECT id,name,email FROM clients WHERE id=?").bind(id).first():null;
}
export function quickNewClient(name,email){
  const n=clean(name,100),e=clean(email,254).toLowerCase();
  if(n.length<2||!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[-a-z0-9]+(?:\.[-a-z0-9]+)+$/i.test(e))return null;
  return {name:n,email:e};
}
export async function prepareQuickClient(db,{clientId,name,email}){
  if(clientId)return await loadQuickClient(db,clientId);
  const proposed=quickNewClient(name,email);
  if(!proposed)return null;
  return await db.prepare("SELECT id,name,email FROM clients WHERE email=?").bind(proposed.email).first()||proposed;
}
export async function quickPackages(db,clientId,start,minutes=90){
  if(!ID.test(clientId||"")||!Number.isFinite(canonical(start)))return [];
  const {results=[]}=await db.prepare(`SELECT id,plan,sessions,remaining,expires_on FROM practice_quick_book_packages
    WHERE client_id=? AND remaining>0 AND first_visit<? AND date(?)<expires_on ORDER BY expires_on,id`).bind(clientId,start,start).all();
  // Keep existing paid 60-minute packages on the portal; expose imported 60-minute credits to staff.
  return results.filter(p=>minutes===60?p.plan==="legacy-60"&&shortPackageId(p.id):!shortPackageId(p.id));
}
export async function quickPendingTimes(db,from,to){
  const {results=[]}=await db.prepare(`SELECT starts_at FROM practice_manual_visits
    WHERE state='pending' AND starts_at>=? AND starts_at<?`).bind(new Date(from).toISOString(),new Date(to).toISOString()).all();
  return results.map(x=>Date.parse(x.starts_at));
}

// Raw intervals: callers add directional or symmetric buffers as appropriate.
export async function manualBlockedWindows(db,from,to,{excludeVisit=null,excludeMove=null,includeMoves=false}={}){
  const start=new Date(from-120*60000).toISOString(),end=new Date(to).toISOString();
  const {results=[]}=await db.prepare(`SELECT v.* FROM practice_manual_visits v
    WHERE v.starts_at>=? AND v.starts_at<? AND v.id<>COALESCE(?, '') AND v.state IN ('pending','confirmed')`)
    .bind(start,end,excludeVisit).all();
  let occupied=results;
  if(includeMoves){
    const moves=await db.prepare(`SELECT v.*,a.target_start FROM practice_manual_schedule_actions a JOIN practice_manual_visits v ON v.id=a.visit_id
      WHERE a.state='pending' AND a.kind='move' AND a.target_start>=? AND a.target_start<? AND a.id<>COALESCE(?, '')`)
      .bind(start,end,excludeMove).all();
    occupied=occupied.concat((moves.results||[]).map(v=>({...v,starts_at:v.target_start})));
  }
  return occupied.map(v=>{const t=Date.parse(v.starts_at);return [t,t+visitLength(v,90*60000)];}).filter(([a,b])=>b>from-30*60000&&a<to);
}

const loadVisit=(db,id)=>db.prepare(`SELECT v.*,c.name,c.email FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id WHERE v.id=?`).bind(id).first();
function matchesEvent(event,visit,start,length){
 return event?.id===visit.id&&event.status==="confirmed"&&Date.parse(event.start?.dateTime)===start&&Date.parse(event.end?.dateTime)===start+length
  &&event.extendedProperties?.private?.manualBooking===visit.id;
}
export async function confirmQuickBooking({db,env,gcal,busyTimes,slotOk,length,buffer,sendMail,emailFactory,eventFactory,now,sendConfirmationText,packagesForSlot=quickPackages}, input){
  const {operationId,slot,selectedPackage,creditsBefore}=input,t=canonical(slot),phone=input.phone??null;
  assert(phone===null||/^\+[1-9][0-9]{7,14}$/.test(phone),"invalid");
  const minutes=input.durationMinutes??90, cash=input.inviteCashTerms??null;
  const validCash=cash!==null&&cash===encodeInviteCash(minutes)&&!selectedPackage;
  assert(OP.test(operationId||"")&&Number.isFinite(t)&&(cash===null?([30,60,90].includes(minutes)&&(!selectedPackage||(minutes===60?shortPackageId(selectedPackage):!shortPackageId(selectedPackage)))):validCash),"invalid");
  if(minutes!==90)length=minutes*60000;
  if(minutes===60&&!selectedPackage&&!validCash)await ensureDurationOverride(db);
  const existing=await loadVisit(db,operationId);
  const client=await prepareQuickClient(db,input);
  assert(client&&client.email===input.reviewedEmail&&client.name===input.reviewedName,"client_changed");
  assert(!selectedPackage||(client.id&&Number.isSafeInteger(creditsBefore)&&creditsBefore>0),"package_changed");
  if(existing){
    assert(existing.starts_at===slot&&existing.email===client.email&&existing.package_id===(selectedPackage||null)
     &&manualVisitMinutes(existing)===minutes&&(existing.invite_cash_terms??null)===cash&&(existing.phone_e164??null)===phone&&existing.credits_before===(selectedPackage?creditsBefore:null),"invalid");
    assert(existing.state!=="released","slot_changed");
  }else{
    assert(slotOk(t,await busyTimes(env,t-length-buffer,t+length+buffer),now),"slot_changed");
    // Recheck package and time within the serialized booking lock; a DB trigger protects the credit as well.
    if(selectedPackage){
      const packages=await packagesForSlot(db,client.id,slot,minutes);
      assert(packages.some(p=>p.id===selectedPackage&&p.remaining===creditsBefore),"package_changed");
    }
    try{
      const unpaidSixty=minutes===60&&!selectedPackage&&!validCash;
      const createVisit=validCash
        ?db.prepare(`INSERT INTO practice_manual_visits(id,client_id,starts_at,package_id,credits_before,created_at,duration_minutes,phone_e164,invite_cash_terms)
          SELECT ?,c.id,?,NULL,NULL,?,90,?,? FROM clients c WHERE c.email=? AND c.name=? ON CONFLICT(id) DO NOTHING`)
          .bind(operationId,slot,new Date(now).toISOString(),phone,cash,client.email,client.name)
        :unpaidSixty
        ?db.prepare(`INSERT INTO practice_manual_visits(id,client_id,starts_at,package_id,credits_before,created_at,duration_minutes,phone_e164,appointment_duration_override)
          SELECT ?,c.id,?,NULL,NULL,?,90,?,60 FROM clients c WHERE c.email=? AND c.name=? ON CONFLICT(id) DO NOTHING`)
          .bind(operationId,slot,new Date(now).toISOString(),phone,client.email,client.name)
        :(minutes===30||phone)
        ?db.prepare(`INSERT INTO practice_manual_visits(id,client_id,starts_at,package_id,credits_before,created_at,duration_minutes,phone_e164)
          SELECT ?,c.id,?,?,?,?,?,? FROM clients c WHERE c.email=? AND c.name=? ON CONFLICT(id) DO NOTHING`)
          .bind(operationId,slot,selectedPackage||null,selectedPackage?creditsBefore:null,new Date(now).toISOString(),shortPackageId(selectedPackage)?90:minutes,phone,client.email,client.name)
        :db.prepare(`INSERT INTO practice_manual_visits(id,client_id,starts_at,package_id,credits_before,created_at)
          SELECT ?,c.id,?,?,?,? FROM clients c WHERE c.email=? AND c.name=?
          ON CONFLICT(id) DO NOTHING`).bind(operationId,slot,selectedPackage||null,selectedPackage?creditsBefore:null,new Date(now).toISOString(),client.email,client.name);
      if(client.id)await createVisit.run();
      else await db.batch([
        db.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),client.email,client.name),
        createVisit,
      ]);
    }catch(e){
      if(/quick_booking_package_changed/.test(e?.message||""))throw Object.assign(Error("package_changed"),{code:"package_changed"});
      if(/UNIQUE constraint failed: practice_manual_visits.starts_at/.test(e?.message||""))throw Object.assign(Error("slot_changed"),{code:"slot_changed"});
      throw e;
    }
  }
  let visit=await loadVisit(db,operationId);
  assert(visit,"client_changed");
  if(visit.state==="pending"){
    // A replay first looks up the stable Google event ID; never create a second event.
    let event=await gcal(env,"/"+visit.id);
    if(!event){
      const busy=await busyTimes(env,t-length-buffer,t+length+buffer);
      if(!slotOk(t,busy,now)){
        // As a second precaution re-read after free/busy before releasing the package reservation.
        event=await gcal(env,"/"+visit.id);
        if(!event){
          assert(!visit.calendar_attempted_at,"calendar_pending");
          await db.prepare("UPDATE practice_manual_visits SET state='released' WHERE id=? AND state='pending' AND calendar_attempted_at IS NULL").bind(visit.id).run();
          assert(false,"slot_changed");
        }
      }
    }
    if(!event){
      await db.prepare("UPDATE practice_manual_visits SET calendar_attempted_at=COALESCE(calendar_attempted_at,?) WHERE id=?")
       .bind(now,visit.id).run();
      try{event=await gcal(env,"","POST",eventFactory(visit));}
      catch{event=await gcal(env,"/"+visit.id);}
    }
    assert(matchesEvent(event,visit,t,length),"calendar_pending");
    await db.prepare("UPDATE practice_manual_visits SET state='confirmed',booked_at=? WHERE id=? AND state='pending'")
     .bind(new Date(now).toISOString(),visit.id).run();
    visit=await loadVisit(db,operationId);
  }
  if(visit.state==="confirmed"&&!visit.cancelled_at&&env.GOOGLE_BOOKING_INVITE_ORGANIZER &&
     Date.parse(visit.created_at) >= Date.parse(env.GOOGLE_BOOKING_INVITES_SINCE||"")){
    await inviteBookingGuest(env,gcal,visit.id,visit.email,e=>matchesEvent(e,visit,t,length),now);
  }
  // Use Resend idempotency, but stop automatic retries before its 24-hour retention expires.
  if(visit.mail_state==="unsent"||visit.mail_state==="pending"){
    if(visit.mail_attempted_at && now-visit.mail_attempted_at >= 20*3600000){
      await db.prepare("UPDATE practice_manual_visits SET mail_state='needs_review' WHERE id=? AND mail_state='pending'").bind(visit.id).run();
    }else{
      await db.prepare("UPDATE practice_manual_visits SET mail_state='pending',mail_attempted_at=COALESCE(mail_attempted_at,?) WHERE id=?")
       .bind(now,visit.id).run();
      const receipt=await Promise.resolve().then(()=>emailFactory(visit)).then(message=>sendMail(env,"quick-booking/"+visit.id,message)).catch(()=>null);
      if(receipt)await db.prepare("UPDATE practice_manual_visits SET mail_state='accepted' WHERE id=?").bind(visit.id).run();
    }
  }
  const confirmed=await loadVisit(db,operationId);
  if(sendConfirmationText&&confirmed?.state==="confirmed"&&confirmed.mail_attempted_at&&now-confirmed.mail_attempted_at<20*3600000){
    try{await sendConfirmationText(env,confirmed,now);}
    catch{console.error("Manual booking text could not be processed");}
  }
  return confirmed;
}

export const quickChangesEnabled=env=>quickBookingEnabled(env)&&env.PRACTICE_QUICK_CHANGES==="enabled";
export const loadManualVisit=loadVisit;
export const manualEventMatches=(event,visit,length)=>matchesEvent(event,visit,canonical(visit.starts_at),visitLength(visit,length));
const loadManualChange=(db,id)=>db.prepare("SELECT * FROM practice_manual_schedule_actions WHERE id=?").bind(id).first();
async function ensureMoveMinutes(db){
  const stmt=db.prepare("PRAGMA table_info(practice_manual_schedule_actions)"),ready=typeof stmt.all==="function"?stmt:stmt.bind();
  const cols=(await ready.all()).results||[];
  if(cols.some(x=>x.name==="new_minutes"))return;
  const alter=db.prepare("ALTER TABLE practice_manual_schedule_actions ADD COLUMN new_minutes INTEGER");
  await (typeof alter.run==="function"?alter:alter.bind()).run();
}
export async function manualChangesForAdmin(db,from){
  const {results=[]}=await db.prepare(`SELECT id,visit_id,kind,state,mail_state,target_start FROM practice_manual_schedule_actions
    WHERE state='pending' OR (state='applied' AND mail_state IN ('unsent','pending') AND started_at>=?) ORDER BY started_at DESC LIMIT 100`).bind(from).all();
  return results;
}
export async function manualMoveTargets(db,from,to,except){
  const {results=[]}=await db.prepare(`SELECT target_start FROM practice_manual_schedule_actions WHERE state='pending'
   AND kind='move' AND target_start>=? AND target_start<? AND id<>COALESCE(?, '')`)
    .bind(new Date(from).toISOString(),new Date(to).toISOString(),except||null).all();
  return results.map(x=>Date.parse(x.target_start));
}
export async function canMoveManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,now},visitId,target,operationId,minutes){
  const v=await loadVisit(db,visitId),to=canonical(target);
  if(!v||v.state!=="confirmed"||!Number.isFinite(to)||canonical(v.starts_at)===to)return false;
  const duration=(minutes??manualVisitMinutes(v))*60000;
  const fromMs=to-Math.max(length,duration)-buffer,toMs=to+Math.max(length,duration)+buffer;
  const [calendar,manual]=await Promise.all([
    busyTimes(env,fromMs,toMs),manualBlockedWindows(db,fromMs,toMs,{excludeVisit:visitId,excludeMove:operationId,includeMoves:true})
  ]);
  const occupied=[...calendar,...manual];
  if(!slotOk(to,occupied,now,duration))return false;
  if(!v.package_id||minutes&&minutes!==manualVisitMinutes(v))return !v.package_id;
  // A move preserves the debit, so an exhausted balance isn't an obstacle; expiry still applies.
  const normal=await db.prepare(`SELECT 1 AS eligible FROM practice_quick_book_packages
       WHERE id=? AND client_id=? AND first_visit<? AND date(?)<expires_on`).bind(v.package_id,v.client_id,target,target).first();
  if(normal)return true;
  if(env.PRACTICE_SELF_PACKAGE_BOOKING!=="enabled")return false;
  return Boolean(await db.prepare(`SELECT 1 AS eligible FROM practice_self_book_packages p JOIN practice_self_package_ops o ON o.package_id=p.id
       WHERE o.id=? AND p.id=? AND p.client_id=? AND p.first_visit<? AND date(?)<p.expires_on`)
       .bind(visitId,v.package_id,v.client_id,target,target).first());
}
export async function changeManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,sendMail,emailFactory,now,ownerCopies=false},input){
  const {operationId,visitId,kind,expectedStart,targetStart}=input;
  const target=kind==="move"?targetStart:null,old=canonical(expectedStart);
  assert(OP.test(operationId||"")&&OP.test(visitId||"")&&Number.isFinite(old)&&
    (kind==="cancel"||kind==="move"&&Number.isFinite(canonical(target))&&target!==expectedStart),"invalid");
  let v=await loadVisit(db,visitId),a=await loadManualChange(db,operationId);
  assert(v,"not_found");
  if(kind==="move"){await ensureDurationOverride(db);v=await loadVisit(db,visitId);a=await loadManualChange(db,operationId);}
  const currentMinutes=manualVisitMinutes(v);
  const newMinutes=kind==="move"?(a?.new_minutes??input.newMinutes??currentMinutes):currentMinutes;
  assert([30,60,90].includes(newMinutes)&&(newMinutes===currentMinutes||!v.package_id),"invalid");
  const duration=newMinutes*60000,oldDuration=currentMinutes*60000;
  const toEmail=a?.recipient_email||input.reviewedEmail,toName=a?.recipient_name||input.reviewedName;
  assert(toEmail===v.email&&toName===v.name,"client_changed");
  if(a){
    assert(a.visit_id===visitId&&a.kind===kind&&a.expected_start===expectedStart&&a.target_start===target&&(kind!=="move"||(a.new_minutes??currentMinutes)===newMinutes),"invalid");
    assert(a.state!=="rejected","slot_changed");
  }else{
    assert(v.state==="confirmed"&&v.starts_at===expectedStart&&old>now,"visit_changed");
    if(kind==="move")assert(await canMoveManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,now},visitId,target,null,newMinutes),"slot_changed");
    try{
      await ensureMoveMinutes(db);
      const create=db.prepare(`INSERT INTO practice_manual_schedule_actions(id,visit_id,kind,expected_start,target_start,started_at,recipient_email,recipient_name,new_minutes)
       SELECT ?,v.id,?,?,?,?,?,?,? FROM practice_manual_visits v WHERE v.id=? AND v.state='confirmed' AND v.starts_at=?
       ON CONFLICT(id) DO NOTHING`).bind(operationId,kind,expectedStart,target,new Date(now).toISOString(),toEmail,toName,kind==="move"?newMinutes:null,visitId,expectedStart);
      if(ownerCopies){await ensureScheduleOwnerCopies(db);await db.batch([create,scheduleOwnerCopyReceipt(db,"manual",operationId)]);}else await create.run();
    }catch(e){
      if(/UNIQUE constraint failed: practice_manual_schedule_actions/.test(e?.message||""))assert(false,"change_pending");
      throw e;
    }
    a=await loadManualChange(db,operationId);
    assert(a,"visit_changed");
  }
  if(a.state==="pending"){
    let event=await gcal(env,"/"+visitId);
    const moved=e=>matchesEvent(e,v,canonical(target),duration)&&e.extendedProperties?.private?.manualAction===operationId;
    let verified=kind==="cancel"?Boolean(a.calendar_attempted_at&&(!event||event.status==="cancelled")):moved(event);
    if(!verified){
      assert(matchesEvent(event,v,old,oldDuration)&&typeof event.etag==="string"&&event.etag.length,"calendar_pending");
      if(kind==="move"){
        const free=await canMoveManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,now},visitId,target,operationId,newMinutes);
        if(!free){
          if(!a.calendar_attempted_at)await db.prepare("UPDATE practice_manual_schedule_actions SET state='rejected' WHERE id=? AND state='pending'").bind(operationId).run();
          assert(false,a.calendar_attempted_at?"calendar_pending":"slot_changed");
        }
      }
      await db.prepare("UPDATE practice_manual_schedule_actions SET calendar_attempted_at=COALESCE(calendar_attempted_at,?) WHERE id=? AND state='pending'").bind(now,operationId).run();
      const invited=approvedBookingGuest(event);
      assert(!event.attendeesOmitted&&(!event.attendees?.length||invited),"calendar_pending");
      const eventPath="/"+visitId+(invited?"?sendUpdates=all":"");
      const writeOptions={ifMatch:event.etag,...(invited?{asInviteOrganizer:true}:{})};
      if(kind==="move"){
        try{
          const body={start:{dateTime:target,timeZone:"America/Los_Angeles"},end:{dateTime:new Date(canonical(target)+duration).toISOString(),timeZone:"America/Los_Angeles"},
           ...(newMinutes!==currentMinutes?{summary:(newMinutes===30?"Complimentary 30-minute massage":newMinutes+"-minute massage")+" · "+v.name}:{}),
           extendedProperties:{private:{...event.extendedProperties.private,manualAction:operationId}}};
          event=await gcal(env,eventPath,"PATCH",body,writeOptions);
          verified=moved(event);
        }catch{}
        if(!verified)verified=moved(await gcal(env,"/"+visitId));
      }else{
        // Absence counts only after this signed operation saw and attempted to cancel the recorded event.
        try{await gcal(env,eventPath,"DELETE",undefined,writeOptions);}catch{}
        const check=await gcal(env,"/"+visitId);
        verified=!check||check.status==="cancelled";
      }
    }
    assert(verified,"calendar_pending");
    const setVisit=kind==="cancel"
      ? db.prepare("UPDATE practice_manual_visits SET state='released',cancelled_at=?,last_change_id=? WHERE id=? AND state='confirmed' AND starts_at=?")
          .bind(a.started_at,operationId,visitId,expectedStart)
      : newMinutes===currentMinutes
        ? db.prepare("UPDATE practice_manual_visits SET starts_at=?,last_change_id=? WHERE id=? AND state='confirmed' AND starts_at=?")
          .bind(target,operationId,visitId,expectedStart)
        : db.prepare("UPDATE practice_manual_visits SET starts_at=?,last_change_id=?,duration_minutes=?,appointment_duration_override=? WHERE id=? AND state='confirmed' AND starts_at=? AND package_id IS NULL")
          .bind(target,operationId,storedVisitDuration(newMinutes).duration,storedVisitDuration(newMinutes).override,visitId,expectedStart);
    await db.batch([setVisit,db.prepare(`UPDATE practice_manual_schedule_actions SET state='applied'
      WHERE id=? AND state='pending' AND EXISTS(SELECT 1 FROM practice_manual_visits v WHERE
       v.id=practice_manual_schedule_actions.visit_id AND v.last_change_id=practice_manual_schedule_actions.id)`).bind(operationId)]);
    a=await loadManualChange(db,operationId);v=await loadVisit(db,visitId);
    assert(a?.state==="applied","calendar_pending");
  }
  // A later move/cancel makes an old unconfirmed notice stale. Never send it again.
  if(v.last_change_id!==operationId)return {visit:v,action:a,stale:true};
  if(a.mail_state==="unsent"||a.mail_state==="pending"){
    if(a.mail_attempted_at&&now-a.mail_attempted_at>=20*3600000){
      await db.prepare("UPDATE practice_manual_schedule_actions SET mail_state='needs_review' WHERE id=? AND mail_state='pending'").bind(operationId).run();
    }else{
      await db.prepare("UPDATE practice_manual_schedule_actions SET mail_state='pending',mail_attempted_at=COALESCE(mail_attempted_at,?) WHERE id=?")
       .bind(now,operationId).run();
      const message=emailFactory(v,a),cc=ownerCopies&&await scheduleOwnerCopy(db,"manual",operationId);
      const receipt=await sendMail(env,"quick-booking/change/"+operationId,{...message,...(cc?{ccOwner:true}:{})}).catch(()=>null);
      if(receipt)await db.prepare("UPDATE practice_manual_schedule_actions SET mail_state='accepted' WHERE id=?").bind(operationId).run();
    }
    a=await loadManualChange(db,operationId);
  }
  return {visit:v,action:a};
}
