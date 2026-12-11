CREATE TABLE IF NOT EXISTS practice_inbound_calls (
 call_sid TEXT PRIMARY KEY,
 caller_phone TEXT,
 kind TEXT CHECK(kind IN ('client','b2b','b2c')),
 contact_id TEXT,
 status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','answered','missed')),
 created_at INTEGER NOT NULL,
 duration_seconds INTEGER,
 voicemail_attempt INTEGER NOT NULL DEFAULT 0,
 recording_sid TEXT UNIQUE,
 recording_seconds INTEGER,
 CHECK((kind IS NULL)=(contact_id IS NULL))
);
CREATE INDEX IF NOT EXISTS practice_inbound_calls_contact
 ON practice_inbound_calls(kind,contact_id,created_at DESC);
