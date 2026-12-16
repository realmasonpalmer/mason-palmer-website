import {pendingAppointmentType} from "./admin-appointment-type.mjs";
import {readInviteCash,manualVisitMinutes} from "./invite-cash.mjs";
import {signAdminForm,usdToCents} from "./admin-action-forms.mjs";

const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
const stripeSession=/^cs_live_[A-Za-z0-9]+$/;
const intent=/^pi_[A-Za-z0-9]+$/;
export const appointmentPaymentFlow="practice-appointment-payment-v1";
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const write=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const table=(db,name)=>first(db,"SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name=?",name);
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const exists=async(db,name)=>Boolean((await table(db,name))?.present);
export const appointmentCheckoutEnabled=env=>Boolean(env.PRACTICE_DB&&env.BOOKING_LOCK&&env.STRIPE_BOOKING_MODE==="live"
 &&/^(?:sk|rk)_live_\S+$/.test(env.STRIPE_SECRET_KEY||"")&&/^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET||""));

const schema=`CREATE TABLE IF NOT EXISTS practice_appointment_checkouts(
 visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 operation TEXT NOT NULL UNIQUE, starts_at TEXT NOT NULL, email TEXT NOT NULL,
 amount_cents INTEGER NOT NULL, created_ms INTEGER NOT NULL,
 session_id TEXT UNIQUE, stripe_intent_id TEXT UNIQUE,
 status TEXT NOT NULL CHECK(status IN ('creating','open','expired','paid')),
 paid_at TEXT, refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK(refunded_cents>=0 AND refunded_cents<=amount_cents))`;
async function ensure(db){
 if(!await exists(db,"practice_appointment_checkouts"))await db.prepare(schema).run();
}
export async function readAppointmentCheckouts(db,clientId){
 if(!db||!await exists(db,"practice_appointment_checkouts"))return [];
 const q=await db.prepare("SELECT visit_id,status,starts_at,amount_cents,stripe_intent_id,paid_at,refunded_cents FROM practice_appointment_checkouts WHERE client_id=? ORDER BY created_ms DESC LIMIT 120").bind(clientId).all();
 return q.results||[];
}
export async function readAppointmentCheckout(db,id,client){
 if(!db||!await exists(db,"practice_appointment_checkouts"))return null;
 return first(db,"SELECT visit_id,status,starts_at,amount_cents,stripe_intent_id,paid_at,refunded_cents FROM practice_appointment_checkouts WHERE visit_id=? AND client_id=?",id,client);
}
const getCheckout=(db,id)=>first(db,"SELECT * FROM practice_appointment_checkouts WHERE visit_id=?",id);
export async function giftCoveredVisits(db,clientId){
 if(!await exists(db,"practice_gift_redemptions"))return new Set();
 const {results=[]}=await db.prepare(`SELECT g.booking_ref FROM practice_gift_redemptions g
 JOIN practice_manual_visits v ON v.id=g.booking_ref WHERE v.client_id=? AND g.state IN ('reserved','redeemed')`).bind(clientId).all();
 return new Set(results.map(r=>r.booking_ref));
}
const allowedVisit=v=>v?.state==="confirmed"&&!v.cancelled_at&&!v.package_id&&[60,90].includes(manualVisitMinutes(v));
const money=cents=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);

export async function appointmentCheckoutForm(req,v,existing,when,env,gift=false){
 if(!appointmentCheckoutEnabled(env)||!allowedVisit(v)||gift||!idPattern.test(v.id||"")||!idPattern.test(v.client_id||"")||existing?.status==="paid")return "";
 const proof=await signAdminForm(req,{action:"appointment-checkout",visitId:v.id,clientId:v.client_id,startsAt:v.starts_at,durationMinutes:manualVisitMinutes(v)});
 const pending=existing&&["creating","open"].includes(existing.status);
 const price=pending?existing.amount_cents:readInviteCash(v)?.cents;
 // No assumed price for staff bookings that could have been discounted or
 // settled outside Stripe. The owner must enter the actual outstanding amount.
 return `<form data-appointment-checkout method="post" target="_blank" rel="noopener" action="/admin/actions/appointment-checkout">
  <input type="hidden" name="proof" value="${esc(proof)}">
  <div><strong>Checkout with Stripe</strong><small>${esc(when(v.starts_at))} · ${manualVisitMinutes(v)} minutes</small></div>
  ${pending?`<strong>${esc(money(price))}</strong>`:`<label>Amount (USD)<input name="amount" type="number" min="0.50" max="3000" step="0.01" inputmode="decimal" required value="${price?(price/100).toFixed(2):""}" placeholder="0.00"></label>`}
  <button type="submit">${pending?"Resume Stripe checkout":"Open Stripe checkout"}</button>
  <small>${pending?"Check the existing checkout before starting another.":"Only use if no payment has already been collected."}</small>
 </form>`;
}
const failure=(error,status=409)=>({status,error});
const loadVisit=(db,id,clientId)=>first(db,`SELECT v.*,c.email FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
 WHERE v.id=? AND v.client_id=?`,id,clientId);
