// A client's first paid booking keeps the card on their Stripe customer, so the owner can
// check them out after a visit. Stripe holds the card; the notice sits beside the pay button.
export const SAVED_CARD_NOTICE="Stripe will securely save your card. It is only charged for future visits or plans you approve.";
export function saveBookingCard(params){
 const key="custom_text[submit][message]",text=(params[key]||"").trim();
 return {...params,"payment_intent_data[setup_future_usage]":"off_session",
  [key]:(text?text+(/[.!?]$/.test(text)?" ":". "):"")+SAVED_CARD_NOTICE};
}
