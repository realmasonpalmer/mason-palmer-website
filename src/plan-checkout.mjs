// Owner checkout at the end of a visit: choose a plan, then charge the card on file or
// open Stripe for a new one. Prices come from the catalog and every charge starts as a
// durable row, so an unclear Stripe answer is looked up and never charged again blindly.
import {MASSAGE_CATALOG} from "./massage-catalog.mjs";
import {signAdminForm} from "./admin-action-forms.mjs";
import {manualVisitMinutes,readInviteCash} from "./invite-cash.mjs";
import {pendingAppointmentType} from "./admin-appointment-type.mjs";
import {serviceMinutes} from "./short-booking.mjs";
import {fixedScheduleParams,validFixedSchedule,monthAfter,STRIPE_SCHEDULE_API_VERSION} from "./fixed-installments.mjs";
import {enableTopups,topupPlan,creditPurchaseId} from "./credit-topup.mjs";
import {appointmentCheckoutEnabled,closeUnpaidAppointmentCheckout,ensureAppointmentCheckouts,giftCoveredVisits,readAppointmentCheckout,settledAppointmentPayment} from "./admin-appointment-checkout.mjs";

export const planCheckoutFlow="practice-plan-checkout-v1";
export const planCheckoutLookup="/admin/api/plan-checkout";
export const planCheckoutReturn="/admin/plan-payment";
const ID=/^[A-Za-z0-9_-]{1,128}$/,SALE=/^[0-9a-f]{32}$/,CUSTOMER=/^cus_[A-Za-z0-9]+$/,CARD=/^(?:pm|card)_[A-Za-z0-9]+$/,INTENT=/^pi_[A-Za-z0-9]+$/,SESSION=/^cs_live_[A-Za-z0-9]+$/;
const EMAIL=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const HOUR=3600000;
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const linked=x=>typeof x==="string"?x:x?.id;
export const planMoney=cents=>"$"+(cents/100).toLocaleString("en-US",{minimumFractionDigits:cents%100?2:0,maximumFractionDigits:2});
const first=(db,sql,...a)=>db.prepare(sql).bind(...a).first();
const run=(db,sql,...a)=>db.prepare(sql).bind(...a).run();
const hasTable=async(db,name)=>Boolean(await first(db,"SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name=?",name));
const problem=(error,status=409,extra={})=>({ok:false,error,status,...extra});

// "90-6" is six 90-minute visits paid today; "90-6-3" is the same plan in three payments.
export const PLAN_OPTIONS=Object.freeze(Object.fromEntries([90,60].flatMap(minutes=>MASSAGE_CATALOG.services["massage_"+minutes].offers.flatMap(o=>{
 const id=minutes+"-"+o.sessions,i=o.installments;
 return [[id,Object.freeze({id,minutes,sessions:o.sessions,payments:1,cents:o.upfrontCents,totalCents:o.upfrontCents})],
  ...(i?[[id+"-"+i.count,Object.freeze({id:id+"-"+i.count,minutes,sessions:o.sessions,payments:i.count,cents:i.amountCents,totalCents:i.totalCents})]]:[])];
}))));
export const planOption=id=>typeof id==="string"&&Object.hasOwn(PLAN_OPTIONS,id)?PLAN_OPTIONS[id]:null;
export const planLabel=o=>o.sessions===1?o.minutes+"-minute visit":o.sessions+" × "+o.minutes+"-minute sessions";
export const planCheckoutEnabled=env=>env.PRACTICE_PLAN_CHECKOUT!=="disabled"&&appointmentCheckoutEnabled(env);

const schema=`CREATE TABLE IF NOT EXISTS practice_plan_sales(
 id TEXT PRIMARY KEY NOT NULL, client_id TEXT NOT NULL REFERENCES clients(id), visit_id TEXT NOT NULL,
 plan TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>0),
 target TEXT NOT NULL CHECK(target IN ('visit','credits')), cover INTEGER NOT NULL DEFAULT 0 CHECK(cover IN (0,1)),
 method TEXT NOT NULL CHECK(method IN ('card','link')), customer TEXT, card TEXT, card_label TEXT,
 status TEXT NOT NULL CHECK(status IN ('creating','open','paid','failed')),
 session_id TEXT UNIQUE, stripe_intent_id TEXT UNIQUE, created_ms INTEGER NOT NULL, paid_at TEXT,
 schedule_state TEXT NOT NULL DEFAULT 'none' CHECK(schedule_state IN ('none','pending','scheduled','needs_review')),
 schedule_id TEXT UNIQUE, mailed_at TEXT)`;
async function ensure(db){
 await db.prepare(schema).run();
 // Two tabs can never have two live charges for the same visit.
 await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS plan_sale_active ON practice_plan_sales(visit_id) WHERE status IN ('creating','open')").run();
}
const saleById=(db,id)=>first(db,"SELECT * FROM practice_plan_sales WHERE id=?",id);

