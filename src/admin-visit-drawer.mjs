import {clientPhoneOverride,clientPhoneTable,clientPhoneIndex,hasClientPhones,formatEditablePhone} from "./admin-client-phone.mjs";

export const visitEditScope="appointment-edit";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const pacific=o=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",...o});
const day=pacific({weekday:"long",month:"long",day:"numeric",year:"numeric"}),time=pacific({hour:"numeric",minute:"2-digit"});
const short=pacific({month:"short",day:"numeric",year:"numeric"});
const start=v=>{const d=new Date(v);return Number.isFinite(+d)?d:null;};
export const visitDay=v=>start(v)?day.format(start(v)):"Unknown date";
export const visitDate=v=>start(v)?short.format(start(v)):"Unknown date";
export const visitHours=(v,minutes)=>start(v)?time.format(start(v))+" – "+time.format(+start(v)+minutes*60000):"Unknown time";
// Values are already-safe HTML; labels are fixed text.
export const visitRows=rows=>'<dl class="visit-rows">'+rows.filter(Boolean).map(([k,v])=>"<div><dt>"+k+"</dt><dd>"+v+"</dd></div>").join("")+"</dl>";
export const visitBlock=(title,body)=>'<section class="visit-block"'+(title==="Payment"?" data-visit-payment":"")+'><h2>'+title+"</h2>"+body+"</section>";

const splitName=name=>{const [first="",...rest]=String(name||"").trim().split(/\s+/);return [first,rest.join(" ")];};
// Everything the owner may correct about this visit, in one form. The email stays read-only
// because it is the key that joins a client to their credits, bookings and cards.
export function visitEditFields({client,phone,when,types}){
 const [first,last]=splitName(client.name);
 const input=(name,value,extra)=>'<input id="visit-'+name+'" name="'+name+'" value="'+esc(value)+'" '+extra+">";
 const label=(name,text)=>'<label for="visit-'+name+'">'+text+"</label>";
 return visitRows([
  [label("first","First name"),input("first",first,'required maxlength="60" autocomplete="off"')],
  [label("last","Last name"),input("last",last,'maxlength="60" autocomplete="off"')],
  types.options?[label("minutes","Appointment type"),'<select id="visit-minutes" name="minutes">'+types.options.map(([m,text,on])=>'<option value="'+m+'"'+(on?" selected":"")+">"+esc(text)+"</option>").join("")+"</select>"]
   :["Appointment type",esc(types.current)],
  ["Date &amp; time",esc(when)],
  [label("phone","Phone"),input("phone",phone?formatEditablePhone(phone):"",'type="tel" maxlength="30" autocomplete="off"')],
  ["Email",esc(client.email)],
 ])+'<p class="visit-note">'+(types.options?"Changing the type asks you to confirm, because the calendar invitation may update. ":esc(types.note)+" ")+
  "The email can’t be changed here because it links this client to their sessions and payments.</p>";
}

export async function saveVisitDetails(db,a,f,normalizePhone){
 const text=k=>(f.get(k)||"").trim().replace(/\s+/g," "),name=[text("first"),text("last")].filter(Boolean).join(" ");
 if(!text("first")||name.length>120||/[\u0000-\u001f<>]/.test(name))return {status:400,error:"Enter the client’s name."};
 const raw=text("phone"),phone=raw?normalizePhone(raw):null;
 if(raw&&!phone)return {status:400,error:"Enter a valid US or Canadian phone number."};
 if(!raw&&a.phone)return {status:400,error:"Enter a phone number. A saved number can be replaced but not removed."};
 const [client,override]=await Promise.all([db.prepare("SELECT name FROM clients WHERE id=?").bind(a.clientId).first(),clientPhoneOverride(db,a.clientId)]);
 if(!client||client.name!==a.name||(override?.revision??0)!==a.revision)return {status:409,error:"These details changed somewhere else. Reopen the appointment before editing."};
 const writes=[];
 if(name!==a.name.trim().replace(/\s+/g," "))writes.push(db.prepare("UPDATE clients SET name=? WHERE id=? AND name=?").bind(name,a.clientId,a.name));
 if(phone&&phone!==a.phone){
  if(!await hasClientPhones(db)){await db.prepare(clientPhoneTable).run();await db.prepare(clientPhoneIndex).run();}
  writes.push(db.prepare(`INSERT INTO practice_client_phones(client_id,phone,revision) VALUES(?,?,1)
   ON CONFLICT(client_id) DO UPDATE SET phone=excluded.phone,revision=practice_client_phones.revision+1 WHERE practice_client_phones.revision=?`).bind(a.clientId,phone,a.revision));
 }
 if(writes.length&&(await db.batch(writes)).some(r=>r.meta?.changes!==1))return {status:409,error:"These details changed somewhere else. Reopen the appointment to check them."};
 return {ok:true};
}

