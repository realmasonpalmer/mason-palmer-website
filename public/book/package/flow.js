const $=s=>document.querySelector(s);
const zone="America/Los_Angeles";
const format=opts=>new Intl.DateTimeFormat("en-US",{timeZone:zone,...opts});
const dayKey=format({year:"numeric",month:"2-digit",day:"2-digit"}),weekday=format({weekday:"short"}),dayNumber=format({day:"numeric"}),month=format({month:"short"});
const longDay=format({weekday:"long",month:"long",day:"numeric"}),time=format({hour:"numeric",minute:"2-digit"});
const expiryDate=new Intl.DateTimeFormat("en-US",{dateStyle:"long",timeZone:"UTC"});
const dollars=cents=>"$"+(cents/100).toLocaleString("en-US");
const plural=(n,word)=>n+" "+word+(n===1?"":"s");

// A tab remembers the email so refreshes and the trip to checkout land back in the portal.
const store={
 get(k){try{return JSON.parse(sessionStorage.getItem("portal-"+k)||"null")}catch{return null}},
 set(k,v){try{v==null?sessionStorage.removeItem("portal-"+k):sessionStorage.setItem("portal-"+k,JSON.stringify(v))}catch{}}
};
const linkProof=location.hash.slice(1);
const params=new URLSearchParams(location.search);
let who=null,packages=[],packs=[],minutes=90,open=new Map(),day="",selected="",attempt=null,locked=false,generation=0;

async function post(path,body){
 const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 return {status:r.status,data:await r.json()};
}
const portal=(action,extra={})=>post("/api/client-portal",{action,...extra});
const visit=(proof,action,extra={})=>post("/api/booking/package",{proof,action,...extra});
const credits=()=>packages.reduce((n,p)=>n+p.remaining,0);
function say(el,text){el.textContent=text;el.hidden=!text;}
function press(group,value){group.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.value===value)));}
function make(tag,text,className){const el=document.createElement(tag);if(text)el.textContent=text;if(className)el.className=className;return el;}

/* Credits */
function showCredits(){
 const total=credits();
 $(".layout").classList.toggle("empty",!total);
 $("#credit-count").textContent=total;
 $("#credit-label").textContent=(total===1?"massage credit":"massage credits")+(total?" left":"");
 $("#pips").replaceChildren(...Array.from({length:Math.min(total,24)},(_,i)=>make("i","",i===Math.min(total,24)-1?"next":"")));
 $("#credit-lines").replaceChildren(...packages.map(p=>make("li",
  (packages.length>1?p.remaining+" × ":"")+p.minutes+" minutes · "+(p.expires?"use before "+expiryDate.format(new Date(p.expires+"T00:00:00Z")):p.proof[0]==="t"?"good for 6 months from your first use":"no expiration date")+(p.paused?" · paused":""))));
 if(!total)$("#credit-lines").append(make("li","Add credits to book your next visit."));
 const nudge=$("#credit-nudge");
 nudge.hidden=!packs.length||!total||total>2;
 nudge.textContent="Running low? Add credits";
}

/* Top up */
let buying=false;
function showPacks(){
 $("#top-up").hidden=!packs.length;
 $("#packs").replaceChildren(...packs.map(p=>{
  const b=make("button","","pack"+(p.sessions===6?" best":""));b.type="button";
  b.append(make("b","Add "+plural(p.sessions,"session")),make("span",dollars(p.cents),"price"),
   make("small",p.sessions>1?dollars(p.eachCents)+" each":"One visit"),make("small",p.saveCents?"Save "+dollars(p.saveCents):""));
  b.onclick=()=>buy(p,b);return b;
 }));
}
async function buy(pack,button){
 if(buying||locked)return;
 buying=true;$("#top-up-error").textContent="";
 const label=button.querySelector("b"),before=label.textContent,all=[...$("#packs").children];
 all.forEach(b=>b.disabled=true);button.classList.add("busy");label.textContent="Opening checkout…";
 store.set("slot",selected||null);
 const reset=()=>{buying=false;all.forEach(b=>b.disabled=false);button.classList.remove("busy");label.textContent=before;};
 try{
  const {status,data}=await portal("topup",{...who,pack:pack.id,cents:pack.cents,attempt:crypto.randomUUID()});
  if(status===200&&data.url){window.addEventListener("pageshow",e=>{if(e.persisted)reset();},{once:true});location.assign(data.url);return;}
  $("#top-up-error").textContent=data.error;
 }catch{$("#top-up-error").textContent="Checkout couldn’t open. You haven’t been charged. Please try again.";}
 reset();
}

