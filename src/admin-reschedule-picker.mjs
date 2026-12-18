// One compact, progressive-enhancement date/time picker shared by both owner reschedule flows.
// All choices are server-approved candidates; the existing review/apply routes still validate availability.
const zone="America/Los_Angeles";
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const keyFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
const weekdayFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short"});
const dateFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"short",day:"numeric"});
const fullFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"long",month:"long",day:"numeric",year:"numeric"});
const timeFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,hour:"numeric",minute:"2-digit"});
function dayKey(date){const p=Object.fromEntries(keyFmt.formatToParts(date).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
export function groupRescheduleSlots(slots){
 const groups=new Map();
 for(const iso of [...new Set(slots)].filter(x=>typeof x==="string"&&Number.isFinite(Date.parse(x))).sort((a,b)=>Date.parse(a)-Date.parse(b))){
  const dt=new Date(iso),day=dayKey(dt);
  if(!groups.has(day))groups.set(day,{day,weekday:weekdayFmt.format(dt),date:dateFmt.format(dt),full:fullFmt.format(dt),slots:[]});
  groups.get(day).slots.push({iso,label:timeFmt.format(dt)});
 }
 return [...groups.values()];
}
export function reschedulePicker(slots,name,current){
 if(!["target","nextStart"].includes(name))throw new Error("Invalid reschedule field");
 const groups=groupRescheduleSlots(slots);if(!groups.length)return '<p class="muted">No suggested openings. You can enter a custom date and time below.</p>';
 const start=Number.isFinite(Date.parse(current))?dayKey(new Date(current)):"";
 const initial=groups.some(g=>g.day===start)?start:groups[0].day;
 return '<div class="reschedule-picker" data-reschedule-picker data-initial-day="'+esc(initial)+'">'+
  '<div data-picker-fallback><label>Available time (Pacific) <select name="'+name+'" required><option value="">Choose a time</option>'+
  groups.flatMap(g=>g.slots.map(s=>'<option value="'+esc(s.iso)+'">'+esc(g.full+' · '+s.label)+'</option>')).join("")+
  '</select></label> <button>Review new time</button></div>'+
  '<div data-picker-interactive hidden><h2 class="rs-heading">Choose a date</h2>'+
  '<div class="rs-date-nav"><button type="button" data-date-prev aria-label="Earlier dates">‹</button><div class="rs-dates" aria-label="Available dates">'+
  groups.map(g=>'<button class="rs-date" type="button" data-slot-date="'+esc(g.day)+'" aria-label="'+esc(g.full)+'" aria-pressed="false" hidden><small>'+esc(g.weekday)+'</small><b>'+esc(g.date)+'</b></button>').join("")+
  '</div><button type="button" data-date-next aria-label="Later dates">›</button></div><p class="muted rs-range" aria-live="polite" data-date-range></p>'+
  '<h2 class="rs-heading">Choose a time <small>Pacific</small></h2><p class="muted rs-picked-date" data-picked-date></p>'+
  groups.map(g=>'<div data-time-day="'+esc(g.day)+'" data-full-date="'+esc(g.full)+'" hidden><div class="rs-times">'+
  g.slots.map(s=>'<button type="button" data-slot-time="'+esc(s.iso)+'" aria-pressed="false" hidden>'+esc(s.label)+'</button>').join("")+
  '</div><div class="rs-time-nav"><button type="button" data-time-prev hidden>Earlier times</button><button type="button" data-time-next hidden>More times</button></div></div>').join("")+
  '<input type="hidden" data-picker-value name="'+name+'" disabled><p class="rs-selection" role="status" data-picker-selection>Select a time to continue.</p><button class="rs-review" data-picker-review disabled>Review new time</button></div></div>';
}
export const reschedulePickerCSS=String.raw`
.reschedule-picker{max-width:600px;min-width:0;padding:16px;background:#fffdf8;border:1px solid #ded7ca;border-radius:12px;margin:18px 0}
.reschedule-picker [hidden]{display:none!important}.rs-heading{font-size:1rem;margin:0 0 10px;font-weight:700;display:flex;justify-content:space-between;align-items:baseline;gap:8px}.rs-heading small{font-size:.76rem;font-weight:500;color:#625951}
.rs-date-nav{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;gap:4px;align-items:stretch}.rs-dates{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.rs-date-nav>button,.rs-date,.rs-times button,.rs-time-nav button{font:inherit;background:#f8f5ef;color:#292723;border:1px solid #ded7ca;border-radius:8px;cursor:pointer;min-height:44px}.rs-date-nav>button{font-size:1.4rem;padding:0}.rs-date-nav>button:disabled,.rs-review:disabled{opacity:.43;cursor:default}.rs-date{padding:7px 2px;overflow-wrap:normal;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:3px}.rs-date small{font-size:.7rem}.rs-date b{font-size:.79rem;line-height:1.1;text-align:center}.rs-date[aria-pressed=true],.rs-times button[aria-pressed=true]{background:#292723;color:#fffdf8;border-color:#292723}
.rs-range,.rs-picked-date{font-size:.8rem;margin:6px 0 16px}.rs-picked-date{margin:0 0 10px}.rs-times{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.rs-times button{padding:8px 3px;font-size:.88rem;white-space:nowrap}.rs-time-nav{display:flex;justify-content:space-between;gap:8px;margin-top:8px}.rs-time-nav button{background:transparent;padding:6px 9px;font-size:.83rem;text-decoration:underline;border:0;color:#69452e}.rs-review{width:100%;min-height:48px;font:inherit;font-weight:700;color:#fffdf8;background:#292723;border:0;border-radius:8px;cursor:pointer}.rs-selection{font-size:.86rem;min-height:1.5rem;margin:12px 0}.reschedule-custom{max-width:600px;margin:12px 0 20px}.reschedule-custom summary{cursor:pointer;font-weight:650;min-height:44px;align-content:center}.reschedule-custom form{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:end}.reschedule-custom label{display:grid;gap:4px;font-size:.85rem;min-width:0}.reschedule-custom :is(input,button){font-size:16px;min-height:44px;width:100%;min-width:0}.reschedule-custom form button{grid-column:1/-1}
@media(max-width:680px){.reschedule-picker{padding:12px}.rs-date-nav{grid-template-columns:36px minmax(0,1fr) 36px;gap:3px}.rs-dates{gap:4px}.rs-date-nav>button{min-height:44px}.rs-date b{font-size:.73rem}.rs-times{grid-template-columns:repeat(2,minmax(0,1fr))}.reschedule-custom form{grid-template-columns:1fr}}
`;

export const reschedulePickerScript=String.raw`
(()=>{
 for(const root of document.querySelectorAll("[data-reschedule-picker]")){
  const fallback=root.querySelector("[data-picker-fallback]"),ui=root.querySelector("[data-picker-interactive]"),field=root.querySelector("[data-picker-value]"),review=root.querySelector("[data-picker-review]"),select=fallback?.querySelector("select");
  const dates=[...root.querySelectorAll("[data-slot-date]")],groups=[...root.querySelectorAll("[data-time-day]")],datePrev=root.querySelector("[data-date-prev]"),dateNext=root.querySelector("[data-date-next]"),range=root.querySelector("[data-date-range]"),picked=root.querySelector("[data-picked-date]"),status=root.querySelector("[data-picker-selection]");
  if(!ui||!select||!field||!review||!dates.length||!groups.length||!datePrev||!dateNext||!range||!picked||!status)continue;
  const dateSize=4,timeSize=5;let selected=Math.max(0,dates.findIndex(d=>d.dataset.slotDate===root.dataset.initialDay)),datePage=Math.floor(selected/dateSize),timePage=0,chosen="";
  const active=()=>groups.find(g=>g.dataset.timeDay===dates[selected].dataset.slotDate);
  function showDatePage(){dates.forEach((d,i)=>{d.hidden=Math.floor(i/dateSize)!==datePage;d.setAttribute("aria-pressed",String(i===selected));});datePrev.disabled=datePage===0;dateNext.disabled=(datePage+1)*dateSize>=dates.length;range.textContent="Available dates "+(datePage*dateSize+1)+"–"+Math.min(dates.length,(datePage+1)*dateSize)+" of "+dates.length;}
  function showTimePage(){const g=active();if(!g)return;const times=[...g.querySelectorAll("[data-slot-time]")];times.forEach((t,i)=>{t.hidden=Math.floor(i/timeSize)!==timePage;t.setAttribute("aria-pressed",String(t.dataset.slotTime===chosen));});g.querySelector("[data-time-prev]").hidden=timePage===0;g.querySelector("[data-time-next]").hidden=(timePage+1)*timeSize>=times.length;}
  function chooseDate(i){selected=i;datePage=Math.floor(i/dateSize);timePage=0;chosen="";field.value="";review.disabled=true;status.textContent="Select a time to continue.";groups.forEach(g=>g.hidden=g!==active());picked.textContent=active()?.dataset.fullDate||"";showDatePage();showTimePage();}
  dates.forEach((d,i)=>d.addEventListener("click",()=>chooseDate(i)));
  datePrev.addEventListener("click",()=>{if(datePage>0){datePage--;showDatePage();}});
  dateNext.addEventListener("click",()=>{if((datePage+1)*dateSize<dates.length){datePage++;showDatePage();}});
  for(const g of groups){
   g.querySelector("[data-time-prev]").addEventListener("click",()=>{if(g===active()&&timePage>0){timePage--;showTimePage();}});
   g.querySelector("[data-time-next]").addEventListener("click",()=>{if(g===active()&&(timePage+1)*timeSize<g.querySelectorAll("[data-slot-time]").length){timePage++;showTimePage();}});
   for(const t of g.querySelectorAll("[data-slot-time]"))t.addEventListener("click",()=>{if(g!==active())return;chosen=t.dataset.slotTime;field.value=chosen;review.disabled=false;status.textContent="New time: "+g.dataset.fullDate+" · "+t.textContent.trim()+" Pacific";showTimePage();});
  }
  root.closest("form")?.addEventListener("submit",ev=>{if(!field.disabled&&!chosen){ev.preventDefault();status.textContent="Choose a time first.";}});
  chooseDate(selected);select.disabled=true;fallback.hidden=true;field.disabled=false;ui.hidden=false;
 }
})();
`;
