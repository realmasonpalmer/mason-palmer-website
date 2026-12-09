CREATE TABLE IF NOT EXISTS practice_saved_cards (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, stripe_customer TEXT NOT NULL,
 stripe_method TEXT NOT NULL UNIQUE, brand TEXT NOT NULL, last4 TEXT NOT NULL,
 consent_version TEXT NOT NULL, consent_evidence TEXT NOT NULL UNIQUE, consent_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS practice_saved_charge_requests (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, card_id TEXT NOT NULL REFERENCES practice_saved_cards(id),
 purchase_ref TEXT NOT NULL UNIQUE, authorization_evidence TEXT NOT NULL UNIQUE,
 amount INTEGER NOT NULL CHECK(amount > 0), currency TEXT NOT NULL CHECK(currency = 'usd'), authorized_at INTEGER NOT NULL,
 owner_email TEXT NOT NULL, created_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','fallback_allowed','in_review')),
 stripe_intent TEXT UNIQUE
);
