import {installmentPlan} from "./fixed-installments.mjs";

// ui_mode "custom" (Payment Element on our own page) needs this API version or newer.
export const embeddedStripeVersion="2025-09-30.clover";

// Missing configuration or an old frontend continues to use hosted checkout.
export function bookingPublishableKey(env, origin, liveOrigin) {
  const key=String(env.STRIPE_PUBLISHABLE_KEY||"");
  return origin===liveOrigin&&env.PRACTICE_EMBEDDED_BOOKING==="enabled"&&
    env.STRIPE_BOOKING_MODE==="live"&&/^pk_live_[A-Za-z0-9_]{30,}$/.test(key)?key:null;
}

export function embeddedBookingKeyFor(env, origin, liveOrigin, {plan, requested, staff=false}){
  if(staff||requested!==true||!(plan==="single"||(env.PRACTICE_EMBEDDED_INSTALLMENTS==="enabled"&&installmentPlan(plan))))return null;
  return bookingPublishableKey(env,origin,liveOrigin);
}

export function makeEmbeddedCheckout(params) {
  const {success_url,cancel_url,"custom_text[submit][message]":detail,...rest}=params;
  // custom_text isn't supported in custom mode; the page prints this line itself.
  return {...rest,...(detail?{"metadata[checkout_detail]":String(detail).slice(0,480)}:{}),ui_mode:"custom",return_url:success_url};
}

export function embeddedCheckoutReply(session,key) {
  if(!key||session?.livemode!==true||session.ui_mode!=="custom"||
    session.status!=="open"||session.payment_status!=="unpaid"||
    !/^cs_live_[A-Za-z0-9]+$/.test(session.id||"")||
    typeof session.client_secret!=="string"||
    !session.client_secret.startsWith(session.id+"_secret_")||
    session.client_secret.length>2048||
    !/^(?:[A-Za-z0-9_]|%[0-9a-fA-F]{2})+$/.test(session.client_secret))return null;
  return {checkout:{publishableKey:key,clientSecret:session.client_secret,...(session.metadata?.checkout_detail?{detail:session.metadata.checkout_detail}:{})}};
}
