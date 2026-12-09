-- Admin communications, independent of booking and payment records.
CREATE TABLE IF NOT EXISTS practice_communications (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('client','b2b','b2c')),
  contact_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('call','sms','email')),
  destination TEXT NOT NULL,
  subject TEXT,
  body TEXT,
  status TEXT NOT NULL,
  provider_id TEXT,
  duration_seconds INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS practice_communications_contact ON practice_communications(kind,contact_id,created_at DESC);
CREATE TABLE IF NOT EXISTS practice_contact_sms_consent (
  phone TEXT PRIMARY KEY, evidence TEXT NOT NULL, consented_at INTEGER NOT NULL,
  revoked_at INTEGER
);
