// New bookings and purchases for the notification bell. Reads saved records only;
// never calls Stripe, sends anything, or changes a booking.
import {manualVisitMinutes} from "./invite-cash.mjs";
const DAY=86_400_000,LIMIT=40;
const clean=value=>String(value||"").replace(/\s+/g," ").trim().slice(0,100);
const money=cents=>"$"+(cents/100).toLocaleString("en-US",{minimumFractionDigits:cents%100?2:0,maximumFractionDigits:2});
const visit=iso=>{
 const t=Date.parse(iso||"");
 return Number.isFinite(t)?new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(t):"";
};
const planMinutes=plan=>/^short-|-60$|^topup60-/.test(plan||"")?60:90;
const pack=(sessions,minutes)=>sessions+(minutes===60?" 60-minute":"")+" massage "+(sessions===1?"credit":"credits");

export async function readPracticeEvents(db,now=Date.now()){
 const names=["clients","purchases","practice_bookings","practice_payments","practice_manual_visits","practice_appointment_checkouts","practice_credit_topups","practice_gift_cards"];
 const tables=new Set(((await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ("+names.map(()=>"?").join(",")+")").bind(...names).all()).results||[]).map(r=>r.name));
 const has=(...list)=>list.every(name=>tables.has(name));
 const columns=async table=>new Set(((await db.prepare("PRAGMA table_info("+table+")").all()).results||[]).map(r=>r.name));
 const since=Math.floor((now-30*DAY)/1000),until=Math.ceil(now/1000),events=[];
 const read=async(sql,describe)=>{
  for(const row of (await db.prepare(sql).bind(since,until,LIMIT).all()).results||[]){
   const at=Number(row.at)*1000,event=describe(row);
   if(!Number.isSafeInteger(at)||at<=0||at>now||!event)continue;
   const link=/^[A-Za-z0-9_-]{1,128}$/.test(row.client_id||"");
   events.push({id:event.type+":"+row.id,type:event.type,at,name:clean(row.name)||event.unnamed||"A client",text:event.text,
    detail:(event.detail||[]).filter(Boolean).join(" · "),href:link?"/admin/clients/"+row.client_id+(event.tab?"?tab="+event.tab:""):"/admin/payments"});
  }
 };
 if(has("clients","purchases","practice_bookings")){
  const cancelled=(await columns("practice_bookings")).has("cancelled_at")?"b.cancelled_at":"NULL";
  const paid=has("practice_payments")?"(SELECT SUM(p.amount_cents) FROM practice_payments p WHERE p.booking_id=b.id)":"NULL";
  await read(`SELECT b.id,b.client_id,c.name,b.starts_at,u.plan,u.sessions,unixepoch(b.created_at) AS at,${cancelled} AS cancelled,${paid} AS cents
   FROM practice_bookings b JOIN purchases u ON u.id=b.purchase_id JOIN clients c ON c.id=b.client_id
   WHERE unixepoch(b.created_at) BETWEEN ? AND ? ORDER BY at DESC LIMIT ?`,r=>{
    const cents=Number(r.cents)||0,minutes=planMinutes(r.plan),later=r.cancelled?"later canceled":"";
    return r.sessions>1
     ?{type:"package",text:"bought "+pack(r.sessions,minutes),detail:[cents?money(cents)+" paid":"","first visit "+visit(r.starts_at),later],tab:"billing"}
     :{type:"booking",text:"booked a "+minutes+"-minute massage",detail:[visit(r.starts_at),cents?money(cents)+" paid":"",later],tab:"appointments"};
   });
 }
 if(has("clients","practice_manual_visits")){
  const cols=await columns("practice_manual_visits");
  const paid=has("practice_appointment_checkouts")?"EXISTS(SELECT 1 FROM practice_appointment_checkouts x WHERE x.visit_id=v.id AND x.status='paid')":"0";
  await read(`SELECT v.id,v.client_id,c.name,v.starts_at,v.package_id,unixepoch(v.booked_at) AS at,${paid} AS paid,
   ${cols.has("duration_minutes")?"v.duration_minutes":"90"} AS duration_minutes,
   ${cols.has("invite_cash_terms")?"v.invite_cash_terms":"NULL"} AS invite_cash_terms,
   ${cols.has("appointment_duration_override")?"v.appointment_duration_override":"NULL"} AS appointment_duration_override,${cols.has("cancelled_at")?"v.cancelled_at IS NOT NULL OR ":""}v.state='released' AS cancelled
   FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
   WHERE v.state IN ('confirmed','released') AND unixepoch(v.booked_at) BETWEEN ? AND ? ORDER BY at DESC LIMIT ?`,r=>{
    const minutes=manualVisitMinutes(r);
    return {type:"booking",text:"booked a "+(minutes===30&&!r.package_id&&!r.paid?"free ":"")+minutes+"-minute massage",
     detail:[visit(r.starts_at),r.package_id?"package visit":"",r.cancelled?"later canceled":""],tab:"appointments"};
   });
 }
 if(has("clients","practice_appointment_checkouts")){
  const cash=(await columns("practice_appointment_checkouts")).has("operation")?"x.operation LIKE 'cash:%'":"0";
  await read(`SELECT x.visit_id AS id,x.client_id,c.name,x.starts_at,x.amount_cents,${cash} AS cash,unixepoch(x.paid_at) AS at
   FROM practice_appointment_checkouts x JOIN clients c ON c.id=x.client_id
   WHERE x.status='paid' AND unixepoch(x.paid_at) BETWEEN ? AND ? ORDER BY at DESC LIMIT ?`,r=>({type:"payment",
    text:"paid "+money(r.amount_cents)+(r.cash?" in cash":""),detail:["for "+visit(r.starts_at)],tab:"billing"}));
 }
 if(has("clients","purchases","practice_credit_topups"))
  await read(`SELECT t.purchase_id AS id,t.client_id,c.name,u.plan,u.sessions,t.amount_cents,t.state,unixepoch(t.paid_at) AS at
   FROM practice_credit_topups t JOIN purchases u ON u.id=t.purchase_id JOIN clients c ON c.id=t.client_id
   WHERE unixepoch(t.paid_at) BETWEEN ? AND ? ORDER BY at DESC LIMIT ?`,r=>({type:"package",
    text:"bought "+pack(r.sessions,planMinutes(r.plan)),detail:[money(r.amount_cents)+" paid",r.state==="active"?"":"check payment in Stripe"],tab:"billing"}));
 if(has("practice_gift_cards"))
  await read(`SELECT g.stripe_session_id AS id,${has("clients")?"(SELECT c.name FROM clients c WHERE lower(c.email)=lower(g.purchaser_email) LIMIT 1)":"NULL"} AS name,g.value_cents,unixepoch(g.paid_at) AS at
   FROM practice_gift_cards g WHERE unixepoch(g.paid_at) BETWEEN ? AND ? ORDER BY at DESC LIMIT ?`,r=>({type:"gift",unnamed:"Someone",
    text:"bought a "+money(r.value_cents)+" gift card"}));
 return events.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,60);
}

// The bell ranks follow-ups from the same lead cards as the All leads board.
const entities={quot:'"',amp:"&",lt:"<",gt:">","#39":"'"};
const CARD_FIELDS=["kind","id","name","stage","clientId","email","phoneDial","profiles","archived","optedOut","warm","priorityExcluded","priorityIds","priorityTouchAt","priorityStageAt","priorityAddedAt","priorityCheckoutAt"];
export function leadCardsFromBoard(html){
 const cards=new Map();
 for(const [tag] of String(html).matchAll(/<article class="pipe-card"[^>]*>/g)){
  const raw=tag.match(/ data-task="([^"]*)"/)?.[1];if(!raw)continue;
  try{
   const card=JSON.parse(raw.replace(/&(quot|amp|lt|gt|#39);/g,(_,name)=>entities[name])),key=card.kind+":"+card.id;
   if(!cards.has(key))cards.set(key,Object.fromEntries(CARD_FIELDS.filter(k=>card[k]!==undefined&&card[k]!=="").map(k=>[k,k==="email"||k==="phoneDial"?true:card[k]])));
  }catch{}
 }
 return [...cards.values()];
}
