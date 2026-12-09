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
  const first=valid&&start>=today&&start<=max?start:today, days=mode==="day"?1:7;
  return {today, first,max,mode:days===1?"day":"week",days:Array.from({length:days},(_,i)=>dateShift(first,i)).filter(x=>x<=max),
    prev:dateShift(first,-days)<today?today:dateShift(first,-days),next:dateShift(first,days)>max?max:dateShift(first,days),
    from:Date.parse(first+"T00:00:00Z"),to:Date.parse(dateShift(first,days+1)+"T00:00:00Z")};
}

export function quickBookingCalendar(range,open,proof){
  const url=(day,view)=>"/admin?quickDate="+encodeURIComponent(day)+"&quickView="+view+"#quick-booking";
  const times=Object.fromEntries(range.days.map(day=>[day,[]]));
  for(const iso of open) if(times[pacificDay(new Date(iso))])times[pacificDay(new Date(iso))].push(iso);
  const days=range.days.map(day=>`<div class="quick-day"><b>${esc(labelDay.format(new Date(day+"T12:00:00Z")))}</b>${times[day].length
   ? times[day].map(iso=>`<button name="slot" value="${esc(iso)}" aria-label="Book ${esc(labelDay.format(new Date(day+"T12:00:00Z")))} at ${esc(timeFmt.format(new Date(iso)))}">${esc(timeFmt.format(new Date(iso)))}</button>`).join("")
   : "<small class=\"muted\">No open times</small>"}</div>`).join("");
  return `<section id="quick-booking" aria-label="Quick booking"><h2>Book a client</h2><p>Choose an open 90-minute visit. Pacific time. No card charge.</p>
  <nav aria-label="Booking calendar controls" class="quick-nav">
    <a href="${url(range.prev,range.mode)}">← Previous</a> <a href="${url(range.today,range.mode)}">Today</a> <a href="${url(range.next,range.mode)}">Next →</a>
    <a href="${url(range.first,"day")}"${range.mode==="day"?' aria-current="true"':""}>Day</a>
    <a href="${url(range.first,"week")}"${range.mode==="week"?' aria-current="true"':""}>Week</a>
  </nav><form action="/admin/actions/quick-client" method="post"><input type="hidden" name="proof" value="${esc(proof)}"><div class="quick-grid">${days}</div></form></section>`;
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
