const ID = /^[A-Za-z0-9-]{1,128}$/;
const OP = /^[a-f0-9]{32}$/;
const DAY = 86400000;
const dayFmt = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});
const labelDay = new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"});
const timeFmt = new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",minute:"2-digit"});
const clean = (input,n)=>String(input??"").trim().replace(/\s+/g," ").slice(0,n);
const esc = x => String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const canonical = input => {const t=Date.parse(input||"");return Number.isFinite(t)&&new Date(t).toISOString()===input ? t : NaN;};
const assert = (valid,code)=>{if(!valid)throw Object.assign(Error(code),{code});};
const dateShift=(day,n)=>new Date(Date.parse(day+"T12:00:00Z")+n*DAY).toISOString().slice(0,10);
const tokens=x=>clean(x,128).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const quickBookingEnabled=env=>env.PRACTICE_QUICK_BOOKING==="enabled"&&Boolean(env.PRACTICE_DB);
export const pacificDay=date=>dayFmt.format(date);

export function quickRange(now,start,mode){
  const today=pacificDay(new Date(now)), max=dateShift(today,29);
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(start||"")&&Number.isFinite(Date.parse(start+"T12:00:00Z"))&&dateShift(start,0)===start;
  const first=valid&&start>=today&&start<=max?start:today, view=["day","week","month"].includes(mode)?mode:"week";
  const month=first.slice(0,7)+"-01", nextMonth=new Date(month+"T12:00:00Z");nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
  const after=nextMonth.toISOString().slice(0,10);
  const days=view==="day"?1:view==="month"?Math.round((Date.parse(after)-Date.parse(month))/DAY):7;
  const fromDay=view==="month"?month:first;
  const last=view==="month"?after:dateShift(first,days+1);
  return {today,first,max,mode:view,days:Array.from({length:days},(_,i)=>dateShift(fromDay,i)).filter(x=>x<=max),
    prev:view==="month"?today:dateShift(first,-days)<today?today:dateShift(first,-days),
    next:view==="month"?after<=max?after:max:dateShift(first,days)>max?max:dateShift(first,days),
    from:Date.parse(fromDay+"T00:00:00Z"),to:Date.parse(dateShift(last,1)+"T00:00:00Z")};
}

