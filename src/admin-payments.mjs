// Owner-only dashboard presentation. Use only persisted, verified checkout
// records; never call Stripe or treat this subset as the complete ledger.
const pageLimit=100;
const stripe="https://dashboard.stripe.com/";
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const link=(url,label)=>'<a href="'+esc(url)+'">'+esc(label)+'</a>';
const external=(url,label)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
const utc=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)?value.replace(" ","T")+"Z":value;
const dollars=(cents,currency)=>{
  if(!Number.isSafeInteger(cents)||cents<0||!/^[a-z]{3}$/i.test(currency??""))return "Not recorded";
  try{return new Intl.NumberFormat("en-US",{style:"currency",currency:currency.toUpperCase()}).format(cents/100);}
  catch{return "Not recorded";}
};
const styles='<style>.payment-heading{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem 1rem}.payment-heading p{margin:.25rem 0}.payment-heading>a{padding:.5rem .7rem;border:1px solid #d0c3b1;border-radius:8px;background:#fffdf8;text-decoration:none;font-weight:600}#payments .payment-scope{margin:.8rem 0 0;color:#594a3c}#payments .payment-scope summary{width:fit-content;cursor:pointer;font-weight:600;padding:.45rem 0}#payments .payment-scope summary:focus-visible{outline:2px solid #755134;outline-offset:2px}#payments .payment-scope p{margin:.45rem 0}.payment-reference{font-size:.75rem}.payments-table th{white-space:nowrap}.payments-table td:nth-child(5){font-variant-numeric:tabular-nums;white-space:nowrap}</style>';
const header=(description=true)=>styles+'<header class="payment-heading"><div><h1>Payments</h1>'+(description?'<p>See what clients paid through this site.</p>':"")+'</div>'+external(stripe,"Open Stripe")+'</header>';
export function paymentsUnavailable(){
  return header()+'<section><h2>Payment records unavailable</h2><p>Try refreshing, or use Stripe to check a payment.</p></section>';
}

