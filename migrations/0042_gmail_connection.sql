CREATE TABLE IF NOT EXISTS practice_gmail_oauth_pending (
 state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, verifier TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS practice_gmail_connection (
 id INTEGER PRIMARY KEY CHECK(id=1),
 generation TEXT NOT NULL,
 sealed_refresh TEXT NOT NULL,
 history_id TEXT NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 last_sync_at INTEGER,
 state TEXT NOT NULL DEFAULT 'ready'
);
