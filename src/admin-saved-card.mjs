export const consentVersion = 'saved-card-one-time-v1';
export const consentCopy = 'Save this card securely with Stripe for future one-time purchases I specifically authorize. Saving is optional, and does not authorize any future charge. I can revoke permission to use this card through Practice Admin support.';
const HOUR = 3600_000;
const string = (v, re) => typeof v === 'string' && re.test(v);
const id = v => string(v, /^[a-zA-Z0-9_-]{8,100}$/);
const stripeId = (v, prefix) => string(v, new RegExp('^' + prefix + '_[a-zA-Z0-9]+$'));
const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

export function checkoutSaveParameters(verifiedOffer, consent) {
  // Call only using server-side opt-in evidence for this exact one-time checkout.
  if (verifiedOffer !== 'one_time' || consent?.checked !== true || consent.version !== consentVersion || !id(consent.id)) return {};
  return { customer_creation:'always', 'payment_intent_data[setup_future_usage]':'off_session',
    'metadata[saved_card_consent_id]':consent.id };
}

export async function recordOptedInCard({db, now, live}, {consent, session, intent, method}) {
  // Stripe objects must be retrieved server-side under the same verified Stripe account.
  if (!consent || consent.checked !== true || consent.version !== consentVersion || consent.offer !== 'one_time' ||
      !id(consent.id) || !id(consent.clientId) || !Number.isSafeInteger(consent.at) || consent.at > now ||
      session?.mode !== 'payment' || session.payment_status !== 'paid' || session.status !== 'complete' ||
      session.livemode !== live || intent?.livemode !== live || method?.livemode !== live ||
      session.id !== consent.sessionId || session.metadata?.saved_card_consent_id !== consent.id ||
      !stripeId(session.customer,'cus') || session.customer !== intent.customer || session.customer !== method.customer ||
      !stripeId(intent.id,'pi') || intent.id !== session.payment_intent || intent.status !== 'succeeded' || intent.setup_future_usage !== 'off_session' ||
      !stripeId(method.id,'pm') || method.id !== intent.payment_method || method.type !== 'card' || method.card?.wallet ||
      !string(method.card?.brand,/^[a-z0-9_]{2,25}$/) || !string(method.card?.last4,/^[0-9]{4}$/)) return false;
  await run(db,`INSERT INTO practice_saved_cards
    (id,client_id,stripe_customer,stripe_method,brand,last4,consent_version,consent_evidence,consent_at)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(stripe_method) DO NOTHING`,
    consent.id,consent.clientId,session.customer,method.id,method.card.brand,method.card.last4,consent.version,consent.id,consent.at);
  return true;
}

export async function cardSummary(db, clientId) {
  // Keep all Stripe identifiers on the server. The opaque id is only for the owner form.
  const result = await db.prepare('SELECT id,brand,last4 FROM practice_saved_cards WHERE client_id=? AND revoked_at IS NULL').bind(clientId).all();
  return result.results;
}

export async function revokeSavedCard(db, {clientId,cardId,now}) {
  // Do not detach a Stripe card: it can still service separately authorized installments.
  return run(db,'UPDATE practice_saved_cards SET revoked_at=? WHERE id=? AND client_id=? AND revoked_at IS NULL',now,cardId,clientId);
}

