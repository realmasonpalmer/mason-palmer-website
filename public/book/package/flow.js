const $=s=>document.querySelector(s);
const fragment=location.hash.slice(1),login=fragment.startsWith("login=")?fragment.slice(6):"",proof=login?"":fragment;
const zone="America/Los_Angeles";
const format=opts=>new Intl.DateTimeFormat("en-US",{timeZone:zone,...opts});
const day=format({weekday:"short",month:"short",day:"numeric"});
const time=format({hour:"numeric",minute:"2-digit"});
const headerDate=new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"});
let slots=[],selected="",operation="",uncertain=false;
let accountPackages=[],portalPackage="",retryKey="pkg-visit-retry:"+proof.split(".")[0];
function retry(){try{return JSON.parse(sessionStorage.getItem(retryKey)||"null")}catch{return null}}
function saveRetry(){try{sessionStorage.setItem(retryKey,JSON.stringify({slot:selected,operation}))}catch{}}
function clearRetry(){try{sessionStorage.removeItem(retryKey)}catch{}}
function pressed(group,value){
  group.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.value===value)));
}
function notice(text){
  $("#notice").hidden=!text;$("#notice").textContent=text;
}
async function portal(action,extra={}){
 const r=await fetch("/api/client-portal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...extra}),cache:"no-store"});
 return {status:r.status,data:await r.json()};
}
async function call(action,extra={}){
 if(portalPackage)return portal(action,{packageId:portalPackage,...extra});
 const r=await fetch("/api/booking/package",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({proof,action,...extra}),cache:"no-store"});
 return {status:r.status,data:await r.json()};
}
function selectTime(slot){
 selected=slot;operation=crypto.randomUUID();pressed($("#times"),slot);
 $("#selection").textContent=day.format(new Date(slot))+" · "+time.format(new Date(slot))+" Pacific";
 $("#review").hidden=false;$("#confirm").disabled=false;$("#refresh").hidden=true;notice("");
}
function selectDay(label){
 if(uncertain)return;
 const el=$("#times");el.replaceChildren();
 pressed($("#days"),label);selected="";operation="";$("#review").hidden=true;
 for(const slot of slots.filter(x=>day.format(new Date(x))===label)){
  const b=document.createElement("button");b.type="button";b.textContent=time.format(new Date(slot));
  b.dataset.value=slot;b.setAttribute("aria-pressed","false");
  b.addEventListener("click",()=>{if(!uncertain)selectTime(slot)});
  el.append(b);
 }
 $("#slot-section").hidden=false;
}
async function openPackage(){
 $("#status").textContent="Checking available times…";$("#status").hidden=false;
 try{
  const {status,data}=await call("view");
  if(status!==200)throw Error(data.error||"This link could not be opened.");
  $("#balance").textContent=data.remaining>0?(data.durationMinutes||90)+" min · Use 1 of "+data.remaining+" remaining "+(data.remaining===1?"session":"sessions"):"No package credits remaining";
  if($("#expiry"))$("#expiry").textContent=data.expires?"Use before "+headerDate.format(new Date(data.expires+"T00:00:00Z")):"Imported package · no expiration recorded";
  slots=data.slots;$("#booking").hidden=false;$("#status").hidden=true;
  const days=$("#days");days.replaceChildren();
  for(const k of new Set(slots.map(x=>day.format(new Date(x))))){
   const b=document.createElement("button");b.type="button";b.textContent=k;b.dataset.value=k;
   b.addEventListener("click",()=>selectDay(k));days.append(b);
  }
  $("#review").hidden=true;$("#slot-section").hidden=!slots.length;
  if(slots.length){selectDay(day.format(new Date(slots[0])));notice("");}
  else notice(data.remaining?"No eligible times are open right now. Check back soon.":"This package has no sessions left.");
 }catch(e){
  $("#booking").hidden=true;$("#status").textContent=e.message==="Failed to fetch"?"We couldn’t load the booking page. Try again.":e.message;
  if(!portalPackage){$("#recovery").hidden=false;}else if(e.message==="Sign in to your account.")await loadAccount();
 }
}
$("#confirm").onclick=async()=>{
 if(!selected||!operation)return;
 const button=$("#confirm");button.disabled=true;button.textContent="Confirming…";notice("");
 uncertain=true;saveRetry();
 try{
  const {status,data}=await call("book",{slot:selected,operation});
  if(status===200&&data.ok){
   clearRetry();
   $("#booking").hidden=true;$("#status").hidden=false;$("#status").textContent="You’re booked for "+day.format(new Date(data.start))+" at "+time.format(new Date(data.start))+
    " Pacific. "+data.remaining+" "+(data.remaining===1?"session":"sessions")+" left. No card was charged.";
   $("#recovery").hidden=true;
   $("#booking-intake-next").hidden=false;
   uncertain=false;
   if(portalPackage){
    accountPackages=accountPackages.map(p=>p.id===portalPackage?{...p,remaining:data.remaining}:p).filter(p=>p.remaining>0);
    renderPackages();$("#book-another").hidden=!accountPackages.length;
   }
   if(!data.emailAccepted)$("#status").textContent+=" Your appointment is confirmed, but the email hasn’t been confirmed yet.";
   return;
  }
  notice(data.error||"We couldn’t confirm the booking yet.");
  if(status===409&&!data.retry){clearRetry();uncertain=false;$("#refresh").hidden=false;return;}
  if(status===404||status===401){clearRetry();uncertain=false;$("#booking").hidden=true;$("#status").hidden=false;$("#status").textContent=data.error;if(portalPackage){await loadAccount();}else $("#recovery").hidden=false;return;}
 }catch{notice("We couldn’t confirm the booking yet. Tap Check again before choosing another time.");}
 button.textContent="Check again";button.disabled=false;
};
$("#refresh").onclick=()=>{if(!uncertain){$("#confirm").textContent="Book with package";$("#refresh").hidden=true;openPackage();}};
$("#recovery").onsubmit=async event=>{
 event.preventDefault();
 const button=$("#send"),msg=$("#recovery-note");button.disabled=true;
 try{
  const {status}=await portal("request",{email:$("#email").value});
  msg.textContent=status===200?"Check your email. If an account matches, your one-time sign-in link is on its way.":"We couldn’t send a link right now. Please try again.";
 }catch{msg.textContent="We couldn’t send a link right now. Please try again.";}
 finally{button.disabled=false;}
};
async function resumeOrOpen(){
 const stored=retry();
 if(stored?.slot&&stored?.operation){
  selected=stored.slot;operation=stored.operation;uncertain=true;
  $("#status").hidden=false;$("#status").textContent="Check whether your last booking was confirmed.";
  $("#booking").hidden=false;$("#review").hidden=false;$("#confirm").disabled=false;$("#confirm").textContent="Check again";
 }else{uncertain=false;$("#confirm").textContent="Book with package";await openPackage();}
}
async function choosePackage(id){
 if(uncertain)return;
 portalPackage=id;retryKey="pkg-visit-retry:portal:"+id;
 pressed($("#portfolio"),id);$("#booking-intake-next").hidden=true;$("#book-another").hidden=true;
 await resumeOrOpen();
}
function renderPackages(){
 const total=accountPackages.reduce((n,p)=>n+p.remaining,0);
 $("#account-balance").textContent=total+" remaining "+(total===1?"session credit":"session credits");
 const list=$("#portfolio");list.replaceChildren();
 $("#account-empty").hidden=Boolean(accountPackages.length);
 for(const p of accountPackages){
  const b=document.createElement("button");b.type="button";b.dataset.value=p.id;b.setAttribute("aria-pressed",String(p.id===portalPackage));
  b.textContent=p.minutes+" min · "+p.remaining+" remaining"+(p.expires?" · use before "+headerDate.format(new Date(p.expires+"T00:00:00Z")):"");
  b.onclick=()=>choosePackage(p.id);list.append(b);
 }
}
async function loadAccount(){
 $("#status").hidden=false;$("#status").textContent="Checking your account…";
 $("#account").hidden=true;$("#booking").hidden=true;$("#recovery").hidden=true;
 $("#booking-intake-next").hidden=true;$("#book-another").hidden=true;
 portalPackage="";uncertain=false;
 try{
  const {status,data}=await portal("account");
  if(status===401){$("#status").hidden=true;$("#recovery").hidden=false;return;}
  if(status!==200)throw Error(data.error||"We couldn’t open your account.");
  $("#status").hidden=true;$("#account").hidden=false;
  $("#welcome").textContent=data.firstName?"Welcome back, "+data.firstName:"Welcome back";
  accountPackages=data.packages;renderPackages();
  if(accountPackages.length===1)await choosePackage(accountPackages[0].id);
 }catch(e){$("#status").textContent=e.message;$("#recovery").hidden=false;}
}
$("#signout").onclick=async()=>{if(uncertain)return;try{const {status}=await portal("logout");if(status===200)location.reload()}catch{}};
$("#book-another").onclick=loadAccount;
async function start(){
 if(login){
  try{
   const {status,data}=await portal("verify",{token:login});
   history.replaceState(null,"",location.pathname+location.search);
   if(status!==200){$("#status").hidden=false;$("#status").textContent=data.error;$("#recovery").hidden=false;return;}
   await loadAccount();
  }catch{$("#status").textContent="We couldn’t verify your sign-in. Request a new link.";$("#recovery").hidden=false;}
 }else if(proof){await resumeOrOpen();}
 else await loadAccount();
}
start();
