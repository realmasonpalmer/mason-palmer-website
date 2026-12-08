-- Only verified paid bookings can acquire consent; do not backfill phone numbers.
CREATE TABLE IF NOT EXISTS practice_booking_sms_consent (
 booking_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_payments(booking_id) ON DELETE CASCADE,
 phone_e164 TEXT NOT NULL CHECK(phone_e164 GLOB '+1[2-9][0-9][0-9][2-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
 disclosure_version TEXT NOT NULL CHECK(length(disclosure_version) > 0),
 consented_at TEXT NOT NULL CHECK(length(consented_at) = 24)
);