async function loadVisit(db,clientId,visitId){
 if(!ID.test(clientId||"")||!ID.test(visitId||""))return null;
 if(await hasTable(db,"practice_manual_visits")){
  const v=await first(db,"SELECT v.*,c.name,c.email FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id WHERE v.id=? AND v.client_id=?",visitId,clientId);
  if(v)return v.state==="confirmed"&&!v.cancelled_at?{...v,manual:true,minutes:manualVisitMinutes(v)}:null;
 }
 const b=await first(db,`SELECT b.*,p.plan,c.name,c.email FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id
  JOIN clients c ON c.id=b.client_id WHERE b.id=? AND b.client_id=?`,visitId,clientId);
 return b&&b.calendar_status==="confirmed"&&!b.cancelled_at?{...b,manual:false,minutes:serviceMinutes(b.plan)}:null;
}
// Everything the owner sees and everything a charge depends on, read in one place.
export async function planContext(db,clientId,visitId){
 const visit=await loadVisit(db,clientId,visitId);
 if(!visit)return null;
 let active=null,paid=[];
 if(await hasTable(db,"practice_plan_sales")){
  const rows=(await db.prepare("SELECT * FROM practice_plan_sales WHERE visit_id=? AND status!='failed' ORDER BY created_ms DESC LIMIT 20").bind(visit.id).all()).results||[];
  active=rows.find(r=>r.status!=="paid")||null;paid=rows.filter(r=>r.status==="paid");
 }
 let due=false,blocked="";
 if(visit.manual){
  const [payment,gifts,type]=await Promise.all([readAppointmentCheckout(db,visit.id,clientId),giftCoveredVisits(db,clientId),pendingAppointmentType(db,visit.id)]);
  const moving=await hasTable(db,"practice_manual_schedule_actions")&&await first(db,"SELECT 1 AS pending FROM practice_manual_schedule_actions WHERE visit_id=? AND state='pending' LIMIT 1",visit.id);
  if(type||moving)blocked="Finish the pending appointment change before checking out.";
  due=visit.minutes!==30&&!visit.package_id&&payment?.status!=="paid"&&!gifts.has(visit.id);
 }
 const dueCents=due?readInviteCash(visit)?.cents??planOption(visit.minutes+"-1").cents:0;
 const state=[visit.starts_at,visit.minutes,visit.package_id||"",dueCents,paid.length,active?.id||""].join("|");
 return {visit,active,paid,due,dueCents,blocked,state};
}
// A single matching the visit settles the visit. Anything else becomes bookable credits.
export function planSale(ctx,id,cover){
 const o=planOption(id);
 if(!o)return null;
 const visit=o.sessions===1&&ctx.due&&o.minutes===ctx.visit.minutes;
 return {...o,target:visit?"visit":"credits",cents:visit?ctx.dueCents:o.cents,
  cover:o.sessions>1&&cover&&ctx.due&&o.minutes===ctx.visit.minutes?1:0};
}

export async function planCheckoutPanel(db,clientId,visitId,{installments=true,fallback=""}={}){
 const ctx=await planContext(db,clientId,visitId);
 if(!ctx)return "";
 const open=`<section data-plan-checkout data-client="${esc(clientId)}" data-visit="${esc(visitId)}" data-state="${esc(ctx.state)}" aria-label="Checkout">`;
 if(ctx.blocked)return open+"<p>"+esc(ctx.blocked)+"</p></section>";
 const unfinished=ctx.active||ctx.paid.find(s=>s.schedule_state==="pending");
 const receipts=ctx.paid.map(s=>'<p class="plan-paid"><strong>✓ Paid '+esc(planMoney(s.cents))+"</strong> "+esc(planLabel(planOption(s.plan)))+
  (s.schedule_state==="scheduled"?" · monthly payments set":s.schedule_state==="needs_review"?" · <b>Set up the remaining payments in Stripe</b>":"")+"</p>").join("");
 if(unfinished){
  const paid=unfinished.status==="paid",o=planOption(unfinished.plan);
  return open+receipts+"<p><strong>"+(paid?"Payment taken. Monthly billing still needs to be set up.":esc(planMoney(unfinished.cents)+" · "+planLabel(o))+" checkout isn’t finished.")+"</strong></p>"+
   '<div class="plan-actions"><button type="button" data-plan-resume="check">'+(paid?"Finish monthly billing":"Check payment")+"</button>"+
   (unfinished.status==="open"?'<button type="button" class="plan-quiet" data-plan-resume="resume">Reopen Stripe</button><button type="button" class="plan-quiet" data-plan-resume="cancel">Start over</button>':"")+
   '</div><p data-plan-status role="status"></p></section>';
 }
 const length=ctx.visit.minutes===60?60:90;
 const choice=(o,cents,big,small)=>'<label class="plan-price"><input type="radio" name="plan" value="'+o.id+'" data-cents="'+cents+'" data-sessions="'+o.sessions+
  '" data-payments="'+o.payments+'" data-minutes="'+o.minutes+'"><span><b>'+esc(big)+"</b><small>"+esc(small)+"</small></span></label>";
 const grid=minutes=>{
  const columns=MASSAGE_CATALOG.services["massage_"+minutes].offers.map(offer=>{
   const o=planSale(ctx,minutes+"-"+offer.sessions,false),later=offer.installments&&installments?planOption(o.id+"-"+offer.installments.count):null;
   return '<div class="plan-column"><h3>'+(o.sessions===1?"Single":o.sessions+" sessions")+"</h3>"+
    choice(o,o.cents,planMoney(o.cents),o.sessions===1?(o.target==="visit"?"this visit":"next visit"):planMoney(Math.round(o.cents/o.sessions/100)*100)+" a visit")+
    (later?choice(later,later.cents,later.payments+" × "+planMoney(later.cents),"monthly"):"")+"</div>";
  }).join("");
  return '<div class="plan-grid" data-plan-grid="'+minutes+'"'+(minutes===length?"":" hidden")+">"+columns+"</div>";
 };
 const form='<form data-plan-form><div class="plan-top"><strong>Check out</strong><span class="plan-length" role="group" aria-label="Session length">'+
  [90,60].map(m=>'<button type="button" data-plan-length="'+m+'" aria-pressed="'+(m===length)+'">'+m+" min</button>").join("")+"</span></div>"+
  grid(90)+grid(60)+
  '<div class="plan-notes"><p data-plan-hint>Tap a price, then charge.</p>'+(ctx.due?'<label class="plan-cover" data-plan-cover="'+ctx.visit.minutes+'" hidden><input type="checkbox" name="cover" value="yes" checked> <span></span></label>':"")+
  '<p class="plan-terms" data-plan-terms hidden></p></div>'+
  '<div class="plan-actions"><label class="plan-card" data-plan-cards hidden><span class="plan-sr">Card on file</span><select name="card"></select></label>'+
  '<button type="submit" disabled>Choose a plan</button></div><button type="button" class="plan-link" data-plan-new data-off>Use a new card</button>'+
  '<p data-plan-status role="status"></p></form>';
 const more=ctx.paid.length?receipts+"<details><summary>Sell another plan</summary>"+form+"</details>":form;
 return open+more+(fallback?'<details class="plan-other"><summary>Promo rate or other amount</summary>'+fallback+"</details>":"")+"</section>";
}

