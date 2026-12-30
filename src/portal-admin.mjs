// The Clients side of the Course portal: who has access, from when, and what each date is.
// Owner sign-in only. Nothing is emailed unless the owner presses the button for one person or turns
// on reminders in Portal settings, and nothing here reads or changes bookings, payments or the practice's client records.
import {PROGRAMS} from "./content-curriculum.mjs";
import {isId} from "./course-media.mjs";
import {weekItems} from "./course-plan.mjs";
import {liveItems,liveWeeks,loadLive} from "./course-publish.mjs";
import {plannedMail,runMail} from "./portal-mail.mjs";
import {HOME_ZONE,ZONES,STAGES,REMOVED,PROGRAM_WEEKS,TRIAL_WEEKS,LESSONS,PRACTICE_GOAL,isDay,addDays,localDay,niceDay,scheduleFrom,trialEnd,accessFor} from "./portal-rules.mjs";
import {ensurePortalTables,readCoach,listClients,readClient,saveClient,pauseClient,resumeClient,pausedSince,removeClient,restoreClient,readSettings,saveSettings,payments,recordPayment,TRIAL_PRICE,PAYMENT_STATES,allMarks,allCoach,saveCoach,readLog,cleanEmail,isEmail} from "./portal-store.mjs";
import {CHECKIN,PLAN_MOST,AMOUNT_MOST,NOTE_MOST,REASON,coachState,readPlan,isConcern} from "./portal-coach.mjs";
import {upcomingVisits} from "./portal-visits.mjs";
import {sendSignIn} from "./client-program-portal.mjs";
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const bad=(status,message)=>({error:{status,message}});
export const opensFrom=texts=>program=>new Map([...texts.values()].filter(t=>Number.isInteger(t.opens_day)&&t.key?.startsWith(program==="lower_back"?"B":"N")).map(t=>[Number(t.key.slice(1)),t.opens_day]));