// The bar is written in the appointment page and mirrored into the drawer's pinned header.
const bar=".visit-bar";
export const visitBarCss=`
${bar}{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-start;gap:.4rem}${bar} [hidden]{display:none!important}
${bar}>span,${bar} form{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;margin:0}
#client-workspace ${bar} button,#client-workspace ${bar} a,${bar} button,${bar} a{display:inline-flex;align-items:center;min-height:40px;margin:0;padding:.3rem .75rem;border:0;border-radius:7px;background:#f0e9de;color:#493524;font:inherit;font-size:.95rem;font-weight:600;text-decoration:none;cursor:pointer}
#client-workspace ${bar} button:hover,#client-workspace ${bar} a:hover,${bar} button:hover,${bar} a:hover{background:#e6dccd}
#client-workspace ${bar} .visit-cancel,${bar} .visit-cancel{background:none;color:#9b2c1d}
#client-workspace ${bar} .visit-save,${bar} .visit-save{background:#4b3526;color:#fffdf8}
#client-workspace ${bar} .visit-plain,${bar} .visit-plain{background:none}
@media(max-width:680px){${bar},${bar}>span,${bar} form{gap:.22rem}#client-workspace ${bar} button,#client-workspace ${bar} a{padding:.3rem .42rem;font-size:.84rem}#client-workspace[data-visit] header{gap:.25rem}}
`;
export const visitDrawerCss=visitBarCss+`
[data-selected-appointment]{color:#292723;padding:1.25rem .25rem 2rem;border:0;font-size:1rem}
[data-selected-appointment] [hidden],[data-in-drawer] ${bar}{display:none!important}
[data-selected-appointment] a{color:#69452e}
[data-selected-appointment] h1{font-family:Georgia,serif;font-size:1.75rem;font-weight:600;margin:0 0 .8rem}
[data-selected-appointment] h2{font-family:Georgia,serif;font-size:1.25rem;font-weight:600;margin:0 0 .4rem}
.visit-when{margin:0 0 .8rem;font-size:1.08rem;font-weight:600;line-height:1.45}
.visit-service{margin:0 0 .8rem;font-size:1.08rem;font-weight:600}
.visit-state{display:inline-block;margin:0 0 .3rem;padding:.2rem .8rem;border-radius:99px;background:#e6f0e7;color:#23562f;font-size:.88rem;font-weight:600}
.visit-state[data-off]{background:#f9e6e4;color:#9b2c1d}
.visit-rows{margin:0}.visit-rows>div{display:flex;justify-content:space-between;align-items:center;gap:1rem;min-height:48px;padding:.35rem 0;border-bottom:1px solid #ded5c9}
.visit-rows dt{flex:none}.visit-rows dd{margin:0;text-align:right;min-width:0;overflow-wrap:anywhere}
.visit-rows input,.visit-rows select{width:min(17rem,46vw);min-height:44px;padding:.4rem .7rem;border:1px solid #d8cbb9;border-radius:7px;background:#fff;color:inherit;font:inherit}
.visit-note{margin:.6rem 0 0;color:#655d51;font-size:.88rem}
.visit-note form,.visit-note .confirmation-resend-disabled{display:block}
[data-selected-appointment] .visit-note button{border:0;background:none;padding:.35rem 0;min-height:36px;color:#69452e;font:inherit;text-decoration:underline;text-underline-offset:.2em;cursor:pointer}
[data-selected-appointment] .visit-note button:disabled{color:#6b6155;text-decoration:none;cursor:default}.visit-note small{display:block}
.visit-block{margin:2rem 0 0;padding:0;border:0;background:none;border-radius:0}
.visit-collect>summary{display:inline-flex;align-items:center;gap:.7rem;margin-top:1rem;min-height:50px;padding:.5rem 1.4rem;border-radius:10px;background:#4b3526;color:#fffdf8;font-weight:650;cursor:pointer;list-style:none}.visit-collect>summary:hover{background:#69452e}
.visit-collect>summary::-webkit-details-marker{display:none}.visit-collect>summary::after{content:"";width:.5em;height:.5em;border:solid;border-width:0 2px 2px 0;transform:translateY(-25%) rotate(45deg)}
.visit-collect[open]>summary::after{transform:translateY(25%) rotate(225deg)}
[data-selected-appointment] section[data-plan-checkout]{margin-top:1rem}
<<<<<<< HEAD
[data-selected-appointment] .plan-length{background:#ececec}[data-selected-appointment] .plan-length button[aria-pressed=true]{background:#fff;color:#111}
[data-selected-appointment] .plan-price span{border-color:#cfcfcf;border-radius:6px}[data-selected-appointment] .plan-price b{color:#1d1d1d}
[data-selected-appointment] .plan-price input:checked+span{border-color:#111;background:#f3f3f3;box-shadow:inset 0 0 0 1px #111}
[data-selected-appointment] .plan-actions button{border-color:#111;border-radius:4px;background:#111}[data-selected-appointment] .plan-actions button.plan-quiet{background:#fff;color:#111}
[data-selected-appointment] .plan-actions button:disabled{background:#e4e4e4;border-color:#e4e4e4;color:#666}
[data-selected-appointment] .plan-link{color:#2b2b2b}[data-selected-appointment] .plan-cover input{accent-color:#111}
.visit-cash form{display:flex;align-items:end;gap:.6rem;margin:1rem 0 0}.visit-cash label{display:grid;gap:.25rem;font-size:.88rem}
.visit-cash input[name=amount]{width:8rem;min-height:44px;padding:.4rem .7rem;border:1px solid #d8cbb9;border-radius:7px;background:#fff;color:inherit;font:inherit}
.visit-cash button{min-height:44px;padding:.4rem 1rem;border:1px solid #4b3526;border-radius:10px;background:#fffdf8;color:#4b3526;font:inherit;font-weight:600;cursor:pointer}
.visit-cash .visit-cash-undo{border:0;padding:0;font-size:.88rem;font-weight:400;text-decoration:underline;text-underline-offset:.2em}
=======
>>>>>>> origin/main
.visit-new{display:inline-block;margin-top:.9rem;font-weight:600}
`;
export const visitDrawerScript=`
(()=>{
 const root=document.querySelector("[data-selected-appointment]"),form=document.getElementById("visit-edit");
 if(!root||!form)return;
 const edit=on=>{for(const x of root.querySelectorAll("[data-visit-read]"))x.hidden=on;for(const x of root.querySelectorAll("[data-visit-editing]"))x.hidden=!on;if(on)form.elements.first.focus({preventScroll:true});else form.reset();};
 root.addEventListener("click",e=>{if(e.target.closest("[data-visit-pay]"))root.querySelector("[data-visit-payment]")?.scrollIntoView({block:"start"});const b=e.target.closest("[data-visit-do]");if(b)edit(b.dataset.visitDo==="edit");});
})();
`;
