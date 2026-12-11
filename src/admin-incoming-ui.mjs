import {inboundVoiceTokenPath,inboundVoiceLogPath} from "./admin-inbound-voice.mjs";
import {voiceSdkUrl,voiceSdkIntegrity} from "./admin-contact-ui.mjs";
const widget=`<style>
#incoming-crm-controls{position:fixed;bottom:12px;right:12px;z-index:3;display:flex;gap:8px;align-items:center;border-radius:99px;background:#fffaf3;padding:3px 7px;box-shadow:0 1px 8px #29241f24} #incoming-crm-controls a{font-size:.8rem;padding:.5rem} #incoming-crm-toggle{color:#624a36;background:#fffaf3;border:1px solid #d9cbbd;border-radius:99px;padding:7px 12px;min-height:44px;cursor:pointer;font:inherit;font-size:.78rem;box-shadow:0 1px 8px #29241f24}
#incoming-crm-drawer{position:fixed;inset:0 0 0 auto;margin:0;max-height:100dvh;height:100dvh;max-width:100vw;width:min(25rem,100vw);border:1px solid #403930;border-radius:14px 0 0 14px;background:#2d2722;color:#fff8ef;padding:2rem 1.3rem;box-shadow:-8px 0 35px #29241f66}
#incoming-crm-drawer::backdrop{background:#29241f42}#incoming-crm-drawer h2{color:#fff8ef}#incoming-crm-drawer button{min-height:44px;border:0;border-radius:9px;cursor:pointer;margin:.35rem .25rem 0 0;padding:.6rem .86rem}#incoming-crm-drawer button[hidden]{display:none}
#incoming-crm-answer{background:#126439;color:white}#incoming-crm-end{background:#a4313c;color:white}
#incoming-crm-number{font-size:1.35rem;word-break:break-word}#incoming-crm-note{min-height:1.5em;color:#fff4e0}
</style>
<div id="incoming-crm-controls"><a href="${inboundVoiceLogPath}">Call history</a><button id="incoming-crm-toggle" type="button" aria-pressed="false">Enable incoming calls</button></div>
<dialog id="incoming-crm-drawer" aria-labelledby="incoming-crm-title"><h2 id="incoming-crm-title">Incoming call</h2><p id="incoming-crm-number"></p><p id="incoming-crm-note" role="status"></p><div><button id="incoming-crm-answer" type="button">Answer</button><button id="incoming-crm-end" type="button">Decline</button></div></dialog>`;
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
 approvedDisplay(incoming);call=incoming;accepted=false;trigger=document.activeElement;
 answer.hidden=false;answer.disabled=false;end.disabled=false;end.textContent="Decline";E("title").textContent="Incoming call";note.textContent="";
 for(const event of ["cancel","reject","disconnect","error"])incoming.on(event,()=>finish(incoming));
 incoming.on("accept",()=>{if(call!==incoming)return;accepted=true;answer.hidden=true;end.textContent="Hang up";end.disabled=false;E("title").textContent="Call connected";note.textContent="";});
 drawer.showModal();answer.focus();
};
function approvedDisplay(incoming){
 const from=String(incoming.parameters?.From||"");
 E("number").textContent=/^\+[1-9]\d{7,14}$/.test(from)?from:"Unknown caller";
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