// Only Stripe customers proven by this client's own paid checkouts are ever used.
async function verifiedCustomers(db,visit,stripe){
 const names=new Set(((await db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all()).results||[]).map(r=>r.name)),parts=[],args=[];
 const add=(sql)=>{parts.push(sql);args.push(visit.client_id);};
 if(names.has("practice_payments"))add("SELECT p.stripe_session_id AS session,p.created_at AS at FROM purchases p JOIN practice_bookings b ON b.purchase_id=p.id AND b.client_id=p.client_id JOIN practice_payments y ON y.booking_id=b.id WHERE p.client_id=?");
 if(names.has("practice_appointment_checkouts"))add("SELECT session_id,paid_at FROM practice_appointment_checkouts WHERE client_id=? AND status='paid'");
 if(names.has("practice_credit_topups"))add("SELECT stripe_session_id,paid_at FROM practice_credit_topups WHERE client_id=?");
 const [seen,sold]=await Promise.all([
  parts.length?db.prepare("SELECT session,MAX(datetime(at)) AS at FROM ("+parts.join(" UNION ALL ")+") WHERE session LIKE 'cs_live_%' GROUP BY session ORDER BY at DESC LIMIT 5").bind(...args).all():{results:[]},
  names.has("practice_plan_sales")?db.prepare("SELECT customer FROM practice_plan_sales WHERE client_id=? AND status='paid' AND customer IS NOT NULL ORDER BY created_ms DESC LIMIT 3").bind(visit.client_id).all():{results:[]}
 ]);
 const email=visit.email.toLowerCase();
 const found=await Promise.all((seen.results||[]).filter(r=>SESSION.test(r.session)).map(async r=>{
  try{
   const s=await stripe("checkout/sessions/"+r.session);
   return s.id===r.session&&s.livemode===true&&s.status==="complete"&&s.payment_status==="paid"&&s.customer_details?.email?.toLowerCase()===email?linked(s.customer):null;
  }catch{return null;}
 }));
 return [...new Set([...(sold.results||[]).map(r=>r.customer),...found])].filter(c=>CUSTOMER.test(c||"")).slice(0,5);
}
const brand=b=>({visa:"Visa",mastercard:"Mastercard",amex:"Amex",discover:"Discover"})[b]||"Card";
async function savedCards(customers,stripe,now){
 const lists=await Promise.all(customers.map(async customer=>{
  try{return ((await stripe("payment_methods?customer="+customer+"&type=card&limit=10")).data||[]).map(p=>({p,customer}));}catch{return [];}
 }));
 const at=new Date(now),month=at.getUTCFullYear()*12+at.getUTCMonth()+1,seen=new Set();
 return lists.flat().filter(({p,customer})=>CARD.test(p?.id||"")&&p.livemode===true&&linked(p.customer)===customer&&/^\d{4}$/.test(p.card?.last4||"")&&p.card.exp_year*12+p.card.exp_month>=month)
  .sort((a,b)=>(b.p.created||0)-(a.p.created||0))
  .filter(({p})=>{const k=p.card.fingerprint||p.id;return !seen.has(k)&&seen.add(k);}).slice(0,5)
  .map(({p,customer})=>({id:p.id,customer,label:brand(p.card.brand)+" "+p.card.last4}));
}
// The signed proof carries the cards found here, so a charge never trusts a posted customer.
export async function lookupPlanCheckout(req,env,{stripe,now=Date.now()}){
 if(!planCheckoutEnabled(env))return problem("Checkout is unavailable.",503);
 const q=new URL(req.url).searchParams,ctx=await planContext(env.PRACTICE_DB,q.get("client"),q.get("visit"));
 if(!ctx)return problem("That appointment isn’t available for checkout.",404);
 const customers=await verifiedCustomers(env.PRACTICE_DB,ctx.visit,stripe),cards=await savedCards(customers,stripe,now);
 return {ok:true,state:ctx.state,cards:cards.map(({id,label})=>({id,label})),
  proof:await signAdminForm(req,{action:"plan-checkout",clientId:ctx.visit.client_id,visitId:ctx.visit.id,state:ctx.state,cards,customer:cards[0]?.customer||customers[0]||null},now)};
}

