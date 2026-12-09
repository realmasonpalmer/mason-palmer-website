import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {INSTALLMENT_PLANS,installmentCheckout,installmentDisclosure,monthAfter,ensureInstallmentSchedule,fixedScheduleParams,validFixedSchedule,TERMS_VERSION,NEW_TERMS,TWELVE_TERMS,installmentSpec} from "../src/fixed-installments.mjs";
import {SHORT_TERMS} from "../src/short-booking.mjs";
const ts=s=>Date.parse(s)/1000;
const paidAt=ts("2028-01-31T19:00:00Z");
const customer="cus_sample", paymentMethod="pm_sample", priceId="price_sample", sessionId="cs_test_sample";
const spec=plan=>({plan,priceId,customer,paymentMethod,start:monthAfter(paidAt),sessionId,live:false});
function providerSchedule(x){
 return {id:"sub_sched_sample",livemode:x.live,customer:x.customer,end_behavior:"cancel",
  metadata:{booking_checkout_session:x.sessionId,booking_installment_plan:x.plan},
  default_settings:{default_payment_method:x.paymentMethod,collection_method:"charge_automatically"},
  phases:[{start_date:x.start,end_date:monthAfter(x.start,INSTALLMENT_PLANS[x.plan].count-1),proration_behavior:"none",items:[{price:x.priceId,quantity:1}]}]};
}
test("all displayed plans use a one-time first payment and only one or two Stripe billing cycles",()=>{
 const matrix={"6-2":[64500,129000],"6-3":[45000,135000],"12-2":[123000,246000],"12-3":[86000,258000]};
 for(const [plan,[cents,total]] of Object.entries(matrix)){
   const x=spec(plan), fields=installmentCheckout({plan,price:{id:priceId,product:"prod_sample"}});
   assert.equal(fields.mode,"payment");
   assert.equal(fields["line_items[0][price_data][unit_amount]"],String(cents));
   assert.equal(fields["payment_intent_data[setup_future_usage]"],"off_session");
   assert.equal(fields["metadata[installment_terms]"],TERMS_VERSION);
   assert.match(installmentDisclosure(plan),new RegExp(new Intl.NumberFormat("en-US").format(total/100).replace(",","[,]" )));
   const schedule=fixedScheduleParams(x);
   assert.equal(schedule.end_behavior,"cancel");
   assert.equal(schedule["phases[0][duration][interval_count]"],String(INSTALLMENT_PLANS[plan].count-1));
   assert.equal(schedule["phases[0][duration][interval]"],"month");
   const response=providerSchedule(x);
   assert.equal(validFixedSchedule(response,x),true);
   assert.equal(validFixedSchedule({...response,end_behavior:"release"},x),false);
   assert.equal(validFixedSchedule({...response,livemode:true},x),false);
   assert.equal(validFixedSchedule({...response,phases:[{...response.phases[0],end_date:monthAfter(x.start,4)}]},x),false);
 }
 assert.equal(new Date(monthAfter(paidAt)*1000).toISOString(),"2028-02-29T19:00:00.000Z");
});
function makeDb(){
 const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../migrations/0014_fixed_installments.sql",import.meta.url),"utf8"));
 return {sql,prepare(q){return {bind(...a){return {first:()=>sql.prepare(q).get(...a),run:()=>sql.prepare(q).run(...a)}}}}};
}
function fixture(plan,mode){
 const terms=plan==="short-6-3"?SHORT_TERMS:TERMS_VERSION;
 const x={...spec(plan),terms},db=makeDb(), calls=[];
 const session={id:sessionId,customer,payment_intent:"pi_sample",status:"complete",payment_status:"paid",livemode:false,mode:"payment",currency:"usd",amount_total:INSTALLMENT_PLANS[plan].cents,
   metadata:{installment_terms:terms,installment_price:priceId}};
 const transport=async(path,params,method,key,version)=>{
   if(path.startsWith("payment_intents/"))return {id:"pi_sample",customer,payment_method:paymentMethod,created:paidAt,
     status:"succeeded",currency:"usd",livemode:false,amount_received:session.amount_total,setup_future_usage:"off_session"};
   calls.push({path,params,method,key,version});
   if(mode==="fail"||(mode==="retry"&&calls.length===1))throw Error("provider_timeout");
   const res=providerSchedule(x);
   return mode==="invalid"?{...res,end_behavior:"release"}:res;
 };
 return {db,calls,session,transport,bookingId:"fictional_book",plan,priceId,terms,live:false,now:paidAt+2};
}
test("a lost response retries with the same key and a recorded schedule is never recreated",async()=>{
 const f=fixture("6-3","retry");
 await assert.rejects(ensureInstallmentSchedule(f),/provider_timeout/);
 assert.equal(await ensureInstallmentSchedule(f),"sub_sched_sample");
 assert.equal(await ensureInstallmentSchedule(f),"sub_sched_sample");
 assert.equal(f.calls.length,2);
 assert.deepEqual(f.calls[0],f.calls[1]);
 assert.equal(f.db.sql.prepare("SELECT COUNT(*) AS n FROM practice_fixed_installments").get().n,1);
});
test("no retry after safety window, and an unexpected schedule stops for review",async()=>{
 const f=fixture("12-2","fail");
 await assert.rejects(ensureInstallmentSchedule(f),/provider_timeout/);
 await assert.rejects(ensureInstallmentSchedule({...f,now:f.now+20*3600}),/installment_needs_review/);
 assert.equal(f.calls.length,1);
 const bad=fixture("12-3","invalid");
 await assert.rejects(ensureInstallmentSchedule(bad),/installment_schedule_unverified/);
 await assert.rejects(ensureInstallmentSchedule(bad),/installment_needs_review/);
 assert.equal(bad.calls.length,1);
});
test("a non-paid or mismatched first charge never schedules more payments",async()=>{
 const f=fixture("6-2");
 f.session.payment_status="unpaid";
 await assert.rejects(ensureInstallmentSchedule(f),/invalid_first_installment/);
 assert.equal(f.calls.length,0);
});