/* Calendar */
async function loadTimes(){
 const turn=++generation;
 selected="";$("#review").hidden=true;$("#refresh").hidden=true;say($("#notice"),"");
 $("#calendar").hidden=true;$("#skeleton").hidden=false;say($("#calendar-status"),"Checking open times…");
 let reason="";
 const usable=packages.filter(p=>p.minutes===minutes),next=new Map();
 try{
  if(usable.length){
   const views=await Promise.all(usable.map(p=>visit(p.proof,"view").catch(()=>({status:0,data:{}}))));
   if(turn!==generation)return;
   // Packages arrive soonest-to-expire first, so each time spends the credit that would lapse first.
   views.forEach(({status,data},i)=>{
    usable[i].paused=status===409;
    if(status!==200){reason=data.error||"Open times couldn’t be loaded. Please try again.";return;}
    for(const s of data.slots)if(!next.has(s))next.set(s,usable[i]);
   });
   showCredits();
  }else{
   const r=await fetch("/api/booking/availability",{cache:"no-store"});
   if(turn!==generation)return;
   if(!r.ok)throw Error();
   for(const s of (await r.json()).slots)next.set(s,null);
  }
 }catch{reason="Open times couldn’t be loaded. Please try again.";}
 if(turn!==generation)return;
 open=new Map([...next].sort(([a],[b])=>a<b?-1:1));
 $("#skeleton").hidden=true;
 if(!open.size){
  say($("#calendar-status"),reason||"Every time in the next 30 days is taken. Check back soon, or email hello@masonpalmer.co.");
  return;
 }
 say($("#calendar-status"),"");$("#calendar").hidden=false;
 const days=new Map();
 for(const s of open.keys()){const k=dayKey.format(new Date(s));if(!days.has(k))days.set(k,s);}
 $("#days").replaceChildren(...[...days].map(([k,s])=>{
  const d=new Date(s),b=make("button");b.type="button";b.dataset.value=k;b.setAttribute("aria-label",longDay.format(d));
  b.append(make("small",weekday.format(d)),make("b",dayNumber.format(d)),make("small",month.format(d)));
  b.onclick=()=>{if(!locked)showDay(k);};return b;
 }));
 const wanted=store.get("slot");store.set("slot",null);
 if(wanted&&open.has(wanted)){showDay(dayKey.format(new Date(wanted)));choose(wanted);}
 else{
  showDay(days.keys().next().value);
  if(wanted)say($("#calendar-status"),"The time you picked was just taken. Here’s what’s open now.");
 }
}
function showDay(k){
 day=k;selected="";$("#review").hidden=true;press($("#days"),k);
 const slots=[...open.keys()].filter(s=>dayKey.format(new Date(s))===k);
 $("#times-title").textContent=longDay.format(new Date(slots[0]));
 $("#times").replaceChildren(...slots.map(s=>{
  const b=make("button",time.format(new Date(s)));b.type="button";b.dataset.value=s;b.setAttribute("aria-pressed","false");
  b.onclick=()=>{if(!locked)choose(s);};return b;
 }));
}
function choose(slot){
 const p=open.get(slot);
 selected=slot;attempt=null;press($("#times"),slot);say($("#notice"),"");$("#refresh").hidden=true;
 $("#selection").textContent=longDay.format(new Date(slot))+" at "+time.format(new Date(slot));
 $("#cost").textContent=p?p.minutes+" minutes · Uses 1 credit, "+(credits()-1)+" left after · $0 due":"90 minutes · Add credits to book this time";
 const b=$("#confirm");b.disabled=false;b.textContent=p?"Confirm booking":"Add credits to book";b.hidden=!p&&!packs.length;
 $("#review").hidden=false;
 $("#review").scrollIntoView({block:"nearest"});
}
function setLocked(on){locked=on;document.querySelectorAll("#days button,#times button,#lengths button,#packs button,#switch").forEach(b=>b.disabled=on);}