const STATE={soon:a=>"Not started yet",ended:()=>"Access ended",paused:()=>"Paused",open:a=>a.current?`Week ${a.programWeek} of ${a.programWeeks}, lesson ${a.current}`:"Lesson 1 not open yet"};
export async function clientsView(db,{items,texts},now){
 await ensurePortalTables(db);
 const [everyone,marks,paid,settings,coach]=await Promise.all([listClients(db),allMarks(db),payments(db),readSettings(db),allCoach(db)]),live=liveItems(items),today=localDay(now,HOME_ZONE);
 const clients=everyone.filter(c=>c.stage!==REMOVED),gone=everyone.filter(c=>c.stage===REMOVED);
 const since=new Map(await Promise.all(clients.filter(c=>c.stage==="paused").map(async c=>[c.id,await pausedSince(db,c)])));
 // Everyone with access today: what needs Mason, and the plan they follow.
 const active=new Map(await Promise.all(clients.filter(c=>accessFor(c,now).state==="open").map(async c=>{
  const a=accessFor(c,now),mine=coach(c.id),s=coachState({client:c,a,marks:marks.get(c.id)||new Map(),coach:mine,items:live,visits:await upcomingVisits(db,c.email,now).catch(()=>null),now});
  const options=live.filter(x=>x.role==="practice"&&x.media==="video"&&a.canOpen(x)).sort((p,q)=>p.week_number-q.week_number).map(x=>({id:x.key,label:`Lesson ${x.week_number}: ${x.title}`}));
  return [c.id,{id:c.id,name:c.name,email:c.email,reasons:s.reasons,week:s.week.map(d=>({day:new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short"}).format(Date.parse(d.day)),done:d.done,before:d.before})),
   answers:s.latest?CHECKIN.map(q=>[q.ask,q.options[s.latest.answers[q.id]]||""]):[],asked:s.latest?niceDay(s.latest.sunday,true):"",suggestion:s.suggestion,own:s.plan.own,concern:Boolean(s.latest&&isConcern(s.latest.answers)),paused:options.filter(o=>s.plan.held.has(o.id)).map(o=>o.id),items:s.plan.all.map(p=>({id:p.x.key,amount:p.amount,times:p.times})),note:mine.plan?.note||"",mail:!mine.handled.has("nomail"),options}];
 })));
 const needs=[...active.values()].filter(x=>x.reasons.length).sort((p,q)=>Number(q.reasons[0].urgent)-Number(p.reasons[0].urgent)||p.name.localeCompare(q.name));
 const money=c=>{const p=paid.get(c.id);return p?PAYMENT_STATES[p.status]:"Not paid";};
 const row=c=>{
  const a=accessFor(c,now),mine=marks.get(c.id)||new Map(),lessons=Array.from({length:a.lessons},(_,i)=>i+1).filter(a.isOpen).flatMap(w=>weekItems(live,(c.program_id==="lower_back"?"B":"N")+String(w).padStart(2,"0")).filter(x=>x.role==="lesson"&&x.media!=="photo"));
  const last=Math.max(0,...mine.values()),done=lessons.filter(x=>mine.has("done:"+x.key)).length;
  const data={id:c.id,name:c.name,email:c.email,program_id:c.program_id,stage:c.stage,starts_on:c.starts_on,ends_on:c.ends_on,dates:c.dates,time_zone:c.time_zone,paid:paid.get(c.id)?.status==="paid",paused_on:since.get(c.id)||"",days_away:c.days_away||0};
  return `<li data-client="${e(JSON.stringify(data))}"><button type="button" data-client-open><b>${e(c.name)}</b><small>${e([PROGRAMS[c.program_id]?.label,STAGES[c.stage],STATE[a.state](a),c.ends_on&&a.state!=="ended"?"through "+niceDay(c.ends_on,true):""].filter((x,i,l)=>x&&l.indexOf(x)===i).join(" · "))}</small><small>${e([lessons.length?`${done} of ${lessons.length} lessons done`:"",c.ends_on?"Trial "+money(c).toLowerCase():"",last?"Last active "+niceDay(localDay(last,c.time_zone),true):c.link_sent_ms?"Link sent "+niceDay(localDay(c.link_sent_ms,c.time_zone),true)+", not opened yet":"No link sent yet"].filter(Boolean).join(" · "))}</small></button>${active.has(c.id)?`<button type="button" class="cp-small" data-coach="${e(c.id)}" aria-label="Plan for ${e(c.name)}">Plan</button>`:""}</li>`;
 };
 const opens=opensFrom(texts),offsets=Object.fromEntries(Object.keys(PROGRAMS).map(p=>[p,scheduleFrom("2000-01-01",opens(p)).map(d=>Math.round((Date.parse(d)-Date.parse("2000-01-01"))/86400000))]));
 return `<section data-clients="${e(JSON.stringify({today,offsets,zones:ZONES,stages:STAGES,home:HOME_ZONE,most:{items:PLAN_MOST,amount:AMOUNT_MOST,note:NOTE_MOST},coach:Object.fromEntries(active),price:"$"+(TRIAL_PRICE.amount_cents/100).toLocaleString("en-US")}))}"><div class="cp-row cp-clients"><p class="cb-meta">${clients.length?`${clients.length} ${clients.length===1?"client":"clients"}. Each one has their own start date.`:"No one has access yet."}</p><button type="button" class="cb-primary" data-client-add>Add client</button></div>
${needs.length?`<section class="cp-needs"><h2>Needs you (${needs.length})</h2><ul class="cp-list cp-attention">${needs.map(x=>`<li><button type="button" data-client-open data-coach="${e(x.id)}"><b>${e(x.name)}</b><small>${x.reasons[0].urgent?'<strong>Look first.</strong> ':""}${e(x.reasons.map(r=>r.text).join(" · "))}</small></button></li>`).join("")}</ul></section>`:active.size?'<p class="cb-meta">Everyone is on track. Nothing needs you right now.</p>':""}
${clients.length?`<ul class="cp-list">${clients.map(row).join("")}</ul>`:'<p>After an evaluation, add the person who opted in. Their four weeks start on the day you pick, and nothing is emailed until you press send.</p>'}
${gone.length?`<details class="cp-dates"><summary>Removed clients (${gone.length})</summary><p class="cb-meta">They can’t sign in. Their progress is kept.</p><ul class="cp-list">${gone.map(c=>`<li><div><b>${e(c.name)}</b><small>${e(PROGRAMS[c.program_id]?.label||"")}</small></div><button type="button" class="cp-small" data-client-restore="${e(c.id)}" data-name="${e(c.name)}">Restore</button></li>`).join("")}</ul></details>`:""}
${mailBox(plannedMail({clients,live:{items:live,texts:liveWeeks([...texts.values()])},now}))}
${settingsBox(settings)}</section>`;
}
// What the weekly email and check-in would do, for reading and practice only.
function mailBox(list){
 const due=list.filter(m=>m.today&&!m.missing).length;
 return `<details class="cp-dates" data-mail><summary>New lesson emails (test mode)</summary><p class="cb-meta">Nothing here is sent. This is what the next 7 days would look like: one email on the day each lesson opens.</p>${list.length?`<ul class="cp-list">${list.map(m=>`<li><div><b>${e(m.name)}: lesson ${m.week}</b><small>${e([m.today?"Today":niceDay(m.on,true),m.missing?m.missing+", so it would be skipped":m.subject].join(" · "))}</small></div></li>`).join("")}</ul>`:'<p>Nothing would go out in the next 7 days.</p>'}<button type="button" class="cp-small" data-mail-test${due?"":" disabled"}>${due?`Practice today’s ${due}`:"Nothing due today"}</button></details>`;
}
function settingsBox(s){
 const open=k=>s.confirmed.includes(k)?"":' <span class="cb-meta">Not decided yet. This is the default.</span>';
 return `<details class="cp-dates"><summary>Portal settings</summary><form data-portal-settings><fieldset><legend>Appointments${open("appointments")}</legend><label class="cp-choice"><input type="checkbox" name="appointments" value="on"${s.appointments==="on"?" checked":""}> Show clients the time of their next confirmed appointment</label><p class="cb-meta">It comes from your calendar by their email address. The portal can’t change it.</p></fieldset><fieldset><legend>Follow-up emails</legend><label class="cp-choice"><input type="checkbox" name="reminders" value="on"${s.reminders==="on"?" checked":""}> Email clients their Sunday check-in, and follow up when they go quiet</label><p class="cb-meta">Sunday: the check-in. Tuesday: a reminder if it’s unanswered. Weekdays: a short hello after 2 missed days, once a week at most. Never more than one a day, only 9 to 5 their time, and nothing about their body or program.</p><label class="cp-choice"><input type="checkbox" name="digest" value="on"${s.digest==="on"?" checked":""}> Email me on weekday mornings when a client needs me</label><p class="cb-meta">It goes to hello@masonpalmer.co and gives a count, never names.</p></fieldset><button class="cp-small">Save settings</button></form></details>`;
}
function readForm(f){
 const x={name:(f.get("name")||"").trim(),email:cleanEmail(f.get("email")),program_id:f.get("program_id"),stage:f.get("stage"),starts_on:f.get("starts_on"),ends_on:f.get("ends_on")||"",time_zone:f.get("time_zone")||HOME_ZONE};
 try{x.dates=JSON.parse(f.get("dates")||"");}catch{x.dates=null;}
 if(!x.name||x.name.length>80)return bad(400,"Add their name.");
 if(!isEmail(x.email))return bad(400,"Check the email address.");
 if(!Object.hasOwn(PROGRAMS,x.program_id)||!Object.hasOwn(STAGES,x.stage)||!Object.hasOwn(ZONES,x.time_zone))return bad(400,"Choose a program and stage.");
 if(!isDay(x.starts_on))return bad(400,"Choose a start date.");
 if(x.ends_on&&(!isDay(x.ends_on)||x.ends_on<x.starts_on))return bad(400,"Access has to end after it starts.");
 if(x.stage==="trial"&&!x.ends_on)return bad(400,"A trial needs an end date.");
 if(!Array.isArray(x.dates)||x.dates.length!==LESSONS||!x.dates.every(isDay))return bad(400,"Every lesson needs an opening date.");
 if(x.dates[0]<x.starts_on||x.dates.some((d,i)=>i&&d<x.dates[i-1]))return bad(400,"Lessons have to open in order, starting on or after the start date.");
 return {x};
}
const NAMES={email:"email",name:"name",program_id:"program",stage:"stage",starts_on:"start date",ends_on:"end date",dates:"lesson dates",time_zone:"time zone"};
const HISTORY={plan:"Daily plan changed",added:"Added",link:"Sign-in link sent",changed:"Changed"};
const plain=(k,v)=>k==="program_id"?PROGRAMS[v]?.label||v:k==="stage"?STAGES[v]||(v===REMOVED?"Removed":v):isDay(v)?niceDay(v,true):v||"none";
const tell=r=>(HISTORY[r.action]||r.action)+(r.action==="changed"&&r.detail?" "+Object.entries(r.detail).map(([k,v])=>NAMES[k]+(Array.isArray(v)&&k!=="dates"?` from ${plain(k,v[0])} to ${plain(k,v[1])}`:"")).join(", "):"");
export async function clientOp(op,f,{db,env,origin,sendMail,now}){
 await ensurePortalTables(db);
 if(op==="client-settings"){await saveSettings(db,Object.fromEntries(["appointments","reminders","digest"].map(k=>[k,f.get(k)==="on"?"on":"off"])),now);return {saved:true};}
 if(op==="client-mail-test"){
  // A rehearsal. The delivery below does nothing, so no message can leave from here.
  const [clients,live]=await Promise.all([listClients(db),loadLive(db)]);
  return await runMail(db,{messages:plannedMail({clients,live,now}).filter(m=>m.today),deliver:async()=>{},mode:"test",now});
 }
 const id=f.get("id")||"";if(!isId(id))return bad(400,"Reload the page and try again.");
 if(op==="client-save"){
  const {x,error}=readForm(f);if(error)return {error};
  const r=await saveClient(db,id,x,now);return r.error?bad(409,r.error):{saved:true};
 }
 const c=await readClient(db,id);if(!c)return bad(404,"That client is no longer on the list.");
 if(op==="client-log")return {log:(await readLog(db,id)).map(r=>({at:niceDay(localDay(r.at_ms,HOME_ZONE),true),text:tell(r)}))};
 const said=r=>r.error?bad(409,r.error):{saved:true,...(r.days?{days:r.days}:{})};
 if(op==="client-remove")return said(await removeClient(db,c,now));
 if(op==="client-restore")return said(await restoreClient(db,c,now));
 if(c.stage===REMOVED)return bad(409,"Restore this client first.");
 if(op==="client-plan"){
  const a=accessFor(c,now);if(a.state!=="open")return bad(409,"They don’t have access right now, so their plan can’t change.");
  const {items}=await loadLive(db),open=new Set(items.filter(x=>x.role==="practice"&&x.media==="video"&&a.canOpen(x)).map(x=>x.key)),plan=readPlan(f.get("plan"),open),handled=(f.get("handled")||"").split(",").filter(Boolean);
  if(!plan)return bad(400,"Check the plan. Each movement can be there once, and it has to be open to them.");
  // A pause on something hidden right now is kept, so it can't come back unnoticed.
  const held=(await readCoach(db,id)).plan?.paused||[];plan.paused=[...(plan.paused||held.filter(k=>open.has(k))),...held.filter(k=>!open.has(k))];
  if(handled.length>12||!handled.every(k=>REASON.test(k)))return bad(400,"Reload the page and try again.");
  await saveCoach(db,id,{plan,handled,mail:f.get("mail")==="1"},{today:a.today,now});return {saved:true};
 }
 if(op==="client-pause")return said(await pauseClient(db,c,now));
 if(op==="client-resume")return said(await resumeClient(db,c,{shift:f.get("shift")==="1",now}));
 if(op==="client-paid"){const r=await recordPayment(db,{id:"manual:"+f.get("note"),client_id:id,status:f.get("paid")==="1"?"paid":"cleared",source:"manual"},now);return !isId(f.get("note"))||r.error?bad(400,r.error||"Try again."):{saved:true};}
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
// A made-up client who kept up: earlier lessons done, and a few days practiced each week.
export function sampleMarks(client,a,items){
 const marks=new Map();
 for(const x of items)if(x.program_id===client.program_id&&x.week_number<a.current&&x.role==="lesson")marks.set("done:"+x.key,1);
 for(let w=1;w<a.programWeek;w++)for(let d=0;d<PRACTICE_GOAL;d++)marks.set("day:"+addDays(client.starts_on,(w-1)*7+d*2),1);
 return marks;
}
// Made-up clients for the preview. They exist only while the page is drawn.
export const PREVIEWS=Object.freeze([["w1","Trial, first day"],["w2","Trial, week 2"],["w3","Trial, week 3"],["w4","Trial, week 4"],["soon","Trial, not started yet"],["ended","Trial ended"],...Array.from({length:PROGRAM_WEEKS-TRIAL_WEEKS},(_,i)=>["w"+(i+5),"Continuing, week "+(i+5)])]);
export function sampleClient(as,program,opens,now){
 const today=localDay(now,HOME_ZONE),week=Number(/^w(\d+)$/.exec(as)?.[1]||1),stage=week>4?"continuing":"trial",into=(week-1)*7;
 const start=as==="soon"?addDays(today,3):as==="ended"?addDays(today,-28):addDays(today,-into);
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
const said=el("p");said.setAttribute("role","status");box.prepend(said);
box.querySelector("[data-portal-settings]").addEventListener("submit",async ev=>{ev.preventDefault();const f=ev.target,b=f.querySelector("button");b.disabled=true;try{await window.coursePost({op:"client-settings",...Object.fromEntries(new FormData(f))});b.textContent="Saved";}catch(err){said.textContent=err.message;}b.disabled=false;});
box.addEventListener("change",ev=>{const f=ev.target.closest("[data-portal-settings]");if(f)f.querySelector("button").textContent="Save settings";});
box.addEventListener("click",async ev=>{
 const back=ev.target.closest("[data-client-restore]"),test=ev.target.closest("[data-mail-test]");
 if(back){if(!confirm("Restore "+back.dataset.name+"? They come back at the stage they were in, with their progress. They’ll need a new sign-in link."))return;back.disabled=true;try{await window.coursePost({op:"client-restore",id:back.dataset.clientRestore});location.reload();}catch(err){said.textContent=err.message;back.disabled=false;}return;}
 if(test){test.disabled=true;try{const r=await window.coursePost({op:"client-mail-test"});test.textContent=(r.done?"Practiced "+r.done:"Already practiced today")+". Nothing was sent.";}catch(err){said.textContent=err.message;test.disabled=false;}return;}
 const plan=ev.target.closest("[data-coach]");if(plan){coach(P.coach[plan.dataset.coach]);return;}
 if(ev.target.closest("[data-client-add]"))edit(null);const o=ev.target.closest("[data-client-open]");if(o)edit(JSON.parse(o.closest("[data-client]").dataset.client));});
// One client at a time: how it went, what they do each day, and what is taken care of.
function coach(c){
 const d=el("dialog","","cp-dialog"),head=el("header"),form=el("form","","cp-fields"),said=el("p"),foot=el("footer");let dirty=false,own=c.own;
 said.setAttribute("role","status");d.dataset.outsideClose="off";d.setAttribute("aria-label",c.name);
 const x=btn("×",()=>leave());x.setAttribute("aria-label","Close");head.append(el("strong",c.name),x);
 const ticks=[];
 if(c.reasons.length){
  form.append(el("h3","Tick what you’ve handled"));
  for(const r of c.reasons){const l=el("label","","cp-choice"),i=el("input");i.type="checkbox";i.value=r.key;i.checked=r.key.startsWith("review:")&&!r.urgent;ticks.push(i);l.append(i,r.text);form.append(l);}
 }
 const week=el("ol","","cp-days");for(const k of c.week){const li=el("li",k.day);li.dataset.on=k.before?"":k.done?"yes":"no";li.append(el("small",k.before?"–":k.done?"✓":"·"));li.setAttribute("aria-label",k.day+": "+(k.before?"not started":k.done?"practiced":"no practice"));week.append(li);}
 form.append(el("h3","Last 7 days"),week);
 if(c.answers.length){const dl=el("dl","","cp-said");for(const [q,a] of c.answers)dl.append(el("dt",q),el("dd",a));form.append(el("h3","Check-in, "+c.asked),dl);if(c.suggestion){const p=el("p","","cp-tip");p.append(el("b","Suggestion. "),c.suggestion);form.append(p);}}
 form.append(el("h3","Daily plan"));
 const list=el("div"),auto=el("p","","cb-meta"),adds=el("div","","cp-adds");form.append(auto,list,adds);
 const row=v=>{const r=el("div","","cp-planrow"),s=el("select"),a=el("input"),t=el("select");
  s.setAttribute("aria-label","Movement");for(const o of c.options)s.append(new Option(o.label,o.id));s.value=v.id;
  a.maxLength=P.most.amount;a.value=v.amount;a.placeholder="How much, like 5 slow breaths";a.setAttribute("aria-label","How much");
  t.setAttribute("aria-label","How often");t.append(new Option("Once a day",1),new Option("Twice a day",2));t.value=v.times;
  const out=btn("Remove",()=>{r.remove();dirty=true;draw();},"cp-link");r.append(s,a,t,out);r.read=()=>({id:s.value,amount:a.value,times:Number(t.value)});return r;};
 const rows=()=>[...list.children].map(r=>r.read());
 const add=btn("Add a movement",()=>{const used=new Set(rows().map(r=>r.id)),o=c.options.find(o=>!used.has(o.id));if(!o){said.textContent="They already have every movement that’s open to them.";return;}list.append(row({id:o.id,amount:"",times:1}));dirty=true;draw();},"cp-small");
 const mine=btn("Change it for "+c.name.split(/\s+/)[0],()=>{own=true;list.append(...(c.items.length?c.items:[{id:c.options[0].id,amount:"",times:1}]).map(row));dirty=true;draw();},"cp-small");
 const follow=btn("Follow the program instead",()=>{own=false;list.replaceChildren();dirty=true;draw();},"cp-link");
 const draw=()=>{const n=list.children.length;if(own&&!n)own=false;auto.hidden=own;auto.textContent=c.options.length?"Follows the program. Each lesson’s movements show up by themselves.":"No published movements are open to them yet.";adds.replaceChildren(...(own?[...(n<P.most.items?[add]:[]),follow]:c.options.length?[mine]:[]));};
 if(own)list.append(...c.items.map(row));draw();
 const holds=[],known=[...new Set([...c.items.map(p=>p.id),...c.paused])].map(id=>c.options.find(o=>o.id===id)).filter(Boolean);
 if(known.length){
  form.append(el("h3","Pause a movement"),el("p","It leaves their practice until you untick it. Everyone else keeps it.","cb-meta"));
  for(const o of known){const l=el("label","","cp-choice"),i=el("input");i.type="checkbox";i.value=o.id;i.checked=c.paused.includes(o.id);holds.push(i);l.append(i,o.label);form.append(l);}
 }
 const nl=el("label","Note to them"),note=el("textarea");nl.append(el("small","Shows above their practice. Leave out health details."),note);note.rows=3;note.maxLength=P.most.note;note.value=c.note;form.append(nl);
 const ml=el("label","","cp-choice"),mail=el("input");mail.type="checkbox";mail.checked=c.mail;ml.append(mail,"Include them in follow-up emails");form.append(ml);
 const write=el("a","Write them an email","cp-small");write.href="mailto:"+encodeURIComponent(c.email)+"?subject="+encodeURIComponent("Checking in")+"&body="+encodeURIComponent("Hi "+c.name.split(/\s+/)[0]+",\n\n"+(c.concern?"Thank you for your check-in. I’d like to talk before you do more practice. When is a good time to call?":"Just checking in. How is your practice going this week? Is there anything I can help with?")+"\n\nMason");
 const save=btn("Save",async()=>{save.disabled=true;said.textContent="";try{await window.coursePost({op:"client-plan",id:c.id,plan:JSON.stringify({items:rows(),note:note.value,paused:holds.filter(i=>i.checked).map(i=>i.value)}),handled:ticks.filter(i=>i.checked).map(i=>i.value).join(","),mail:mail.checked?"1":""});dirty=false;location.reload();}catch(err){said.textContent=err.message;save.disabled=false;}},"cb-primary");
 form.addEventListener("input",()=>{dirty=true;});form.addEventListener("submit",ev=>{ev.preventDefault();save.click();});
 const leave=()=>{if(dirty&&!confirm("Close without saving?"))return;d.close();d.remove();};
 d.addEventListener("cancel",ev=>{ev.preventDefault();leave();});
 foot.append(write,save);d.append(head,form,said,foot);box.closest(".cp").append(d);d.showModal();
}
function edit(c){
 const id=c?.id||crypto.randomUUID(),d=el("dialog","","cp-dialog"),head=el("header"),form=el("form","","cp-fields"),note=el("p"),foot=el("footer");
 note.setAttribute("role","status");d.dataset.outsideClose="off";const heading=c?c.name:"Add client";d.setAttribute("aria-label",heading);
 const x=btn("×",()=>leave());x.setAttribute("aria-label","Close");head.append(el("strong",heading),x);
 const field=(label,node,hint,to=form)=>{const l=el("label",label);if(hint)l.append(el("small",hint));l.append(node);to.append(l);return node;};
 const input=(type,value)=>{const i=el("input");i.type=type;i.value=value||"";return i;};
 const pick=(list,value)=>{const s=el("select");for(const [v,l] of Object.entries(list))s.append(new Option(l,v));s.value=value;return s;};
 const name=field("Name",input("text",c?.name)),email=field("Email",input("email",c?.email));name.maxLength=80;email.maxLength=254;name.autocomplete=email.autocomplete="off";
 const program=field("Program",pick(Object.fromEntries(Object.entries(programs).map(([k,p])=>[k,p.label])),c?.program_id||Object.keys(programs)[0]));
 const stage=field("Stage",pick(c?.stage==="paused"?{paused:"Paused"}:{trial:P.stages.trial,continuing:P.stages.continuing},c?.stage||"trial")),start=field("Starts",input("date",c?.starts_on||P.today)),end=field("Access through",input("date",c?c.ends_on:add(P.today,27)),"");
 const more=el("details","","cp-dates"),sum=el("summary","Lesson dates");more.append(sum);form.append(more);
 const zone=field("Time zone",pick(P.zones,c?.time_zone||P.home),"Lessons open at midnight here",more);
 const days=Array.from({length:12},(_,i)=>field("Lesson "+(i+1),input("date",c?c.dates[i]:""),"",more));
 const plan=()=>{if(start.value)days.forEach((n,i)=>{n.value=add(start.value,P.offsets[program.value][i]+(c&&start.value===c.starts_on?c.days_away:0));});};
 // For someone added before the 24-week schedule, or whose dates were changed by hand.
 if(c)more.append(btn("Use the usual schedule",()=>{plan();dirty=true;note.textContent="Every lesson date was reset from their start date. Check them, then save.";},"cp-small"));
 if(!c)plan();
 let from=start.value,dirty=false;
 // Moving the start moves every date by the same amount, so dates you set by hand keep their spacing.
 start.addEventListener("change",()=>{if(!start.value)return;const by=from?apart(from,start.value):0;if(!c||!from)plan();else for(const n of days)n.value=add(n.value,by);if(end.value&&from)end.value=add(end.value,by);from=start.value;note.textContent="The end date and every lesson moved too. Check them before you save.";});
 program.addEventListener("change",()=>{if(!c)plan();else note.textContent="They’ll see only this program once you save. Progress in the other one is kept. The lesson dates stay as they are.";});
 stage.addEventListener("change",()=>{if(stage.value==="continuing"){end.value="";note.textContent="Continuing opens the full 24 weeks and all 12 lessons. Leave the end date empty for no end.";}else{end.value=add(start.value,27);note.textContent="";}});
 form.addEventListener("input",()=>{dirty=true;});form.addEventListener("submit",ev=>{ev.preventDefault();save.click();});
 const values=()=>({op:"client-save",id,name:name.value,email:email.value,program_id:program.value,stage:stage.value,starts_on:start.value,ends_on:end.value,time_zone:zone.value,dates:JSON.stringify(days.map(n=>n.value))});
 const run=async(b,body)=>{b.disabled=true;note.textContent="";try{return await window.coursePost(body);}catch(err){note.textContent=err.message;return null;}finally{b.disabled=false;}};
 const save=btn(c?"Save":"Add client",async()=>{if(await run(save,values())){dirty=false;location.reload();}},"cb-primary");
 if(c){
  const send=btn("Email a sign-in link",async()=>{if(dirty){note.textContent="Save your changes first.";return;}if(!confirm("Email a sign-in link to "+c.email+"?"))return;if(await run(send,{op:"client-link",id,email:c.email}))note.textContent="Sent to "+c.email+".";},"cp-small");
  const change=(label,ask,body)=>{const b=btn(label,async()=>{if(dirty){note.textContent="Save your changes first.";return;}if(ask&&!confirm(ask))return;if(await run(b,{id,...body}))location.reload();},"cp-small");return b;};
  const drop=change("Remove","Remove "+c.name+"? They’re signed out everywhere and their links stop working. Their progress is kept, and you can restore them later.",{op:"client-remove"});
  const away=c.paused_on?Math.max(0,apart(c.paused_on,P.today)):0,hold=c.stage==="paused"?[change("Resume","",{op:"client-resume"}),...(away?[change("Resume and add "+away+(away===1?" day":" days"),"Resume and move every lesson they haven’t reached, and their end date, by "+away+(away===1?" day":" days")+"?",{op:"client-resume",shift:"1"})]:[])]:[change("Pause","Pause "+c.name+"? They can’t open anything until you resume. Their progress is kept.",{op:"client-pause"})];
  const paid=change(c.paid?"Mark as not paid":"Mark as paid","",{op:"client-paid",note:crypto.randomUUID(),paid:c.paid?"":"1"});
  const past=el("details","","cp-dates");past.append(el("summary","History"));past.addEventListener("toggle",async()=>{if(!past.open||past.querySelector("ul"))return;const r=await window.coursePost({op:"client-log",id}).catch(()=>null);const ul=el("ul");for(const l of r?.log||[])ul.append(el("li",l.at+". "+l.text));past.append(ul);});
  form.append(past);const acts=el("div","","cp-adds");acts.append(...(c.stage==="paused"?[]:[send]),...hold,drop);form.prepend(acts);if(c.ends_on){const pay=el("div","","cp-row");pay.append(el("p",P.price+" trial: "+(c.paid?"paid":"not paid")+". A note for you. It never charges anyone or changes their access.","cb-meta"),paid);acts.after(pay);}
 }
 foot.append(el("span"),save);
 const leave=()=>{if(dirty&&!confirm("Close without saving?"))return;d.close();d.remove();};
 d.addEventListener("cancel",ev=>{ev.preventDefault();leave();});
 d.append(head,form,note,foot);box.closest(".cp").append(d);d.showModal();
}
})();
`;
