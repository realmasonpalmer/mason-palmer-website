import {ensureScheduleOwnerCopies,scheduleOwnerCopyReceipt,scheduleOwnerCopy} from "./admin-schedule-owner-cc.mjs";
import {renderEmailTemplate} from "./admin-templates.mjs";
const RETRY_WINDOW = 22 * 60 * 60 * 1000; // Remain inside Resend's idempotency retention.
const RETRY_DELAY = 15_000;
const idPattern = /^[a-z0-9-]{16,64}$/;
const emailPattern = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const query = (db, sql, ...args) => db.prepare(sql).bind(...args);
const kinds = new Set(["refund","cancel","reschedule"]);
const usd = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const timing=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"});
const timeLabel=iso=>Number.isFinite(Date.parse(iso||""))?timing.format(new Date(iso))+" Pacific":"";
const replyTo="hello@masonpalmer.co";
async function withSavedCopy(db,id,vars,fallback){
 const custom=await renderEmailTemplate(db,id,{...vars,support_email:replyTo});
 return custom?{...fallback,subject:custom.subject,body:custom.text}:fallback;
}

export function actionEmailSettings(env) {
  const key = env.STRIPE_SECRET_KEY || "";
  if (!/^re_[A-Za-z0-9_-]+$/.test(env.RESEND_API_KEY || "")) return null;
  if (env.PRACTICE_ACTION_EMAILS === "live" && /^(sk|rk)_live_\S+$/.test(key)) return {mode:"live"};
  const recipient = env.PRACTICE_ACTION_EMAIL_TEST_RECIPIENT?.trim().toLowerCase();
  if (env.PRACTICE_ACTION_EMAILS === "sandbox" && /^(sk|rk)_test_\S+$/.test(key) && emailPattern.test(recipient || "")) {
    return {mode:"sandbox",recipient};
  }
  return null;
}

async function messageFor(db, mode, kind, id, renderNewCopy=false) {
  if (kind === "refund") {
    const r = await query(db,`SELECT r.amount_cents,r.currency,c.email FROM practice_admin_refunds r
      JOIN practice_bookings b ON b.id=r.booking_id JOIN clients c ON c.id=b.client_id
      WHERE r.id=? AND r.stripe_status='succeeded' AND r.stripe_refund_id IS NOT NULL AND r.livemode=?`,
      id,Number(mode==="live")).first();
    if (!r || r.currency!=="usd" || !Number.isSafeInteger(r.amount_cents) || r.amount_cents<=0) return null;
    const amount=usd.format(r.amount_cents/100);
    const fallback={recipient:r.email,subject:"Your massage payment refund",body:
      `A refund of ${amount} was issued to your original payment method. Your payment provider may take several business days to show the refund. This refund does not change your appointment. Please reply with any questions.`};
    return renderNewCopy?withSavedCopy(db,"refund_confirmation",{refund_amount:amount},fallback):fallback;
  }
  const r = await query(db,`SELECT s.notice_subject,s.notice_body,s.expected_start,s.target_start,c.email FROM practice_schedule_actions s
    JOIN practice_bookings b ON b.id=s.booking_id JOIN clients c ON c.id=b.client_id
    WHERE s.id=? AND s.kind=? AND s.status='completed'
      AND ((s.kind='cancel' AND b.cancelled_at IS NOT NULL) OR
        (s.kind='reschedule' AND b.cancelled_at IS NULL AND b.starts_at=s.target_start))
      AND NOT EXISTS (SELECT 1 FROM practice_schedule_actions newer
        WHERE newer.booking_id=s.booking_id AND newer.status='completed' AND newer.rowid>s.rowid)`,id,kind).first();
  if(!r?.notice_subject||!r?.notice_body)return null;
  const fallback={recipient:r.email,subject:r.notice_subject,body:r.notice_body};
  if(kind!=="reschedule"||!renderNewCopy)return fallback;
  return withSavedCopy(db,"reschedule_confirmation",{previous_appointment_date:timeLabel(r.expected_start),
    appointment_date:timeLabel(r.target_start)},fallback);
}