const saleMeta=s=>({"metadata[flow]":planCheckoutFlow,"metadata[sale]":s.id});
const intentMatches=(p,s)=>INTENT.test(p?.id||"")&&p.livemode===true&&p.metadata?.flow===planCheckoutFlow&&p.metadata?.sale===s.id&&p.currency==="usd"&&p.amount===s.cents&&linked(p.customer)===s.customer;
const sessionMatches=(x,s)=>SESSION.test(x?.id||"")&&(!s.session_id||s.session_id===x.id)&&x.livemode===true&&x.mode==="payment"&&x.currency==="usd"&&x.amount_total===s.cents&&x.metadata?.flow===planCheckoutFlow&&x.metadata?.sale===s.id;
const stripeUrl=x=>{try{const u=new URL(x?.url);return u.origin==="https://checkout.stripe.com"&&u.pathname.startsWith("/c/pay/")?u.href:null;}catch{return null;}};
const fail=(db,s)=>run(db,"UPDATE practice_plan_sales SET status='failed' WHERE id=? AND status IN ('creating','open')",s.id);

// One transaction marks the sale paid and delivers what was bought.
async function settle(db,s,{intent,customer,card,sessionId=null,paidMs}){
 if(s.status==="paid")return s;
 const o=planOption(s.plan),at=new Date(paidMs).toISOString();
 const ops=[db.prepare(`UPDATE practice_plan_sales SET status='paid',stripe_intent_id=?,customer=?,card=?,session_id=COALESCE(session_id,?),paid_at=?,schedule_state=? WHERE id=? AND status!='paid'`)
  .bind(intent,customer,card||null,sessionId,at,o.payments>1?"pending":"none",s.id)];
 if(s.target==="visit"){
  await ensureAppointmentCheckouts(db);
  ops.push(settledAppointmentPayment(db,{visitId:s.visit_id,operation:s.id,cents:s.cents,createdMs:s.created_ms,sessionId,intent,paidAt:at}));
 }else{
  await enableTopups(db);
  const purchase=creditPurchaseId(s.id,o.minutes),columns=new Set(((await db.prepare("PRAGMA table_info(practice_manual_visits)").all()).results||[]).map(c=>c.name));
  ops.push(
   db.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").bind(purchase,s.client_id,sessionId||intent,topupPlan(o.sessions,o.minutes,o.payments),o.sessions),
   db.prepare(`INSERT INTO practice_credit_topups(purchase_id,client_id,stripe_session_id,stripe_intent_id,amount_cents,paid_at,state) VALUES(?,?,?,?,?,?,'active') ON CONFLICT DO NOTHING`)
    .bind(purchase,s.client_id,sessionId||intent,intent,s.cents,at));
  if(s.cover)ops.push(
   // The visit just finished becomes session 1 and uses one credit.
   db.prepare("UPDATE practice_manual_visits SET package_id=?,credits_before=?"+["invite_cash_terms","appointment_duration_override"].filter(c=>columns.has(c)).map(c=>","+c+"=NULL").join("")+
    " WHERE id=? AND client_id=? AND package_id IS NULL AND state='confirmed' AND cancelled_at IS NULL").bind(purchase,o.sessions,s.visit_id,s.client_id),
   db.prepare("INSERT INTO session_ledger(id,purchase_id,event_id,delta) SELECT 'quick:'||id||':reserve',package_id,id,-1 FROM practice_manual_visits WHERE id=? AND package_id=? ON CONFLICT DO NOTHING").bind(s.visit_id,purchase));
 }
 await db.batch(ops);
 const saved=await saleById(db,s.id);
 if(saved?.status!=="paid"||saved.stripe_intent_id!==intent)throw Error("plan_sale_not_recorded");
 if(s.target==="visit"&&(await readAppointmentCheckout(db,s.visit_id,s.client_id))?.stripe_intent_id!==intent)throw Error("plan_visit_payment_not_recorded");
 return saved;
}
async function schedule(db,s,{stripe,recurring,now}){
 if(s.schedule_state!=="pending")return s;
 const o=planOption(s.plan),start=monthAfter(Math.floor(Date.parse(s.paid_at)/1000));
 const review=async id=>{await run(db,"UPDATE practice_plan_sales SET schedule_state='needs_review',schedule_id=COALESCE(schedule_id,?) WHERE id=? AND schedule_state='pending'",id||null,s.id);return saleById(db,s.id);};
 // Stripe forgets idempotency keys after a day; past that a person must look first.
 if(now-Date.parse(s.paid_at)>=20*HOUR)return review();
 const {priceId,plan,terms}=await recurring(o);
 const spec={plan,priceId,terms,customer:s.customer,paymentMethod:s.card,start,sessionId:s.session_id||s.stripe_intent_id,live:true};
 const made=await stripe("subscription_schedules",fixedScheduleParams(spec),"POST","plan-sale-schedule:"+s.id,STRIPE_SCHEDULE_API_VERSION);
 if(!validFixedSchedule(made,spec))return review(/^sub_sched_[A-Za-z0-9]+$/.test(made?.id||"")?made.id:null);
 await run(db,"UPDATE practice_plan_sales SET schedule_state='scheduled',schedule_id=? WHERE id=? AND schedule_state='pending'",made.id,s.id);
 return saleById(db,s.id);
}
export function planReceipt(s,{name,left,link}){
 const o=planOption(s.plan),hello=/@/.test(name||"")?"there":String(name||"").trim().split(/\s+/)[0]||"there";
 return {subject:o.sessions===1?"Your prepaid massage":"Your "+o.sessions+"-session massage plan",
  text:"Hi "+hello+",\n\nThank you. We received "+planMoney(s.cents)+" for "+planLabel(o)+"."+
   (o.payments>1?"\n\nYou authorized "+(o.payments-1)+" more automatic monthly payments of "+planMoney(o.cents)+" on this card ("+planMoney(o.totalCents)+" total). Billing stops after payment "+o.payments+", with no automatic renewal.":"")+
   (s.cover?"\n\nThis visit was session 1.":"")+"\n\nSessions ready to book: "+left+". Use them within six months of your first visit.\n\nSchedule any time: "+link+"\n\nQuestions? Just reply to this email.\n\nMason"};
}
// Safe to repeat: used after a charge, by the webhook, and by "Check payment".
async function complete(env,s,deps){
 const db=env.PRACTICE_DB;
 let warning="";
 try{s=await schedule(db,s,deps);}catch{console.error("Plan schedule pending");}
 if(s.schedule_state==="pending")warning="Payment taken. Monthly billing isn’t set up yet.";
 if(s.schedule_state==="needs_review")warning="Payment taken. Set up the remaining payments in Stripe.";
 const o=planOption(s.plan);
 let left=0;
 if(s.target==="credits"){
  const purchase=creditPurchaseId(s.id,o.minutes);
  left=o.sessions+Number((await first(db,"SELECT COALESCE(SUM(delta),0) AS n FROM session_ledger WHERE purchase_id=?",purchase)).n);
  if(!s.mailed_at&&!warning)try{
   const c=await first(db,"SELECT name,email FROM clients WHERE id=?",s.client_id);
   const mail=planReceipt(s,{name:c.name,left,link:await deps.link(purchase)});
   if(await deps.send("plan-sale/"+s.id,{to:c.email,ccOwner:true,...mail}))await run(db,"UPDATE practice_plan_sales SET mailed_at=? WHERE id=?",new Date(deps.now).toISOString(),s.id);
  }catch{console.error("Plan receipt pending");}
 }
 return {ok:true,paid:true,sale:s,pending:s.schedule_state==="pending",warning,
  message:"Paid "+planMoney(s.cents)+(s.target==="credits"?" · "+left+(left===1?" session":" sessions")+" left":"")};
}
async function settleIntent(env,s,p,deps){
 const db=env.PRACTICE_DB;
 if(!intentMatches(p,s))throw Error("plan_intent_mismatch");
 if(p.status==="succeeded"&&p.amount_received===s.cents)
  return complete(env,await settle(db,s,{intent:p.id,customer:s.customer,card:linked(p.payment_method)||s.card,paidMs:p.created*1000}),deps);
 if(["requires_payment_method","requires_action","requires_confirmation","canceled"].includes(p.status)){
  if(p.status!=="canceled"){
   const ended=await deps.stripe("payment_intents/"+p.id+"/cancel",{},"POST");
   if(ended?.status!=="canceled")throw Error("plan_intent_not_canceled");
  }
  await fail(db,s);
  return problem("The bank didn’t approve that card. Nothing was charged. Use a new card.",402,{retry:true});
 }
 return problem("Stripe is still processing this payment. Check it again in a minute.",409,{pending:true});
}
async function settleSession(env,s,x,deps){
 const db=env.PRACTICE_DB;
 if(!sessionMatches(x,s))throw Error("plan_session_mismatch");
 if(s.status==="paid")return complete(env,s,deps);
 if(x.status==="complete"&&x.payment_status==="paid"){
  const p=await deps.stripe("payment_intents/"+linked(x.payment_intent)),customer=linked(x.customer),card=linked(p.payment_method);
  if(p.status!=="succeeded"||p.livemode!==true||p.amount_received!==s.cents||linked(p.customer)!==customer||!CUSTOMER.test(customer||"")||(planOption(s.plan).payments>1&&!CARD.test(card||"")))throw Error("plan_session_payment_mismatch");
  return complete(env,await settle(db,s,{intent:p.id,customer,card,sessionId:x.id,paidMs:p.created*1000}),deps);
 }
 if(x.status==="expired"){await fail(db,s);return problem("That checkout expired. Nothing was charged.",409,{retry:true});}
 if(s.status==="creating")await run(db,"UPDATE practice_plan_sales SET status='open',session_id=? WHERE id=? AND status='creating'",x.id,s.id);
 return null;
}
async function createSession(env,s,visit,deps){
 const o=planOption(s.plan);
 return deps.stripe("checkout/sessions",{
  mode:"payment","payment_method_types[0]":"card",
  ...(s.customer?{customer:s.customer}:{customer_email:visit.email,customer_creation:"always"}),
  // Monthly plans need the card for later payments; otherwise the client chooses to save it.
  ...(o.payments>1?{"payment_intent_data[setup_future_usage]":"off_session"}:{"saved_payment_method_options[payment_method_save]":"enabled"}),
  "line_items[0][price_data][currency]":"usd","line_items[0][price_data][unit_amount]":s.cents,
  "line_items[0][price_data][product_data][name]":planLabel(o)+(o.payments>1?" · payment 1 of "+o.payments:""),"line_items[0][quantity]":1,
  ...(o.payments>1?{"custom_text[submit][message]":planTerms(o)}:{}),
  "payment_intent_data[description]":planLabel(o),...(s.target==="visit"?{"payment_intent_data[receipt_email]":visit.email}:{}),
  ...saleMeta(s),expires_at:Math.floor(s.created_ms/1000)+1920,
  success_url:deps.origin+planCheckoutReturn+"?session_id={CHECKOUT_SESSION_ID}",cancel_url:deps.origin+"/admin/clients/"+encodeURIComponent(s.client_id)+"?appointment="+encodeURIComponent(s.visit_id)
 },"POST","plan-sale-session:"+s.id);
}
const planTerms=o=>planMoney(o.cents)+" today, then "+(o.payments-1)+" automatic monthly payments of "+planMoney(o.cents)+" on this card ("+planMoney(o.totalCents)+" total). Billing stops after payment "+o.payments+".";
// Look for the charge first. Never send it again when the first answer was unclear.
async function reconcile(env,s,deps){
 const db=env.PRACTICE_DB;
 if(s.status==="paid")return complete(env,s,deps);
 if(s.method==="link"){
  if(!s.session_id){
   if(deps.now-s.created_ms>=20*HOUR)await fail(db,s);
   else return settleSession(env,s,await createSession(env,s,await loadVisit(db,s.client_id,s.visit_id),deps),deps);
   return problem("That checkout expired. Nothing was charged.",409,{retry:true});
  }
  return settleSession(env,s,await deps.stripe("checkout/sessions/"+s.session_id),deps);
 }
 const {data=[]}=await deps.stripe("payment_intents?customer="+s.customer+"&limit=100&created[gte]="+(Math.floor(s.created_ms/1000)-300));
 const p=data.find(x=>x?.metadata?.sale===s.id);
 if(p)return settleIntent(env,s,p,deps);
 if(deps.now-s.created_ms<90000)return problem("Stripe hasn’t answered yet. Check again in a minute.",409,{pending:true});
 await fail(db,s);
 return problem("Nothing was charged. You can try again.",409,{retry:true});
}

