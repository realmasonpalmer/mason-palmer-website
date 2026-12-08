const form=document.querySelector("#move"), field=document.querySelector("#new-time"), statusNode=document.querySelector("#move-status");
const proof=location.hash.slice(1);
history.replaceState(null,"",location.pathname);
const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"});
let expected, operation, chosen;
async function request(data){
  const res=await fetch("/api/booking/reschedule",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({proof,...data})});
  const value=await res.json();
  if(!res.ok)throw Error(value.error||"Couldn’t check the schedule. Please try again.");
  return value;
}
async function load(){
  if(!/^v1\.[0-9a-f]{32}\.\d{10}\.[0-9a-f]{64}$/.test(proof)){
    statusNode.textContent="Open the private reschedule link in your booking confirmation email.";return;
  }
  const data=await request({action:"view"});
  expected=data.current;
  document.querySelector("#current").textContent="Currently booked: "+fmt.format(new Date(expected))+" Pacific. Your booking won’t change until you confirm a new time.";
  field.replaceChildren(new Option("Select a time","",true,true));
  for(const slot of data.slots)field.append(new Option(fmt.format(new Date(slot)),slot));
  form.hidden=!data.slots.length;
  statusNode.textContent=data.slots.length?"":"No other times are available right now. Your booking hasn’t changed.";
}
form.addEventListener("submit",async e=>{
  e.preventDefault();
  const submit=form.querySelector("button");
  const target=field.value;
  if(!target)return;
  if(target!==chosen){chosen=target;operation=crypto.randomUUID();}
  submit.disabled=true;statusNode.textContent="Confirming your new time…";
  try{
    const data=await request({action:"change",expected,target,operation});
    form.hidden=true;statusNode.textContent="You’re rescheduled for "+fmt.format(new Date(data.start))+" Pacific.";
  }catch(e){statusNode.textContent=e.message;}
  finally{submit.disabled=false;}
});
load().catch(e=>{statusNode.textContent=e.message;});
