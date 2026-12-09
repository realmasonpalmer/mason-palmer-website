"use strict";
const $=id=>document.getElementById(id), form=$("booking"), notice=$("notice");
const key=location.hash.slice(1), dates=new Map();
const dayFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",dateStyle:"full"});
const timeFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",timeStyle:"short"});
const option=(value,label)=>new Option(label,value);
async function run(action,details={}){
  const r=await fetch("/api/booking/invite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,proof:key,...details})});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Please try again.");
  return data;
}
function showTimes(){
  $("time").replaceChildren(option("","Select a time"),...(dates.get($("date").value)||[]).map(x=>option(x,timeFmt.format(new Date(x)))));
}
$("date").onchange=showTimes;
form.onsubmit=async e=>{
  e.preventDefault();
  const submit=form.querySelector("button");
  if(submit.disabled)return;
  submit.disabled=true;notice.textContent="Confirming your appointment…";
  try {
    const d=await run("book",{start:$("time").value,name:$("name").value,email:$("email").value,phone:$("phone").value});
    form.hidden=true;form.reset();
    const when=new Date(d.start);
    notice.textContent="You’re booked for "+dayFmt.format(when)+" at "+timeFmt.format(when)+" Pacific. "+d.address+". "+(d.emailAccepted?"Check your inbox for your confirmation.":"Your appointment is confirmed, but the confirmation email may be delayed.");
  } catch(e){notice.textContent=e.message;submit.disabled=false;}
};
(async()=>{
  if(!/^[0-9a-f]{64}$/.test(key)){notice.textContent="Open the private link Mason shared with you.";return;}
  try{
    const {slots}=await run("view");
    for(const x of slots){const day=dayFmt.format(new Date(x));if(!dates.has(day))dates.set(day,[]);dates.get(day).push(x);}
    if(!dates.size){notice.textContent="There aren’t any times open right now. Check back later.";return;}
    $("date").replaceChildren(...Array.from(dates.keys(),x=>option(x,x)));
    showTimes();notice.textContent="";form.hidden=false;
  }catch(e){notice.textContent=e.message;}
})();

// Scroll without replacing the private invitation fragment.
const motion=matchMedia("(prefers-reduced-motion: reduce)");
for(const button of document.querySelectorAll("[data-jump]")){
  button.addEventListener("click",()=>{
    const paid=button.dataset.jump==="paid-options";
    $(paid?"pricing":"reserve-title").focus({preventScroll:true});
    $(paid?"paid-options":"reserve").scrollIntoView({behavior:motion.matches?"instant":"smooth"});
  });
}
const videos=[...document.querySelectorAll("video")];
function playPreference(){for(const video of videos)if(motion.matches)video.pause();else video.play().catch(()=>{});}
motion.addEventListener("change",playPreference);
playPreference();
