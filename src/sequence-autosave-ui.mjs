// Browser-only, one signed draft request at a time. No workflow actions run here.
export function setupSequenceAutosave({snapshot,proof,apply,status,disable,fetcher,replace,set,clear,encode=TextEncoder}){
 let timer=null,running=false,dirty=false,halted=false,manual=false,change=0;
 const say=(message)=>{if(status)status.textContent=message;};
 const untimer=()=>{if(timer!==null){clear(timer);timer=null;}};
 function plan(delay){untimer();timer=set(()=>{timer=null;void flush();},delay);}
 function touch(){
  if(manual)return;
  change++;dirty=true;
  if(!halted){say("Saving…");if(!running)plan(450);}
 }
 async function flush(){
  if(manual||running||halted||!dirty)return;
  untimer();
  const stamp=change,draft=snapshot(),raw=JSON.stringify(draft);
  if(new encode().encode(raw).byteLength>30_000){say("Not saved. This draft is too long.");return;}
  running=true;disable(true);
  try{
   const post=token=>fetcher("/admin/automations/sequences",{
    method:"POST",credentials:"same-origin",
    headers:{Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({autosave:"1",draft:raw,proof:token}),
   });
   let res=await post(proof());
   if(res.status===400&&await res.json().then(x=>x.error==="invalid_proof",()=>false)){
    const query=new URLSearchParams({refreshProof:"1",id:draft.id,revision:String(draft.revision)});
    const renew=await fetcher("/admin/automations/sequences?"+query,{credentials:"same-origin",headers:{Accept:"application/json"}});
    if(renew.status===409)res=renew;
    else{
     if(!renew.ok)throw Error("Proof refresh unavailable");
     const renewed=await renew.json();
     if(renewed.id!==draft.id||renewed.revision!==draft.revision||typeof renewed.proof!=="string"||!renewed.proof)throw Error("Invalid proof receipt");
     apply(renewed);res=await post(renewed.proof);
    }
   }
   if(res.status===409){halted=true;say("Draft changed in another tab. Save draft to keep a copy.");return;}
   if(!res.ok)throw Error("Autosave unavailable");
   const out=await res.json();
   if(out.id!==draft.id||out.revision!==draft.revision+1||typeof out.proof!=="string"||!out.proof)throw Error("Invalid save receipt");
   apply(out);replace("/admin/automations/sequences?id="+encodeURIComponent(out.id));
   dirty=change!==stamp;
   if(!dirty)say("Saved");
  }catch{say("Not saved. Edit again to retry, or use Save draft.");}
  finally{running=false;disable(false);if(change!==stamp&&dirty&&!halted&&!manual)plan(120);}
 }
 return {
  touch, hasUnsaved:()=>dirty||running, isSaving:()=>running,
  manualSubmit(){if(running)return false;untimer();manual=true;dirty=false;return true;},
 };
}
