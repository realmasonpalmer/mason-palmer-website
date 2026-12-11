-- No mailbox content or credentials in this index.
CREATE TABLE IF NOT EXISTS practice_gmail_outbound_id (
 communication_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_communications(id) ON DELETE CASCADE,
 message_id TEXT NOT NULL UNIQUE
);
