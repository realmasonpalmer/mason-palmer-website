const form=document.querySelector("#redeem-form"),statusText=document.querySelector("#status"),button=form.querySelector("button");
const formatter=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
let operation=null,uncertain=false;
const controls=[...form.querySelectorAll("input,select")];
async function openGiftBooking(){
 const r=await fetch("/api/gift-card",{cache:"no-store"}),cfg=await r.json();
 if(!r.ok||!cfg.redemptionEnabled){statusText.textContent="Online gift-card booking is not available right now.";return;}
 const availability=await fetch("/api/booking/availability?days=full",{cache:"no-store"});
 const data=await availability.json();
 if(!availability.ok||!Array.isArray(data.slots))throw Error();
 for(const time of data.slots){
  const option=new Option(formatter.format(new Date(time)),time);
  form.elements.slot.add(option);
 }
 statusText.textContent=data.slots.length?"":"No times are available right now. Check back soon.";
 form.hidden=!data.slots.length;
}
openGiftBooking().catch(()=>{statusText.textContent="Couldn’t load booking times. Please try again.";});
form.addEventListener("input",()=>{if(!uncertain)operation=null;});
form.onsubmit=async event=>{
 event.preventDefault();
 if(button.disabled)return;
 const data=Object.fromEntries(new FormData(form));
 const payload=uncertain?operation:{...data,operation:operation?.operation||crypto.randomUUID()};
 operation=payload;button.disabled=true;controls.forEach(x=>x.disabled=true);
 statusText.textContent="Confirming your booking…";
 try{
  const r=await fetch("/api/gift-card/redeem",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const result=await r.json();
  if(result.ok){
   form.hidden=true;document.getElementById("booking-intake-next").hidden=false;statusText.textContent="You’re booked for "+formatter.format(new Date(result.start))+" Pacific. No card was charged."+(!result.emailAccepted?" We haven’t confirmed the email delivery yet.":" Check your email for the confirmation.");
   return;
  }
  uncertain=result.retry===true;
  statusText.textContent=result.error||"Couldn’t confirm the booking.";
 }catch{uncertain=true;statusText.textContent="Couldn’t verify the booking. Select Check again before choosing another time.";}
 finally{
  button.disabled=false;button.textContent=uncertain?"Check again":"Book with gift card";
  controls.forEach(x=>x.disabled=uncertain);
  if(!uncertain)operation=null;
 }
};
