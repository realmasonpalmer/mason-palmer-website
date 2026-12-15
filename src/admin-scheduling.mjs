import { approvedBookingGuest } from "./booking-calendar-invite.mjs";
import {serviceMinutes} from "./short-booking.mjs";
// Call only after exact owner authentication + CSRF, serialized by the same
// BookingLock Durable Object as checkout and Stripe. This service never emails
// anyone or modifies a Stripe payment.
export class SchedulingError extends Error {
  constructor(code, status = 409) { super(code); this.status = status; }
}
const idPattern = /^[a-f0-9]{32}$/;
const actionIdPattern = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const iso = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const d = new Date(value);
  if (!Number.isFinite(+d)) return null;
  const canonical = d.toISOString();
  return canonical === (value.includes('.') ? value : value.replace(/Z$/, '.000Z')) ? canonical : null;
};
const when = new Intl.DateTimeFormat('en-US',{
  timeZone:'America/Los_Angeles', weekday:'long',month:'long',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'
});
const dt = value => when.format(new Date(value)) + ' Pacific';
const row = (db, query, ...bind) => db.prepare(query).bind(...bind).first();
const savedStart = event => event?.start?.dateTime && Number.isFinite(Date.parse(event.start.dateTime))
  ? new Date(event.start.dateTime).toISOString() : null;
const result = op => ({ id:op.id, action:op.kind, bookingId:op.booking_id, status:op.status, startsAt:op.target_start,
  ...(op.notice_subject ? { noticeDraft:{ subject:op.notice_subject, body:op.notice_body } } : {}) });

