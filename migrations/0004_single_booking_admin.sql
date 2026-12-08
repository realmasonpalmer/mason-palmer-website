CREATE TABLE IF NOT EXISTS practice_bookings (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES clients(id),
 purchase_id TEXT NOT NULL UNIQUE REFERENCES purchases(id),
 starts_at TEXT NOT NULL,
 calendar_status TEXT NOT NULL CHECK(calendar_status IN ('pending','confirmed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS practice_payments (
 stripe_intent_id TEXT PRIMARY KEY,
 booking_id TEXT NOT NULL UNIQUE REFERENCES practice_bookings(id),
 amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
 currency TEXT NOT NULL,
 paid_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS practice_bookings_starts ON practice_bookings(starts_at);
CREATE INDEX IF NOT EXISTS practice_bookings_client ON practice_bookings(client_id);
CREATE INDEX IF NOT EXISTS practice_payments_paid ON practice_payments(paid_at);