export async function dispatchActionEmail({db,env,sendMail,now=Date.now()}, kind, id, {retry=false}={}) {
  const settings = actionEmailSettings(env);
  if (!settings || !db) return "disabled";
  if (!kinds.has(kind) || !idPattern.test(id||"")) return "not_applicable";
  const get = () => query(db,"SELECT * FROM practice_action_emails WHERE kind=? AND operation_id=?",kind,id).first();
  let item = await get();
  if (item?.status==="accepted" && item.delivery_mode===settings.mode) return "accepted";
  if (retry && !item) return "not_applicable";
  const message = await messageFor(db,settings.mode,kind,id,!item);
  if (!message) return item ? "stale" : "not_applicable";
  if (!item) {
    const to = settings.recipient || message.recipient;
    if (!emailPattern.test(to||"")) return "no_recipient";
    const create=query(db,`INSERT INTO practice_action_emails(kind,operation_id,recipient,subject,body,delivery_mode,created_ms)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(kind,operation_id) DO NOTHING`,kind,id,to,
      settings.mode==="sandbox"?"[Test] "+message.subject:message.subject,message.body,settings.mode,now);
    if(settings.mode==="live"&&kind!=="refund"){
      await ensureScheduleOwnerCopies(db);
      await db.batch([create,scheduleOwnerCopyReceipt(db,"paid",id)]);
    }else await create.run();
    item = await get();
  }
  if (!item || item.delivery_mode!==settings.mode || (settings.recipient && settings.recipient!==item.recipient)) return "disabled";
  if (item.status==="accepted") return "accepted";
  if (now-item.created_ms>=RETRY_WINDOW) return "expired";
  const claim = await query(db,`UPDATE practice_action_emails SET attempted_ms=?,status='queued'
    WHERE kind=? AND operation_id=? AND status<>'accepted' AND (attempted_ms IS NULL OR attempted_ms<=?)`,
    now,kind,id,now-RETRY_DELAY).run();
  if (claim.meta?.changes!==1) return item.status;
  let receipt;
  try {
    const cc=settings.mode==="live"&&kind!=="refund"&&await scheduleOwnerCopy(db,"paid",id);
    receipt=await sendMail(`practice-action/${settings.mode}/${kind}/${id}`,{to:item.recipient,subject:item.subject,text:item.body,...(cc?{ccOwner:true}:{})});
    if(!receipt) throw Error("missing receipt");
  } catch {
    await query(db,`UPDATE practice_action_emails SET status='failed' WHERE kind=? AND operation_id=?
      AND status<>'accepted' AND attempted_ms=?`,kind,id,now).run();
    return "failed";
  }
  await query(db,`UPDATE practice_action_emails SET status='accepted',provider_id=?
    WHERE kind=? AND operation_id=? AND status<>'accepted'`,receipt,kind,id).run();
  return "accepted";
}

export async function reconcileRefundEmail(db, stripe, object) {
  const id=object?.id;
  if (!db || !/^re_[A-Za-z0-9]+$/.test(id||"") || object.status!=="succeeded") return null;
  const op=await query(db,`SELECT * FROM practice_admin_refunds WHERE livemode=1 AND (stripe_refund_id=? OR
    (id=? AND attempted_ms IS NOT NULL AND stripe_refund_id IS NULL))`,id,
    typeof object.metadata?.practice_admin_refund==="string"?object.metadata.practice_admin_refund:"").first();
  if (!op || ["failed","canceled"].includes(op.stripe_status)) return null;
  const r=await stripe("refunds/"+id);
  const ref = x => typeof x==="string" ? x : x?.id;
  if (r?.id!==id || r.status!=="succeeded" || r.livemode!==true || ref(r.charge)!==op.stripe_charge_id
    || (r.payment_intent && ref(r.payment_intent)!==op.stripe_intent_id) || r.amount!==op.amount_cents
    || r.currency!==op.currency || r.metadata?.practice_admin_refund!==op.id) return null;
  await query(db,`UPDATE practice_admin_refunds SET stripe_refund_id=?,stripe_status='succeeded',updated_ms=?
    WHERE id=? AND (stripe_refund_id IS NULL OR stripe_refund_id=?) AND
    (stripe_status IS NULL OR stripe_status IN ('pending','requires_action','succeeded'))`,id,Date.now(),op.id,id).run();
  return op.id;
}