export async function planCheckoutAction(env,proof,input,deps){
 deps={now:Date.now(),...deps};
 const db=env.PRACTICE_DB,{stripe,now}=deps;
 if(!planCheckoutEnabled(env))return problem("Checkout is unavailable.",503);
 const ctx=await planContext(db,proof.clientId,proof.visitId);
 if(!ctx)return problem("That appointment isn’t available for checkout.",404);
 if(ctx.state!==proof.state)return problem("This appointment changed. Here’s the latest.",409,{reload:true});
 if(["check","resume","cancel"].includes(input.do)){
  const s=ctx.active||ctx.paid.find(x=>x.schedule_state==="pending");
  if(!s)return problem("There’s nothing left to finish.",409,{reload:true});
  const result=await reconcile(env,s,deps);
  if(result)return result;
  const fresh=await saleById(db,s.id),x=await stripe("checkout/sessions/"+fresh.session_id);
  if(!sessionMatches(x,fresh)||x.status!=="open")return problem("This checkout changed. Check it again.",409,{reload:true});
  if(input.do==="resume")return stripeUrl(x)?{ok:true,url:stripeUrl(x)}:problem("Stripe checkout isn’t available.",503);
  if(input.do==="check")return problem("Not paid yet. Reopen Stripe or start over.",409,{pending:true});
  const ended=await stripe("checkout/sessions/"+x.id+"/expire",{});
  return await settleSession(env,fresh,ended,deps)||problem("Couldn’t close that checkout.",503);
 }
 if(ctx.blocked)return problem(ctx.blocked);
 if(ctx.active)return problem("Finish the open checkout first.",409,{reload:true});
 const o=planSale(ctx,input.plan,input.cover==="yes"),card=input.pay==="card"?proof.cards?.find(c=>c.id===input.card):null;
 if(!o)return problem("Choose a plan.",400);
 if(String(o.cents)!==input.cents)return problem("The price changed. Here’s the latest.",409,{reload:true});
 if(!["card","link"].includes(input.pay)||input.pay==="card"&&!card)return problem("Choose a card.",400);
 if(!EMAIL.test(ctx.visit.email||""))return problem("Add a valid email for this client first.");
 // Confirm everything the sale needs before any money moves.
 if(o.payments>1){if(!deps.installments)return problem("Monthly plans are unavailable.");await deps.recurring(o);}
 if(o.target==="credits")await enableTopups(db);
 if(ctx.visit.manual&&!await closeUnpaidAppointmentCheckout(env,ctx.visit.id,(_env,...a)=>stripe(...a),now))return problem("An earlier checkout for this visit needs review in Stripe.");
 if((await planContext(db,proof.clientId,proof.visitId))?.state!==ctx.state)return problem("This appointment was just paid.",409,{reload:true});
 await ensure(db);
 const id=crypto.randomUUID().replaceAll("-","");
 try{
  await run(db,`INSERT INTO practice_plan_sales(id,client_id,visit_id,plan,cents,target,cover,method,customer,card,card_label,status,created_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,'creating',?)`,
   id,ctx.visit.client_id,ctx.visit.id,o.id,o.cents,o.target,o.cover,input.pay,card?.customer||proof.customer||null,card?.id||null,card?.label||null,now);
 }catch(e){if(/UNIQUE/.test(e?.message||""))return problem("Another checkout is already open for this visit.",409,{reload:true});throw e;}
 const s=await saleById(db,id);
 if(input.pay==="link"){
  try{
   const x=await createSession(env,s,ctx.visit,deps),result=await settleSession(env,s,x,deps);
   if(result)return result;
   if(stripeUrl(x))return {ok:true,url:stripeUrl(x)};
  }catch(e){
   if(/^stripe_4(?!09)\d\d$/.test(e?.message||"")){await fail(db,s);return problem("Stripe couldn’t open checkout. Nothing was charged.",502,{retry:true});}
  }
  return problem("Stripe didn’t confirm the checkout. Check it before trying again.",503,{pending:true,reload:true});
 }
 let p;
 try{
  p=await stripe("payment_intents",{amount:s.cents,currency:"usd",customer:s.customer,payment_method:s.card,"payment_method_types[0]":"card",confirm:"true",off_session:"true",
   description:planLabel(o)+(o.payments>1?" · payment 1 of "+o.payments:""),...(s.target==="visit"?{receipt_email:ctx.visit.email}:{}),...saleMeta(s)},"POST","plan-sale-charge:"+s.id);
 }catch(e){
  // A 4xx is Stripe's definite no (409 means the same request is still running).
  if(/^stripe_4(?!09)\d\d$/.test(e?.message||"")){
   await fail(db,s);
   return problem(e.message==="stripe_402"?"Card declined. Nothing was charged. Try a new card.":"Stripe couldn’t charge this card. Nothing was charged. Use a new card.",402,{retry:true});
  }
  try{return await reconcile(env,s,deps);}catch{return problem("Stripe didn’t answer. Check the payment before trying again.",503,{pending:true,reload:true});}
 }
 try{return await settleIntent(env,s,p,deps);}
 catch{return problem("Stripe answered, but the payment isn’t recorded yet. Check payment to finish.",503,{pending:true,reload:true});}
}
// Signed webhook and the owner's return page both land here.
export async function acceptPlanSession(env,x,deps){
 deps={now:Date.now(),...deps};
 const db=env.PRACTICE_DB;
 if(!db||x?.metadata?.flow!==planCheckoutFlow||!SALE.test(x.metadata.sale||"")||!await hasTable(db,"practice_plan_sales"))return null;
 const s=await saleById(db,x.metadata.sale);
 return s?{...(await settleSession(env,s,x,deps)||{ok:false,pending:true}),client:s.client_id,visit:s.visit_id}:null;
}
export async function planInstallmentSale(db,source){
 if(!db||!(SESSION.test(source||"")||INTENT.test(source||""))||!await hasTable(db,"practice_plan_sales"))return null;
 return first(db,`SELECT s.customer AS stripe_customer_id,s.plan,c.name FROM practice_plan_sales s JOIN clients c ON c.id=s.client_id
  WHERE (s.session_id=? OR s.stripe_intent_id=?) AND s.status='paid' AND s.schedule_state='scheduled'`,source,source);
}

