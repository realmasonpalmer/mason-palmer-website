const form=document.querySelector("#intake-form"), statusNode=document.querySelector("#intake-status");
const proof=location.hash.slice(1);
const blank=!proof&&new URLSearchParams(location.search).get("blank")==="1";
history.replaceState(null,"",location.pathname+(blank?"?blank=1":""));
if(blank){
  form.hidden=false;
  form.querySelector('[type="submit"]').hidden=true;
  document.querySelector("#intake-blank-note").hidden=false;
  const print=document.querySelector("#intake-print");
  print.hidden=false;
  print.addEventListener("click",()=>window.print());
  form.addEventListener("submit",e=>e.preventDefault());
}else if(!/^v1\.[0-9a-f]{32}\.\d{10}\.[0-9a-f]{64}$/.test(proof)){
  statusNode.textContent="Open the private intake link in your booking confirmation, or share your preferences in person.";
}else{
  form.hidden=false;
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    const button=form.querySelector("button");
    button.disabled=true;
    statusNode.textContent="Saving…";
    try{
      const r=await fetch("/api/booking/intake",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({proof,answers:Object.fromEntries(new FormData(form))})});
      if(r.ok){
        form.hidden=true;
        statusNode.textContent="Your intake is complete. Thanks!";
        return;
      }
      statusNode.textContent=r.status===404?"This intake link is no longer available. You can share your preferences in person.":"Intake couldn’t be saved yet. Try again in a minute, or share your preferences in person.";
    }catch{statusNode.textContent="Intake couldn’t be saved. Please try again.";}
    button.disabled=false;
  });
}
