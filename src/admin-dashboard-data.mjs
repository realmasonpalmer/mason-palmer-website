import {giftPaidCents} from "./gift-card-cart.mjs";
import {PRACTICE_OPEN,PRACTICE_CLOSE,PRACTICE_DAYS} from "./practice-hours.mjs";

export const DASHBOARD_ZONE = "America/Los_Angeles";
export const DEFAULT_DASHBOARD_GOAL_CENTS = 10000000;
const DAY = 86400000;
const MINUTE = 60000;
const SESSION = 90 * MINUTE;
const RESET = 30 * MINUTE;
const CAPACITY = PRACTICE_DAYS.length * Math.floor((PRACTICE_CLOSE - PRACTICE_OPEN) / 120);
const calendarFmt = new Intl.DateTimeFormat("en-US",{
  timeZone:DASHBOARD_ZONE,year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",weekday:"short",
});
const wall = t => Object.fromEntries(calendarFmt.formatToParts(new Date(t)).map(({type,value})=>[type,value]));
const wallDay = p => Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day));
const dateLabel = t => new Date(t).toISOString().slice(0,10);
const instant = raw => typeof raw==="number"?raw:typeof raw==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/i.test(raw)?Date.parse(raw):NaN;
function midnight(date) {
  // Convert a synthetic UTC calendar date to the Pacific instant for its midnight.
  // Reevaluate after offset correction: week boundaries can straddle a DST change.
  let t=date;
  for(let n=0;n<3;n++){
    const p=wall(t);
    const shown=wallDay(p)+(Number(p.hour)*3600+Number(p.minute)*60+Number(p.second))*1000;
    t+=date-shown;
  }
  return t;
}

export function dashboardYear(now=Date.now()){
  const p=wall(now), year=Number(p.year), first=Date.UTC(year,0,1), next=Date.UTC(year+1,0,1);
  return {year,start:midnight(first),end:midnight(next),fraction:Math.max(0,Math.min(1,(wallDay(p)-first+(Number(p.hour)*60+Number(p.minute))/1440)/(next-first)))};
}

export function dashboardDay(now=Date.now()){
  const date=wallDay(wall(now));
  return {day:dateLabel(date),start:midnight(date),end:midnight(date+DAY)};
}

export function dashboardWeek(now=Date.now(),offset=0){
  if(!Number.isInteger(offset)||offset< -12||offset>12)throw new RangeError("Week offset out of range");
  const day=wallDay(wall(now));
  const monday=day-((new Date(day).getUTCDay()+6)%7)*DAY+offset*7*DAY;
  return {startDate:dateLabel(monday),start:midnight(monday),end:midnight(monday+7*DAY)};
}

function practiceStart(t,grid){
  const p=wall(t), minute=Number(p.hour)*60+Number(p.minute);
  return PRACTICE_DAYS.includes(p.weekday)&&minute>=PRACTICE_OPEN&&minute<PRACTICE_CLOSE&&
    (!grid||(minute-PRACTICE_OPEN)%120===0&&Number(p.second)===0&&t%1000===0);
}
const safeRoute = value => typeof value==="string"&&/^\/admin\/clients\/[a-z0-9_-]{1,128}(?:\?tab=appointments)?$/i.test(value)?value:null;
export async function readDashboardWeek({weekOffset=0,now=Date.now(),loadAvailability,loadBooked}={}){
  const range=dashboardWeek(now,weekOffset);
  const base={startDate:range.startDate,capacity:CAPACITY};
  try{
    const [availability,appointments]=await Promise.all([
      range.end<=now?{slots:[]}:loadAvailability({...range,now}),
      loadBooked({...range,now}),
    ]);
    if(!Array.isArray(availability?.slots)||!Array.isArray(appointments?.booked))throw new Error("dashboard schedule missing");
    const starts=new Set();
    for(const raw of availability.slots){
      const t=instant(raw);
      if(!Number.isFinite(t))throw new Error("invalid slot");
      // The adapter is the existing live public predicate; this second check
      // constrains the visible list to the selected week and the 90-min grid.
      if(t>=range.start&&t+SESSION<=range.end&&t>=now&&practiceStart(t,true))starts.add(t);
    }
    const openings=[...starts].sort((a,b)=>a-b).map(t=>({start:new Date(t).toISOString(),end:new Date(t+SESSION).toISOString()}));
    const booked=[];
    for(const row of appointments.booked){
      const t=instant(row?.start);
      const duration=[30,60,90].includes(row?.durationMinutes)?row.durationMinutes*MINUTE:SESSION;
      const end=row?.end==null?t+duration:instant(row.end);
      if(!Number.isFinite(t)||!Number.isFinite(end)||end<=t)throw new Error("invalid appointment");
      if(t<range.start||t>=range.end)continue;
      // Do not claim free slots if Calendar and confirmed practice records disagree.
      if([...starts].some(s=>t<s+SESSION+RESET&&end>s))throw new Error("schedule mismatch");
      booked.push({name:String(row.name||"Client").slice(0,120),start:new Date(t).toISOString(),href:safeRoute(row.href)});
    }
    booked.sort((a,b)=>a.start.localeCompare(b.start));
    const bookedCount=booked.filter(row=>practiceStart(instant(row.start),false)).length;
    // Closed, blocked, or elapsed weeks are not automatically fully booked.
    return {status:"ready",...base,bookedCount,openings,booked,fullyBooked:openings.length===0&&bookedCount>=CAPACITY};
  }catch{
    return {status:"unavailable",...base,bookedCount:null,openings:[],booked:[],fullyBooked:false};
  }
}