export async function renderAdminPayments(db,{formatDate,planName}){
  const read=async(sql,...params)=>(await db.prepare(sql).bind(...params).run()).results||[];
  const tables=new Set((await read("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('practice_admin_refunds','practice_gift_cards','practice_appointment_checkouts','practice_credit_topups')")).map(row=>row.name));
  const gifts=tables.has("practice_gift_cards");
  const giftPaid=gifts&&/\bdiscount_cents\b/.test((await read("SELECT sql FROM sqlite_schema WHERE type='table' AND name='practice_gift_cards'"))[0]?.sql||"")?"g.value_cents-g.discount_cents":"g.value_cents";
  const refunds=tables.has("practice_admin_refunds")
    ? "COALESCE((SELECT SUM(r.amount_cents) FROM practice_admin_refunds r WHERE r.stripe_intent_id=p.stripe_intent_id AND r.booking_id=p.booking_id AND lower(r.currency)=lower(p.currency) AND r.livemode=1 AND r.stripe_status='succeeded'),0)"
    : "0";
  const bookings=`SELECT p.stripe_intent_id,u.stripe_session_id,p.amount_cents,p.currency,p.paid_at AS recorded_at,
    c.id AS client_id,c.name,b.starts_at,u.plan,${gifts?"CASE WHEN g.stripe_session_id IS NOT NULL THEN 1 ELSE 0 END":"0"} AS gift,
    ${gifts?`CASE WHEN g.stripe_session_id IS NOT NULL THEN g.gift_refunded_cents+g.booking_refunded_cents ELSE ${refunds} END`:refunds} AS refunded_cents,
    ${gifts?"COALESCE(g.refund_review,0) OR COALESCE(g.refund_hold,0)":"0"} AS refund_review
    FROM practice_payments p JOIN practice_bookings b ON b.id=p.booking_id
    JOIN clients c ON c.id=b.client_id JOIN purchases u ON u.id=b.purchase_id
    ${gifts?"LEFT JOIN practice_gift_cards g ON g.stripe_session_id=u.stripe_session_id AND g.stripe_intent_id=p.stripe_intent_id":""}`;
  // A combined cart is one Stripe payment. Do not also render a gift-only row for it.
  const giftOnly=gifts?` UNION ALL SELECT g.stripe_intent_id,g.stripe_session_id,${giftPaid} AS amount_cents,'usd',g.paid_at,
    NULL,NULL,NULL,NULL,1,g.gift_refunded_cents,g.refund_review OR g.refund_hold
    FROM practice_gift_cards g WHERE g.booking_cents=0 AND NOT EXISTS
    (SELECT 1 FROM practice_payments p WHERE p.stripe_intent_id=g.stripe_intent_id)`:"";
  const staffPayments=tables.has("practice_appointment_checkouts")?` UNION ALL
    SELECT x.stripe_intent_id,x.session_id,x.amount_cents,'usd',x.paid_at,c.id,c.name,x.starts_at,
    CASE WHEN x.operation LIKE 'cash:%' THEN 'staff-cash' ELSE 'staff-appointment' END,0,x.refunded_cents,0
    FROM practice_appointment_checkouts x JOIN clients c ON c.id=x.client_id WHERE x.status='paid'`:"";
  const topups=tables.has("practice_credit_topups")?` UNION ALL
    SELECT t.stripe_intent_id,t.stripe_session_id,t.amount_cents,'usd',t.paid_at,c.id,c.name,NULL,u.plan,0,0,t.state='revoked'
    FROM practice_credit_topups t JOIN clients c ON c.id=t.client_id JOIN purchases u ON u.id=t.purchase_id`:"";
  const rows=await read(`SELECT * FROM (${bookings}${giftOnly}${staffPayments}${topups}) ORDER BY datetime(recorded_at) DESC,stripe_intent_id DESC LIMIT ?`,pageLimit);
  const limits='<p class="muted">Latest '+pageLimit+' recorded checkouts at most. Appointment payments show the time checkout started; standalone gifts show the time they were recorded. Check Stripe for other purchases, later installments, or the current refund status.</p>';
  if(!rows.length)return header(false)+'<section id="payments"><h2>No website payments yet</h2><p>Paid website checkouts will appear here.</p>'+
    '<details class="payment-scope"><summary>What appears here</summary><p>Complimentary visits and gift redemptions aren’t charges.</p>'+limits+'</details></section>';
  const headers=["Recorded in Pacific time","Client","Purchase","Status","Amount collected","Links"];
  const body=rows.map(r=>{
    const client=r.client_id&&/^[a-z0-9_-]{1,128}$/i.test(r.client_id)?"/admin/clients/"+encodeURIComponent(r.client_id):"";
    const buyer=client?link(client,r.name||"Client"):esc(r.gift?"Gift card purchase":r.name||"Not recorded");
    const cash=r.plan==="staff-cash";
    const label=cash?"Cash payment":r.plan?(planName(r.plan)||"Appointment checkout")+(r.gift?" + gift card":""):"Gift card";
    const amount=dollars(r.amount_cents,r.currency);
    const refunded=Math.min(Number(r.refunded_cents)||0,Number(r.amount_cents)||0);
    const state=r.refund_review?"Check refund in Stripe":refunded>=r.amount_cents?"Refund recorded":refunded>0?"Partial refund recorded":"Paid";
    const local=client&&r.starts_at?link(client+"?tab=appointments","Appointments")+' · ':"";
    const provider=/^pi_[A-Za-z0-9]+$/.test(r.stripe_intent_id??"")?stripe+"payments/"+r.stripe_intent_id:stripe;
    return '<tr><td>'+esc(formatDate(utc(r.recorded_at)))+'</td><td>'+buyer+'</td><td>'+esc(label)+'</td><td>'+esc(state)+'</td><td>'+esc(amount)+
      (refunded>0?'<br><small>Refunded: '+esc(dollars(refunded,r.currency))+'</small>':'')+'</td><td>'+(cash?local.replace(/ · $/,""):local+external(provider,"View in Stripe"))+
      (/^cs_[A-Za-z0-9_]{1,128}$/.test(r.stripe_session_id??"")?'<br><small class="muted payment-reference">'+esc(r.stripe_session_id)+'</small>':'')+'</td></tr>';
  }).join("");
  return header()+'<section id="payments"><h2>Recent checkout payments</h2>'+limits+
    '<div class="table-scroll payments-table" tabindex="0" aria-label="Recent checkout payments"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join("")+
    '</tr></thead><tbody>'+body+'</tbody></table></div></section>';
}