export async function chargeAuthorizedOnce(ctx, request) {
  // Caller must enforce verified owner auth, same-origin POST, live/sandbox isolation and owner review.
  // authorization must be a separately persisted, verified customer authorization (not just an owner checkbox).
  const {db,stripe,authorization,ownerEmail,now,live} = ctx;
  const {id:op,clientId,cardId,purchaseRef,amount,currency,reviewed} = request;
  if (!reviewed || !id(op) || !id(clientId) || !id(cardId) || !id(purchaseRef) || currency !== 'usd' ||
      !Number.isSafeInteger(amount) || amount < 50 || amount > 99999999 || !ownerEmail ||
      !authorization?.verified || !id(authorization.id) || authorization.clientId !== clientId ||
      authorization.cardId !== cardId || authorization.purchaseRef !== purchaseRef ||
      authorization.amount !== amount || authorization.currency !== currency ||
      !Number.isSafeInteger(authorization.at) || authorization.at > now || now - authorization.at > 72*HOUR)
    throw new Error('Independent authorization and exact owner review are required');
  const existing = () => one(db,'SELECT * FROM practice_saved_charge_requests WHERE id=?',op);
  let row = await existing();
  const card = await one(db,'SELECT * FROM practice_saved_cards WHERE id=? AND client_id=?',cardId,clientId);
  if (!card || card.consent_version !== consentVersion) throw new Error('Saved card unavailable');
  if (!row) {
    const r = await run(db,`INSERT INTO practice_saved_charge_requests (id,client_id,card_id,purchase_ref,authorization_evidence,amount,currency,authorized_at,owner_email,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,? FROM practice_saved_cards WHERE id=? AND client_id=? AND revoked_at IS NULL
      ON CONFLICT DO NOTHING`,
      op,clientId,cardId,purchaseRef,authorization.id,amount,currency,authorization.at,ownerEmail,now,cardId,clientId);
    row = await existing();
    if (!row && !r.meta?.changes) throw new Error('Revoked card or purchase/authorization already in use');
  }
  if (!row || row.client_id !== clientId || row.card_id !== cardId || row.purchase_ref !== purchaseRef ||
      row.authorization_evidence !== authorization.id || row.authorized_at !== authorization.at ||
      row.amount !== amount || row.currency !== currency || row.owner_email !== ownerEmail) throw new Error('Review no longer matches');
  if (row.status !== 'pending') return row.status;
  if (card.revoked_at != null || now - row.created_at >= 20*HOUR) return 'in_review';
  const details = {'amount':amount,currency,customer:card.stripe_customer,payment_method:card.stripe_method,
    'payment_method_types[0]':'card',off_session:'true',confirm:'true','metadata[practice_saved_charge]':op};
  let intent;
  try {
    intent = row.stripe_intent ? await stripe('payment_intents/'+row.stripe_intent) : await stripe('payment_intents',details,'saved-charge:'+op);
  } catch (e) {
    // Adapter may extract only Stripe's error.payment_intent object/ID. Never expose raw errors.
    const candidate = typeof e.paymentIntent === 'string' ? e.paymentIntent : e.paymentIntent?.id;
    if (!stripeId(candidate,'pi')) return 'in_review';
    try { intent = await stripe('payment_intents/'+candidate); } catch { return 'in_review'; }
  }
  if (!stripeId(intent?.id,'pi') || intent.livemode !== live || intent.customer !== card.stripe_customer ||
      intent.amount !== amount || intent.currency !== currency || intent.metadata?.practice_saved_charge !== op) return 'in_review';
  const linked = await run(db,`UPDATE practice_saved_charge_requests SET stripe_intent=? WHERE id=? AND status='pending' AND (stripe_intent IS NULL OR stripe_intent=?)`,
    intent.id,op,intent.id);
  if (!linked.meta?.changes) return (await existing())?.status || 'in_review';
  if (intent.status === 'succeeded' && intent.amount_received === amount) {
    await run(db,"UPDATE practice_saved_charge_requests SET status='paid' WHERE id=? AND status='pending' AND stripe_intent=?",op,intent.id);
  } else if (['requires_payment_method','requires_action','requires_confirmation','canceled'].includes(intent.status)) {
    if (intent.status !== 'canceled') {
      try {
        await stripe('payment_intents/'+intent.id+'/cancel',{},'saved-charge-cancel:'+op);
        intent = await stripe('payment_intents/'+intent.id);
      } catch { return 'in_review'; }
    }
    if (intent.status === 'canceled' && intent.id === (await existing())?.stripe_intent && intent.amount_received === 0)
      await run(db,"UPDATE practice_saved_charge_requests SET status='fallback_allowed' WHERE id=? AND status='pending' AND stripe_intent=?",op,intent.id);
  }
  const status = (await existing())?.status;
  return status === 'pending' ? 'in_review' : status;
}
