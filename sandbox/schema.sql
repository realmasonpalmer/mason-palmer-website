-- Apply ONLY to a new, empty sandbox D1 database, never to production.
CREATE TABLE sandbox_environment (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL CHECK(name='mason-palmer-sandbox-v1'));
INSERT INTO sandbox_environment VALUES (1,'mason-palmer-sandbox-v1');
CREATE TABLE sandbox_calendar_events (
 calendar_id TEXT NOT NULL, id TEXT NOT NULL, event_json TEXT NOT NULL,
 PRIMARY KEY(calendar_id,id)
);
CREATE TABLE sandbox_provider_receipts (
 id TEXT PRIMARY KEY, provider TEXT NOT NULL, idempotency TEXT UNIQUE, payload TEXT NOT NULL,
 created_ms INTEGER NOT NULL
);
