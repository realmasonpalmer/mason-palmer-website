// The Clients side of the Course portal: who has access, from when, and what each date is.
// Owner sign-in only. Nothing is emailed unless the owner presses the button for one person,
// and nothing here reads or changes bookings, payments or the practice's client records.
import {PROGRAMS} from "./content-curriculum.mjs";
import {isId} from "./course-media.mjs";
import {weekItems} from "./course-plan.mjs";
import {liveItems} from "./course-publish.mjs";
import {HOME_ZONE,ZONES,STAGES,PROGRAM_WEEKS,isDay,addDays,localDay,niceDay,scheduleFrom,trialEnd,accessFor} from "./portal-rules.mjs";
import {ensurePortalTables,listClients,readClient,saveClient,removeClient,allMarks,readLog,cleanEmail,isEmail} from "./portal-store.mjs";
import {sendSignIn} from "./client-program-portal.mjs";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const bad=(status,message)=>({error:{status,message}});
export const opensFrom=texts=>program=>new Map([...texts.values()].filter(t=>Number.isInteger(t.opens_day)&&t.key?.startsWith(program==="lower_back"?"B":"N")).map(t=>[Number(t.key.slice(1)),t.opens_day]));

const STATE={soon:a=>"Not started yet",ended:()=>"Access ended",paused:()=>"Paused",open:a=>a.current?`Week ${a.current} of ${a.weeks}`:"Week 1 not open yet"};
export async function clientsView(db,{items,texts},now){
 await ensurePortalTables(db);
 const [clients,marks]=await Promise.all([listClients(db),allMarks(db)]),live=liveItems(items),today=localDay(now,HOME_ZONE);
 const row=c=>{
  const a=accessFor(c,now),mine=marks.get(c.id)||new Map(),lessons=Array.from({length:a.weeks},(_,i)=>i+1).filter(a.isOpen).flatMap(w=>weekItems(live,(c.program_id==="lower_back"?"B":"N")+String(w).padStart(2,"0")).filter(x=>x.role==="lesson"&&x.media!=="photo"));
  const last=Math.max(0,...mine.values()),done=lessons.filter(x=>mine.has("done:"+x.key)).length;
  const data={id:c.id,name:c.name,email:c.email,program_id:c.program_id,stage:c.stage,starts_on:c.starts_on,ends_on:c.ends_on,dates:c.dates,time_zone:c.time_zone};
  return `<li data-client="${e(JSON.stringify(data))}"><button type="button" data-client-open><b>${e(c.name)}</b><small>${e([PROGRAMS[c.program_id]?.label,STAGES[c.stage],STATE[a.state](a),c.ends_on&&a.state!=="ended"?"through "+niceDay(c.ends_on,true):""].filter((x,i,l)=>x&&l.indexOf(x)===i).join(" · "))}</small><small>${e([lessons.length?`${done} of ${lessons.length} lessons done`:"",last?"Last active "+niceDay(localDay(last,c.time_zone),true):c.link_sent_ms?"Link sent "+niceDay(localDay(c.link_sent_ms,c.time_zone),true)+", not opened yet":"No link sent yet"].filter(Boolean).join(" · "))}</small></button></li>`;
 };
 const opens=opensFrom(texts),offsets=Object.fromEntries(Object.keys(PROGRAMS).map(p=>[p,scheduleFrom("2000-01-01",opens(p)).map(d=>Math.round((Date.parse(d)-Date.parse("2000-01-01"))/86400000))]));
 return `<section data-clients="${e(JSON.stringify({today,offsets,zones:ZONES,stages:STAGES,home:HOME_ZONE}))}"><div class="cp-row cp-clients"><p class="cb-meta">${clients.length?`${clients.length} ${clients.length===1?"client":"clients"}. Each one has their own start date.`:"No one has access yet."}</p><button type="button" class="cb-primary" data-client-add>Add client</button></div>
${clients.length?`<ul class="cp-list">${clients.map(row).join("")}</ul>`:'<p>After an evaluation, add the person who opted in. Their four weeks start on the day you pick, and nothing is emailed until you press send.</p>'}</section>`;
}
function readForm(f){
 const x={name:(f.get("name")||"").trim(),email:cleanEmail(f.get("email")),program_id:f.get("program_id"),stage:f.get("stage"),starts_on:f.get("starts_on"),ends_on:f.get("ends_on")||"",time_zone:f.get("time_zone")||HOME_ZONE};
 try{x.dates=JSON.parse(f.get("dates")||"");}catch{x.dates=null;}
 if(!x.name||x.name.length>80)return bad(400,"Add their name.");
 if(!isEmail(x.email))return bad(400,"Check the email address.");
 if(!PROGRAMS[x.program_id]||!STAGES[x.stage]||!ZONES[x.time_zone])return bad(400,"Choose a program and stage.");
 if(!isDay(x.starts_on))return bad(400,"Choose a start date.");
 if(x.ends_on&&(!isDay(x.ends_on)||x.ends_on<x.starts_on))return bad(400,"Access has to end after it starts.");
 if(x.stage==="trial"&&!x.ends_on)return bad(400,"A trial needs an end date.");
 if(!Array.isArray(x.dates)||x.dates.length!==PROGRAM_WEEKS||!x.dates.every(isDay))return bad(400,"Every week needs an opening date.");
 if(x.dates[0]<x.starts_on||x.dates.some((d,i)=>i&&d<x.dates[i-1]))return bad(400,"Weeks have to open in order, starting on or after the start date.");
 return {x};
}
const NAMES={email:"email",name:"name",program_id:"program",stage:"stage",starts_on:"start date",ends_on:"end date",dates:"week dates",time_zone:"time zone"};
const HISTORY={added:"Added",link:"Sign-in link sent",changed:"Changed"};
const plain=(k,v)=>k==="program_id"?PROGRAMS[v]?.label||v:k==="stage"?STAGES[v]||v:isDay(v)?niceDay(v,true):v||"none";
const tell=r=>(HISTORY[r.action]||r.action)+(r.action==="changed"&&r.detail?" "+Object.entries(r.detail).map(([k,v])=>NAMES[k]+(Array.isArray(v)&&k!=="dates"?` from ${plain(k,v[0])} to ${plain(k,v[1])}`:"")).join(", "):"");
export async function clientOp(op,f,{db,env,origin,sendMail,now}){
 await ensurePortalTables(db);
 const id=f.get("id")||"";if(!isId(id))return bad(400,"Reload the page and try again.");
 if(op==="client-save"){
  const {x,error}=readForm(f);if(error)return {error};
  const r=await saveClient(db,id,x,now);return r.error?bad(409,r.error):{saved:true};
 }
 const c=await readClient(db,id);if(!c)return bad(404,"That client is no longer on the list.");
 if(op==="client-log")return {log:(await readLog(db,id)).map(r=>({at:niceDay(localDay(r.at_ms,HOME_ZONE),true),text:tell(r)}))};
 if(op==="client-remove"){await removeClient(db,id,now);return {removed:true};}
 if(op==="client-link"){
  // The address the owner just read is the only one this may go to.
  if(cleanEmail(f.get("email"))!==c.email)return bad(409,"Their email changed. Reload the page and try again.");
  if(!sendMail)return bad(503,"Email isn’t connected.");
  try{await sendSignIn(db,c,{origin,sendMail,env,now,invite:true});}
  catch(err){console.error("Portal invite not sent",err?.message||"");return bad(502,"The email didn’t go out. Try again in a minute.");}
  await db.batch([db.prepare("UPDATE practice_portal_clients SET link_sent_ms=? WHERE id=?").bind(now,id),db.prepare("INSERT INTO practice_portal_log(at_ms,subject,action,detail) VALUES(?,?,'link','')").bind(now,id)]);
  return {sent:true};
 }
 return bad(400,"Unknown action.");
}
// Made-up clients for the preview. They exist only while the page is drawn.
export const PREVIEWS=Object.freeze([["w1","Trial, first day"],["w2","Trial, week 2"],["w3","Trial, week 3"],["w4","Trial, week 4"],["soon","Trial, not started yet"],["ended","Trial ended"],...Array.from({length:8},(_,i)=>["w"+(i+5),"Continuing, week "+(i+5)])]);
export function sampleClient(as,program,opens,now){
 const today=localDay(now,HOME_ZONE),week=Number(/^w(\d+)$/.exec(as)?.[1]||1),stage=week>4?"continuing":"trial",plan=scheduleFrom("2000-01-01",opens);
 const into=Math.round((Date.parse(plan[week-1])-Date.parse("2000-01-01"))/86400000),start=as==="soon"?addDays(today,3):as==="ended"?addDays(today,-28):addDays(today,-into);
 return {id:"preview",name:"Sam",email:"",program_id:program,stage,starts_on:start,ends_on:stage==="trial"?as.startsWith("w")&&today>trialEnd(start)?today:trialEnd(start):"",dates:scheduleFrom(start,opens),time_zone:HOME_ZONE};
}
export const portalAdminScript=String.raw`
(()=>{
const box=document.querySelector("[data-clients]");if(!box)return;
const P=JSON.parse(box.dataset.clients),programs=JSON.parse(document.querySelector("[data-course]").dataset.course).programs;
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;if(cls)x.className=cls;return x;};
const btn=(label,run,cls)=>{const b=el("button",label,cls);b.type="button";b.onclick=run;return b;};
const add=(day,n)=>{const t=Date.parse(day+"T00:00:00Z");return Number.isNaN(t)?"":new Date(t+n*864e5).toISOString().slice(0,10);};
const apart=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
box.addEventListener("click",ev=>{if(ev.target.closest("[data-client-add]"))edit(null);const o=ev.target.closest("[data-client-open]");if(o)edit(JSON.parse(o.closest("[data-client]").dataset.client));});
function edit(c){
 const id=c?.id||crypto.randomUUID(),d=el("dialog","","cp-dialog"),head=el("header"),form=el("form","","cp-fields"),note=el("p"),foot=el("footer");
 note.setAttribute("role","status");d.dataset.outsideClose="off";const heading=c?c.name:"Add client";d.setAttribute("aria-label",heading);
 const x=btn("×",()=>leave());x.setAttribute("aria-label","Close");head.append(el("strong",heading),x);
 const field=(label,node,hint,to=form)=>{const l=el("label",label);if(hint)l.append(el("small",hint));l.append(node);to.append(l);return node;};
 const input=(type,value)=>{const i=el("input");i.type=type;i.value=value||"";return i;};
 const pick=(list,value)=>{const s=el("select");for(const [v,l] of Object.entries(list))s.append(new Option(l,v));s.value=value;return s;};
 const name=field("Name",input("text",c?.name)),email=field("Email",input("email",c?.email));name.maxLength=80;email.maxLength=254;name.autocomplete=email.autocomplete="off";
 const program=field("Program",pick(Object.fromEntries(Object.entries(programs).map(([k,p])=>[k,p.label])),c?.program_id||Object.keys(programs)[0]));
 const stage=field("Stage",pick(P.stages,c?.stage||"trial")),start=field("Starts",input("date",c?.starts_on||P.today)),end=field("Access through",input("date",c?c.ends_on:add(P.today,27)),"");
 const more=el("details","","cp-dates"),sum=el("summary","Week by week dates");more.append(sum);form.append(more);
 const zone=field("Time zone",pick(P.zones,c?.time_zone||P.home),"Weeks open at midnight here",more);
 const days=Array.from({length:12},(_,i)=>field("Week "+(i+1),input("date",c?c.dates[i]:""),"",more));
 const plan=()=>{if(start.value)days.forEach((n,i)=>{n.value=add(start.value,P.offsets[program.value][i]);});};
 if(!c)plan();
 let from=start.value,dirty=false;
 // Moving the start moves every date by the same amount, so dates you set by hand keep their spacing.
 start.addEventListener("change",()=>{if(!start.value)return;const by=from?apart(from,start.value):0;if(!c||!from)plan();else for(const n of days)n.value=add(n.value,by);if(end.value&&from)end.value=add(end.value,by);from=start.value;note.textContent="The end date and every week moved too. Check them before you save.";});
 program.addEventListener("change",()=>{if(!c)plan();else note.textContent="The week dates stay as they are. Change them below if this program should open differently.";});
 stage.addEventListener("change",()=>{if(stage.value==="continuing"){end.value="";note.textContent="Continuing opens all twelve weeks. Leave the end date empty for no end.";}else if(stage.value==="trial"){end.value=add(start.value,27);note.textContent="";}else note.textContent="Paused hides everything. Their progress is kept.";});
 form.addEventListener("input",()=>{dirty=true;});form.addEventListener("submit",ev=>{ev.preventDefault();save.click();});
 const values=()=>({op:"client-save",id,name:name.value,email:email.value,program_id:program.value,stage:stage.value,starts_on:start.value,ends_on:end.value,time_zone:zone.value,dates:JSON.stringify(days.map(n=>n.value))});
 const run=async(b,body)=>{b.disabled=true;note.textContent="";try{return await window.coursePost(body);}catch(err){note.textContent=err.message;return null;}finally{b.disabled=false;}};
 const save=btn(c?"Save":"Add client",async()=>{if(await run(save,values())){dirty=false;location.reload();}},"cb-primary");
 if(c){
  const send=btn("Email a sign-in link",async()=>{if(dirty){note.textContent="Save your changes first.";return;}if(!confirm("Email a sign-in link to "+c.email+"?"))return;if(await run(send,{op:"client-link",id,email:c.email}))note.textContent="Sent to "+c.email+".";},"cp-small");
  const drop=btn("Remove client",async()=>{if(!confirm("Remove "+c.name+"? This deletes their access and progress for good. To keep their progress, choose Paused instead."))return;if(await run(drop,{op:"client-remove",id})){dirty=false;location.reload();}},"cp-small");
  const past=el("details","","cp-dates");past.append(el("summary","History"));past.addEventListener("toggle",async()=>{if(!past.open||past.querySelector("ul"))return;const r=await window.coursePost({op:"client-log",id}).catch(()=>null);const ul=el("ul");for(const l of r?.log||[])ul.append(el("li",l.at+". "+l.text));past.append(ul);});
  form.append(past);const acts=el("div","","cp-adds");acts.append(send,drop);form.append(acts);
 }
 foot.append(el("span"),save);
 const leave=()=>{if(dirty&&!confirm("Close without saving?"))return;d.close();d.remove();};
 d.addEventListener("cancel",ev=>{ev.preventDefault();leave();});
 d.append(head,form,note,foot);box.closest(".cp").append(d);d.showModal();
}
})();
`;
