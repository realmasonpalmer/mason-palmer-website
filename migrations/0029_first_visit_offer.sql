-- One discounted checkout per email, including concurrent attempts.
CREATE TABLE IF NOT EXISTS practice_first_visit_offer (
  email TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  stripe_session_id TEXT UNIQUE,
  created_ms INTEGER NOT NULL
);
