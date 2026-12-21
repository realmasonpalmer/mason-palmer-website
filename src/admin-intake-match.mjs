// Inline "Find matching client" control for intakes that did not match on their own.
// Search text goes in a POST body so names never land in a URL.
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export const intakeMatchMarkup=intake=>{
 const id="intake-match-"+esc(intake.id);
 return '<div class="intake-match" data-intake-match="'+esc(intake.id)+'" data-intake-email="'+esc(intake.email)+'">'+
  '<button type="button" class="intake-match-open" aria-expanded="false" aria-controls="'+id+'">Find matching client</button>'+
  '<div class="intake-match-panel" id="'+id+'" hidden>'+
  '<input type="search" maxlength="100" autocomplete="off" placeholder="Search clients by name or email" aria-label="Search clients by name or email">'+
  '<ul class="intake-match-results"></ul>'+
  '<div class="intake-match-choice" hidden><p></p><button type="button" class="primary intake-match-confirm">Confirm match</button> <button type="button" class="intake-match-open intake-match-change">Change</button></div>'+
  '<p class="intake-match-status" role="status"></p></div></div>';
};
export const intakeMatchCss=".intake-match{margin:.5rem 0}.intake-match-open{border:0;background:none;padding:6px 0;color:#69452e;font:inherit;text-decoration:underline;text-underline-offset:.25em;cursor:pointer}.intake-match-panel{max-width:28rem}.intake-match-panel[hidden],.intake-match-panel [hidden]{display:none}.intake-match-panel input{width:100%;min-height:44px;font:inherit;border:1px solid #d3c8b9;border-radius:7px;padding:9px 11px;background:#fffdf8}.intake-match-results{list-style:none;margin:4px 0 0;padding:0}.record-list .intake-match-results li{padding:0;border-bottom:1px solid #ded7ca}.intake-match-results button{display:block;width:100%;min-height:44px;padding:8px 11px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}.intake-match-results button:hover,.intake-match-results button:focus-visible{background:#f0ebe2}.intake-match-results small{display:block;color:#655d51}.intake-match-choice p{margin:.5rem 0}.intake-match-choice .primary{border:0;font:inherit;cursor:pointer;margin:0 .75rem 0 0}.intake-match-choice button:disabled{opacity:.6;cursor:default}.intake-match-status{margin:.4rem 0;color:#655d51}.intake-match-status:empty{display:none}.intake-match>p:focus{outline:0}";

function setupIntakeMatch(path){
 const send=async values=>{
  const response=await fetch(path,{method:"POST",credentials:"same-origin",body:new URLSearchParams(values)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"");
  return data;
 };
 for(const root of document.querySelectorAll("[data-intake-match]")){
  const find=s=>root.querySelector(s);
  const open=find(".intake-match-open"),panel=find(".intake-match-panel"),input=find("input"),list=find("ul"),
   choice=find(".intake-match-choice"),confirm=find(".intake-match-confirm"),change=find(".intake-match-change"),status=find(".intake-match-status");
  let picked=null,timer,turn=0,saving=false;
  const strong=text=>{const x=document.createElement("strong");x.textContent=text;return x;};
  const search=()=>{
   picked=null;choice.hidden=true;input.hidden=false;list.hidden=false;
  };
  const toggle=show=>{panel.hidden=!show;open.setAttribute("aria-expanded",String(show));if(show&&!input.hidden)input.focus();};
  const pick=client=>{
   picked=client;turn++;input.hidden=true;list.hidden=true;choice.hidden=false;
   const different=client.email.trim().toLowerCase()!==root.dataset.intakeEmail.trim().toLowerCase();
   choice.querySelector("p").replaceChildren("Match this intake to ",strong(client.name)," · "+client.email+"?");
   status.textContent=different?"This client’s email is different from the one on the intake.":"";
   confirm.focus();
  };
  const run=async()=>{
   const q=input.value.trim(),mine=++turn;
   if(q.length<2){list.replaceChildren();status.textContent="";return;}
   try{
    const {clients}=await send({q});
    if(mine!==turn)return;
    list.replaceChildren(...clients.map(client=>{
     const li=document.createElement("li"),button=document.createElement("button"),email=document.createElement("small");
     button.type="button";email.textContent=client.email;button.append(client.name,email);
     button.addEventListener("click",()=>pick(client));li.append(button);return li;
    }));
    status.textContent=clients.length?"":"No matching clients.";
   }catch{
    if(mine!==turn)return;
    list.replaceChildren();status.textContent="Search didn’t load. Try again.";
   }
  };
  open.addEventListener("click",()=>toggle(panel.hidden));
  input.addEventListener("input",()=>{turn++;clearTimeout(timer);timer=setTimeout(run,180);});
  panel.addEventListener("keydown",e=>{if(e.key==="Escape"&&!saving){e.preventDefault();toggle(false);open.focus();}});
  change.addEventListener("click",()=>{search();status.textContent="";input.focus();input.select();});
  confirm.addEventListener("click",async()=>{
   if(!picked||saving)return;
   const client=picked;
   saving=true;confirm.disabled=change.disabled=true;status.textContent="Matching…";
   try{
    await send({intake:root.dataset.intakeMatch,client:client.id});
    const done=document.createElement("p"),link=document.createElement("a");
    done.setAttribute("role","status");done.tabIndex=-1;
    link.href="/admin/clients/"+encodeURIComponent(client.id)+"?tab=intake";link.textContent=client.name;
    done.append("Matched to ",link);root.replaceChildren(done);done.focus();
   }catch(error){
    status.textContent=error.message||"The match couldn’t be confirmed. Reload this page to check before trying again.";
    saving=false;confirm.disabled=change.disabled=false;
   }
  });
 }
}
// The deploy bundler adds __name() calls inside functions; browsers don't have that helper.
export const intakeMatchScript=path=>"(()=>{const __name=fn=>fn;("+setupIntakeMatch.toString()+")("+JSON.stringify(path)+");})();";