export function quickBookingCalendar(range,open,proof,inSidebar=false){
  const url=(day,view)=>"/admin?quickDate="+encodeURIComponent(day)+"&quickView="+view+"#quick-booking";
  const times=new Map();
  for(const iso of open){
    const dt=new Date(iso);times.set(pacificDay(dt)+"|"+timeFmt.format(dt),iso);
  }
  const monthStart=range.first.slice(0,7)+"-01", monthStamp=new Date(monthStart+"T12:00:00Z");
  const monthFmt=new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric",timeZone:"UTC"});
  const monthStep=n=>{const date=new Date(monthStamp);date.setUTCMonth(date.getUTCMonth()+n);return date.toISOString().slice(0,10);};
  const titles=["S","M","T","W","T","F","S"].map(name=>`<span class="mini-label">${name}</span>`).join("");
  const days=Array.from({length:42},(_,i)=>{
    const d=dateShift(monthStart,i-monthStamp.getUTCDay()), date=new Date(d+"T12:00:00Z"), n=date.getUTCDate();
    if(!d.startsWith(monthStart.slice(0,7)))return '<span aria-hidden="true"></span>';
    if(d<range.today||d>range.max)return `<span class="mini-off">${n}</span>`;
    return `<a href="${url(d,range.mode)}" aria-label="${esc(labelDay.format(date))}"${d===range.first?' aria-current="date"':""}>${n}</a>`;
  }).join("");
  const header=range.days.map(d=>`<th scope="col"${d===range.first?' class="selected-date"':""}>${esc(labelDay.format(new Date(d+"T12:00:00Z")))}</th>`).join("");
  const rows=["9:00 AM","11:00 AM","1:00 PM","3:00 PM"].map(time=>{
    const cols=range.days.map(d=>{
      const iso=times.get(d+"|"+time), name=labelDay.format(new Date(d+"T12:00:00Z"));
      if(iso)return `<td><button name="slot" value="${esc(iso)}" aria-label="Book ${esc(name)} at ${time}">Open <span aria-hidden="true">+</span></button></td>`;
      const weekday=new Date(d+"T12:00:00Z").getUTCDay();
      return `<td class="unavailable">${[1,2,3].includes(weekday)?"Unavailable":"Closed"}</td>`;
    }).join("");
    return `<tr><th scope="row">${time}</th>${cols}</tr>`;
  }).join("");
  const after=monthStep(1);
  const corner=range.mode==="month"?monthFmt.format(monthStamp):range.mode==="day"?labelDay.format(new Date(range.first+"T12:00:00Z")):"Week of "+labelDay.format(new Date(range.first+"T12:00:00Z"));
  const monthly=`<div class="quick-scroll" tabindex="0" aria-label="Monthly appointments"><div class="quick-month">${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(x=>`<strong>${x}</strong>`).join("")}${
    Array.from({length:42},(_,i)=>{
      const d=dateShift(monthStart,i-monthStamp.getUTCDay()),n=new Date(d+"T12:00:00Z").getUTCDate();
      if(!d.startsWith(monthStart.slice(0,7)))return '<span aria-hidden="true"></span>';
      const count=open.filter(iso=>pacificDay(new Date(iso))===d).length;
      if(d<range.today||d>range.max)return `<span class="mini-off">${n}</span>`;
      return `<a href="${url(d,"day")}" aria-label="${esc(labelDay.format(new Date(d+"T12:00:00Z")))}: ${count} open slots">${n}<small>${count?count+" open":"No openings"}</small></a>`;
    }).join("")}</div></div>`;
  const datePicker=`<div class="quick-mini"><div class="mini-nav"><b>${esc(monthFmt.format(monthStamp))}</b>
   ${monthStart>range.today?`<a href="${url(range.today,range.mode)}" aria-label="Previous month">‹</a>`:""}
   ${after<=range.max?`<a href="${url(after,range.mode)}" aria-label="Next month">›</a>`:""}</div>
   <div class="mini-dates" aria-label="Choose booking date">${titles}${days}</div></div>`;
  const calendar=`<section id="quick-booking" aria-label="Quick booking"><h2>Book a client</h2><p>Click an open 90-minute slot, then find or add a client. Pacific time. No card charge to reserve a package visit.</p>
   <div class="quick-layout${inSidebar?" quick-layout-sidebar":""}">${inSidebar?"":datePicker}
   <div class="quick-schedule"><div class="quick-title"><strong>${esc(corner)}</strong></div>
   <nav aria-label="Booking calendar controls" class="quick-nav">
    <a href="${url(range.today,range.mode)}">Today</a>
    <a href="${url(range.first,"day")}"${range.mode==="day"?' aria-current="true"':""}>Day</a>
    <a href="${url(range.first,"week")}"${range.mode==="week"?' aria-current="true"':""}>Week</a>
    <a href="${url(range.first,"month")}"${range.mode==="month"?' aria-current="true"':""}>Month</a>
    <a href="${url(range.prev,range.mode)}" aria-label="Previous dates">‹</a> <a href="${url(range.next,range.mode)}" aria-label="Next dates">›</a>
   </nav>${range.mode==="month"?monthly:`<form action="/admin/actions/quick-client" method="post"><input type="hidden" name="proof" value="${esc(proof)}"><div class="quick-scroll" tabindex="0" aria-label="Appointment times"><table class="quick-time"><thead><tr><th scope="col">Time</th>${header}</tr></thead><tbody>${rows}</tbody></table></div></form>`}</div></div></section>`;
  return inSidebar?{calendar,datePicker}:calendar;
}