export async function applySchedulingAction({db, env, gcal, busyTimes, slotOk, now=Date.now(), length=5400000}, input) {
  if (!db || env.PRACTICE_SCHEDULING_MODE !== 'enabled') throw new SchedulingError('scheduling_not_enabled',503);
  const {actionId:id, action:kind, bookingId:booking} = input || {};
  const expected = iso(input?.expectedStart);
  const target = kind === 'reschedule' ? iso(input?.nextStart) : null;
  if (!actionIdPattern.test(id || '') || !idPattern.test(booking || '') || !expected
      || !['cancel','reschedule'].includes(kind) || (kind === 'reschedule' && (!target || expected === target))
      || (kind === 'cancel' && input.nextStart)) throw new SchedulingError('invalid_scheduling_request',400);

  const b = await row(db,`SELECT b.id,b.starts_at,b.calendar_status,b.cancelled_at,p.stripe_session_id,p.plan
    FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id
    JOIN practice_payments a ON a.booking_id=b.id WHERE b.id=? AND p.plan IN ('single','short-single','invite-60','invite-90')`,booking);
  if (!b) throw new SchedulingError('booking_not_found',404);
  if(serviceMinutes(b.plan)===60){const checkSlot=slotOk; length=3600000; slotOk=(t,busy,now)=>checkSlot(t,busy,now,undefined,length);}
  let op = await row(db,'SELECT * FROM practice_schedule_actions WHERE id=?',id);
  if (op) {
    if (op.booking_id!==booking || op.kind!==kind || op.expected_start!==expected || op.target_start!==target)
      throw new SchedulingError('scheduling_idempotency_conflict');
    if (op.status==='completed') return result(op);
    if (op.status==='rejected') throw new SchedulingError('scheduling_request_rejected');
  }
  if (b.cancelled_at || b.calendar_status!=='confirmed' || iso(b.starts_at)!==expected)
    throw new SchedulingError('booking_state_changed');
  if (!op && +new Date(expected)<=now) throw new SchedulingError('booking_is_not_future');
  if (!op && await row(db,`SELECT id FROM practice_schedule_actions WHERE booking_id=? AND status='pending'`,booking))
    throw new SchedulingError('booking_has_pending_change');

  const path = '/' + booking;
  let event = await gcal(env,path);
  const props = event?.extendedProperties?.private;
  const cancelledAlready = kind==='cancel' && op && (!event || event.status==='cancelled');
  const movedAlready = kind==='reschedule' && op && event && event.status!=='cancelled'
    && props?.stripe===b.stripe_session_id && props?.practiceScheduleAction===id && savedStart(event)===target;
  if (!cancelledAlready && !movedAlready) {
    if (!event || event.status==='cancelled' || props?.stripe!==b.stripe_session_id || props.booking!=='paid' || savedStart(event)!==expected)
      throw new SchedulingError('calendar_booking_mismatch');
    // The service must never cancel a multi-attendee event without a separate notification plan.
    const invited=approvedBookingGuest(event);
    if (event.attendeesOmitted || (event.attendees?.length && !invited)) throw new SchedulingError('calendar_has_attendees');
    const updatePath=path+'?sendUpdates='+(invited?'all':'none');
    const writeOptions={ifMatch:event.etag,...(invited?{asInviteOrganizer:true}:{})};
    if (+new Date(expected)<=now) throw new SchedulingError('booking_is_not_future');
    if (kind==='reschedule') {
      const t = +new Date(target);
      if (!slotOk(t,[],now) || !slotOk(t,await busyTimes(env,t-length,t+2*length),now)) {
        if (op) await db.prepare(`UPDATE practice_schedule_actions SET status='rejected', updated_at=CURRENT_TIMESTAMP
          WHERE id=? AND status='pending'`).bind(id).run();
        throw new SchedulingError('target_slot_unavailable');
      }
    }
    if (!op) {
      await db.prepare(`INSERT INTO practice_schedule_actions(id,booking_id,kind,expected_start,target_start,status)
        VALUES(?,?,?,?,?,'pending')`).bind(id,booking,kind,expected,target).run();
    }
    const auditProps={...props,practiceScheduleAction:id};
    // If-Match avoids overwriting calendar edits made after the slot and event checks.
    if (kind==='cancel') {
      await gcal(env,updatePath,'DELETE',undefined,writeOptions);
      event = await gcal(env,path);
      if (event && event.status!=='cancelled') throw new SchedulingError('scheduling_calendar_outcome_pending',503);
    } else {
      const patch={start:{dateTime:target,timeZone:'America/Los_Angeles'},
        end:{dateTime:new Date(+new Date(target)+length).toISOString(),timeZone:'America/Los_Angeles'},
        extendedProperties:{private:auditProps}};
      event = await gcal(env,updatePath,'PATCH',patch,writeOptions);
      if (savedStart(event)!==target || event?.extendedProperties?.private?.practiceScheduleAction!==id)
        throw new SchedulingError('scheduling_calendar_outcome_pending',503);
    }
  }
  const subject=kind==='cancel'?'Your massage appointment was canceled':'Your massage appointment was rescheduled';
  const body=kind==='cancel'
    ? `Your massage appointment for ${dt(expected)} was canceled. Please reply with any questions. This notice does not confirm a refund.`
    : `Your massage appointment moved from ${dt(expected)} to ${dt(target)}. Please reply if you have any questions.`;
  const changedAt=new Date(now).toISOString();
  const update=kind==='cancel'
    ? db.prepare(`UPDATE practice_bookings SET cancelled_at=?,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND starts_at=? AND cancelled_at IS NULL`).bind(changedAt,booking,expected)
    : db.prepare(`UPDATE practice_bookings SET starts_at=?,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND starts_at=? AND cancelled_at IS NULL`).bind(target,booking,expected);
  await db.batch([update,db.prepare(`UPDATE practice_schedule_actions SET status='completed',notice_subject=?,notice_body=?,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM practice_bookings WHERE id=? AND ${kind==='cancel'?'cancelled_at=?':'starts_at=?'})`)
    .bind(subject,body,id,booking,kind==='cancel'?changedAt:target)]);
  op = await row(db,'SELECT * FROM practice_schedule_actions WHERE id=?',id);
  if (op?.status!=='completed') throw new SchedulingError('scheduling_ledger_outcome_pending',503);
  return result(op);
}
