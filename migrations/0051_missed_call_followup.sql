-- Missed-call follow-up: wait for the call and voicemail to finish, classify spam,
-- flag real missed calls until handled, store transcripts, and send at most one text-back.
ALTER TABLE practice_inbound_calls ADD COLUMN miss_reason TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN call_ended_at INTEGER;
ALTER TABLE practice_inbound_calls ADD COLUMN call_seconds INTEGER;
ALTER TABLE practice_inbound_calls ADD COLUMN voicemail_outcome TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN stir_verstat TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN caller_name TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN line_type TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN handled_at INTEGER;
ALTER TABLE practice_inbound_calls ADD COLUMN transcript TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN transcription_sid TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN transcription_status TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN spam_label TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN spam_reason TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN classified_at INTEGER;
ALTER TABLE practice_inbound_calls ADD COLUMN textback_status TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN textback_reason TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN textback_sid TEXT;
ALTER TABLE practice_inbound_calls ADD COLUMN textback_at INTEGER;
ALTER TABLE practice_inbound_calls ADD COLUMN textback_after INTEGER;
CREATE INDEX IF NOT EXISTS practice_inbound_calls_unhandled
 ON practice_inbound_calls(status, handled_at, created_at DESC);
CREATE TABLE IF NOT EXISTS practice_missed_call_textbacks (
 phone TEXT PRIMARY KEY,
 last_sent_at INTEGER NOT NULL,
 last_call_sid TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS practice_call_settings (
 key TEXT PRIMARY KEY,
 value TEXT NOT NULL
);
