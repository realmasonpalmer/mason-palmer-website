const required=['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GOOGLE_CALENDAR_ID','GOOGLE_APPOINTMENT_TITLE'];
export const configured=env=>required.every(k=>typeof env[k]==='string'&&env[k].trim());
function email(s){return typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.trim().toLowerCase():null;}
export async function syncCalendar(env,io=fetch,now=new Date()) {
  if(!configured(env))throw new Error('Calendar not connected');
  const refresh=await io('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'refresh_token',client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:env.GOOGLE_REFRESH_TOKEN}),signal:AbortSignal.timeout(12000)});
  if(!refresh.ok)throw new Error('Calendar authorization failed');
  const token=(await refresh.json()).access_token;
  if(!token)throw new Error('Calendar authorization failed');
  const db=env.DB, stamp=now.toISOString(), writes=[];
  const readMode=await db.prepare("SELECT value FROM integrations WHERE key='calendar_token'").first();
  const oldToken=readMode?.value;
  let cursor, pages=0, nextToken, changed=0, skipped=0;
  do {
    if(++pages>30)throw new Error('Calendar has too many events; use a dedicated calendar');
    const url=new URL('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(env.GOOGLE_CALENDAR_ID)+'/events');
    url.searchParams.set('showDeleted','true');
    url.searchParams.set('singleEvents','true');
    url.searchParams.set('maxResults','250');
    url.searchParams.set('fields','items(id,summary,status,updated,start(dateTime),end(dateTime),attendees(email,displayName,self,organizer,resource)),nextPageToken,nextSyncToken');
    if(oldToken)url.searchParams.set('syncToken',oldToken);
    if(cursor)url.searchParams.set('pageToken',cursor);
    const response=await io(url,{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
    if(response.status===410&&oldToken){
      await db.prepare("DELETE FROM integrations WHERE key='calendar_token'").run();
      throw new Error('Calendar cursor expired; sync again to refresh');
    }
    if(!response.ok)throw new Error('Calendar could not be read');
    const feed=await response.json();
    for(const e of feed.items??[]){
      if(typeof e.id!=='string'||e.id.length>512)continue;
      const updated=Number.isFinite(Date.parse(e.updated))?new Date(e.updated).toISOString():stamp;
      if(e.status==='cancelled'){
        writes.push(db.prepare("UPDATE bookings SET status='canceled',updated_at=? WHERE event_id=? AND updated_at<=?").bind(updated,e.id,updated));continue;
      }
      if(e.summary!==env.GOOGLE_APPOINTMENT_TITLE)continue;
      const guests=[...new Map((e.attendees??[]).filter(a=>!a.self&&!a.organizer&&!a.resource&&email(a.email)).map(a=>[email(a.email),a])).entries()];
      if(guests.length!==1){skipped++;continue;}
      const start=Date.parse(e.start?.dateTime), end=Date.parse(e.end?.dateTime);
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
      const [address,guest]=guests[0], name=typeof guest.displayName==='string'?guest.displayName.trim().slice(0,120):'';
      writes.push(db.prepare("INSERT INTO people(id,email,name,created_at) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),address,name||address,stamp));
      writes.push(db.prepare(`INSERT INTO bookings(event_id,person_id,starts_at,ends_at,status,updated_at)
        VALUES(?,(SELECT id FROM people WHERE email=?),?,?,'booked',?)
        ON CONFLICT(event_id) DO UPDATE SET person_id=excluded.person_id, starts_at=excluded.starts_at, ends_at=excluded.ends_at,
        status=excluded.status, updated_at=excluded.updated_at WHERE bookings.updated_at<=excluded.updated_at`).bind(e.id,address,new Date(start).toISOString(),new Date(end).toISOString(),updated));
      changed++;
    }
    nextToken=feed.nextSyncToken; cursor=feed.nextPageToken;
  }while(cursor);
  // Replaying a partially applied run is safe; only advance the cursor after all writes succeed.
  for(let i=0;i<writes.length;i+=40)await db.batch(writes.slice(i,i+40));
  const checkpoints=[db.prepare("INSERT INTO integrations(key,value) VALUES('calendar_updated',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(stamp)];
  if(nextToken)checkpoints.push(db.prepare("INSERT INTO integrations(key,value) VALUES('calendar_token',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(nextToken));
  await db.batch(checkpoints);
  return {changed,skipped,lastSync:stamp};
}
