const $=s=>document.querySelector(s);
const proof=location.hash.slice(1);
const zone="America/Los_Angeles";
const format=opts=>new Intl.DateTimeFormat("en-US",{timeZone:zone,...opts});
const day=format({weekday:"short",month:"short",day:"numeric"});
const time=format({hour:"numeric",minute:"2-digit"});
const headerDate=new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"});
let slots=[],selected="",operation="",uncertain=false;
const retryKey="pkg-visit-retry:"+proof.split(".")[0];
let storedRetry=null;
try{storedRetry=JSON.parse(sessionStorage.getItem(retryKey)||"null")}catch{}
function saveRetry(){try{sessionStorage.setItem(retryKey,JSON.stringify({slot:selected,operation}))}catch{}}
function clearRetry(){try{sessionStorage.removeItem(retryKey)}catch{}}
function pressed(group,value){
  group.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.value===value)));
}
function notice(text){
  $("#notice").hidden=!text;$("#notice").textContent=text;
}
async function call(action,extra={}){
 const r=await fetch("/api/booking/package",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({proof,action,...extra})});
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
  $("#recovery").hidden=false;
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
   if(!data.emailAccepted)$("#status").textContent+=" Your appointment is confirmed, but the email hasn’t been confirmed yet.";
   return;
  }
  notice(data.error||"We couldn’t confirm the booking yet.");
  if(status===409&&!data.retry){clearRetry();uncertain=false;$("#refresh").hidden=false;return;}
  if(status===404){clearRetry();uncertain=false;$("#booking").hidden=true;$("#status").hidden=false;$("#status").textContent=data.error;$("#recovery").hidden=false;return;}
 }catch{notice("We couldn’t confirm the booking yet. Tap Check again before choosing another time.");}
 button.textContent="Check again";button.disabled=false;
};
$("#refresh").onclick=()=>{if(!uncertain){$("#confirm").textContent="Book with package";$("#refresh").hidden=true;openPackage();}};
$("#recovery").onsubmit=async event=>{
 event.preventDefault();
 const button=$("#send"),msg=$("#recovery-note");button.disabled=true;
 try{
  const r=await fetch("/api/booking/package/recovery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:$("#email").value})});
  msg.textContent=r.ok?"If a package matches that email, a private link is on its way.":"We couldn’t send a link right now. Please try again.";
 }catch{msg.textContent="We couldn’t send a link right now. Please try again.";}
 finally{button.disabled=false;}
};
if(proof&&storedRetry?.slot&&storedRetry?.operation){
 selected=storedRetry.slot;operation=storedRetry.operation;uncertain=true;
 $("#status").textContent="Check whether your last booking was confirmed.";
 $("#booking").hidden=false;$("#review").hidden=false;$("#confirm").disabled=false;$("#confirm").textContent="Check again";
}else if(proof){openPackage();}else{$("#status").hidden=true;$("#recovery").hidden=false;}
