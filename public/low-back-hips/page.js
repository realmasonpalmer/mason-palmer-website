"use strict";
const $=s=>document.querySelector(s);
let busy=false;
const message=text=>{$("#error").textContent=text;$("#error").hidden=!text;};
$("#waitlist").oninput=()=>message("");
$("#waitlist").onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const form=e.currentTarget,button=$("#submit"),label=button.textContent;
  busy=true;button.disabled=true;button.textContent="Joining…";message("");
  try{
    const r=await fetch("/api/waitlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
    const d=await r.json();
    if(r.ok&&d.ok){
      form.hidden=true;$("#done").hidden=false;
      $("#done-text").textContent=d.emailed?"Your free guide is on its way by email. You can also open it now.":"Your free guide is ready. Open it now and save a copy.";
      $("#done-title").focus();
      return;
    }
    message(d.error||"Something went wrong. Please try again.");
  }catch{message("Couldn’t join the list. Check your connection and try again.");}
  finally{busy=false;button.disabled=false;button.textContent=label;}
};
