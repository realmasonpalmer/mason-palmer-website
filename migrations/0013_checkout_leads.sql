CREATE TABLE IF NOT EXISTS practice_checkout_leads (
 id TEXT PRIMARY KEY NOT NULL,
 plan TEXT NOT NULL,
 starts_at TEXT NOT NULL,
 name TEXT NOT NULL,
 email TEXT NOT NULL,
 phone TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 stripe_session_id TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS practice_checkout_leads_recent ON practice_checkout_leads(created_at);
