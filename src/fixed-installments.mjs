import {SHORT_TERMS} from "./short-booking.mjs";
// Stripe's cancellation is configured on the schedule itself, never as a delayed app job.
export const INSTALLMENT_PLANS=Object.freeze({
 "short-6-3":Object.freeze({count:3,cents:35000,sessions:6}),
 "6-2":Object.freeze({count:2,cents:64500,sessions:6}),
 "6-3":Object.freeze({count:3,cents:45000,sessions:6}),
 "12-2":Object.freeze({count:2,cents:123000,sessions:12}),
 "12-3":Object.freeze({count:3,cents:86000,sessions:12}),
});
export const installmentPlan=id=>Object.hasOwn(INSTALLMENT_PLANS,id||"");
export const STRIPE_SCHEDULE_API_VERSION="2026-11-18.endive";
export const TERMS_VERSION="fixed-monthly-v1";
export const NEW_TERMS="fixed-monthly-v2";
export const TWELVE_TERMS="fixed-monthly-v3";
const TWELVE_CURRENT=Object.freeze({count:3,cents:100000,sessions:12});
const NEW_PLANS=Object.freeze({
 "6-3":Object.freeze({count:3,cents:50000,sessions:6}),
 "12-3":Object.freeze({count:3,cents:85000,sessions:12}),
});
export const installmentSpec=(plan,terms=TERMS_VERSION)=>plan==="short-6-3"?(terms===SHORT_TERMS?INSTALLMENT_PLANS[plan]:undefined):terms===TWELVE_TERMS?(plan==="12-3"?TWELVE_CURRENT:undefined):terms===NEW_TERMS?NEW_PLANS[plan]:terms===TERMS_VERSION?INSTALLMENT_PLANS[plan]:undefined;
const id=(x,prefix)=>typeof x==="string"&&x.startsWith(prefix)&&/^[A-Za-z0-9_]{5,150}$/.test(x);
const linkedId=x=>typeof x==="string"?x:x?.id;
const check=(ok,code)=>{if(!ok)throw new Error(code);};
const money=cents=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
export function installmentDisclosure(plan,terms){
 const p=installmentSpec(plan,terms);check(p,"unknown_installment_plan");
 return `${p.count} monthly payments of ${money(p.cents)} (${money(p.cents*p.count)} total). Pay the first installment today and authorize automatic monthly payments on this card for the remaining ${p.count-1}. Billing stops after payment ${p.count}; no automatic renewal.`;
}
export function monthAfter(ts,count=1){
 check(Number.isInteger(ts)&&ts>0&&Number.isInteger(count)&&count>0,"bad_billing_date");
 const d=new Date(ts*1000), day=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+count);
 const end=new Date(d);end.setUTCMonth(end.getUTCMonth()+1,0);
 d.setUTCDate(Math.min(day,end.getUTCDate()));
 return Math.floor(d.getTime()/1000);
}
export function installmentCheckout({plan,price,terms=TERMS_VERSION}){
 const p=installmentSpec(plan,terms);
 check(p&&id(linkedId(price?.product),"prod_"),"invalid_installment_product");
 return {
  mode:"payment", customer_creation:"always",
  "line_items[0][price_data][currency]":"usd",
  "line_items[0][price_data][product]":linkedId(price.product),
  "line_items[0][price_data][unit_amount]":String(p.cents),
  "line_items[0][quantity]":"1",
  "payment_intent_data[setup_future_usage]":"off_session",
  "metadata[installment_terms]":terms,
  "metadata[installment_price]":price.id,
 };
}
export function assertPaidInstallment(session,payment,{plan,priceId,live,terms=TERMS_VERSION,extraCents=0}){
 const p=installmentSpec(plan,terms);
 const customer=linkedId(session.customer), paymentMethod=linkedId(payment.payment_method);
 check(p&&Number.isSafeInteger(extraCents)&&extraCents>=0&&id(priceId,"price_")&&session.metadata?.installment_terms===terms&&session.metadata?.installment_price===priceId
   &&session.livemode===live&&session.payment_status==="paid"&&session.status==="complete"&&session.mode==="payment"
   &&session.currency==="usd"&&session.amount_total===p.cents+extraCents&&id(customer,"cus_")
   &&id(paymentMethod,"pm_")&&id(payment.id,"pi_")&&linkedId(session.payment_intent)===payment.id
   &&payment.livemode===live&&payment.status==="succeeded"&&payment.currency==="usd"
   &&payment.amount_received===p.cents+extraCents&&linkedId(payment.customer)===customer
   &&payment.setup_future_usage==="off_session","invalid_first_installment");
 return {customer,paymentMethod,firstPaidAt:payment.created};
}
export function fixedScheduleParams({plan,priceId,customer,paymentMethod,start,sessionId,terms=TERMS_VERSION}){
 const p=installmentSpec(plan,terms);
 check(p&&id(priceId,"price_")&&id(customer,"cus_")&&id(paymentMethod,"pm_")
   &&(id(sessionId,"cs_")||id(sessionId,"pi_"))&&Number.isInteger(start)&&start>0,"invalid_schedule_input");
 return {
  customer,start_date:String(start),end_behavior:"cancel",
  "default_settings[collection_method]":"charge_automatically",
  "default_settings[default_payment_method]":paymentMethod,
  "phases[0][items][0][price]":priceId,"phases[0][items][0][quantity]":"1",
  "phases[0][duration][interval]":"month","phases[0][duration][interval_count]":String(p.count-1),
  "phases[0][proration_behavior]":"none",
  "metadata[booking_checkout_session]":sessionId,"metadata[booking_installment_plan]":plan,
  "phases[0][metadata][booking_checkout_session]":sessionId,
  "phases[0][metadata][booking_installment_plan]":plan,
 };
}
export function validFixedSchedule(s,{plan,priceId,customer,paymentMethod,start,sessionId,live,terms=TERMS_VERSION}){
 const p=installmentSpec(plan,terms),phase=s?.phases?.[0], item=phase?.items?.[0];
 return Boolean(p&&id(s?.id,"sub_sched_")&&s.livemode===live&&s.end_behavior==="cancel"&&linkedId(s.customer)===customer
   &&s.metadata?.booking_checkout_session===sessionId&&s.metadata?.booking_installment_plan===plan
   &&linkedId(s.default_settings?.default_payment_method)===paymentMethod
   &&s.default_settings?.collection_method==="charge_automatically"&&s.phases?.length===1
   &&phase.start_date===start&&phase.end_date===monthAfter(start,p.count-1)
   &&phase.items?.length===1&&linkedId(item.price)===priceId&&item.quantity===1&&phase.proration_behavior==="none");
}
// A durable claim prevents automatic recreation after Stripe may have pruned its
// idempotency cache. The aim is to fail closed, not create a second schedule.
export async function ensureInstallmentSchedule({db,transport,session,bookingId,plan,priceId,terms=TERMS_VERSION,now=Math.floor(Date.now()/1000),live,extraCents=0}){
 const piId=linkedId(session.payment_intent);
 check(id(piId,"pi_"),"missing_installment_payment");
 const payment=await transport("payment_intents/"+piId);
 const {customer,paymentMethod,firstPaidAt}=assertPaidInstallment(session,payment,{plan,priceId,live,terms,extraCents});
 const start=monthAfter(firstPaidAt);
 // The existing ledger schema accepts 6-3. Checkout ID, Stripe price and the separately verified purchase identify the short plan.
 const storedPlan=plan==="short-6-3"?"6-3":plan;
 await db.prepare(`INSERT INTO practice_fixed_installments
 (checkout_session_id,stripe_payment_intent_id,booking_id,plan,stripe_price_id,stripe_customer_id,first_due_at,creating_since)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(checkout_session_id) DO NOTHING`).bind(session.id,piId,bookingId,storedPlan,priceId,customer,start,now).run();
 const read=()=>db.prepare("SELECT * FROM practice_fixed_installments WHERE checkout_session_id=?").bind(session.id).first();
 const record=await read();
 check(record?.stripe_payment_intent_id===piId&&record.booking_id===bookingId&&record.plan===storedPlan&&record.stripe_price_id===priceId
   &&record.stripe_customer_id===customer&&record.first_due_at===start,"installment_claim_mismatch");
 if(record.state==="scheduled"&&record.schedule_id)return record.schedule_id;
 check(record.state==="pending","installment_needs_review");
 if(now-record.creating_since>=20*3600||start<=now){
   await db.prepare("UPDATE practice_fixed_installments SET state='needs_review' WHERE checkout_session_id=? AND state='pending'").bind(session.id).run();
   throw new Error("installment_needs_review");
 }
 const spec={plan,priceId,terms,customer,paymentMethod,start,sessionId:session.id,live};
 const schedule=await transport("subscription_schedules",fixedScheduleParams(spec),"POST","fixed-package:"+session.id,STRIPE_SCHEDULE_API_VERSION);
 if(!validFixedSchedule(schedule,spec)){
   // Preserve any returned schedule reference for manual review without recreating or guessing.
   await db.prepare("UPDATE practice_fixed_installments SET state='needs_review',schedule_id=? WHERE checkout_session_id=? AND state='pending'")
     .bind(id(schedule?.id,"sub_sched_")?schedule.id:null,session.id).run();
   throw new Error("installment_schedule_unverified");
 }
 await db.prepare("UPDATE practice_fixed_installments SET state='scheduled',schedule_id=? WHERE checkout_session_id=? AND state='pending'")
   .bind(schedule.id,session.id).run();
 const saved=await read();check(saved?.state==="scheduled"&&saved.schedule_id===schedule.id,"installment_save_unverified");
 return saved.schedule_id;
}
