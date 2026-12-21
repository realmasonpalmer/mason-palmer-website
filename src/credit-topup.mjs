// Credit-only purchases: sessions are paid for now and scheduled later.
// Unlike a package checkout there is no first appointment, so these live in their own
// table and join the same session ledger that every other package credit uses.
import {MASSAGE_CATALOG} from "./massage-catalog.mjs";
import {clientPhoneTable} from "./admin-client-phone.mjs";

export const TOPUP_FLOW="masonpalmer-co-credit-topup-v1";
export const NO_EXPIRY="9999-12-31";
const offers=MASSAGE_CATALOG.services.massage_90.offers;
const single=offers.find(o=>o.sessions===1).upfrontCents;
// `price` is the existing Stripe price key; a pack sells at exactly the public price.
const PACKS=Object.freeze(Object.fromEntries([[6,"6-full"],[12,"12-full"],[1,"single"]].map(([sessions,price])=>{
  const cents=offers.find(o=>o.sessions===sessions).upfrontCents;
  return ["p"+sessions,Object.freeze({id:"p"+sessions,sessions,price,cents,eachCents:cents/sessions,saveCents:single*sessions-cents})];
})));
export const topupPack=id=>typeof id==="string"&&Object.hasOwn(PACKS,id)?PACKS[id]:null;
export const topupPacks=config=>config?Object.values(PACKS).filter(p=>config.priceIds?.[p.price]).map(({price,...p})=>p):[];
export const topupPlan=(sessions,minutes=90,payments=1)=>(minutes===60?"topup60-":"topup-")+sessions+"-"+(payments>1?payments:"full");
export const topupName=plan=>{
  const m=/^topup(60)?-(\d+)-(full|\d)$/.exec(plan||"");
  return m?m[2]+" prepaid "+(m[1]||"90")+"-minute "+(m[2]==="1"?"credit":"credits")+(m[3]==="full"?"":" · "+m[3]+" monthly payments"):null;
};

const ID=/^[0-9a-f]{32}$/;
export const creditPurchaseId=(id,minutes=90)=>(minutes===60?"topup60:":"topup:")+id;
const purchaseId=id=>creditPurchaseId(id);
export const topupBookingId=purchase=>{
  const m=/^topup(60)?:([0-9a-f]{32})$/.exec(purchase||"");
  return m?(m[1]?"s":"t")+m[2]:null;
};
const hex=v=>Array.from(new Uint8Array(v),x=>x.toString(16).padStart(2,"0")).join("");
// Stable per client and attempt, so a retried request reuses one Stripe session.
export async function topupId(client,attempt){
  return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("credit-topup:v1:"+client+":"+attempt))).slice(0,32);
}

const table=`CREATE TABLE IF NOT EXISTS practice_credit_topups (
 purchase_id TEXT PRIMARY KEY NOT NULL REFERENCES purchases(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 stripe_session_id TEXT NOT NULL UNIQUE,
 stripe_intent_id TEXT NOT NULL UNIQUE,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 paid_at TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('active','revoked')),
 mailed_at TEXT
)`;
const used=`(SELECT MIN(v.starts_at) FROM practice_manual_visits v WHERE v.package_id=p.id AND v.state IN ('pending','confirmed'))`;
// Same published rule as every package: six calendar months from the first visit.
const expiry=`COALESCE((SELECT date(f.s,'start of month','+6 months',printf('+%d days',min(
  CAST(strftime('%d',f.s) AS INTEGER),CAST(strftime('%d',date(f.s,'start of month','+7 months','-1 day')) AS INTEGER))-1))
  FROM (SELECT ${used} AS s) f),'${NO_EXPIRY}')`;
const remaining="p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0)";
const source="FROM purchases p JOIN practice_credit_topups t ON t.purchase_id=p.id AND t.client_id=p.client_id";
const viewSelect=`SELECT p.id,p.client_id,p.plan,p.sessions,'0001-01-01T00:00:00.000Z' AS first_visit,
 ${expiry} AS expires_on,${remaining} AS remaining ${source} WHERE t.state='active'`;

