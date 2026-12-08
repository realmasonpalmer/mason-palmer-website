CREATE TABLE IF NOT EXISTS practice_action_emails (
  kind TEXT NOT NULL CHECK(kind IN ('refund','cancel','reschedule')),
  operation_id TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  delivery_mode TEXT NOT NULL CHECK(delivery_mode IN ('live','sandbox')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','failed','accepted')),
  created_ms INTEGER NOT NULL,
  attempted_ms INTEGER,
  provider_id TEXT,
  PRIMARY KEY(kind,operation_id)
);
