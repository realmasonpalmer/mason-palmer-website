import { intakeReady } from "./booking-intake.mjs";
import { monthAfter } from "./fixed-installments.mjs";
import { eligibleTopup } from "./credit-topup.mjs";
const enc=new TextEncoder();
// "l"/"m" mark imported 90/60-minute balances, "t"/"s" purchased 90/60-minute top-ups.
const ID=/^[lmts]?[0-9a-f]{32}$/;
const legacyId=/^legacy-(60|90):[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const legacyRecoveryId=id=>legacyId.test(id||"")?(id.startsWith("legacy-60:")?"m":"l")+id.slice(10).replaceAll("-",""):null;
const legacyPurchaseId=token=>(token[0]==="m"?"legacy-60:":"legacy-90:")+[token.slice(1,9),token.slice(9,13),token.slice(13,17),token.slice(17,21),token.slice(21)].join("-");
const NONCE=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TTL=14*86400;
export const SELF_PROOF_SECONDS=TTL;
const hex=v=>Array.from(new Uint8Array(v),x=>x.toString(16).padStart(2,"0")).join("");
const key=env=>crypto.subtle.importKey("raw",enc.encode(env.PRACTICE_INTAKE_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const proofContext="massage-package-self-book:1:";
export const selfPackagesReady=env=>env.PRACTICE_SELF_PACKAGE_BOOKING==="enabled"&&intakeReady(env);
export async function selfPackageProof(env,id,issued=Date.now()){
 if(!selfPackagesReady(env)||!ID.test(id||""))return null;
 const payload=id+"."+ (Math.floor(issued/1000)+TTL);
 const sig=hex(await crypto.subtle.sign("HMAC",await key(env),enc.encode(proofContext+payload)));
 return payload+"."+sig;
}
export async function readSelfPackageProof(env,token,now=Date.now()){
 if(!selfPackagesReady(env)||typeof token!=="string")return null;
 const m=/^([lmts]?[0-9a-f]{32})\.(\d{10})\.([0-9a-f]{64})$/.exec(token);
 const ts=Math.floor(now/1000);
 if(!m||+m[2]<=ts||+m[2]>ts+TTL+60)return null;
 const signature=Uint8Array.from(m[3].match(/../g),x=>parseInt(x,16));
 return await crypto.subtle.verify("HMAC",await key(env),signature,enc.encode(proofContext+m[1]+"."+m[2])) ? m[1]:null;
}
export async function eligiblePackage(db,id){
 if(/^[ts][a-f0-9]{32}$/.test(id||""))return eligibleTopup(db,id);
 if(/^[lm][a-f0-9]{32}$/.test(id||"")){
   // Imported credits are authority-recorded balances, never fictitious Stripe receipts.
   return db.prepare(`SELECT p.id,p.client_id,p.plan,p.sessions,c.name,c.email,1 AS legacy,
    '0001-01-01T00:00:00.000Z' AS first_visit,'9999-12-31' AS expires_on,
    p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining
    FROM purchases p JOIN clients c ON c.id=p.client_id
    WHERE p.id=? AND p.plan IN ('legacy-90','legacy-60') AND p.stripe_session_id='legacy-import:'||p.id`).bind(legacyPurchaseId(id)).first();
 }
 return db.prepare(`SELECT q.*,c.name,c.email FROM practice_self_book_packages q JOIN clients c ON c.id=q.client_id WHERE booking_id=?`).bind(id).first();
}
export async function legacyRecoveryPackages(db,email){
 const rows=await db.prepare(`SELECT p.id,p.plan,p.sessions,c.email,
 p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining
 FROM purchases p JOIN clients c ON c.id=p.client_id
 WHERE c.email=? AND p.plan IN ('legacy-90','legacy-60') AND p.stripe_session_id='legacy-import:'||p.id
 AND p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0)>0 ORDER BY p.id LIMIT 8`).bind(email).all();
 return (rows.results||[]).map(r=>({...r,booking_id:legacyRecoveryId(r.id)})).filter(r=>r.booking_id);
}
export async function selfOperationId(pkg,attempt){
 if(!NONCE.test(attempt||""))return null;
 return hex(await crypto.subtle.digest("SHA-256",enc.encode("self-package-visit:v1:"+pkg+":"+attempt))).slice(0,32);
}
export const pacificDate=value=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
export function availableForPackage(pkg,slot){
 return pkg?.remaining>0&&slot>pkg.first_visit&&pacificDate(slot)<pkg.expires_on;
}
const linked=x=>typeof x==="string"?x:x?.id;
const settled=p=>p?.status==="succeeded"&&p.livemode===true&&p.currency==="usd"&&p.amount_received>0&&
  p.latest_charge?.paid===true&&p.latest_charge.disputed===false&&p.latest_charge.refunded===false&&p.latest_charge.amount_refunded===0;
const intentPath=id=>"payment_intents/"+encodeURIComponent(id)+"?expand%5B%5D=latest_charge";
export async function goodPackagePayment(transport,pkg,now=Date.now(),{mixedBookingAmount}={}){
 const p=await transport(intentPath(pkg.stripe_intent_id));
 let firstBookingAmount=p?.amount_received;
 if(p?.metadata?.practice_mixed_gift==="yes"){
  if(typeof mixedBookingAmount!=="function"||p?.status!=="succeeded"||p?.livemode!==true||p?.currency!=="usd")return false;
  firstBookingAmount=await mixedBookingAmount(p);
  if(!Number.isSafeInteger(firstBookingAmount)||firstBookingAmount<=0||firstBookingAmount>=p.amount_received)return false;
 }else if(!settled(p))return false;
 if(!pkg.schedule_id)return pkg.plan.endsWith("-full");
 const schedule=await transport("subscription_schedules/"+encodeURIComponent(pkg.schedule_id)+"?expand%5B%5D=subscription");
 if(schedule.livemode!==true||linked(schedule.customer)!==linked(p.customer)||schedule.end_behavior!=="cancel"||
    schedule.metadata?.booking_checkout_session==null||
    !["not_started","active","completed"].includes(schedule.status)||schedule.phases?.length!==1)return false;
 const phase=schedule.phases[0],start=phase.start_date, expectedCount=Number(pkg.plan.slice(-1))-1;
 if(!Number.isSafeInteger(start)||phase.end_date!==monthAfter(start,expectedCount))return false;
 const sub=linked(schedule.subscription)||linked(schedule.released_subscription);
 const due=Array.from({length:expectedCount},(_,i)=>i===0?start:monthAfter(start,i)).filter(t=>t*1000<=now);
 if(!due.length)return true;
 if(!linked(p.customer))return false;
 const subInvoices=await transport("invoices?customer="+encodeURIComponent(linked(p.customer))+
   (sub?"&subscription="+encodeURIComponent(sub):"")+"&limit=100");
 if(subInvoices.has_more||!Array.isArray(subInvoices.data))return false;
 const matching=due.map(t=>subInvoices.data.find(i=>i.livemode===true&&i.status==="paid"&&i.amount_paid===firstBookingAmount&&
  (sub?linked(i.subscription||i.parent?.subscription_details?.subscription)===sub:
    (i.parent?.subscription_details?.metadata||i.subscription_details?.metadata)?.booking_checkout_session===schedule.metadata.booking_checkout_session)&&
  (i.lines?.data||[]).some(l=>l.period?.start===t)));
 if(!matching.every(Boolean))return false;
 // Stripe can leave a refunded invoice as paid; read linked payment/charge state.
 return (await Promise.all(matching.map(async i=>{
  if(!/^in_[A-Za-z0-9_]+$/.test(i.id||""))return false;
  const entries=await transport("invoice_payments?invoice="+encodeURIComponent(i.id)+"&status=paid&limit=10");
  if(entries.has_more||!Array.isArray(entries.data)||!entries.data.length)return false;
  const cleared=await Promise.all(entries.data.map(async item=>{
    const intent=linked(item.payment?.payment_intent);
    if(item.livemode!==true||item.status!=="paid"||item.currency!=="usd"||!/^pi_[A-Za-z0-9_]+$/.test(intent||""))return 0;
    const paid=await transport(intentPath(intent));
    return settled(paid)&&linked(paid.customer)===linked(p.customer)?Math.min(paid.amount_received,item.amount_paid||0):0;
  }));
  return cleared.reduce((sum,a)=>sum+a,0)===i.amount_paid;
 }))).every(Boolean);
}
export async function claimRecovery(db,bucket,now,period,cap){
 const start=Math.floor(now/period)*period;
 const r=await db.prepare(`INSERT INTO practice_self_package_recovery(bucket,starts_at,count) VALUES(?,?,1)
 ON CONFLICT(bucket) DO UPDATE SET starts_at=excluded.starts_at,count=CASE WHEN starts_at=excluded.starts_at THEN count+1 ELSE 1 END
 WHERE starts_at<excluded.starts_at OR (starts_at=excluded.starts_at AND count<?)`).bind(bucket,start,cap).run();
 return r.meta.changes===1;
}
export async function packageRecoveryKey(env,email){
 return hex(await crypto.subtle.sign("HMAC",await key(env),enc.encode("pkg-recovery:"+email)));
}
