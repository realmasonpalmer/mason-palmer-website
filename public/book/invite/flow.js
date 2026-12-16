"use strict";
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
async function run(action,details={}){
  const r=await fetch(promo?"/api/booking/promo":"/api/booking/invite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...(promo?{access}:{proof:key}),...details})});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Please try again.");
  return data;
}
let selected=30, viewSequence=0;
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
  notice.textContent="Your time is held while you finish payment.";
  try{inlineTeardown=await window.mountPracticeCheckout(checkout,$("promo-card"));}
  catch{notice.textContent="The card form didn’t load. Cancel this payment before trying again.";}
}
if(promo)$("cancel-inline-promo").onclick=async e=>{
  const b=e.currentTarget;b.disabled=true;
  try{
    const d=await run("cancel");
    if(d.pending)throw Error("Couldn’t cancel the open checkout yet.");
    inlineTeardown?.();inlineTeardown=null;$("promo-payment").hidden=true;
    renderView(d);submit.disabled=false;$("invite-length").disabled=false;
  }catch(error){notice.textContent=error.message;}
  finally{b.disabled=false;}
};
function showPending(url){
  form.hidden=true;$("resume").hidden=false;$("resume-pay").href=url;
  notice.textContent="Your time is held while you finish payment.";
}
function showTimes(){
  $("time").replaceChildren(option("","Select a time"),...(dates.get($("date").value)||[]).map(x=>option(x,timeFmt.format(new Date(x)))));
}
function choices(offers){
  const elements=offers.map(({minutes,cents})=>{
    const label=document.createElement("label"), radio=document.createElement("input");
    const title=document.createElement("strong"), price=document.createElement("small");
    label.className="invite-choice";
    radio.type="radio";radio.name="session-length";radio.value=String(minutes);radio.checked=minutes===selected;
    title.textContent=minutes+" minutes";
    price.textContent=cents?dollars(cents)+" · Save $100":"Free";
    label.append(radio,title,price);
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
    $("promo-sms-opt").disabled=!data.smsOptInEnabled;
    if(!data.smsOptInEnabled)$("promo-sms-opt").checked=false;
  }
  selected=minutes;
  choices(offers);
  dates.clear();
  for(const x of slots){const day=dayFmt.format(new Date(x));if(!dates.has(day))dates.set(day,[]);dates.get(day).push(x);}
  $("date").replaceChildren(option("","Select a day"),...Array.from(dates.keys(),x=>option(x,x)));
  showTimes();
  const cents=offers.find(x=>x.minutes===selected)?.cents||0;
  $("invite-due").textContent=cents?dollars(cents)+" due online.":"Free · No payment due.";
  submit.textContent=cents?"Continue to payment":"Confirm free appointment";
  $("invite-details").hidden=!dates.size;
  notice.textContent=dates.size?"":"There aren’t any openings for this session length right now.";
  form.hidden=false;
}
async function loadView(minutes){
  const sequence=++viewSequence;
  $("invite-details").hidden=true;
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
if(promo&&$("promo-sms-opt"))$("phone").addEventListener("input",()=>{$("promo-sms-opt").checked=false;});
$("invite-choices").onchange=e=>{if(e.target.name==="session-length")loadView(Number(e.target.value));};
form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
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
    const d=await run("book",{...(promo?{embedded:true}:{}),minutes:selected,start:$("time").value,...(promo?{first:$("first-name").value.trim(),last:$("last-name").value.trim()}:{name:$("name").value}),email:$("email").value,phone:phone.value,...(promo?{smsOptIn:Boolean($("promo-sms-opt")?.checked&&!$("promo-sms-opt").disabled),smsConsentVersion:$("promo-sms-opt")?.dataset?.consentVersion}:{})});
    if(d.checkout&&promo){await showInline(d.checkout);return;}
    if(d.url){openPayment(d.url);return;}
    if(!d.ok||!d.start)throw Error("We couldn’t confirm your appointment yet.");
    form.hidden=true;form.reset();
    if($("promo-intake-next"))$("promo-intake-next").hidden=false;
    const when=new Date(d.start);
    notice.textContent="Your "+d.minutes+"-minute massage is booked for "+dayFmt.format(when)+" at "+timeFmt.format(when)+" Pacific. "+d.address+". "+
      (d.emailAccepted?"Check your inbox for your confirmation.":"Your appointment is confirmed, but the confirmation email may be delayed.");
  }catch(e){notice.textContent=e.message;submit.disabled=false;$("invite-length").disabled=false;}
};
if(promo||/^[0-9a-f]{64}$/.test(key))loadView();
else notice.textContent="Open the private link Mason shared with you.";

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
