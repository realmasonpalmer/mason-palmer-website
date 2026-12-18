"use strict";
const motion=matchMedia("(prefers-reduced-motion: reduce)");
const $=id=>document.getElementById(id), form=$("booking"), notice=$("notice");
const promo=/^\/promo(?:\/|\.html)?$/.test(location.pathname)||location.pathname.startsWith("/book/promo");
const promoStore="practice-massage-promo-access";
const accessNonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
let access;
if(promo){
  try{access=sessionStorage.getItem(promoStore);}catch{}
  if(!/^[0-9a-f]{64}$/.test(access||""))access=accessNonce();
}
const key=!promo&&(location.hash.slice(1)||new URLSearchParams(location.search).has("returned")&&sessionStorage.getItem("practice-invite-return")), dates=new Map();
if(key&&!location.hash&&/^[0-9a-f]{64}$/.test(key))history.replaceState(null,"","/book/invite/#"+key);
const dayFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",dateStyle:"full"});
const timeFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",timeStyle:"short"});
const option=(value,label)=>new Option(label,value);
const pickDayFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short"});
const pickMonthFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short"});
const pickDateFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",day:"numeric"});
const picker=promo?$("promo-picker"):null;
const normalPromoRate=new Map([[60,17500],[90,25000]]);
if(picker) {
  for(const id of ["date","time"]){
    const select=$(id);
    if(select.parentElement)select.parentElement.hidden=true;
    select.required=false;
  }
  for(const [id,direction] of [["promo-day-prev",-1],["promo-day-next",1]]){
    $(id).onclick=()=>{const days=$("promo-days");days.scrollBy({left:direction*days.clientWidth});};
  }
  $("promo-days").addEventListener("scroll",updateDayArrows);
  if(typeof ResizeObserver==="function")new ResizeObserver(updateDayArrows).observe($("promo-days"));
}
function updateDayArrows(){
  const days=$("promo-days");
  $("promo-day-prev").disabled=days.scrollLeft<=1;
  $("promo-day-next").disabled=days.scrollLeft+days.clientWidth>=days.scrollWidth-1;
}
function pickerButton(){
  const b=document.createElement("button");
  b.type="button";
  b.setAttribute("aria-pressed","false");
  return b;
}
function markPick(group,active){
  for(const b of group.children)b.setAttribute("aria-pressed",String(b===active));
}
function showDayCards(){
  if(!picker)return;
  const group=$("promo-days");
  picker.hidden=!dates.size;
  group.replaceChildren(...Array.from(dates,([day,slots])=>{
    const first=new Date(slots[0]),b=pickerButton();
    b.setAttribute("aria-label",day);
    const weekday=document.createElement("small"),date=document.createElement("strong"),month=document.createElement("small");
    weekday.textContent=pickDayFmt.format(first);date.textContent=pickDateFmt.format(first);month.textContent=pickMonthFmt.format(first);
    b.append(weekday,date,month);
    b.onclick=()=>{
      if($("invite-length").disabled||$("date").value===day)return;
      $("date").value=day;
      markPick(group,b);
      showTimes();
    };
    return b;
  }));
  group.scrollLeft=0;
  $("promo-day-prev").disabled=true;
  $("promo-day-next").disabled=true;
}
async function run(action,details={}){
  const r=await fetch(promo?"/api/booking/promo":"/api/booking/invite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...(promo?{access}:{proof:key}),...details})});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Please try again.");
  return data;
}
let selected=30, viewSequence=0;
// Free promo visits open the calendar once the qualifying questions are answered.
const fitSection=promo?$("promo-fit"):null, fitKeys=["want","timing","rhythm","budget"];
const fitNeeded=()=>Boolean(fitSection)&&selected===30;
function fitAnswers(){
  const out={attend:$("fit-attend").checked===true};
  for(const k of fitKeys)out[k]=form.querySelector('input[name="fit-'+k+'"]:checked')?.value;
  return out.attend&&fitKeys.every(k=>out[k])?out:null;
}
function showDetails(){
  if(fitSection)fitSection.hidden=!fitNeeded()||!dates.size;
  $("invite-details").hidden=!dates.size||(fitNeeded()&&!fitAnswers());
}
if(fitSection)fitSection.onchange=()=>{
  const was=$("invite-details").hidden;showDetails();
  if(was&&!$("invite-details").hidden){updateDayArrows();$("promo-picker").scrollIntoView({block:"nearest",behavior:motion.matches?"instant":"smooth"});}
};
const submit=form.querySelector("button[type=submit]");
const dollars=cents=>"$"+(cents/100);
function openPayment(url){
  if(promo){try{sessionStorage.setItem(promoStore,access);}catch{}}
  else sessionStorage.setItem("practice-invite-return",key);
  location.assign(url);
}
let inlineTeardown;
async function showInline(checkout) {
  try{sessionStorage.setItem(promoStore,access);}catch{}
  form.hidden=true;$("resume").hidden=true;$("promo-payment").hidden=false;
  $("promo-payment-title").focus({preventScroll:true});
  $("promo-payment").scrollIntoView({block:"start",behavior:"instant"});
  notice.textContent="";if($("promo-intro"))$("promo-intro").hidden=true;
  try{inlineTeardown=await window.mountPracticeCheckout(checkout,$("promo-card"));}
  catch{notice.textContent="The card form didn’t load. Cancel this payment before trying again.";}
}
if(promo)$("cancel-inline-promo").onclick=async e=>{
  const b=e.currentTarget;b.disabled=true;
  try{
    const d=await run("cancel");
    if(d.pending)throw Error("Couldn’t cancel the open checkout yet.");
    inlineTeardown?.();inlineTeardown=null;$("promo-payment").hidden=true;if($("promo-intro"))$("promo-intro").hidden=false;
    renderView(d);submit.disabled=false;$("invite-length").disabled=false;
  }catch(error){notice.textContent=error.message;}
  finally{b.disabled=false;}
};
function showPending(url){
  form.hidden=true;$("resume").hidden=false;$("resume-pay").href=url;
  notice.textContent="Your time is held while you finish payment.";
}
const TIMES_PER_PAGE=5;
let promoTimePage=0;
function showTimes(){
  const slots=dates.get($("date").value)||[];
  $("time").replaceChildren(option("","Select a time"),...slots.map(x=>option(x,timeFmt.format(new Date(x)))));
  $("time").value="";
  if(!picker)return;
  promoTimePage=0;
  renderPromoTimePage();
}
function renderPromoTimePage(){
  const slots=dates.get($("date").value)||[],group=$("promo-times");
  $("promo-time-step").hidden=!slots.length;
  promoTimePage=Math.max(0,Math.min(promoTimePage,Math.max(0,Math.ceil(slots.length/TIMES_PER_PAGE)-1)));
  const visible=slots.slice(promoTimePage*TIMES_PER_PAGE,(promoTimePage+1)*TIMES_PER_PAGE);
  $("promo-time-pages").hidden=slots.length<=TIMES_PER_PAGE;
  $("promo-earlier-times").hidden=promoTimePage===0;
  $("promo-more-times").hidden=(promoTimePage+1)*TIMES_PER_PAGE>=slots.length;
  const other=$("promo-selected-other-time");other.hidden=!$("time").value||visible.includes($("time").value);other.textContent=other.hidden?"":"Selected: "+timeFmt.format(new Date($("time").value));
  group.replaceChildren(...visible.map(slot=>{
    const b=pickerButton();b.textContent=timeFmt.format(new Date(slot));b.setAttribute("aria-pressed",String($("time").value===slot));
    b.onclick=()=>{
      if($("invite-length").disabled)return;
      $("time").value=slot;
      $("promo-selected-other-time").hidden=true;
      markPick(group,b);
    };
    return b;
  }));
}
if(picker)for(const [id,delta] of [["promo-earlier-times",-1],["promo-more-times",1]]) $(id).onclick=()=>{if($("invite-length").disabled)return;promoTimePage+=delta;renderPromoTimePage();$("promo-times").children[0]?.focus();};
function choices(offers){
  const elements=offers.map(({minutes,cents})=>{
    const label=document.createElement("label"), radio=document.createElement("input");
    const title=document.createElement("strong"), price=document.createElement("small");
    label.className="invite-choice";
    radio.type="radio";radio.name="session-length";radio.value=String(minutes);radio.checked=minutes===selected;
    title.textContent=promo?(cents?minutes+"-min intro":"Free 30-minute intro"):minutes+" minutes";
    const normal=promo?normalPromoRate.get(minutes):null;
    const hasSavings=normal>cents;
    price.textContent=promo?dollars(cents):cents?dollars(cents)+" · Save $100":"Free";
    if(promo){
      label.classList.add(cents?"promo-upgrade":"promo-complimentary");
      const meta=document.createElement("small");
      meta.className="promo-normal-rate";
      meta.textContent=hasSavings?"Normally "+dollars(normal):cents?"":"No card needed";
      label.append(radio,title,price,meta);
      if(hasSavings){
        const savings=document.createElement("small");savings.className="promo-savings";
        savings.textContent="Save "+dollars(normal-cents);
        const ns="http://www.w3.org/2000/svg",ring=document.createElementNS(ns,"svg"),stroke=document.createElementNS(ns,"path");
        ring.setAttribute("class","promo-savings-ring");ring.setAttribute("viewBox","0 0 152 35");
        ring.setAttribute("preserveAspectRatio","none");ring.setAttribute("aria-hidden","true");ring.setAttribute("focusable","false");
        stroke.setAttribute("d","M147 17C153 24 121 32 77 32C34 33 4 27 4 19C4 10 37 4 79 4C111 3 136 7 146 14M128 7C114 2 91 1 71 3");
        ring.append(stroke);savings.append(ring);label.append(savings);
      }
    }else label.append(radio,title,price);
    return label;
  });
  $("invite-choices").replaceChildren(...elements);
}
function renderView(data){
  $("resume").hidden=true;
  if(promo&&data.resetAccess){access=accessNonce();try{sessionStorage.removeItem(promoStore);}catch{}}
  const {slots,offers,minutes}=data;
  if(promo&&$("promo-sms")){
    $("promo-sms").hidden=!data.smsOptInEnabled;
  }
  selected=minutes;
  choices(offers);
  dates.clear();
  for(const x of slots){const day=dayFmt.format(new Date(x));if(!dates.has(day))dates.set(day,[]);dates.get(day).push(x);}
  $("date").replaceChildren(option("","Select a day"),...Array.from(dates.keys(),x=>option(x,x)));
  $("date").value="";
  showDayCards();
  showTimes();
  const cents=offers.find(x=>x.minutes===selected)?.cents||0;
  $("invite-due").textContent=cents?dollars(cents)+" due online.":"Free · No payment due.";
  submit.textContent=cents?"Continue to payment":"Confirm free appointment";
  showDetails();
  notice.textContent=dates.size?"":"There aren’t any openings for this session length right now.";
  form.hidden=false;
  if(picker&&dates.size)updateDayArrows();
}
async function loadView(minutes){
  const sequence=++viewSequence;
  $("invite-details").hidden=true;if(fitSection)fitSection.hidden=true;
  submit.disabled=true;notice.textContent="Checking available times…";
  try {
    const result=await run("view",minutes===undefined?{}:{minutes});
    if(sequence!==viewSequence)return;
    if(result.checkout&&promo){await showInline(result.checkout);return;}
    if(result.pending){showPending(result.url);return;}
    renderView(result);submit.disabled=false;
  }catch(e){if(sequence===viewSequence)notice.textContent=e.message;}
}
$("resume-pay").onclick=e=>{e.preventDefault();openPayment(e.currentTarget.href);};
$("cancel-pay").onclick=async e=>{
  const button=e.currentTarget;button.disabled=true;
  try{
    const result=await run("cancel");
    if(result.pending)showPending(result.url);
    else {renderView(result);submit.disabled=false;$("invite-length").disabled=false;}
  }catch(e){notice.textContent=e.message;}
  finally{button.disabled=false;}
};
$("date").onchange=showTimes;
$("invite-choices").onchange=e=>{if(e.target.name==="session-length")loadView(Number(e.target.value));};
form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  if(picker&&!(dates.get($("date").value)||[]).includes($("time").value)){
    notice.textContent="Choose a day and time to book.";
    const group=$($("date").value?"promo-times":"promo-days");
    group.children[0]?.focus();
    return;
  }
  if(fitNeeded()&&!fitAnswers()){notice.textContent="Answer the quick questions first.";showDetails();return;}
  const phone=$("phone");
  if(promo){
    const missing=[$("first-name"),$("last-name")].find(input=>!input.value.trim());
    if(missing){notice.textContent="Enter your first and last name to book.";missing.focus();return;}
  }
  if(!phone.value.trim()){notice.textContent="Enter your phone number to book.";phone.focus();return;}
  // Save the browser's checkout identity before any hold can be created.
  // If the response is lost, the same tab can still resume or cancel it.
  if(promo){try{sessionStorage.setItem(promoStore,access);}catch{}}
  submit.disabled=true;$("invite-length").disabled=true;notice.textContent="Confirming your appointment…";
  try {
    const d=await run("book",{...(promo?{embedded:true}:{}),...(fitNeeded()?{fit:fitAnswers()}:{}),minutes:selected,start:$("time").value,...(promo?{first:$("first-name").value.trim(),last:$("last-name").value.trim()}:{name:$("name").value}),email:$("email").value,phone:phone.value,...(promo?{smsOptIn:Boolean($("promo-sms")&&!$("promo-sms").hidden),smsConsentVersion:$("promo-sms-disclosure")?.dataset?.consentVersion}:{})});
    if(d.checkout&&promo){await showInline(d.checkout);return;}
    if(d.url){openPayment(d.url);return;}
    if(!d.ok||!d.start)throw Error("We couldn’t confirm your appointment yet.");
    form.hidden=true;form.reset();
    if($("promo-intake-next"))$("promo-intake-next").hidden=false;
    const when=new Date(d.start);
    notice.textContent="Your "+d.minutes+"-minute massage is booked for "+dayFmt.format(when)+" at "+timeFmt.format(when)+" Pacific. "+d.address+". "+
      (d.emailAccepted?"Check your inbox for your confirmation.":"Your appointment is confirmed, but the confirmation email may be delayed.");
  }catch(e){notice.textContent=e.message;submit.disabled=false;$("invite-length").disabled=false;notice.scrollIntoView({block:"center",behavior:motion.matches?"instant":"smooth"});}
};
if(promo||/^[0-9a-f]{64}$/.test(key))loadView();
else notice.textContent="Open the private link Mason shared with you.";

// Scroll without replacing the private invitation fragment.
for(const button of document.querySelectorAll("[data-jump]")){
  button.addEventListener("click",()=>{
    const paid=button.dataset.jump==="paid-options";
    $(paid?"pricing":"reserve-title").focus({preventScroll:true});
    $(paid?"paid-options":"reserve").scrollIntoView({behavior:motion.matches?"instant":"smooth"});
  });
}
const videos=[...document.querySelectorAll("video")];
if(matchMedia("(max-width: 700px)").matches)for(const v of videos)if(v.dataset.mobileSrc){v.poster=v.dataset.mobilePoster;v.src=v.dataset.mobileSrc;}
function playPreference(){for(const video of videos)if(motion.matches)video.pause();else video.play().catch(()=>{});}
motion.addEventListener("change",playPreference);
playPreference();