/* Book */
$("#confirm").onclick=()=>{
 const p=open.get(selected);
 if(!p){$("#top-up").scrollIntoView({block:"start"});$("#top-up").focus({preventScroll:true});return;}
 attempt??={slot:selected,operation:crypto.randomUUID(),proof:p.proof,minutes:p.minutes};
 confirmVisit();
};
async function confirmVisit(){
 const button=$("#confirm"),a=attempt;
 button.disabled=true;button.textContent="Booking…";say($("#notice"),"");
 // Kept until there is a definite answer: a lost response must never become a second booking.
 setLocked(true);store.set("pending",a);
 try{
  const {status,data}=await visit(a.proof,"book",{slot:a.slot,operation:a.operation});
  if(status===200&&data.ok){
   $("#booking-intake-next").hidden=false;
   store.set("pending",null);setLocked(false);attempt=null;
   const start=new Date(data.start),left=packages.find(p=>p.proof===a.proof);
   if(left)left.remaining=data.remaining;
   packages=packages.filter(p=>p.remaining>0);
   $("#booked-when").textContent=longDay.format(start)+" at "+time.format(start)+" Pacific";
   $("#booked-note").textContent=data.emailAccepted?"A confirmation email is on its way.":"Your appointment is confirmed. The confirmation email may take a little longer.";
   $("#ics").href=calendarFile(start,a.minutes);
   $("#picker").hidden=true;$("#booked").hidden=false;
   showCredits();$("#again").textContent=credits()?"Book another":"Add credits";
   $("#booked-title").focus({preventScroll:true});$("#book").scrollIntoView({block:"start"});
   return;
  }
  if((status===409||status===404||status===400)&&!data.retry){
   store.set("pending",null);setLocked(false);attempt=null;
   say($("#notice"),status===404?"Your session timed out. Refresh to continue.":data.error);
   $("#refresh").hidden=false;button.textContent="Confirm booking";return;
  }
  say($("#notice"),data.error||"We couldn’t confirm the booking yet.");
 }catch{say($("#notice"),"We lost the connection before getting an answer. Check again to see if it went through.");}
 button.textContent="Check again";button.disabled=false;
}
function calendarFile(start,length){
 const stamp=d=>d.toISOString().replace(/[-:]|\.\d{3}/g,"");
 return "data:text/calendar;charset=utf-8,"+encodeURIComponent(["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Mason Palmer//Massage//EN","BEGIN:VEVENT",
  "UID:"+stamp(start)+"-massage@masonpalmer.co","DTSTAMP:"+stamp(new Date()),"DTSTART:"+stamp(start),"DTEND:"+stamp(new Date(start.getTime()+length*60000)),
  "SUMMARY:Massage with Mason Palmer","LOCATION:1311 SE Miller St\\, Portland\\, OR 97202","END:VEVENT","END:VCALENDAR",""].join("\r\n"));
}
$("#refresh").onclick=()=>enter(who);
$("#again").onclick=()=>{
 $("#booked").hidden=true;$("#picker").hidden=false;showLengths();loadTimes();
 if(!credits())$("#top-up").scrollIntoView({block:"start"});
};