const editDistance=(a,b)=>{
  let rows=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const next=[i];
    for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,rows[j]+1,rows[j-1]+(a[i-1]===b[j-1]?0:1));
    rows=next;
  }
  return rows.at(-1);
};
export function rankQuickClients(rows, query) {
  const terms=tokens(query).slice(0,8);
  if(!terms.length)return [];
  return rows.map(row=>{
    const names=tokens(row.name), email=tokens(row.email), all=[...names,...email];
    const scores=terms.map(term=>Math.max(0,...all.map(w=>w===term?8:w.startsWith(term)?6:w.includes(term)?4:
      term.length>=3 && Math.abs(w.length-term.length)<=1 && editDistance(w,term)<=1?2:0)));
    return {row,score:scores.every(Boolean)?scores.reduce((a,b)=>a+b,0):0};
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score||a.row.name.localeCompare(b.row.name)).slice(0,12).map(x=>x.row);
}
export async function findQuickClients(db,query){
  const q=clean(query,100);
  if(q.length<2)return [];
  // Candidate set: full text matches first, then initial-character/name or email matches.
  const prefix=tokens(q)[0]?.slice(0,1)||"-";
  const base=q.toLowerCase();
  const {results=[]}=await db.prepare(`SELECT id,name,email FROM clients
    WHERE instr(lower(name),?)>0 OR instr(lower(email),?)>0 OR instr(lower(name),?)>0
    ORDER BY (instr(lower(name),?)>0 OR instr(lower(email),?)>0) DESC, created_at DESC,id LIMIT 500`)
    .bind(base,base,prefix,base,base).all();
  return rankQuickClients(results,q);
}
export async function loadQuickClient(db,id){
  return ID.test(id||"")?await db.prepare("SELECT id,name,email FROM clients WHERE id=?").bind(id).first():null;
}
export function quickNewClient(name,email){
  const n=clean(name,100),e=clean(email,254).toLowerCase();
  if(n.length<2||!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[-a-z0-9]+(?:\.[-a-z0-9]+)+$/i.test(e))return null;
  return {name:n,email:e};
}
export async function prepareQuickClient(db,{clientId,name,email}){
  if(clientId)return await loadQuickClient(db,clientId);
  const proposed=quickNewClient(name,email);
  if(!proposed)return null;
  return await db.prepare("SELECT id,name,email FROM clients WHERE email=?").bind(proposed.email).first()||proposed;
}
export async function quickPackages(db,clientId,start){
  if(!ID.test(clientId||"")||!Number.isFinite(canonical(start)))return [];
  const {results=[]}=await db.prepare(`SELECT id,plan,sessions,remaining,expires_on FROM practice_quick_book_packages
    WHERE client_id=? AND remaining>0 AND first_visit<? AND date(?)<expires_on ORDER BY expires_on,id`).bind(clientId,start,start).all();
  return results;
}
export async function quickPendingTimes(db,from,to){
  const {results=[]}=await db.prepare(`SELECT starts_at FROM practice_manual_visits
    WHERE state='pending' AND starts_at>=? AND starts_at<?`).bind(new Date(from).toISOString(),new Date(to).toISOString()).all();
  return results.map(x=>Date.parse(x.starts_at));
}

const loadVisit=(db,id)=>db.prepare(`SELECT v.*,c.name,c.email FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id WHERE v.id=?`).bind(id).first();
function matchesEvent(event,visit,start,length){
 return event?.id===visit.id&&event.status==="confirmed"&&Date.parse(event.start?.dateTime)===start&&Date.parse(event.end?.dateTime)===start+length
  &&event.extendedProperties?.private?.manualBooking===visit.id;
}
export async function confirmQuickBooking({db,env,gcal,busyTimes,slotOk,length,buffer,sendMail,emailFactory,eventFactory,now}, input){
  const {operationId,slot,selectedPackage,creditsBefore}=input,t=canonical(slot);
  assert(OP.test(operationId||"")&&Number.isFinite(t),"invalid");
  const existing=await loadVisit(db,operationId);
  const client=await prepareQuickClient(db,input);
  assert(client&&client.email===input.reviewedEmail&&client.name===input.reviewedName,"client_changed");
  assert(!selectedPackage||(client.id&&Number.isSafeInteger(creditsBefore)&&creditsBefore>0),"package_changed");
  if(existing){
    assert(existing.starts_at===slot&&existing.email===client.email&&existing.package_id===(selectedPackage||null)
     &&existing.credits_before===(selectedPackage?creditsBefore:null),"invalid");
    assert(existing.state!=="released","slot_changed");
  }else{
    assert(slotOk(t,await busyTimes(env,t-length-buffer,t+length+buffer),now),"slot_changed");
    // Recheck package and time within the serialized booking lock; a DB trigger protects the credit as well.
    if(selectedPackage){
      const packages=await quickPackages(db,client.id,slot);
      assert(packages.some(p=>p.id===selectedPackage&&p.remaining===creditsBefore),"package_changed");
    }
    try{
      const createVisit=db.prepare(`INSERT INTO practice_manual_visits(id,client_id,starts_at,package_id,credits_before,created_at)
        SELECT ?,c.id,?,?,?,? FROM clients c WHERE c.email=? AND c.name=?
        ON CONFLICT(id) DO NOTHING`).bind(operationId,slot,selectedPackage||null,selectedPackage?creditsBefore:null,new Date(now).toISOString(),client.email,client.name);
      if(client.id)await createVisit.run();
      else await db.batch([
        db.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),client.email,client.name),
        createVisit,
      ]);
    }catch(e){
      if(/quick_booking_package_changed/.test(e?.message||""))throw Object.assign(Error("package_changed"),{code:"package_changed"});
      if(/UNIQUE constraint failed: practice_manual_visits.starts_at/.test(e?.message||""))throw Object.assign(Error("slot_changed"),{code:"slot_changed"});
      throw e;
    }
  }
  let visit=await loadVisit(db,operationId);
  assert(visit,"client_changed");
  if(visit.state==="pending"){
    // A replay first looks up the stable Google event ID; never create a second event.
    let event=await gcal(env,"/"+visit.id);
    if(!event){
      const busy=await busyTimes(env,t-length-buffer,t+length+buffer);
      if(!slotOk(t,busy,now)){
        // As a second precaution re-read after free/busy before releasing the package reservation.
        event=await gcal(env,"/"+visit.id);
        if(!event){
          assert(!visit.calendar_attempted_at,"calendar_pending");
          await db.prepare("UPDATE practice_manual_visits SET state='released' WHERE id=? AND state='pending' AND calendar_attempted_at IS NULL").bind(visit.id).run();
          assert(false,"slot_changed");
        }
      }
    }
    if(!event){
      await db.prepare("UPDATE practice_manual_visits SET calendar_attempted_at=COALESCE(calendar_attempted_at,?) WHERE id=?")
       .bind(now,visit.id).run();
      try{event=await gcal(env,"","POST",eventFactory(visit));}
      catch{event=await gcal(env,"/"+visit.id);}
    }
    assert(matchesEvent(event,visit,t,length),"calendar_pending");
    await db.prepare("UPDATE practice_manual_visits SET state='confirmed',booked_at=? WHERE id=? AND state='pending'")
     .bind(new Date(now).toISOString(),visit.id).run();
    visit=await loadVisit(db,operationId);
  }
  // Use Resend idempotency, but stop automatic retries before its 24-hour retention expires.
  if(visit.mail_state==="unsent"||visit.mail_state==="pending"){
    if(visit.mail_attempted_at && now-visit.mail_attempted_at >= 20*3600000){
      await db.prepare("UPDATE practice_manual_visits SET mail_state='needs_review' WHERE id=? AND mail_state='pending'").bind(visit.id).run();
    }else{
      await db.prepare("UPDATE practice_manual_visits SET mail_state='pending',mail_attempted_at=COALESCE(mail_attempted_at,?) WHERE id=?")
       .bind(now,visit.id).run();
      const receipt=await sendMail(env,"quick-booking/"+visit.id,emailFactory(visit)).catch(()=>null);
      if(receipt)await db.prepare("UPDATE practice_manual_visits SET mail_state='accepted' WHERE id=?").bind(visit.id).run();
    }
  }
  return await loadVisit(db,operationId);
}

