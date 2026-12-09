export const GIFT_FLOW="masonpalmer-co-gift-card-v1";
const gifts=Object.freeze({
  "250":Object.freeze({sku:"250",cents:25000,sessions:1}),
  "500":Object.freeze({sku:"500",cents:50000,sessions:2}),
  "750":Object.freeze({sku:"750",cents:75000,sessions:3}),
});
export const giftSku=value=>typeof value==="string"&&Object.hasOwn(gifts,value)?gifts[value]:null;
export const giftLabel=gift=>`Massage gift card · ${gift.sessions} ${gift.sessions===1?"session":"sessions"}`;
export function giftLineItem(gift,index=0){
  if(!gift || giftSku(gift.sku)!==gift || ![0,1].includes(index))throw Error("unknown_gift_product");
  const key=`line_items[${index}]`;
  return {
    [key+"[price_data][currency]"]:"usd",
    [key+"[price_data][product_data][name]"]:giftLabel(gift),
    [key+"[price_data][product_data][description]"]:"Private 90-minute massage in Portland, Oregon. Digital card delivered by email.",
    [key+"[price_data][product_data][metadata][gift_sku]"]:gift.sku,
    [key+"[price_data][unit_amount]"]:String(gift.cents),
    [key+"[quantity]"]:"1",
    "metadata[gift_sku]":gift.sku,
  };
}
export function verifiedGift(session,{live,serviceCents=0}){
  const gift=giftSku(session?.metadata?.gift_sku);
  if(!gift || !Number.isSafeInteger(serviceCents) || serviceCents<0 || session.livemode!==live
    || !new RegExp(live?"^cs_live_[a-zA-Z0-9]+$":"^cs_test_[a-zA-Z0-9]+$").test(session.id||"")
    || session.mode!=="payment" || session.status!=="complete" || session.payment_status!=="paid"
    || session.currency!=="usd" || session.amount_total!==gift.cents+serviceCents
    || (serviceCents===0 && session.metadata.flow!==GIFT_FLOW))return null;
  return gift;
}
const esc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function giftDelivery(gift,code,email){
  const value=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(gift.cents/100);
  const sessions=gift.sessions+" private, 90-minute "+(gift.sessions===1?"massage":"massages");
  const text=`Your Mason Palmer massage gift card is ready.\n\n${value} · ${sessions}\nGift card code: ${code}\n\nYou can forward this email to the recipient. They can use the code at https://masonpalmer.co/book/gift/redeem/. For help, email hello@masonpalmer.co.`;
  const html='<section style="max-width:580px;color:#29221e;font:16px/1.5 Arial,sans-serif"><h1 style="font:32px Georgia,serif">Your gift card is ready.</h1>'
    +'<div style="background:#29221e;background-image:radial-gradient(circle at 100% 0,transparent 26%,#937052 26.5%,transparent 27%,transparent 39%,#937052 39.5%,transparent 40%);border:1px solid #a78466;border-radius:14px;padding:24px;color:#fff5eb">'
    +'<p style="color:#edc29b;letter-spacing:.1em">MASON PALMER · MASSAGE GIFT CARD</p><p style="margin:4px 0;font:48px Georgia,serif">'+esc(value)+'</p><p>'+esc(sessions)+'</p>'
    +'<p style="border-top:1px solid #957a67;padding-top:12px">GIFT CARD CODE<br><strong style="font:20px monospace">'+esc(code)+'</strong></p></div>'
    +'<p>Forward this email to the recipient. They can <a href="https://masonpalmer.co/book/gift/redeem/">book with this gift card</a>. For help, email <a href="mailto:hello@masonpalmer.co">hello@masonpalmer.co</a>.</p></section>';
  return {to:email,subject:"Your Mason Palmer gift card",text,html};
}
export function newGiftCode(){
  return "MP-"+[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase().match(/.{1,8}/g).join("-");
}
export async function issuePaidGift(db,session,gift,send){
  const email=String(session.customer_details?.email||session.customer_email||"").trim().toLowerCase();
  const intent=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id;
  const bookingCents=session.amount_total-gift?.cents;
  if(!gift || !Number.isSafeInteger(bookingCents) || bookingCents<0 || !/^pi_[a-zA-Z0-9]+$/.test(intent||"") || email.length>254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))
    throw Error("gift_source_missing");
  await db.prepare(`INSERT INTO practice_gift_cards
    (stripe_session_id,stripe_intent_id,gift_sku,value_cents,remaining_cents,booking_cents,code,purchaser_email)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(stripe_session_id) DO NOTHING`).bind(session.id,intent,gift.sku,gift.cents,gift.cents,bookingCents,newGiftCode(),email).run();
  const row=await db.prepare("SELECT * FROM practice_gift_cards WHERE stripe_session_id=?").bind(session.id).first();
  if(!row||row.stripe_intent_id!==intent||row.gift_sku!==gift.sku||row.value_cents!==gift.cents||row.booking_cents!==bookingCents||row.purchaser_email!==email)throw Error("gift_source_mismatch");
  if(row.revoked_at || row.email_accepted_at || row.refund_review || row.refund_hold)return;
  const receipt=await send("paid-gift:"+session.id,giftDelivery(gift,row.code,email));
  if(typeof receipt!=="string" || !receipt)throw Error("gift_email_unconfirmed");
  await db.prepare(`UPDATE practice_gift_cards SET email_accepted_at=CURRENT_TIMESTAMP,
    provider_message_id=? WHERE stripe_session_id=? AND email_accepted_at IS NULL`).bind(receipt,session.id).run();
}
