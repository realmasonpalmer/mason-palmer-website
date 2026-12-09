export const contactCss=`
#contact-email label,#contact-sms label,#contact-consent label{display:block}
#contact-email input,#contact-email textarea,#contact-sms textarea{display:block;width:min(100%,43rem);padding:.65rem;margin-top:.3rem;font:inherit;border:1px solid #bcb0a0;border-radius:6px}
#contact-confirm{width:min(35rem,95vw);background:#fffdf8;border:1px solid #d4c6b8;border-radius:10px}
#contact-confirm::backdrop{background:#29241f66}#contact-confirm p{overflow-wrap:anywhere}
#contact-status{min-height:1.5em;color:#654c36}
`;
export const contactScript=`
(() => {
const el=id=>document.getElementById(id), status=el("contact-status"), dialog=el("contact-confirm");
const note=text=>{status.textContent=text;};
const query=new URLSearchParams(location.search), route="/admin/contact?kind="+encodeURIComponent(query.get("kind")||"")+"&id="+encodeURIComponent(query.get("id")||"");
const request=async payload=>{
  const response=await fetch(route,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(result.error||"That action couldn’t be completed. Check Activity before trying again.");
  return result;
};
let draft=null;
for(const action of ["email","sms"]){
 const form=el("contact-"+action);if(!form)continue;
 form.addEventListener("submit",event=>{
   event.preventDefault();const fields=new FormData(form);
   draft={form,data:{id:crypto.randomUUID(),action,subject:fields.get("subject"),body:fields.get("body"),confirmed:true}};
   el("send-to").textContent="To: "+(form.querySelector("p")?.textContent.replace(/^To: /,"")||document.querySelector("#dial-call")?.closest("p")?.previousElementSibling?.textContent||"Current contact");
   if(action==="sms")el("send-to").textContent="To: "+(el("dial-call")?.closest("p")?.previousElementSibling?.textContent||"Current contact");
   el("send-subject").textContent=draft.data.subject||"";el("send-body").textContent=draft.data.body||"";
   el("contact-send").textContent=action==="sms"?"Send text":"Send email";
   dialog.showModal();el("contact-cancel").focus();
 });
}
el("contact-cancel").onclick=()=>dialog.close();
dialog.addEventListener("cancel",event=>{if(el("contact-send").disabled)event.preventDefault();});
el("contact-send").onclick=async event=>{
 if(!draft||event.currentTarget.disabled)return;const button=event.currentTarget;
 button.disabled=true;el("contact-cancel").disabled=true;
 try{await request(draft.data);draft.form.reset();dialog.close();location.reload();}
 catch(error){dialog.close();note(error.message);}
 finally{button.disabled=false;el("contact-cancel").disabled=false;}
};
const consent=el("contact-consent");
if(consent)consent.onsubmit=async event=>{
 event.preventDefault();const button=consent.querySelector("button");button.disabled=true;
 try{await request({id:crypto.randomUUID(),action:"consent",evidence:consent.elements.evidence.value,confirmed:consent.elements.confirm.checked});location.reload();}
 catch(error){note(error.message);}finally{button.disabled=false;}
};
const start=el("dial-call"), mute=el("dial-mute"), end=el("dial-end");
if(!start)return;
const enabled=!start.disabled;
let device=null,active=null,starting=false,ended=false;
const clear=text=>{
 if(!active&&!starting)return;
 ended=true;active=null;starting=false;start.disabled=!enabled;end.disabled=true;mute.disabled=true;
 mute.textContent="Mute";mute.setAttribute("aria-pressed","false");
 if(device){device.destroy();device=null;}note(text);
};
start.onclick=async()=>{
 if(start.disabled||starting||active)return;
 if(!window.Twilio?.Device){note("The calling library didn’t load. Refresh and try again.");return;}
 starting=true;ended=false;start.disabled=true;end.disabled=false;note("Starting call…");
 try{
   const {id,token}=await request({action:"call",id:crypto.randomUUID()});if(ended)return;
   device=new Twilio.Device(token,{closeProtection:true,logLevel:4});
   device.on("error",()=>clear("Couldn’t connect. Check microphone access and Activity."));
   const call=await device.connect({params:{intent:id}});if(ended){call.disconnect();return;}
   active=call;starting=false;note("Connecting…");
   call.on("ringing",()=>note("Ringing…"));
   call.on("accept",()=>{mute.disabled=false;note("Connected");});
   call.on("disconnect",()=>clear("Call ended. Refresh to see Twilio’s final status."));
   call.on("cancel",()=>clear("Call ended. Refresh to see Twilio’s final status."));
   call.on("reject",()=>clear("Call was declined. Refresh to see Activity."));
   call.on("error",()=>clear("The call failed. Refresh to see Activity."));
 }catch(error){clear("Couldn’t start the call. Check microphone access and Activity.");}
};
end.onclick=()=>{if(active)active.disconnect();clear("Call ended. Refresh to see Activity.");};
mute.onclick=()=>{if(!active)return;const muted=!active.isMuted();active.mute(muted);mute.setAttribute("aria-pressed",String(muted));mute.textContent=muted?"Unmute":"Mute";};
})();
`;

export const voiceSdkIntegrity="sha384-tLJGju79ssnYo3T4aW0kf9wM4NspUp3ITOtupV6W/bBGf6sA38I8gqxqwvWjQCSr";
export const voiceSdkUrl="https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@2.19.1/dist/twilio.min.js";