const matches=(s,c)=>stripeSession.test(s?.id||"")&&(!c.session_id||s.id===c.session_id)&&s.livemode===true&&s.mode==="payment"&&s.currency==="usd"&&s.amount_total===c.amount_cents&&s.metadata?.flow===appointmentPaymentFlow&&s.metadata?.visit===c.visit_id&&s.metadata?.operation===c.operation;
const hosted=s=>{
 try{const u=new URL(s?.url);return u.origin==="https://checkout.stripe.com"&&u.pathname.startsWith("/c/pay/")?u.href:null;}catch{return null;}
};
const piFor=s=>typeof s.payment_intent==="string"?s.payment_intent:s.payment_intent?.id;
async function recordSession(db,c,s,now){
 if(!matches(s,c))return false;
 const paid=s.status==="complete"&&s.payment_status==="paid"&&intent.test(piFor(s)||"");
 const expired=s.status==="expired"&&s.payment_status==="unpaid";
 if(!paid&&!expired&&!(s.status==="open"&&s.payment_status==="unpaid"))return false;
 await write(db,`UPDATE practice_appointment_checkouts SET session_id=?,status=?,
 stripe_intent_id=COALESCE(stripe_intent_id,?),paid_at=COALESCE(paid_at,?)
 WHERE visit_id=? AND operation=? AND status!='paid' AND (session_id IS NULL OR session_id=?)`,
 s.id,paid?"paid":expired?"expired":"open",paid?piFor(s):null,paid?new Date(now).toISOString():null,c.visit_id,c.operation,s.id);
 return true;
}
export async function acceptAppointmentCheckout(db,session,now=Date.now()){
 if(!db||!idPattern.test(session?.metadata?.visit||"")||!await exists(db,"practice_appointment_checkouts"))return false;
 const row=await getCheckout(db,session.metadata.visit);
 if(!row||!matches(session,row)||session.status!=="complete"||session.payment_status!=="paid"||!intent.test(piFor(session)||""))return false;
 return recordSession(db,row,session,now);
}
export async function recordAppointmentRefund(db,charge){
 const provider=piFor(charge||{});
 if(!db||charge?.livemode!==true||charge.currency!=="usd"||!intent.test(provider||"")||
  !Number.isSafeInteger(charge.amount_refunded)||charge.amount_refunded<0||!await exists(db,"practice_appointment_checkouts"))return;
 await write(db,`UPDATE practice_appointment_checkouts SET refunded_cents=MAX(refunded_cents,?)
  WHERE stripe_intent_id=? AND status='paid' AND amount_cents=? AND ?>=0 AND ?<=amount_cents`,
  charge.amount_refunded,provider,charge.amount,charge.amount_refunded,charge.amount_refunded);
}
export async function beginAppointmentCheckout(env,proof,amount,{stripe,origin,now=Date.now()}){
 if(!appointmentCheckoutEnabled(env))return failure("Stripe checkout is unavailable.",503);
 if(!idPattern.test(proof?.clientId||"")||!idPattern.test(proof?.visitId||""))return failure("Appointment not found.",404);
 const db=env.PRACTICE_DB,v=await loadVisit(db,proof.visitId,proof.clientId);
 if(!allowedVisit(v)||v.starts_at!==proof.startsAt||
   ((proof.durationMinutes!==undefined||v.appointment_duration_override)&&proof.durationMinutes!==manualVisitMinutes(v))||!/^\S+@[^\s@]+\.[^\s@]+$/.test(v.email||""))return failure("This appointment changed or isn’t eligible for Stripe checkout.");
 if(await pendingAppointmentType(db,v.id))return failure("An appointment type change is pending. Finish it before collecting payment.");
 if((await giftCoveredVisits(db,v.client_id)).has(v.id))return failure("This visit is covered by a gift card.");
 if(await exists(db,"practice_manual_schedule_actions")&&await first(db,"SELECT 1 AS pending FROM practice_manual_schedule_actions WHERE visit_id=? AND state='pending' LIMIT 1",v.id))return failure("An appointment change is pending. Finish it before collecting payment.");
 await ensure(db);
 let c=await getCheckout(db,v.id);
 const value=usdToCents(amount),validAmount=Number.isSafeInteger(value)&&value>=50&&value<=300000;
 if(c?.status==="paid")return failure("A Stripe payment is already recorded for this appointment.");
 if(c?.session_id&&c.status==="open"){
  const s=await stripe(env,"checkout/sessions/"+c.session_id);
  if(!matches(s,c)||!await recordSession(db,c,s,now))return failure("Couldn’t verify the existing checkout. Check Stripe before starting another.");
  if(s.status==="complete")return failure("A Stripe payment is already recorded for this appointment.");
  if(s.status==="open"){
   if(c.starts_at!==v.starts_at||c.email!==v.email)return failure("An earlier checkout has different details. Close it in Stripe before trying again.");
   return hosted(s)?{status:303,url:hosted(s)}:failure("The existing checkout isn’t available. Check Stripe.");
  }
  c=await getCheckout(db,v.id);
 }
 if(!c||c.status==="expired"){
  const total=validAmount?value:c?.status==="expired"&&!amount?c.amount_cents:null;
  if(!Number.isSafeInteger(total)||total<50||total>300000)return failure("Enter the amount to collect, from $0.50 to $3,000.",400);
  const operation=crypto.randomUUID();
  const r=await write(db,`INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,status)
   VALUES(?,?,?,?,?,?,?,'creating')
   ON CONFLICT(visit_id) DO UPDATE SET operation=excluded.operation,starts_at=excluded.starts_at,email=excluded.email,
   amount_cents=excluded.amount_cents,created_ms=excluded.created_ms,status='creating',session_id=NULL
   WHERE practice_appointment_checkouts.status='expired'`,v.id,v.client_id,operation,v.starts_at,v.email,total,now);
  if(r.meta?.changes!==1)return failure("A checkout already exists. Reopen the appointment.");
  c=await getCheckout(db,v.id);
 }
 if(c?.status!=="creating"||c.starts_at!==v.starts_at||c.email!==v.email||(validAmount&&value!==c.amount_cents)||now-c.created_ms>=20*3600000)
  return failure("This checkout needs review. Check Stripe before starting another.");
 const back=origin+"/admin/clients/"+encodeURIComponent(v.client_id)+"?tab=appointments";
 // One stable expiry and key for retries; if creation is ambiguous never mint a
 // second payable session outside Stripe's idempotency retention.
 const s=await stripe(env,"checkout/sessions",{
  mode:"payment",customer_email:v.email,"payment_method_types[0]":"card",
  "line_items[0][price_data][currency]":"usd","line_items[0][price_data][unit_amount]":c.amount_cents,
  "line_items[0][price_data][product_data][name]":"Appointment payment",
  "line_items[0][quantity]":1,"metadata[flow]":appointmentPaymentFlow,"metadata[visit]":v.id,
  "metadata[operation]":c.operation,expires_at:Math.floor(c.created_ms/1000)+1920,
  success_url:origin+"/admin/appointment-payment?session_id={CHECKOUT_SESSION_ID}",cancel_url:back
 },"POST","practice-appointment-payment-"+c.operation);
 if(!await recordSession(db,c,s,now)||!hosted(s)||s.status!=="open")return failure("Couldn’t verify Stripe checkout. Check Stripe before trying again.");
 return {status:303,url:hosted(s)};
}
export async function appointmentCheckoutStatus(env,sessionId,stripe,now=Date.now()){
 const db=env.PRACTICE_DB;
 if(!db||!stripeSession.test(sessionId||"")||!await exists(db,"practice_appointment_checkouts"))return null;
 const c=await first(db,"SELECT * FROM practice_appointment_checkouts WHERE session_id=?",sessionId);
 if(!c)return null;
 if(c.status==="paid")return c;
 // A signed webhook is authoritative, and the owner return can also reconcile
 // directly from Stripe even if the webhook hasn't reached us yet.
 const s=await stripe(env,"checkout/sessions/"+sessionId);
 if(!await recordSession(db,c,s,now))return null;
 return getCheckout(db,c.visit_id);
}
export async function closeUnpaidAppointmentCheckout(env,visitId,stripe,now=Date.now()){
 const db=env.PRACTICE_DB;
 if(!db||!await exists(db,"practice_appointment_checkouts"))return true;
 const c=await getCheckout(db,visitId);
 if(!c||c.status==="paid"||c.status==="expired")return true;
 if(!c.session_id)return false;
 let s=await stripe(env,"checkout/sessions/"+c.session_id);
 if(!matches(s,c))return false;
 if(s.status==="open"&&s.payment_status==="unpaid")s=await stripe(env,"checkout/sessions/"+c.session_id+"/expire",{});
 return await recordSession(db,c,s,now)&&(s.status==="expired"||s.status==="complete"&&s.payment_status==="paid");
}
