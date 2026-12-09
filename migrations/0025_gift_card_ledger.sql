CREATE TABLE IF NOT EXISTS practice_gift_cards (
  stripe_session_id TEXT PRIMARY KEY,
  stripe_intent_id TEXT NOT NULL UNIQUE,
  gift_sku TEXT NOT NULL CHECK (gift_sku IN ('250','500','750')),
  value_cents INTEGER NOT NULL CHECK (value_cents = CAST(gift_sku AS INTEGER) * 100),
  remaining_cents INTEGER NOT NULL CHECK (remaining_cents >= 0 AND remaining_cents <= value_cents),
  code TEXT NOT NULL UNIQUE,
  purchaser_email TEXT NOT NULL,
  paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  email_accepted_at TEXT,
  provider_message_id TEXT,
  revoked_at TEXT
);