/* Open */
function showLengths(){
 const all=[...new Set(packages.map(p=>p.minutes))].sort((a,b)=>b-a);
 if(!all.includes(minutes))minutes=all[0]||90;
 const box=$("#lengths");box.hidden=all.length<2;
 box.replaceChildren(...all.map(m=>{const b=make("button",m+" minutes");b.type="button";b.dataset.value=String(m);
  b.onclick=()=>{if(!locked&&m!==minutes){minutes=m;press(box,String(m));loadTimes();}};return b;}));
 press(box,String(minutes));
}
function showAccess(text="",help=false){
 $("#portal").hidden=true;$("#switch").hidden=true;$("#access").hidden=false;
 $("#access-error").textContent=text;$("#access-help").hidden=!help;
}
async function enter(identity){
 const button=$("#open");button.disabled=true;button.textContent="Opening…";$("#access-error").textContent="";$("#access-help").hidden=true;
 try{
  const {status,data}=await portal("open",identity);
  if(status!==200){
   if(data.code){store.set("email",null);store.set("link",null);}
   showAccess(data.error,data.code==="not_found");
   $("#email").focus();return false;
  }
  who=identity;store.set("email",identity.email);store.set("link",identity.proof);
  packages=data.packages;packs=data.packs;
  $("#access").hidden=true;$("#portal").hidden=false;$("#switch").hidden=false;
  $("#booked").hidden=true;$("#picker").hidden=false;
  showPacks();showLengths();showCredits();
  $("#credits-title").focus({preventScroll:true});
  const pending=store.get("pending");
  if(pending?.slot&&pending.operation&&pending.proof){
   // Settle an unanswered booking before offering new times.
   // The balance was just reloaded, so use its newer access token for the same package.
   const fresh=packages.find(p=>p.proof.split(".")[0]===pending.proof.split(".")[0]);
   attempt={...pending,proof:fresh?.proof||pending.proof};$("#skeleton").hidden=true;$("#calendar").hidden=true;
   say($("#calendar-status"),"Checking your last booking…");
   $("#selection").textContent=longDay.format(new Date(pending.slot))+" at "+time.format(new Date(pending.slot));
   $("#cost").textContent=pending.minutes+" minutes";$("#review").hidden=false;$("#confirm").hidden=false;
   await confirmVisit();say($("#calendar-status"),"");
  }else loadTimes();
  return true;
 }catch{showAccess("We couldn’t reach the server. Check your connection and try again.");return false;}
 finally{button.disabled=false;button.textContent="View my credits";}
}
$("#access-form").onsubmit=e=>{
 e.preventDefault();
 const field=$("#email"),email=field.value.trim().toLowerCase();
 if(!email||!field.checkValidity()){$("#access-error").textContent="Enter a valid email address.";field.focus();return;}
 say($("#banner"),"");enter({email});
};
$("#switch").onclick=()=>{
 if(locked)return;
 generation++;who=null;packages=[];for(const k of ["email","link","slot","pending"])store.set(k,null);
 history.replaceState(null,"",location.pathname);say($("#access-banner"),"");
 $("#email").value="";showAccess();$("#email").focus();
};
async function receipt(session){
 for(let i=0;i<6;i++){
  try{
   const {status,data}=await portal("receipt",{session});
   if(status===200&&data.status==="added")return plural(data.sessions,"credit")+" added. Thank you.";
   if(status===404||data.status==="expired"||data.status==="review")break;
  }catch{}
  await new Promise(done=>setTimeout(done,1500));
 }
 return "Your payment is still processing. Your credits will appear here soon, and we’ll email you when they’re ready.";
}
async function start(){
 const bought=params.get("credits")||"",email=store.get("email");
 if(bought)history.replaceState(null,"",location.pathname+location.hash);
 let message="";
 if(bought==="cancelled")message="Checkout closed. You haven’t been charged.";
 else if(bought){$("#access-form").hidden=true;say($("#access-banner"),"Adding your credits…");message=await receipt(bought);$("#access-form").hidden=false;}
 say($("#banner"),message);say($("#access-banner"),message);
 const link=linkProof||store.get("link"),identity=linkProof?{proof:linkProof}:email?{email}:link?{proof:link}:null;
 if(identity){if(identity.email)$("#email").value=identity.email;await enter(identity);}
 else if(matchMedia("(hover:hover)").matches)$("#email").focus();
}
start();
