"use strict";
const $=s=>document.querySelector(s),api="/api/booking/call";
const fmt=o=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",...o});
const dayKey=fmt({year:"numeric",month:"2-digit",day:"2-digit"}),weekday=fmt({weekday:"short"}),dayNumber=fmt({day:"numeric"}),month=fmt({month:"short"});
const longDay=fmt({weekday:"long",month:"long",day:"numeric"}),time=fmt({hour:"numeric",minute:"2-digit"});
const full=iso=>longDay.format(new Date(iso))+" at "+time.format(new Date(iso))+" Pacific";
let days=new Map(),day=null,start=null,attempt=null,busy=false;
const message=text=>{$("#error").textContent=text;$("#error").hidden=!text;};
const status=text=>{$("#status").textContent=text;$("#status").hidden=!text;};
function choice(label,on,pick){
  const b=document.createElement("button");
  b.type="button";b.setAttribute("aria-pressed",String(on));b.append(...label);b.onclick=()=>{if(!busy)pick();};
  return b;
}
function render(){
  const scroll=$("#days").scrollLeft;
  $("#days").replaceChildren(...[...days].map(([key,slots])=>{
    const d=new Date(slots[0]),n=document.createElement("b");n.textContent=dayNumber.format(d);
    const b=choice([weekday.format(d),n,month.format(d)],key===day,()=>{if(day!==key){day=key;start=null;}render();$("#times button")?.focus({preventScroll:true});});
    b.setAttribute("aria-label",longDay.format(d));return b;
  }));
  $("#days").scrollLeft=scroll;
  $("#time-step").hidden=!day;
  $("#times").replaceChildren(...(days.get(day)||[]).map(slot=>choice([time.format(new Date(slot))],slot===start,()=>{
    if(start!==slot){start=slot;attempt=null;}
    message("");render();$("#call-form").elements.first.focus();
  })));
  $("#details").hidden=!start;
  $("#picked").textContent=start?full(start):"";
}
async function load(){
  const r=await fetch(api,{cache:"no-store"}),d=await r.json();
  if(!r.ok)throw Error();
  days=new Map();
  for(const slot of d.slots||[]){const key=dayKey.format(new Date(slot));days.set(key,[...(days.get(key)||[]),slot]);}
  if(!days.has(day))day=null;
  if(!days.get(day)?.includes(start))start=null;
  $("#call-form").hidden=!days.size;
  status(days.size?"":"No call times are open right now. Email hello@masonpalmer.co and Mason will find a time.");
  render();
}
$("#call-form").oninput=()=>{attempt=null;message("");};
$("#call-form").onsubmit=async e=>{
  e.preventDefault();
  if(busy||!start)return;
  // The same details keep the same id, so a retry can't book twice.
  attempt||=crypto.randomUUID();
  const form=e.currentTarget,fields=Object.fromEntries(new FormData(form)),button=$("#submit");
  busy=true;button.disabled=true;button.textContent="Booking…";message("");
  for(const i of form.querySelectorAll("input"))i.readOnly=true;
  try{
    const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...fields,start,id:attempt})});
    const d=await r.json();
    if(r.ok&&d.ok){
      globalThis.metaEvent?.("Contact");
      $("#booking").hidden=true;$("#done").hidden=false;
      $("#done-when").textContent=full(d.start);
      $("#done-phone").textContent="Mason will call you at "+fields.phone.trim()+".";
      $("#done-email").textContent=d.emailed?"Check your email for the details. Reply to it if you need to change your call.":"Your call is booked, but the confirmation email didn’t send. Save this time. To change it, email hello@masonpalmer.co.";
      $("#done-title").focus();scrollTo(0,0);
      return;
    }
    message(d.error||"Something went wrong. Please try again.");
    if(r.status===409){
      attempt=null;await load().catch(()=>{});
      if(!start){status(d.error);$("#status").scrollIntoView({block:"center"});}
    }
  }catch{message("Couldn’t book the call. Check your connection and try again.");}
  finally{
    busy=false;button.disabled=false;button.textContent="Book my free call";
    for(const i of form.querySelectorAll("input"))i.readOnly=false;
  }
};
load().catch(()=>status("Couldn’t load call times. Reload the page, or email hello@masonpalmer.co."));
