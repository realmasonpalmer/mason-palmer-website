CREATE TABLE IF NOT EXISTS practice_sequence_drafts (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL,
 trigger_key TEXT NOT NULL,
 steps_json TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS practice_sequence_drafts_recent ON practice_sequence_drafts(updated_at DESC, id);