export const quickChangesEnabled=env=>quickBookingEnabled(env)&&env.PRACTICE_QUICK_CHANGES==="enabled";
export const loadManualVisit=loadVisit;
const loadManualChange=(db,id)=>db.prepare("SELECT * FROM practice_manual_schedule_actions WHERE id=?").bind(id).first();
export async function manualChangesForAdmin(db,from){
  const {results=[]}=await db.prepare(`SELECT id,visit_id,kind,state,mail_state,target_start FROM practice_manual_schedule_actions
    WHERE state='pending' OR (state='applied' AND mail_state IN ('unsent','pending') AND started_at>=?) ORDER BY started_at DESC LIMIT 100`).bind(from).all();
  return results;
}
export async function manualMoveTargets(db,from,to,except){
  const {results=[]}=await db.prepare(`SELECT target_start FROM practice_manual_schedule_actions WHERE state='pending'
   AND kind='move' AND target_start>=? AND target_start<? AND id<>COALESCE(?, '')`)
    .bind(new Date(from).toISOString(),new Date(to).toISOString(),except||null).all();
  return results.map(x=>Date.parse(x.target_start));
}
export async function canMoveManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,now},visitId,target,operationId){
  const v=await loadVisit(db,visitId),to=canonical(target);
  if(!v||v.state!=="confirmed"||!Number.isFinite(to)||canonical(v.starts_at)===to)return false;
  const fromMs=to-length-buffer,toMs=to+length+buffer;
  const [calendar,pending,targets]=await Promise.all([
    busyTimes(env,fromMs,toMs),quickPendingTimes(db,fromMs,toMs),manualMoveTargets(db,fromMs,toMs,operationId)
  ]);
  if(!slotOk(to,[...calendar,...[...pending,...targets].map(t=>[t,t+length+buffer])],now))return false;
  if(!v.package_id)return true;
  // A move preserves the debit, so an exhausted balance isn't an obstacle; expiry still applies.
  return Boolean(await db.prepare(`SELECT 1 AS eligible FROM practice_quick_book_packages
       WHERE id=? AND client_id=? AND first_visit<? AND date(?)<expires_on`).bind(v.package_id,v.client_id,target,target).first());
}
export async function changeManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,sendMail,emailFactory,now},input){
  const {operationId,visitId,kind,expectedStart,targetStart}=input;
  const target=kind==="move"?targetStart:null,old=canonical(expectedStart);
  assert(OP.test(operationId||"")&&OP.test(visitId||"")&&Number.isFinite(old)&&
    (kind==="cancel"||kind==="move"&&Number.isFinite(canonical(target))&&target!==expectedStart),"invalid");
  let v=await loadVisit(db,visitId),a=await loadManualChange(db,operationId);
  assert(v,"not_found");
  const toEmail=a?.recipient_email||input.reviewedEmail,toName=a?.recipient_name||input.reviewedName;
  assert(toEmail===v.email&&toName===v.name,"client_changed");
  if(a){
    assert(a.visit_id===visitId&&a.kind===kind&&a.expected_start===expectedStart&&a.target_start===target,"invalid");
    assert(a.state!=="rejected","slot_changed");
  }else{
    assert(v.state==="confirmed"&&v.starts_at===expectedStart&&old>now,"visit_changed");
    if(kind==="move")assert(await canMoveManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,now},visitId,target),"slot_changed");
    try{
      await db.prepare(`INSERT INTO practice_manual_schedule_actions(id,visit_id,kind,expected_start,target_start,started_at,recipient_email,recipient_name)
       SELECT ?,v.id,?,?,?,?,?,? FROM practice_manual_visits v WHERE v.id=? AND v.state='confirmed' AND v.starts_at=?
       ON CONFLICT(id) DO NOTHING`).bind(operationId,kind,expectedStart,target,new Date(now).toISOString(),toEmail,toName,visitId,expectedStart).run();
    }catch(e){
      if(/UNIQUE constraint failed: practice_manual_schedule_actions/.test(e?.message||""))assert(false,"change_pending");
      throw e;
    }
    a=await loadManualChange(db,operationId);
    assert(a,"visit_changed");
  }
  if(a.state==="pending"){
    let event=await gcal(env,"/"+visitId);
    const moved=e=>matchesEvent(e,v,canonical(target),length)&&e.extendedProperties?.private?.manualAction===operationId;
    let verified=kind==="cancel"?Boolean(a.calendar_attempted_at&&(!event||event.status==="cancelled")):moved(event);
    if(!verified){
      assert(matchesEvent(event,v,old,length)&&typeof event.etag==="string"&&event.etag.length,"calendar_pending");
      if(kind==="move"){
        const free=await canMoveManualVisit({db,env,gcal,busyTimes,slotOk,length,buffer,now},visitId,target,operationId);
        if(!free){
          if(!a.calendar_attempted_at)await db.prepare("UPDATE practice_manual_schedule_actions SET state='rejected' WHERE id=? AND state='pending'").bind(operationId).run();
          assert(false,a.calendar_attempted_at?"calendar_pending":"slot_changed");
        }
      }
      await db.prepare("UPDATE practice_manual_schedule_actions SET calendar_attempted_at=COALESCE(calendar_attempted_at,?) WHERE id=? AND state='pending'").bind(now,operationId).run();
      if(kind==="move"){
        try{
          const body={start:{dateTime:target,timeZone:"America/Los_Angeles"},end:{dateTime:new Date(canonical(target)+length).toISOString(),timeZone:"America/Los_Angeles"},
           extendedProperties:{private:{...event.extendedProperties.private,manualAction:operationId}}};
          event=await gcal(env,"/"+visitId,"PATCH",body,{ifMatch:event.etag});
          verified=moved(event);
        }catch{}
        if(!verified)verified=moved(await gcal(env,"/"+visitId));
      }else{
        // Absence counts only after this signed operation saw and attempted to cancel the recorded event.
        try{await gcal(env,"/"+visitId,"DELETE",undefined,{ifMatch:event.etag});}catch{}
        const check=await gcal(env,"/"+visitId);
        verified=!check||check.status==="cancelled";
      }
    }
    assert(verified,"calendar_pending");
    const setVisit=kind==="cancel"
      ? db.prepare("UPDATE practice_manual_visits SET state='released',cancelled_at=?,last_change_id=? WHERE id=? AND state='confirmed' AND starts_at=?")
          .bind(a.started_at,operationId,visitId,expectedStart)
      : db.prepare("UPDATE practice_manual_visits SET starts_at=?,last_change_id=? WHERE id=? AND state='confirmed' AND starts_at=?")
          .bind(target,operationId,visitId,expectedStart);
    await db.batch([setVisit,db.prepare(`UPDATE practice_manual_schedule_actions SET state='applied'
      WHERE id=? AND state='pending' AND EXISTS(SELECT 1 FROM practice_manual_visits v WHERE
       v.id=practice_manual_schedule_actions.visit_id AND v.last_change_id=practice_manual_schedule_actions.id)`).bind(operationId)]);
    a=await loadManualChange(db,operationId);v=await loadVisit(db,visitId);
    assert(a?.state==="applied","calendar_pending");
  }
  // A later move/cancel makes an old unconfirmed notice stale. Never send it again.
  if(v.last_change_id!==operationId)return {visit:v,action:a,stale:true};
  if(a.mail_state==="unsent"||a.mail_state==="pending"){
    if(a.mail_attempted_at&&now-a.mail_attempted_at>=20*3600000){
      await db.prepare("UPDATE practice_manual_schedule_actions SET mail_state='needs_review' WHERE id=? AND mail_state='pending'").bind(operationId).run();
    }else{
      await db.prepare("UPDATE practice_manual_schedule_actions SET mail_state='pending',mail_attempted_at=COALESCE(mail_attempted_at,?) WHERE id=?")
       .bind(now,operationId).run();
      const receipt=await sendMail(env,"quick-booking/change/"+operationId,emailFactory(v,a)).catch(()=>null);
      if(receipt)await db.prepare("UPDATE practice_manual_schedule_actions SET mail_state='accepted' WHERE id=?").bind(operationId).run();
    }
    a=await loadManualChange(db,operationId);
  }
  return {visit:v,action:a};
}