// The reservation trigger rechecks practice_quick_book_packages before spending a credit.
// Extend that view in place; every existing package rule in it is preserved.
export async function enableTopups(db){
  await db.prepare(table).run();
  const read=()=>db.prepare("SELECT sql FROM sqlite_schema WHERE type='view' AND name='practice_quick_book_packages'").bind().first();
  const sql=(await read())?.sql;
  if(sql?.includes("practice_credit_topups"))return;
  if(!sql||!/^CREATE VIEW (?:IF NOT EXISTS )?practice_quick_book_packages AS\s+SELECT /i.test(sql)||
    !["practice_bookings","practice_payments","session_ledger","practice_admin_refunds","expires_on","remaining"].every(s=>sql.includes(s)))
    throw Error("topup_schema_unavailable");
  await db.batch([db.prepare("DROP VIEW practice_quick_book_packages"),db.prepare(sql.replace(/;\s*$/,"")+" UNION ALL "+viewSelect)]);
  if(!(await read())?.sql?.includes("practice_credit_topups"))throw Error("topup_schema_unavailable");
}
const missing=e=>/no such table.*practice_credit_topups/i.test(String(e?.message||e));
const optional=async(run,fallback)=>{try{return await run();}catch(e){if(missing(e))return fallback;throw e;}};

export async function eligibleTopup(db,bookingId){
  const row=await loadEligibleTopup(db,bookingId);
  if(!row||row.plan.endsWith("-full"))return row;
  // Monthly plans carry their schedule so booking pauses when a payment is missed.
  const sale=await db.prepare("SELECT schedule_id FROM practice_plan_sales WHERE id=? AND schedule_state='scheduled'").bind(bookingId.slice(1)).first();
  return {...row,schedule_id:sale?.schedule_id||null};
}
const loadEligibleTopup=(db,bookingId)=>optional(()=>db.prepare(`SELECT p.id,p.client_id,p.plan,p.sessions,c.name,c.email,t.stripe_intent_id,
  '0001-01-01T00:00:00.000Z' AS first_visit,${expiry} AS expires_on,${remaining} AS remaining
  ${source} JOIN clients c ON c.id=p.client_id WHERE p.id=? AND t.state='active'`).bind(creditPurchaseId(bookingId.slice(1),bookingId[0]==="s"?60:90)).first(),null);
export const topupsForClient=(db,client)=>optional(async()=>{
  const {results=[]}=await db.prepare(`SELECT p.id,p.plan,p.sessions,t.state,t.paid_at,NULL AS starts_at,NULL AS cancelled_at,
    ${expiry} AS expires_on,${remaining} AS remaining ${source} WHERE p.client_id=? ORDER BY t.paid_at DESC LIMIT 30`).bind(client).all();
  return results;
},[]);

