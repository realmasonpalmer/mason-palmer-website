CREATE TABLE IF NOT EXISTS practice_booking_intake_v2 (
 booking_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_bookings(id) ON DELETE CASCADE,
 sealed TEXT NOT NULL,
 form_version INTEGER NOT NULL CHECK(form_version=2),
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
