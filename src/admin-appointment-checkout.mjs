import {pendingAppointmentType} from "./admin-appointment-type.mjs";
import {readInviteCash,manualVisitMinutes} from "./invite-cash.mjs";
import {signAdminForm,usdToCents} from "./admin-action-forms.mjs";

const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
const stripeSession=/^cs_live_[A-Za-z0-9]+$/;
const intent=/^pi_[A-Za-z0-9]+$/;
const stripeCustomer=/^cus_[A-Za-z0-9]+$/;
const priceOptions=Object.freeze({
 "promo-60":{minutes:60,cents:7500,kind:"Promo"},
 "promo-90":{minutes:90,cents:15000,kind:"Promo"},
 "regular-60":{minutes:60,cents:17500,kind:"Regular"},
 "regular-90":{minutes:90,cents:25000,kind:"Regular"}
});
const storedUpgrade=c=>Object.values(priceOptions).some(p=>p.minutes===c?.upgrade_minutes&&p.cents===c.amount_cents);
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
 upgrade_minutes INTEGER CHECK(upgrade_minutes IN (60,90)), checkout_customer TEXT,
 paid_at TEXT, refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK(refunded_cents>=0 AND refunded_cents<=amount_cents))`;
export const ensureAppointmentCheckouts=db=>ensure(db);
// One statement for a caller's transaction: this visit was paid outside its own Checkout page.
export const settledAppointmentPayment=(db,{visitId,operation,cents,createdMs,sessionId,intent,paidAt})=>db.prepare(`INSERT INTO practice_appointment_checkouts
 (visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,session_id,stripe_intent_id,status,paid_at)
 SELECT v.id,v.client_id,?,v.starts_at,c.email,?,?,?,?,'paid',? FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id WHERE v.id=?
 ON CONFLICT(visit_id) DO UPDATE SET operation=excluded.operation,starts_at=excluded.starts_at,email=excluded.email,amount_cents=excluded.amount_cents,
 created_ms=excluded.created_ms,session_id=excluded.session_id,stripe_intent_id=excluded.stripe_intent_id,upgrade_minutes=NULL,checkout_customer=NULL,status='paid',paid_at=excluded.paid_at
 WHERE practice_appointment_checkouts.status='expired'`).bind(operation,cents,createdMs,sessionId,intent,paidAt,visitId);
async function ensure(db){
 if(!await exists(db,"practice_appointment_checkouts"))await db.prepare(schema).run();
 const col=async name=>(await db.prepare("PRAGMA table_info(practice_appointment_checkouts)").all()).results?.some(r=>r.name===name);
 for(const [name,type] of [["upgrade_minutes","INTEGER CHECK(upgrade_minutes IN (60,90))"],["checkout_customer","TEXT"]]){
  if(!await col(name))try{await db.prepare("ALTER TABLE practice_appointment_checkouts ADD COLUMN "+name+" "+type).run();}catch(e){if(!await col(name))throw e;}
 }
}
export async function readAppointmentCheckouts(db,clientId){
 if(!db||!await exists(db,"practice_appointment_checkouts"))return [];
 const q=await db.prepare("SELECT visit_id,operation,status,starts_at,amount_cents,stripe_intent_id,paid_at,refunded_cents FROM practice_appointment_checkouts WHERE client_id=? ORDER BY created_ms DESC LIMIT 120").bind(clientId).all();
 return q.results||[];
}
export async function readAppointmentCheckout(db,id,client){
 if(!db||!await exists(db,"practice_appointment_checkouts"))return null;
 return first(db,"SELECT * FROM practice_appointment_checkouts WHERE visit_id=? AND client_id=?",id,client);
}
const getCheckout=(db,id)=>first(db,"SELECT * FROM practice_appointment_checkouts WHERE visit_id=?",id);
export async function giftCoveredVisits(db,clientId){
 if(!await exists(db,"practice_gift_redemptions"))return new Set();
 const {results=[]}=await db.prepare(`SELECT g.booking_ref FROM practice_gift_redemptions g
 JOIN practice_manual_visits v ON v.id=g.booking_ref WHERE v.client_id=? AND g.state IN ('reserved','redeemed')`).bind(clientId).all();
 return new Set(results.map(r=>r.booking_ref));
}
const allowedVisit=v=>v?.state==="confirmed"&&!v.cancelled_at&&!v.package_id&&[30,60,90].includes(manualVisitMinutes(v));
const money=cents=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);

export async function appointmentCheckoutForm(req,v,existing,when,env,gift=false){
 if(!appointmentCheckoutEnabled(env)||!allowedVisit(v)||gift||!idPattern.test(v.id||"")||!idPattern.test(v.client_id||"")||existing?.status==="paid")return "";
 const proof=await signAdminForm(req,{action:"appointment-checkout",visitId:v.id,clientId:v.client_id,startsAt:v.starts_at,durationMinutes:manualVisitMinutes(v)});
 const pending=existing&&["creating","open"].includes(existing.status);
 const upgrade=manualVisitMinutes(v)===30;
 const price=pending?existing.amount_cents:readInviteCash(v)?.cents;
 const choices=Object.entries(priceOptions).filter(([,p])=>upgrade||p.minutes===manualVisitMinutes(v))
  .map(([key,p])=>'<option value="'+key+'">'+p.minutes+' min · '+p.kind+' '+money(p.cents).replace(/\.00$/,"")+'</option>').join("");
 const choice='<label>'+(upgrade?"Paid session":"Rate")+'<select name="offer"'+(upgrade?' required':'')+'><option value="">'+(upgrade?"Choose a paid session":"Custom amount")+'</option>'+choices+'</select></label>';
 // No assumed price for staff bookings that could have been discounted or
 // settled outside Stripe. The owner must enter the actual outstanding amount.
 return `<form data-appointment-checkout method="post" target="_top" action="/admin/actions/appointment-checkout">
  <input type="hidden" name="proof" value="${esc(proof)}">
  <div><strong>${upgrade?"Upgrade &amp; Pay":"Checkout with Stripe"}</strong><small>${esc(when(v.starts_at))} · ${manualVisitMinutes(v)} minutes</small></div>
  ${pending?`<strong>${esc(money(price))}</strong>`:upgrade?choice:`${choice}<label>Custom amount (USD)<input name="amount" type="number" min="0.50" max="3000" step="0.01" inputmode="decimal" value="${price?(price/100).toFixed(2):""}" placeholder="0.00"></label>`}
  <button type="submit">${pending?"Resume Stripe checkout":upgrade?"Upgrade &amp; Pay":"Open Stripe checkout"}</button>${pending?'<button name="do" value="restart">Start over</button>':""}
  <small>${pending?"Start over closes this checkout so you can choose a different amount.":upgrade?"Collect payment for a separate session. This does not change the free appointment or book a new time.":"Only use if no payment has already been collected."} Use an eligible saved card or enter a new card in Stripe, with the client’s approval.</small>
 </form>`;
}
const failure=(error,status=409)=>({status,error});
const loadVisit=(db,id,clientId)=>first(db,`SELECT v.*,c.email FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
 WHERE v.id=? AND v.client_id=?`,id,clientId);
const matches=(s,c)=>stripeSession.test(s?.id||"")&&(!c.session_id||s.id===c.session_id)&&s.livemode===true&&s.mode==="payment"&&s.currency==="usd"&&s.amount_total===c.amount_cents&&s.metadata?.flow===appointmentPaymentFlow&&s.metadata?.visit===c.visit_id&&s.metadata?.operation===c.operation;
// Stripe owns the path and has changed it before; only the host is ours to check.
export const stripeCheckoutUrl=url=>{
 try{const u=new URL(url);if(u.origin==="https://checkout.stripe.com"&&!u.username&&!u.password)return u.href;}catch{}
 return null;
};
const hosted=s=>stripeCheckoutUrl(s?.url);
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
// Use only a Customer linked to this exact client by a verified paid Checkout.
// Keep Stripe's default consent-based saved-card redisplay.
async function existingStripeCustomer(env,db,visit,stripe){
 const observed=await db.prepare(`SELECT session_id FROM (
  SELECT session_id,paid_at AS completed FROM practice_appointment_checkouts
   WHERE client_id=? AND email=? AND status='paid' AND session_id IS NOT NULL
  UNION ALL
  SELECT p.stripe_session_id AS session_id,p.created_at AS completed FROM purchases p
   JOIN practice_bookings b ON b.purchase_id=p.id AND b.client_id=p.client_id
   JOIN practice_payments pay ON pay.booking_id=b.id WHERE p.client_id=?
 ) ORDER BY completed DESC LIMIT 3`).bind(visit.client_id,visit.email,visit.client_id).all();
 const candidates=new Set();
 for(const {session_id:id} of observed.results||[]){
  if(!stripeSession.test(id))continue;
  try{
   const s=await stripe(env,"checkout/sessions/"+id);
   const customer=typeof s.customer==="string"?s.customer:s.customer?.id;
   if(s.id===id&&s.livemode===true&&s.status==="complete"&&s.payment_status==="paid"&&
     stripeCustomer.test(customer||"")&&s.customer_details?.email?.toLowerCase()===visit.email.toLowerCase())candidates.add(customer);
  }catch{}
 }
 if(candidates.size!==1)return null;
 const [id]=candidates;
 try{
  const c=await stripe(env,"customers/"+id);
  return c?.id===id&&c.livemode===true&&!c.deleted&&c.email?.toLowerCase()===visit.email.toLowerCase()?id:null;
 }catch{return null;}
}
export async function beginAppointmentCheckout(env,proof,amount,{stripe,origin,offer,now=Date.now()}){
 if(!appointmentCheckoutEnabled(env))return failure("Stripe checkout is unavailable.",503);
 if(!idPattern.test(proof?.clientId||"")||!idPattern.test(proof?.visitId||""))return failure("Appointment not found.",404);
 const db=env.PRACTICE_DB,v=await loadVisit(db,proof.visitId,proof.clientId);
 if(!allowedVisit(v)||v.starts_at!==proof.startsAt||
   ((proof.durationMinutes!==undefined||v.appointment_duration_override)&&proof.durationMinutes!==manualVisitMinutes(v))||!/^\S+@[^\s@]+\.[^\s@]+$/.test(v.email||""))return failure("This appointment changed or isn’t eligible for Stripe checkout.");
 if(await pendingAppointmentType(db,v.id))return failure("An appointment type change is pending. Finish it before collecting payment.");
 if((await giftCoveredVisits(db,v.client_id)).has(v.id))return failure("This visit is covered by a gift card.");
 if(await exists(db,"practice_manual_schedule_actions")&&await first(db,"SELECT 1 AS pending FROM practice_manual_schedule_actions WHERE visit_id=? AND state='pending' LIMIT 1",v.id))return failure("An appointment change is pending. Finish it before collecting payment.");
 if(await exists(db,"practice_plan_sales")&&await first(db,"SELECT 1 AS active FROM practice_plan_sales WHERE visit_id=? AND status IN ('creating','open') LIMIT 1",v.id))return failure("Another checkout is open for this visit. Reopen the appointment to finish it.");
 await ensure(db);
 let c=await getCheckout(db,v.id);
 const visitLength=manualVisitMinutes(v),introductory=visitLength===30,chosen=Object.hasOwn(priceOptions,offer||"")?priceOptions[offer]:null;
 if(offer&&(!chosen||!introductory&&chosen.minutes!==visitLength))return failure("Choose a rate for this appointment type.",400);
 const value=chosen?.cents??(introductory?null:usdToCents(amount)),validAmount=Number.isSafeInteger(value)&&value>=50&&value<=300000;
 if(c?.status==="paid")return failure("A Stripe payment is already recorded for this appointment.");
 if(c?.session_id&&c.status==="open"){
  const s=await stripe(env,"checkout/sessions/"+c.session_id);
  if(!matches(s,c)||!await recordSession(db,c,s,now))return failure("Couldn’t verify the existing checkout. Check Stripe before starting another.");
  if(s.status==="complete")return failure("A Stripe payment is already recorded for this appointment.");
  if(s.status==="open"){
   if((introductory&&!storedUpgrade(c))||(validAmount&&value!==c.amount_cents))return failure("A different checkout is already open. Reopen the appointment to resume it.");
   if(c.starts_at!==v.starts_at||c.email!==v.email)return failure("An earlier checkout has different details. Close it in Stripe before trying again.");
   return hosted(s)?{status:303,url:hosted(s),amountCents:c.amount_cents,upgradeMinutes:c.upgrade_minutes}:failure("The existing checkout isn’t available. Check Stripe.");
  }
  c=await getCheckout(db,v.id);
 }
 if(!c||c.status==="expired"){
  const expired=c?.status==="expired";
  const minutes=introductory?(chosen?.minutes??(expired&&storedUpgrade(c)?c.upgrade_minutes:null)):null;
  if(introductory&&!minutes)return failure("Choose a 60-minute or 90-minute session to purchase.",400);
  const total=validAmount?value:expired&&!amount?c.amount_cents:null;
  if(!Number.isSafeInteger(total)||total<50||total>300000)return failure("Enter the amount to collect, from $0.50 to $3,000.",400);
  const operation=crypto.randomUUID(),customer=await existingStripeCustomer(env,db,v,stripe)||"new";
  const r=await write(db,`INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,upgrade_minutes,checkout_customer,status)
   VALUES(?,?,?,?,?,?,?,?,?,'creating')
   ON CONFLICT(visit_id) DO UPDATE SET operation=excluded.operation,starts_at=excluded.starts_at,email=excluded.email,
   amount_cents=excluded.amount_cents,created_ms=excluded.created_ms,upgrade_minutes=excluded.upgrade_minutes,checkout_customer=excluded.checkout_customer,status='creating',session_id=NULL
   WHERE practice_appointment_checkouts.status='expired'`,v.id,v.client_id,operation,v.starts_at,v.email,total,now,minutes,customer);
  if(r.meta?.changes!==1)return failure("A checkout already exists. Reopen the appointment.");
  c=await getCheckout(db,v.id);
 }
 if(c?.status!=="creating"||(introductory?(!storedUpgrade(c)||chosen&&chosen.minutes!==c.upgrade_minutes):c.upgrade_minutes!=null)||c.starts_at!==v.starts_at||c.email!==v.email||(validAmount&&value!==c.amount_cents)||now-c.created_ms>=20*3600000)
  return failure("This checkout needs review. Check Stripe before starting another.");
 const back=origin+"/admin/clients/"+encodeURIComponent(v.client_id)+(c.checkout_customer?"?appointment="+encodeURIComponent(v.id):"?tab=appointments");
 const customerFields=c.checkout_customer==="new"?{customer_email:v.email,customer_creation:"always","saved_payment_method_options[payment_method_save]":"enabled"}:
  stripeCustomer.test(c.checkout_customer||"")?{customer:c.checkout_customer,"saved_payment_method_options[payment_method_save]":"enabled"}:{customer_email:v.email};
 // One stable expiry and key for retries; if creation is ambiguous never mint a
 // second payable session outside Stripe's idempotency retention.
 const s=await stripe(env,"checkout/sessions",{
  mode:"payment",...customerFields,"payment_method_types[0]":"card",
  "line_items[0][price_data][currency]":"usd","line_items[0][price_data][unit_amount]":c.amount_cents,
  "line_items[0][price_data][product_data][name]":c.upgrade_minutes?c.upgrade_minutes+"-minute massage":"Appointment payment",
  "line_items[0][quantity]":1,"metadata[flow]":appointmentPaymentFlow,"metadata[visit]":v.id,
  "metadata[operation]":c.operation,expires_at:Math.floor(c.created_ms/1000)+1920,
  success_url:origin+"/admin/appointment-payment?session_id={CHECKOUT_SESSION_ID}",cancel_url:back
 },"POST","practice-appointment-payment-"+c.operation);
 if(!await recordSession(db,c,s,now)||!hosted(s)||s.status!=="open")return failure("Couldn’t verify Stripe checkout. Check Stripe before trying again.");
 return {status:303,url:hosted(s),amountCents:c.amount_cents,upgradeMinutes:c.upgrade_minutes};
}
// Cash has no Stripe record, so its operation says so. Everything that reads a
// paid visit then sees it without a second payments table.
const cashPrefix="cash:";
export const isCashPayment=c=>String(c?.operation||"").startsWith(cashPrefix);
export const cashPaymentScope="appointment-cash",cashUndoScope="appointment-cash-undo";
export async function cashPaymentForm(req,v,existing,gift,form){
 if(!allowedVisit(v)||gift)return "";
 const fields={visitId:v.id,clientId:v.client_id,startsAt:v.starts_at};
 if(existing?.status==="paid")return isCashPayment(existing)
  ?'<div class="visit-cash">'+form(cashUndoScope,await signAdminForm(req,{action:cashUndoScope,...fields,operation:existing.operation}),'<button class="visit-cash-undo">Undo cash payment</button>')+"</div>":"";
 const due=readInviteCash(v)?.cents;
 return '<div class="visit-cash">'+form(cashPaymentScope,await signAdminForm(req,{action:cashPaymentScope,...fields}),
  '<label>Cash received (USD)<input name="amount" type="number" min="0.50" max="3000" step="0.01" inputmode="decimal" required value="'+(due?(due/100).toFixed(2):"")+'" placeholder="0.00"></label><button>Paid in cash</button>')+"</div>";
}
export async function recordCashPayment(env,proof,amount,{stripe,now=Date.now()}){
 const db=env.PRACTICE_DB,cents=usdToCents(amount);
 if(!Number.isSafeInteger(cents)||cents<50||cents>300000)return failure("Enter the cash received, from $0.50 to $3,000.",400);
 const v=await loadVisit(db,proof.visitId,proof.clientId);
 if(!allowedVisit(v)||v.starts_at!==proof.startsAt)return failure("This appointment changed. Reopen it before recording cash.");
 if(await pendingAppointmentType(db,v.id))return failure("An appointment type change is pending. Finish it before recording cash.");
 if((await giftCoveredVisits(db,v.client_id)).has(v.id))return failure("This visit is covered by a gift card.");
 if(await exists(db,"practice_plan_sales")&&await first(db,"SELECT 1 AS active FROM practice_plan_sales WHERE visit_id=? AND status IN ('creating','open') LIMIT 1",v.id))return failure("A card checkout is open for this visit. Finish it or start over before recording cash.");
 await ensure(db);
 // A card link left open could still be paid, so it has to close first.
 if(!await closeUnpaidAppointmentCheckout(env,v.id,stripe,now))return failure("An earlier card checkout for this visit needs review in Stripe before recording cash.");
 // A free visit that was upgraded in person counts the same as a paid upgrade by card.
 const minutes=manualVisitMinutes(v)===30?Object.values(priceOptions).find(p=>p.cents===cents)?.minutes??null:null;
 const r=await write(db,`INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,upgrade_minutes,status,paid_at)
  VALUES(?,?,?,?,?,?,?,?,'paid',?)
  ON CONFLICT(visit_id) DO UPDATE SET operation=excluded.operation,starts_at=excluded.starts_at,email=excluded.email,amount_cents=excluded.amount_cents,
  created_ms=excluded.created_ms,upgrade_minutes=excluded.upgrade_minutes,checkout_customer=NULL,session_id=NULL,stripe_intent_id=NULL,status='paid',paid_at=excluded.paid_at
  WHERE practice_appointment_checkouts.status='expired'`,v.id,v.client_id,cashPrefix+crypto.randomUUID(),v.starts_at,v.email||"",cents,now,minutes,new Date(now).toISOString());
 if(r.meta?.changes===1)return {ok:true};
 const saved=await getCheckout(db,v.id);
 // A double tap is the same payment, not an error.
 return isCashPayment(saved)&&saved.amount_cents===cents?{ok:true}:failure("A payment is already recorded for this appointment.");
}
export async function undoCashPayment(db,proof){
 if(!String(proof.operation||"").startsWith(cashPrefix))return failure("That cash payment isn’t available.",404);
 const r=await write(db,"DELETE FROM practice_appointment_checkouts WHERE visit_id=? AND client_id=? AND operation=? AND status='paid' AND stripe_intent_id IS NULL",proof.visitId,proof.clientId,proof.operation);
 return r.meta?.changes===1?{ok:true}:failure("That cash payment was already removed or changed.");
}
// For the dashboard's cash total, which otherwise only knows Stripe's ledger.
export async function readCashPayments(db){
 if(!await exists(db,"practice_appointment_checkouts"))return [];
 const {results=[]}=await db.prepare("SELECT operation,amount_cents,paid_at FROM practice_appointment_checkouts WHERE status='paid' AND operation LIKE 'cash:%'").all();
 return results.map(r=>({id:r.operation,status:"verified",currency:"usd",amountCents:r.amount_cents,at:r.paid_at}));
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
