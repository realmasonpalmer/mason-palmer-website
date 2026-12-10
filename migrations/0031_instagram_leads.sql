CREATE TABLE IF NOT EXISTS practice_instagram_leads (
  handle TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  niche TEXT NOT NULL DEFAULT '',
  pain_signal TEXT NOT NULL DEFAULT '',
  score INTEGER NOT NULL DEFAULT 0 CHECK(score BETWEEN 0 AND 5),
  angle TEXT NOT NULL DEFAULT '',
  comment_1 TEXT NOT NULL DEFAULT '',
  comment_1_post TEXT NOT NULL DEFAULT '',
  comment_2 TEXT NOT NULL DEFAULT '',
  comment_2_post TEXT NOT NULL DEFAULT '',
  dm_draft TEXT NOT NULL DEFAULT '',
  followup_draft TEXT NOT NULL DEFAULT '',
  their_reply TEXT NOT NULL DEFAULT '',
  reply_draft TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new','liked','commented','dmed','followed_up','replied','booked','client','not_now')),
  last_touch_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS practice_instagram_leads_stage ON practice_instagram_leads(stage,score DESC,created_at);
CREATE TABLE IF NOT EXISTS practice_instagram_lead_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL,
  stage TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS practice_instagram_lead_events_at ON practice_instagram_lead_events(at);