test("approved monthly prices use equal payments for exactly three months",()=>{
 for(const [plan,cents,total] of [["6-3",50000,"1,500"],["12-3",85000,"2,550"]]){
  const x={...spec(plan),terms:NEW_TERMS};
  const fields=installmentCheckout({plan,price:{id:priceId,product:"prod_sample"},terms:NEW_TERMS});
  assert.equal(fields["line_items[0][price_data][unit_amount]"],String(cents));
  assert.equal(fields["metadata[installment_terms]"],NEW_TERMS);
  assert.ok(installmentDisclosure(plan,NEW_TERMS).includes(total));
  const params=fixedScheduleParams(x);
  assert.equal(params["phases[0][duration][interval_count]"],"2");
  assert.equal(params.end_behavior,"cancel");
  assert.equal(validFixedSchedule(providerSchedule(x),x),true);
  assert.notEqual(installmentSpec(plan,TERMS_VERSION).cents,cents);
 }
 assert.equal(installmentSpec("6-2",NEW_TERMS),undefined);
});

test("$1,000 plan uses a fixed three payments, without changing the older $850 terms",()=>{
 const plan="12-3";
 const fields=installmentCheckout({plan,price:{id:priceId,product:"prod_sample"},terms:TWELVE_TERMS});
 assert.equal(fields["line_items[0][price_data][unit_amount]"],"100000");
 assert.equal(fields["metadata[installment_terms]"],TWELVE_TERMS);
 assert.match(installmentDisclosure(plan,TWELVE_TERMS),/\$3,000/);
 const x={...spec(plan),terms:TWELVE_TERMS};
 assert.equal(fixedScheduleParams(x)["phases[0][duration][interval_count]"],"2");
 assert.equal(fixedScheduleParams(x).end_behavior,"cancel");
 assert.equal(installmentSpec(plan,NEW_TERMS).cents,85000);
 assert.equal(installmentSpec(plan,TERMS_VERSION).cents,86000);
 assert.equal(installmentSpec("6-3",NEW_TERMS).cents,50000);
});

test("the $350 monthly short package schedules just two future payments and replays once",async()=>{
 const f=fixture("short-6-3");
 assert.equal(f.session.amount_total,35000);
 assert.equal(await ensureInstallmentSchedule(f),"sub_sched_sample");
 assert.equal(await ensureInstallmentSchedule(f),"sub_sched_sample");
 assert.equal(f.calls.length,1);
 const p=f.calls[0].params;
 assert.equal(p["phases[0][duration][interval_count]"],"2");
 assert.equal(p["metadata[booking_installment_plan]"],"short-6-3");
 assert.equal(p.end_behavior,"cancel");
 assert.equal(f.db.sql.prepare("SELECT plan FROM practice_fixed_installments").get().plan,"6-3");
});
