CREATE TABLE IF NOT EXISTS practice_referrers (
  code TEXT PRIMARY KEY CHECK(length(code)=32),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS practice_referral_attributions (
  booking_id TEXT PRIMARY KEY REFERENCES practice_bookings(id),
  referrer_code TEXT NOT NULL REFERENCES practice_referrers(code),
  client_id TEXT NOT NULL UNIQUE REFERENCES clients(id),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  earned_at TEXT
);
CREATE INDEX IF NOT EXISTS practice_referrals_by_referrer ON practice_referral_attributions(referrer_code,earned_at);
CREATE TABLE IF NOT EXISTS practice_referral_redemptions (
  id TEXT PRIMARY KEY,
  referrer_code TEXT NOT NULL REFERENCES practice_referrers(code),
  kind TEXT NOT NULL CHECK(kind IN ('credit','upgrade')),
  units INTEGER NOT NULL CHECK(units BETWEEN 1 AND 5),
  note TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(kind<>'upgrade' OR units=1)
);
CREATE INDEX IF NOT EXISTS practice_referral_redemptions_by_referrer ON practice_referral_redemptions(referrer_code);
CREATE TABLE IF NOT EXISTS practice_referral_invites (
  booking_id TEXT PRIMARY KEY REFERENCES practice_bookings(id),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN('pending','accepted','needs_review')),
  provider_message_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