const linked=x=>typeof x==="string"?x:x?.id;
const intentPath=id=>"payment_intents/"+encodeURIComponent(id)+"?expand%5B%5D=latest_charge";
// Any refund or dispute pauses unused credits until Mason reviews the account.
async function paymentState(transport,intent){
  const p=await transport(intentPath(intent)),c=p?.latest_charge;
  if(p?.livemode!==true||p.status!=="succeeded"||typeof c!=="object"||c?.paid!==true)throw Error("topup_payment_unsettled");
  return c.refunded||c.amount_refunded>0||c.disputed?"revoked":"active";
}
// A public package purchase has no account yet: the paid Stripe session (or the booking form
// that led to it) says who it belongs to. An existing client with that email is never edited.
async function buyerOf(db,session){
  const d=session.customer_details||{},email=String(d.email||session.customer_email||"").trim().toLowerCase();
  if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||email.length>254)throw Error("topup_buyer_missing");
  let lead=null;
  try{lead=await db.prepare("SELECT name,phone FROM practice_checkout_leads WHERE stripe_session_id=? AND lower(email)=?").bind(session.id,email).first();}
  catch(e){if(!/no such table/i.test(String(e?.message||e)))throw e;}
  const name=String(lead?.name||d.name||"").replace(/\s+/g," ").trim().slice(0,80)||email;
  const phone=String(lead?.phone||d.phone||"").trim();
  return {email,name,phone:/^\+[1-9]\d{7,14}$/.test(phone)?phone:null};
}
const byEmail="SELECT id FROM clients WHERE lower(email)=? ORDER BY email=? DESC LIMIT 1";
async function buyerAccount(db,buyer){
  const find=()=>db.prepare(byEmail).bind(buyer.email,buyer.email).first();
  const known=await find();if(known)return known.id;
  await db.prepare(clientPhoneTable).run();
  const id=crypto.randomUUID();
  await db.batch([
    db.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(id,buyer.email,buyer.name),
    // Matches only when this request created the client.
    ...(buyer.phone?[db.prepare("INSERT INTO practice_client_phones(client_id,phone,revision) SELECT id,?,1 FROM clients WHERE id=? ON CONFLICT DO NOTHING").bind(buyer.phone,id)]:[]),
  ]);
  return (await find()).id;
}
export async function fulfillTopup(db,session,transport){
  if(session?.metadata?.flow!==TOPUP_FLOW||session.livemode!==true||!/^cs_live_[A-Za-z0-9]+$/.test(session.id||""))return null;
  if(session.status!=="complete"||session.payment_status!=="paid")return {status:session.status==="expired"?"expired":"pending"};
  const m=session.metadata,sessions=Number(m.sessions),intent=linked(session.payment_intent);
  if(session.mode!=="payment"||session.currency!=="usd"||!ID.test(m.topup||"")||Boolean(m.client_id)===(m.buyer==="checkout")||!topupPack("p"+sessions)||
    !Number.isSafeInteger(session.amount_total)||session.amount_total<=0||session.amount_total!==Number(m.cents)||!/^pi_[A-Za-z0-9]+$/.test(intent||""))
    throw Error("topup_session_mismatch");
  await enableTopups(db);
  const id=purchaseId(m.topup),load=()=>db.prepare(`SELECT t.*,p.sessions,p.plan,c.name,c.email ${source} JOIN clients c ON c.id=p.client_id WHERE p.id=?`).bind(id).first();
  let row=await load();
  if(!row){
    const owner=m.client_id||await buyerAccount(db,await buyerOf(db,session));
    const state=await paymentState(transport,intent);
    await db.batch([
      db.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) SELECT ?,id,?,?,? FROM clients WHERE id=? ON CONFLICT DO NOTHING")
        .bind(id,session.id,topupPlan(sessions),sessions,owner),
      db.prepare(`INSERT INTO practice_credit_topups(purchase_id,client_id,stripe_session_id,stripe_intent_id,amount_cents,paid_at,state)
        SELECT id,client_id,stripe_session_id,?,?,?,? FROM purchases WHERE id=? ON CONFLICT DO NOTHING`)
        .bind(intent,session.amount_total,new Date(Number(session.created)*1000).toISOString(),state,id),
    ]);
    row=await load();
  }
  if(!row||row.stripe_session_id!==session.id||row.stripe_intent_id!==intent||(m.client_id&&row.client_id!==m.client_id)||row.sessions!==sessions||row.amount_cents!==session.amount_total)
    throw Error("topup_record_mismatch");
  return {status:row.state==="active"?"added":"review",sessions,row,guest:!m.client_id,created:Number(session.created)*1000};
}
export async function mailTopup(db,row,{send,origin,link}){
  if(row.mailed_at||row.state!=="active")return;
  const n=row.sessions,label=n+" massage "+(n===1?"credit":"credits");
  const receipt=await send("credit-topup/"+row.purchase_id,{to:row.email,ccOwner:true,subject:"Your "+label+(n===1?" is":" are")+" ready",
    text:"Hi "+(/@/.test(row.name||"")?"there":String(row.name||"").trim().split(/\s+/)[0]||"there")+",\n\nThank you. "+label+" ($"+(row.amount_cents/100).toLocaleString("en-US")+") "+(n===1?"has":"have")+
      " been added to your account. Each credit is one private 90-minute session, to use within six months of your first visit with "+(n===1?"it":"them")+
      ".\n\nSchedule whenever you’re ready: "+(link||origin+"/book/package/")+"\n\nAfter that, book any time with just your email at "+origin+"/book/package/\n\nQuestions? Just reply to this email.\n\nMason"});
  if(!receipt)throw Error("topup_email_unconfirmed");
  await db.prepare("UPDATE practice_credit_topups SET mailed_at=CURRENT_TIMESTAMP WHERE purchase_id=?").bind(row.purchase_id).run();
}
export const refreshTopup=(db,intent,transport)=>optional(async()=>{
  const row=await db.prepare("SELECT purchase_id FROM practice_credit_topups WHERE stripe_intent_id=?").bind(intent).first();
  if(row)await db.prepare("UPDATE practice_credit_topups SET state=? WHERE purchase_id=?").bind(await paymentState(transport,intent),row.purchase_id).run();
},undefined);
