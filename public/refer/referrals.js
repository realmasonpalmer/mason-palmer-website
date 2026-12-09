"use strict";
const form=document.querySelector("#refer-form"), signup=document.querySelector("#signup"), status=document.querySelector("#status"), share=document.querySelector("#share"), link=document.querySelector("#share-link"), submit=form.querySelector("button");
const tell=(text,error=false)=>{status.textContent=text;status.classList.toggle("error",error);status.hidden=!text;};
(async()=>{
  try{
    const r=await fetch("/api/referrals/status",{cache:"no-store"}), data=await r.json();
    if(!r.ok||!data.enabled)throw Error();
    signup.hidden=false;tell("");
  }catch{tell("Referral links aren’t available here yet.",true);}
})();
form.addEventListener("submit",async e=>{
  e.preventDefault();if(submit.disabled)return;submit.disabled=true;
  const data=Object.fromEntries(new FormData(form));
  tell("Creating your link…");
  try{
    const r=await fetch("/api/referrals/register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result=await r.json();
    if(!r.ok||!/^[0-9a-f]{32}$/.test(result.code||"")){tell(result.error||"Couldn’t create a link. Try again.",true);return;}
    link.value=new URL("/book/?ref="+result.code,location.origin).href;
    signup.hidden=true;share.hidden=false;tell("");link.focus();
  }catch{tell("Couldn’t create a link. Try again.",true);}
  finally{submit.disabled=false;}
});
document.querySelector("#copy").addEventListener("click",async()=>{
  const out=document.querySelector("#copy-status");
  try{await navigator.clipboard.writeText(link.value);out.textContent="Link copied.";}
  catch{link.select();out.textContent="Select and copy your link above.";}
});
