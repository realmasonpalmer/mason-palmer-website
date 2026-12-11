-- Private routing receipts: unassigned records do not retain body or full sender.
CREATE TABLE IF NOT EXISTS practice_inbound_sms_receipts (
 sid TEXT PRIMARY KEY,
 sender_suffix TEXT NOT NULL,
 received_at INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('assigned','unmatched','shared')),
 kind TEXT CHECK(kind IN ('client','b2b','b2c')),
 contact_id TEXT,
 CHECK((state='assigned' AND kind IS NOT NULL AND contact_id IS NOT NULL)
    OR (state!='assigned' AND kind IS NULL AND contact_id IS NULL))
);
CREATE INDEX IF NOT EXISTS practice_inbound_sms_receipts_recent
 ON practice_inbound_sms_receipts(state,received_at DESC);