// Use Stripe's accounting date, rather than the booking or checkout creation
// date. Amount is gross customer cash before processor fees. Stripe's pending
// balance status normally describes payout availability, not payment success.
// See https://docs.stripe.com/reports/reporting-categories
const pId = x => typeof x==="string"?x:x?.id;
const liveCharge=x=>x?.livemode===true&&x.object==="charge"&&x.paid===true&&x.captured===true&&x.status==="succeeded";
const refundKind = new Set(["refund","payment_refund"]);
const saleKind = new Set(["charge","payment"]);
const unsafeKind = new Set(["payment_reversal","payment_unreconciled","payment_failure_refund"]);
const keyed = /^[a-z]+_[A-Za-z0-9_]+$/;
const positive = x=>Number.isSafeInteger(x)&&x>0;
const add = (a,b) => {
  const value=a+b;
  if(!Number.isSafeInteger(value))throw new Error("invalid cash total");
  return value;
};

export async function readDashboardGifts(db){
  const result=await db.prepare("SELECT * FROM practice_gift_cards").all();
  if(!Array.isArray(result?.results))throw new Error("gift records unavailable");
  // Cash views use what was collected, not the face value of a discounted card.
  return result.results.map(card=>({stripe_intent_id:card.stripe_intent_id,value_cents:giftPaidCents(card)}));
}

