CREATE TABLE IF NOT EXISTS practice_confirmation_copy (
 booking_id TEXT PRIMARY KEY REFERENCES practice_bookings(id),
 payload TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
