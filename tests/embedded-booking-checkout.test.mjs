import test from "node:test";
import assert from "node:assert/strict";
import {bookingPublishableKey,makeEmbeddedCheckout,embeddedCheckoutReply} from "../src/embedded-booking-checkout.mjs";

const key="pk_live_"+"x".repeat(50), origin="https://masonpalmer.co";
const env={STRIPE_BOOKING_MODE:"live",STRIPE_PUBLISHABLE_KEY:key,PRACTICE_EMBEDDED_BOOKING:"enabled"};
test("switch, live key and exact site origin all required",()=>{
  assert.equal(bookingPublishableKey(env,origin,origin),key);
  assert.equal(bookingPublishableKey({...env,PRACTICE_EMBEDDED_BOOKING:""},origin,origin),null);
  assert.equal(bookingPublishableKey({...env,STRIPE_PUBLISHABLE_KEY:key.replace("_live_","_test_")},origin,origin),null);
  assert.equal(bookingPublishableKey(env,"https://other.example",origin),null);
});
test("embedded parameters preserve booking fields and do not send hosted URLs",()=>{
  const args={success_url:origin+"/book/?session_id={CHECKOUT_SESSION_ID}",cancel_url:origin+"/book/","metadata[event]":"hold"};
  const p=makeEmbeddedCheckout(args);
  assert.equal(p.return_url,args.success_url);
  assert.equal(p.ui_mode,"embedded");
  assert.equal(p["metadata[event]"],"hold");
  assert.equal(p.redirect_on_completion,"always");
  assert.equal("success_url" in p,false);
  assert.equal("cancel_url" in p,false);
});
test("exposes only a valid open unpaid matching live session",()=>{
  const id="cs_live_example";
  const s={id,livemode:true,ui_mode:"embedded",status:"open",payment_status:"unpaid",client_secret:id+"_secret_abcdef"};
  assert.deepEqual(embeddedCheckoutReply(s,key),{checkout:{publishableKey:key,clientSecret:s.client_secret}});
  assert.deepEqual(embeddedCheckoutReply({...s,ui_mode:"embedded_page"},key),embeddedCheckoutReply(s,key));
  for(const change of [{livemode:false},{ui_mode:"hosted"},{status:"complete"},{payment_status:"paid"},{client_secret:"cs_live_other_secret_abcdef"}]){
    assert.equal(embeddedCheckoutReply({...s,...change},key),null);
  }
});
