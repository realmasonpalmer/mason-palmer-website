import {inboundVoiceTokenPath,inboundVoiceLogPath} from "./admin-inbound-voice.mjs";
import {voiceSdkUrl,voiceSdkIntegrity,phoneSurfaceCss} from "./admin-contact-ui.mjs";
const handset='<path d="M7 3h3l1.5 4-2 2a13 13 0 0 0 5.5 5.5l2-2 4 1.5v3c0 1.1-.9 2-2 2C11.3 19 5 12.7 5 5a2 2 0 0 1 2-2Z"/>';
const hangup='<path d="M3 15v-3c0-4 18-4 18 0v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-2a13 13 0 0 0-8 0v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>';
const icon=path=>'<span class="phone-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">'+path+'</svg></span>';
const widget=`<style>
${phoneSurfaceCss}
#incoming-crm-controls{position:fixed;bottom:12px;right:12px;z-index:3;display:flex;gap:8px;align-items:center;border-radius:99px;background:#fffaf3;padding:3px 7px;box-shadow:0 1px 8px #29241f24} #incoming-crm-controls a{font-size:.8rem;padding:.5rem} #incoming-crm-toggle{color:#624a36;background:#fffaf3;border:1px solid #d9cbbd;border-radius:99px;padding:7px 12px;min-height:44px;cursor:pointer;font:inherit;font-size:.78rem;box-shadow:0 1px 8px #29241f24}
#incoming-crm-drawer{position:fixed;inset:0 0 0 auto;margin:0;box-sizing:border-box;max-height:100dvh;height:100dvh;max-width:100vw;width:min(27rem,100vw);border:1px solid #ded5ca;border-radius:14px 0 0 14px;background:#fffdf8;color:#292723;padding:1.15rem;box-shadow:-8px 0 35px #29241f32}
#incoming-crm-drawer[open]{animation:incoming-slide .18s ease-out}
@keyframes incoming-slide{from{transform:translateX(100%)}to{transform:translateX(0)}}
@media(prefers-reduced-motion:reduce){#incoming-crm-drawer[open]{animation:none}}
#incoming-crm-drawer::backdrop{background:#29241f42}
#incoming-crm-drawer .phone-surface{padding:clamp(1.5rem,5vw,2.3rem) .8rem 1.5rem}
#incoming-crm-title{color:inherit;font:600 clamp(1.2rem,5vw,1.55rem)/1.2 system-ui;margin:.6rem 0 0;overflow-wrap:anywhere}
#incoming-crm-state{margin:.4rem 0 0;font-size:.82rem;color:#ead9c9}
#incoming-crm-number{font-size:clamp(.95rem,4vw,1.2rem);overflow-wrap:anywhere}
#incoming-crm-note{min-height:1.35em;margin:0;color:#ead9c9;font-size:.85rem}
#incoming-crm-note:empty{display:none}
#incoming-crm-avatar svg{width:32px;height:32px}
#incoming-crm-answer .phone-action-icon{background:#158046;color:white}
#incoming-crm-end .phone-action-icon{background:#c4333d;color:white}
</style>
<div id="incoming-crm-controls"><a href="${inboundVoiceLogPath}">Call history</a><button id="incoming-crm-toggle" type="button" aria-pressed="false">Enable incoming calls</button></div>
<dialog id="incoming-crm-drawer" data-outside-close="off" aria-labelledby="incoming-crm-title">
 <div class="phone-surface">
  <span class="phone-avatar" id="incoming-crm-avatar" aria-hidden="true">${icon(handset)}</span>
  <h2 id="incoming-crm-title">Incoming call</h2>
  <p id="incoming-crm-state" role="status" hidden></p>
  <p class="phone-number" id="incoming-crm-number"></p>
  <p id="incoming-crm-note" role="status"></p>
  <div class="phone-controls">
   <button id="incoming-crm-answer" type="button">${icon(handset)}<span>Answer</span></button>
   <button id="incoming-crm-end" type="button">${icon(hangup)}<span id="incoming-crm-end-label">Decline</span></button>
  </div>
 </div>
</dialog>`;
const script=String.raw`
(()=>{
const E=id=>document.getElementById("incoming-crm-"+id);
const drawer=E("drawer"),toggle=E("toggle"),answer=E("answer"),end=E("end"),note=E("note");
const pref="mason-incoming-voice-enabled";let device=null,call=null,creating=false,accepted=false,trigger;
const text=(s)=>{toggle.textContent=s;};
const setPreference=(accept)=>{try{accept?sessionStorage.setItem(pref,"yes"):sessionStorage.removeItem(pref);}catch{}};
const isPreferred=()=>{try{return sessionStorage.getItem(pref)==="yes";}catch{return false;}};
const refresh=async()=>{
 const r=await fetch(`+JSON.stringify(inboundVoiceTokenPath)+String.raw`,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}",credentials:"same-origin",cache:"no-store"});
 if(!r.ok)throw Error("Incoming calls are unavailable.");
 const res=await r.json();if(!res.token)throw Error("Incoming calls are unavailable.");return res.token;
};
const finish=current=>{
 if(call!==current)return;call=null;accepted=false;
 if(drawer.open)drawer.close();
 if(trigger?.isConnected)trigger.focus();
};
const ringing=(incoming)=>{
 if(call){incoming.ignore();return;}
 const hasName=approvedDisplay(incoming);call=incoming;accepted=false;trigger=document.activeElement;
 answer.hidden=false;answer.disabled=false;end.disabled=false;E("end-label").textContent="Decline";showState("Incoming call",hasName);note.textContent="";
 for(const event of ["cancel","reject","disconnect","error"])incoming.on(event,()=>finish(incoming));
 incoming.on("accept",()=>{if(call!==incoming)return;accepted=true;answer.hidden=true;E("end-label").textContent="Hang up";end.disabled=false;showState("Call connected",hasName);note.textContent="";});
 drawer.showModal();answer.focus();
};
function showState(label,hasName){
 const state=E("state");
 state.hidden=!hasName;
 state.textContent=hasName?label:"";
 if(!hasName)E("title").textContent=label;
}
function approvedDisplay(incoming){
 const name=Array.from(String(incoming.customParameters?.get("crmCallerName")||"").trim()).slice(0,80).join("");
 E("title").textContent=name||"Incoming call";
 const from=String(incoming.parameters?.From||"");
 const us=from.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
 E("number").textContent=us?"+1 ("+us[1]+") "+us[2]+"-"+us[3]:/^\+[1-9]\d{7,14}$/.test(from)?from:"Unknown caller";
 return Boolean(name);
}
answer.onclick=()=>{
 if(!call||accepted)return;
 answer.disabled=true;note.textContent="Connecting…";
 try{call.accept();}catch{note.textContent="Could not access the microphone.";answer.disabled=false;}
};
end.onclick=()=>{if(!call)return;const c=call;try{accepted?c.disconnect():c.reject();}finally{finish(c);}};
drawer.addEventListener("cancel",e=>{e.preventDefault();if(!accepted)end.click();});
async function start(){
 if(creating||device)return;
 creating=true;toggle.disabled=true;text("Connecting calls…");
 try{
  const Device=globalThis.Twilio?.Device;
  if(!Device)throw Error("Browser phone unavailable.");
  const token=await refresh();
  const d=new Device(token,{refreshTokenMs:30000});device=d;
  d.on("incoming",ringing);
  d.on("registered",()=>{if(device!==d)return;text("Incoming calls on");toggle.setAttribute("aria-pressed","true");});
  d.on("unregistered",()=>{if(device!==d)return;text("Incoming calls offline");toggle.setAttribute("aria-pressed","false");});
  d.on("error",()=>{if(device!==d)return;text("Incoming calls unavailable");toggle.setAttribute("aria-pressed","false");});
  d.on("tokenWillExpire",async()=>{try{const next=await refresh();if(device===d)d.updateToken(next);}catch{if(device===d){text("Incoming calls offline");toggle.setAttribute("aria-pressed","false");}}});
  await d.register();setPreference(true);
 }catch{try{device?.destroy();}catch{}device=null;text("Enable incoming calls");setPreference(false);}
 finally{creating=false;toggle.disabled=false;}
}
toggle.onclick=()=>{
 if(call)return;
 if(device){const d=device;device=null;setPreference(false);d.destroy();toggle.setAttribute("aria-pressed","false");text("Enable incoming calls");}
 else start();
};
window.addEventListener("pagehide",()=>{if(device){const d=device;device=null;d.destroy();}});
window.addEventListener("pageshow",e=>{if(e.persisted&&isPreferred())start();});
if(isPreferred())start();
})();
`;
// Add the listener only on verified top-level admin HTML responses and only in CRM mode.
export async function attachIncomingVoiceUi(req,response){
 if(response.status!==200||!/^text\/html\b/.test(response.headers.get("Content-Type")||"")||
    req.headers.get("Sec-Fetch-Dest")==="iframe"||req.method!=="GET")return response;
 const csp=response.headers.get("Content-Security-Policy")||"",nonce=csp.match(/'nonce-([a-f0-9]+)'/)?.[1];
 if(!nonce)return response;
 const html=await response.text();
 const headers=new Headers(response.headers);headers.delete("Content-Length");
 if(!csp.includes("wss://*.twilio.com"))headers.set("Content-Security-Policy",csp.replace("connect-src 'self'","connect-src 'self' wss://*.twilio.com https://*.twilio.com"));
 const sdk=html.includes(voiceSdkUrl)?"":'<script nonce="'+nonce+'" src="'+voiceSdkUrl+'" crossorigin="anonymous" integrity="'+voiceSdkIntegrity+'"></script>';
 const insert=widget+sdk+'<script nonce="'+nonce+'">'+script+'</script>';
 return new Response(html.replace(/<\/html>\s*$/i,()=>insert+"</html>"),{status:response.status,headers});
}