export const planCheckoutCss=`
[data-plan-checkout][hidden],[data-plan-checkout] [hidden]{display:none!important}
section[data-plan-checkout]{margin:0;padding:.15rem 0 .35rem;border:0;background:none}
[data-plan-checkout] p{margin:.35rem 0}[data-plan-checkout] details{margin-top:.35rem}[data-plan-checkout] summary{cursor:pointer;padding:.35rem 0;color:#655d51;font-size:.86rem}
.plan-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:.5rem}
.plan-length{display:flex;background:#f0e9de;border-radius:9px;padding:3px}
#client-workspace .plan-length button,.plan-length button{border:0;background:none;border-radius:7px;min-height:36px;padding:.2rem .75rem;color:#655d51;font:inherit;font-size:.86rem;cursor:pointer}
#client-workspace .plan-length button[aria-pressed=true],.plan-length button[aria-pressed=true]{background:#fffdf8;color:#4b3526;font-weight:650;box-shadow:0 1px 2px #29241f2e}
.plan-grid{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:.5rem}
.plan-column{display:grid;gap:.35rem;align-content:start}
.plan-column h3{margin:0;font-size:.82rem;font-weight:600;color:#655d51;text-align:center}
.plan-price{position:relative;display:block;cursor:pointer}
.plan-price input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}
.plan-price span{display:grid;place-content:center;text-align:center;min-height:52px;padding:.3rem .2rem;border:1.5px solid #d8cbb9;border-radius:10px;background:#fff;line-height:1.25}
.plan-price b{font-size:clamp(.92rem,4vw,1.02rem);white-space:nowrap;font-variant-numeric:tabular-nums;color:#33271d}.plan-price small{font-size:.75rem;color:#655d51}
.plan-price input:checked+span{border-color:#4b3526;background:#f1e7d9;box-shadow:inset 0 0 0 1px #4b3526}
.plan-price input:focus-visible+span{outline:2px solid #755134;outline-offset:2px}
.plan-cover{display:flex;align-items:center;gap:.5rem;min-height:40px;font-size:.88rem}.plan-cover input{width:18px;height:18px;accent-color:#4b3526}
/* Reserved space keeps every price still when a plan is chosen. */
.plan-notes{display:grid;align-content:center;min-height:4.6rem;margin-top:.3rem}.plan-notes p{margin:0}.plan-notes [data-plan-hint]{text-align:center;font-size:.86rem;color:#655d51}
@media(max-width:680px){.plan-notes{min-height:5.6rem}}
.plan-link[data-off]{visibility:hidden}
.plan-terms{font-size:.84rem;color:#4d443a}
.plan-actions{display:flex;gap:.5rem;margin-top:.5rem}
.plan-card select{height:100%;min-height:50px;max-width:9.5rem;border:1px solid #d8cbb9;border-radius:10px;background:#fff;font:inherit;font-size:.9rem;padding:0 .4rem}
#client-workspace .plan-actions button,.plan-actions button{flex:1;min-height:50px;border:1px solid #4b3526;border-radius:10px;background:#4b3526;color:#fff;font:inherit;font-weight:650;cursor:pointer}
#client-workspace .plan-actions button:disabled,.plan-actions button:disabled{background:#e6ddd0;border-color:#e6ddd0;color:#6b6155;cursor:default}
#client-workspace .plan-actions button.plan-quiet,.plan-actions button.plan-quiet{background:#fffdf8;color:#4b3526}
#client-workspace .plan-link,.plan-link{display:block;margin:.2rem auto 0;border:0;background:none;color:#69452e;text-decoration:underline;text-underline-offset:.25em;min-height:40px;font:inherit;font-size:.88rem;cursor:pointer}
[data-plan-status]:empty{display:none}[data-plan-status][data-error]{color:#9b2c1d}.plan-paid strong{color:#2f6b3c}
.plan-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
`;
export const planCheckoutScript=String.raw`
(()=>{
 const money=c=>"$"+(c/100).toLocaleString("en-US",{minimumFractionDigits:c%100?2:0});
 const FRESH=8*60000;
 function start(root){
  if(!root||root.dataset.planReady)return;
  root.dataset.planReady="1";
  const form=root.querySelector("[data-plan-form]"),note=root.querySelector("[data-plan-status]");
  let info=null,at=0,busy=false;
  const say=(text,error)=>{if(!note)return;note.textContent=text||"";note.toggleAttribute("data-error",Boolean(error));};
  const reload=()=>root.dispatchEvent(new CustomEvent("plan-checkout-done",{bubbles:true}));
  const lookup=async()=>{
   const r=await fetch("/admin/api/plan-checkout?"+new URLSearchParams({client:root.dataset.client,visit:root.dataset.visit}),{headers:{Accept:"application/json"}});
   const d=await r.json();
   if(!r.ok)throw Error(d.error||"Couldn’t load checkout.");
   info=d;at=Date.now();
   return d.state===root.dataset.state;
  };
  const picked=()=>form?.querySelector("input[name=plan]:checked");
  const submit=form?.querySelector("button[type=submit]"),fresh=form?.querySelector("[data-plan-new]"),cards=form?.querySelector("[data-plan-cards]"),select=cards?.querySelector("select");
  const paint=()=>{
   if(!form)return;
   const p=picked(),d=p?.dataset,card=info?.cards.find(c=>c.id===select.value);
   const cover=form.querySelector("[data-plan-cover]"),terms=form.querySelector("[data-plan-terms]");
   if(cover){cover.hidden=!p||d.sessions==="1"||cover.dataset.planCover!==d.minutes;if(!cover.hidden)cover.querySelector("span").textContent="This visit is session 1 of "+d.sessions;}
   terms.hidden=!p||d.payments==="1";
   if(!terms.hidden)terms.textContent="Client agrees to "+money(+d.cents)+" today, then "+(d.payments-1)+" monthly payments of "+money(+d.cents)+" ("+money(d.cents*d.payments)+" total).";
   submit.disabled=busy||!p||!info;
   submit.textContent=busy?"Working…":!p?"Choose a plan":!info?"Finding card…":card?"Charge "+money(+d.cents)+" · "+card.label:"Take card · "+money(+d.cents);
   cards.hidden=!info||info.cards.length<2;
   fresh.toggleAttribute("data-off",!p||!card||busy);
   form.querySelector("[data-plan-hint]").hidden=Boolean(p);
   for(const e of form.querySelectorAll("input,select,[data-plan-length]"))e.disabled=busy;
  };
  const send=async fields=>{
   if(busy)return;
   busy=true;root.setAttribute("data-plan-busy","");say("");paint();
   for(const b of root.querySelectorAll("[data-plan-resume]"))b.disabled=true;
   try{
    if(!info||Date.now()-at>FRESH)if(!await lookup()){reload();return;}
    const r=await fetch("/admin/actions/plan-checkout",{method:"POST",headers:{Accept:"application/json"},body:new URLSearchParams({proof:info.proof,...fields})});
    let d;try{d=await r.json();}catch{throw Error("unclear");}
    if(d.url){location.assign(d.url);return;}
    if(d.paid){say("✓ "+d.message);root.setAttribute("data-plan-paid","");setTimeout(reload,d.warning?0:900);return;}
    say(d.error||"Couldn’t finish checkout.",true);
    if(d.reload||d.retry&&!form||d.pending&&form)setTimeout(reload,1800);
    // A declined attempt is finished, so the next one needs the current state.
    else await lookup().catch(()=>{});
   }catch{
    say("Connection lost. Checking what happened…",true);setTimeout(reload,1800);
   }finally{
    busy=false;root.removeAttribute("data-plan-busy");
    for(const b of root.querySelectorAll("[data-plan-resume]"))b.disabled=false;
    if(!root.hasAttribute("data-plan-paid"))paint();
   }
  };
  const pay=how=>{const p=picked();if(p)send({plan:p.value,cents:p.dataset.cents,cover:form.elements.cover?.checked?"yes":"no",pay:how,card:how==="card"?select.value:""});};
  root.addEventListener("click",e=>{
   const b=e.target.closest("button");if(!b)return;
   if(b.dataset.planResume)send({do:b.dataset.planResume});
   else if(b===fresh)pay("link");
   else if(b.dataset.planLength){
    for(const x of form.querySelectorAll("[data-plan-length]"))x.setAttribute("aria-pressed",String(x===b));
    for(const g of form.querySelectorAll("[data-plan-grid]"))g.hidden=g.dataset.planGrid!==b.dataset.planLength;
    const p=picked();if(p)p.checked=false;paint();
   }
  });
  if(form){
   form.addEventListener("change",()=>{say("");paint();});
   form.addEventListener("submit",e=>{e.preventDefault();pay(info?.cards.some(c=>c.id===select.value)?"card":"link");});
   lookup().then(same=>{
    if(!same){reload();return;}
    select.replaceChildren(...info.cards.map(c=>{const o=document.createElement("option");o.value=c.id;o.textContent=c.label;return o;}));
    paint();
   }).catch(e=>say(e.message,true));
   paint();
  }
 }
 window.planCheckout={start};
 for(const root of document.querySelectorAll("main [data-plan-checkout]")){root.addEventListener("plan-checkout-done",()=>location.reload());start(root);}
})();
`;
