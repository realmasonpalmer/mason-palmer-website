-- Additive only: cache bookkeeping and indexes that reduce D1 rows read.
CREATE TABLE IF NOT EXISTS practice_table_versions(name TEXT PRIMARY KEY NOT NULL,version INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS practice_read_cache(name TEXT PRIMARY KEY NOT NULL,fingerprint TEXT NOT NULL,stored_at INTEGER NOT NULL,value TEXT NOT NULL);
-- An open conversation looks up the same person's checkout leads every few seconds.
CREATE INDEX IF NOT EXISTS practice_checkout_leads_email ON practice_checkout_leads(lower(email));
-- Today's counter and the notification feed read by date, not by contact.
CREATE INDEX IF NOT EXISTS practice_communications_recent ON practice_communications(created_at);
