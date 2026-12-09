CREATE TABLE IF NOT EXISTS practice_business_leads (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS practice_business_leads_recent ON practice_business_leads(created_at DESC,id);
CREATE TABLE IF NOT EXISTS practice_lead_pipeline_stages (
  segment TEXT NOT NULL CHECK(segment IN ('b2b','b2c')),
  lead_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(segment,lead_id),
  CHECK((segment='b2b' AND stage IN ('new','contacted','conversation','won','closed'))
     OR (segment='b2c' AND stage IN ('new','contacted','checkout','closed')))
);
