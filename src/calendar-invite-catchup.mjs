import {inviteBookingGuest} from "./booking-calendar-invite.mjs";

// Every upcoming confirmed appointment gets its client's Google invite, including
// bookings made before invites existed and any whose first attempt failed.
// A finished row is never revisited, so a guest the owner removes stays removed.
export const inviteCatchupUrl="https://booking-lock.invalid/invite-catchup";
const RETRY=3600000, MAX_ATTEMPTS=12, BATCH=10;

export async function catchUpCalendarInvites(env,{gcal,matchesManual},now=Date.now()){
  const db=env.PRACTICE_DB;
  if(!db||!env.GOOGLE_BOOKING_INVITE_ORGANIZER||!Number.isFinite(Date.parse(env.GOOGLE_BOOKING_INVITES_SINCE||"")))return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS practice_calendar_invites (
    event_id TEXT PRIMARY KEY, done INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL, last_at INTEGER NOT NULL)`).run();
  const {results=[]}=await db.prepare(`SELECT a.* FROM (
      SELECT v.id,v.starts_at,c.email,NULL AS session FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
        WHERE v.state='confirmed' AND v.cancelled_at IS NULL
      UNION ALL
      SELECT b.id,b.starts_at,c.email,p.stripe_session_id FROM practice_bookings b JOIN clients c ON c.id=b.client_id
        JOIN purchases p ON p.id=b.purchase_id WHERE b.calendar_status='confirmed' AND b.cancelled_at IS NULL
    ) a LEFT JOIN practice_calendar_invites i ON i.event_id=a.id
    WHERE datetime(a.starts_at)>datetime(?) AND (i.event_id IS NULL OR (i.done=0 AND i.attempts<? AND i.last_at<=?))
    ORDER BY a.starts_at LIMIT ?`).bind(new Date(now).toISOString(),MAX_ATTEMPTS,now-RETRY,BATCH).all();
  for(const row of results){
    await db.prepare(`INSERT INTO practice_calendar_invites(event_id,attempts,last_at) VALUES(?,1,?)
      ON CONFLICT(event_id) DO UPDATE SET attempts=attempts+1,last_at=excluded.last_at`).bind(row.id,now).run();
    const visit=row.session?null:await db.prepare("SELECT * FROM practice_manual_visits WHERE id=?").bind(row.id).first();
    const matches=row.session
      ? e=>e.id===row.id&&e.extendedProperties?.private?.stripe===row.session&&e.extendedProperties.private.booking==="paid"&&
        Date.parse(e.start?.dateTime)===Date.parse(row.starts_at)
      : e=>matchesManual(e,visit);
    if(await inviteBookingGuest(env,gcal,row.id,row.email,matches,now))
      await db.prepare("UPDATE practice_calendar_invites SET done=1 WHERE event_id=?").bind(row.id).run();
  }
}