export async function readAnnualDashboardCash({listStripe,now=Date.now(),goalCents=DEFAULT_DASHBOARD_GOAL_CENTS,loadGifts,loadManualPayments,range}={}){
  const year={...dashboardYear(now),...(range?{start:range.start,end:range.end}:{})};
  // Worker Settings may provide cents as an environment variable (a string).
  const configured=typeof goalCents==="string"&&/^\d+$/.test(goalCents)?Number(goalCents):goalCents;
  const goal=positive(configured)?configured:DEFAULT_DASHBOARD_GOAL_CENTS;
  const base={year:year.year,goalCents:goal};
  let cash=0,cursor=null;
  const seen=new Map(), giftChargeTotals=new Map();
  // The cap protects Worker subrequest limits; if exhausted, report unavailable
  // instead of silently presenting the first pages as an annual total.
  try{
    for(let page=0;page<40;page++){
      const q=new URLSearchParams({limit:"100","created[gte]":String(year.start/1000),
        "created[lte]":String(Math.floor(Math.min(now,year.end-1)/1000)),"expand[]":"data.source"});
      if(cursor)q.set("starting_after",cursor);
      const body=await listStripe("balance_transactions?"+q);
      if(body?.object!=="list"||!Array.isArray(body.data)||typeof body.has_more!=="boolean"||body.data.length>100)throw new Error("invalid Stripe page");
      for(const row of body.data){
        if(!/^txn_[A-Za-z0-9_]+$/.test(row?.id??"")||!Number.isSafeInteger(row.created))throw new Error("invalid Stripe transaction");
        const c=row.reporting_category,source=row.source;
        const fingerprint=JSON.stringify([row.created,row.amount,row.currency,c,row.type,pId(source)]);
        if(seen.has(row.id)){
          if(seen.get(row.id)!==fingerprint)throw new Error("inconsistent Stripe transaction");
          continue;
        }
        seen.set(row.id,fingerprint);
        if(row.created*1000<year.start||row.created*1000>=year.end||row.created>Math.floor(now/1000))throw new Error("out of range Stripe transaction");
        if(unsafeKind.has(row.type)&&c!=="charge"&&c!=="refund"){
          // If captured cash corrections from an unfamiliar rail appear,
          // require reconciliation instead of misreporting cash.
          if(liveCharge(source))throw new Error("unreconciled Stripe transaction");
          continue;
        }
        if(c!=="charge"&&c!=="refund"&&c!=="partial_capture_reversal"){
          if(saleKind.has(row.type)||refundKind.has(row.type)&&!["refund_failure","dispute","dispute_reversal"].includes(c))
            throw new Error("unclassified Stripe cash transaction");
          continue;
        }
        if(row.currency!=="usd"||!Number.isSafeInteger(row.amount))throw new Error("unsupported Stripe cash currency");
        if(c==="charge"){
          if(!source||source.object!=="charge"||source.livemode!==true)throw new Error("unverified Stripe charge");
          if(!liveCharge(source))continue;
          if(row.amount<=0)throw new Error("invalid Stripe charge amount");
          cash=add(cash,row.amount);
          const intent=pId(source.payment_intent);
          if(keyed.test(intent??""))giftChargeTotals.set(intent,add(giftChargeTotals.get(intent)||0,row.amount));
        }else{
          // The Refund object does not expose livemode on every Stripe API
          // version; the caller has already authenticated to the live ledger.
          if(!source||source.object!=="refund"||source.livemode===false)throw new Error("unverified Stripe refund");
          if(source.status!=="succeeded"){
            if(!["pending","requires_action","failed","canceled"].includes(source.status))throw new Error("unknown Stripe refund state");
            continue;
          }
          if(row.amount>=0)throw new Error("invalid Stripe refund amount");
          cash=add(cash,row.amount);
        }
      }
      if(!body.has_more)break;
      const next=body.data.at(-1)?.id;
      if(!next||next===cursor||page===39)throw new Error("incomplete Stripe ledger");
      cursor=next;
    }

    // Do not infer manual money from a complimentary visit or package credit.
    // A future verified ledger must provide unique id, status, paid date and
    // signed USD cash; if configured and inaccessible it makes the total unknown.
    if(loadManualPayments){
      const records=await loadManualPayments(year);
      const ids=new Set();
      if(!Array.isArray(records))throw new Error("manual cash unavailable");
      for(const r of records){
        if(r?.status!=="verified")continue;
        if(!r.id||ids.has(r.id)||r.currency!=="usd"||!Number.isSafeInteger(r.amountCents)||r.stripeIntentId)
          throw new Error("invalid manual cash entry");
        ids.add(r.id);
        const t=instant(r.at);
        if(!Number.isFinite(t))throw new Error("missing manual cash timestamp");
        if(t>=year.start&&t<year.end&&t<=now)cash=add(cash,r.amountCents);
      }
    }
  }catch{
    return {status:"unavailable",...base,cashCents:null,giftCents:null,paceCents:null,remainingCents:null};
  }

  // Gift allocation is optional detail. Never count the local gift ledger as
  // extra cash; a combined checkout is already represented by one Stripe charge.
  let giftCents=null;
  if(loadGifts)try{
    let grossGift=0;
    const counted=new Set();
    for(const r of await loadGifts(year)){
      const charge=giftChargeTotals.get(r?.stripe_intent_id);
      if(!charge)continue;
      if(counted.has(r.stripe_intent_id)||!positive(r.value_cents)||r.value_cents>charge)throw new Error("invalid gift allocation");
      counted.add(r.stripe_intent_id);
      grossGift=add(grossGift,r.value_cents);
    }
    giftCents=grossGift;
  }catch{}
  return {status:"ready",...base,cashCents:cash,giftCents,
    paceCents:cash-Math.round(goal*year.fraction),remainingCents:Math.max(0,goal-cash)};
}

