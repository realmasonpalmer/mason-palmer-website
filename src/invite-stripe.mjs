export const INVITE_PLANS = Object.freeze({
  "invite-60": Object.freeze({minutes:60,cents:7500,price:"price_1Ukt9a1iTSsvutijiYvSWvdq"}),
  "invite-90": Object.freeze({minutes:90,cents:15000,price:"price_1Ukt9p1iTSsvutijuMuxLKED"}),
});
export const invitePlan = plan => Object.hasOwn(INVITE_PLANS, plan || "");
export function validInviteSession(row, session) {
  const m=session?.metadata, offer=INVITE_PLANS[row?.plan];
  return !!(offer && row.session_id && row.session_id===session.id && row.event_id===m?.event
    && row.invite_id===m.invite && row.plan===m.plan && row.starts_at===m.start
    && session.mode==="payment" && session.livemode===true && session.currency==="usd"
    && session.amount_total===offer.cents && !m.booking_offer && !m.referral && !m.gift_sku);
}
export async function prepareInviteStripe(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS practice_invite_checkout (
    invite_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, plan TEXT NOT NULL CHECK(plan IN ('invite-60','invite-90')),
    starts_at TEXT NOT NULL, session_id TEXT UNIQUE
  )`).run();
}
