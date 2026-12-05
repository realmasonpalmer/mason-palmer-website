const $=id=>document.getElementById(id);
const names={restore:'Restore',music:'Inner Expression',business:'Growth OS'};
const labels={new:'New',reviewed:'Reviewed',accepted:'Accepted',declined:'Declined'};
const date=n=>n?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Los_Angeles'}).format(new Date(n))+' PT':'';
const e=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;};
let selected=null, offset=0, listSeq=0, profileSeq=0, timer, syncing=false;
async function api(path,options){
 const r=await fetch('/admin/api/'+path,options);const data=await r.json();
 if(!r.ok)throw new Error(data.error||'Could not load');return data;
}
const tag=(txt,cls='')=>e('span',txt,'tag '+cls);
async function list(append=false){
 const seq=++listSeq;const pos=append?offset:0;
 try{
  const ps=new URLSearchParams({q:$('query').value,program:$('program').value,offset:String(pos)});
  const result=await api('people?'+ps);if(seq!==listSeq)return;
  if(!append)$('people-list').replaceChildren();
  offset=pos+result.people.length;
  for(const p of result.people){
   const btn=e('button');btn.type='button';btn.dataset.id=p.id;btn.setAttribute('aria-pressed',String(p.id===selected));
   btn.append(e('span',p.name,'name'),e('span',p.email,'muted'));const tags=e('span',undefined,'tags');
   for(const k of (p.programs||'').split(',').filter(Boolean))tags.append(tag(names[k]));
   if(p.applications)tags.append(tag('Applied','action'));if(p.booked)tags.append(tag(p.next_booking?'Upcoming call':'Booked a call','good'));
   btn.append(tags);btn.addEventListener('click',()=>profile(p.id,true));const item=e('li');item.append(btn);$('people-list').append(item);
  }
  $('more').hidden=!result.more;$('list-status').textContent=offset?offset+(result.more?' shown':' people'):'No people match.';
 }catch(err){if(seq===listSeq)$('list-status').textContent=err.message;}
}
async function profile(id,focus=false){
 selected=id;const seq=++profileSeq;
 document.querySelectorAll('#people-list button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===selected)));
 const panel=$('detail');panel.replaceChildren(e('p','Loading…','muted'));
 try {
  const d=await api('people/'+id);if(seq!==profileSeq)return;
  const title=e('h2',d.person.name);title.tabIndex=-1;panel.replaceChildren(title,e('p',d.person.email,'muted'));
  const applications=e('section');applications.append(e('h3','Applications'));
  if(!d.applications.length)applications.append(e('p','No application yet.','muted'));
  for(const a of d.applications){
   const record=e('article',undefined,'record');
   record.append(e('strong',names[a.program]),e('p','Submitted '+date(a.submitted_at)+' by '+a.submitted_name,'muted'),e('p',a.goal,'goal'));
   const label=e('label','Status');const select=e('select');for(const [key,text] of Object.entries(labels)){const option=e('option',text);option.value=key;option.selected=key===a.status;select.append(option);}
   const feedback=e('p','','muted');feedback.setAttribute('role','status');
   select.addEventListener('change',async()=>{select.disabled=true;try{await api('applications/'+a.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:select.value})});a.status=select.value;feedback.textContent='Saved';}catch(err){select.value=a.status;feedback.textContent=err.message;}finally{select.disabled=false;}});
   label.append(select);record.append(label,feedback);applications.append(record);
  }
  const bookings=e('section');bookings.append(e('h3','Bookings'));
  if(!d.bookings.length)bookings.append(e('p','No call booked.','muted'));
  for(const b of d.bookings){const card=e('article',undefined,'record');card.append(e('strong',date(b.starts_at)),e('p','Ends '+date(b.ends_at),'muted'),e('p',b.status==='booked'?'Booked':'Canceled','muted'));bookings.append(card);}
  panel.append(applications,bookings);
  if(focus){title.focus();if(matchMedia('(max-width:690px)').matches)title.scrollIntoView({block:'start'});}
 } catch(err){if(seq===profileSeq)panel.replaceChildren(e('p',err.message,'muted'));}
}
async function calendar(){
 const label=$('calendar-state');try{const d=await api('calendar');label.textContent=!d.connected?'Calendar not connected':d.lastSync?'Synced '+date(d.lastSync):'Calendar ready to sync';$('sync').hidden=!d.connected;}catch(err){label.textContent=err.message;}
}
$('query').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>list(),180);});
$('program').addEventListener('change',()=>list());$('more').addEventListener('click',()=>list(true));
$('sync').addEventListener('click',async()=>{if(syncing)return;syncing=true;$('sync').disabled=true;$('calendar-state').textContent='Syncing…';try{await api('calendar/sync',{method:'POST'});await Promise.all([list(),calendar(),selected?profile(selected):null]);}catch(err){$('calendar-state').textContent=err.message;}finally{syncing=false;$('sync').disabled=false;}});
list();calendar();
