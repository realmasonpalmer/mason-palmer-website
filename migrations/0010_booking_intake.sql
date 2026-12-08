CREATE TABLE IF NOT EXISTS practice_booking_intake (
 booking_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_bookings(id) ON DELETE CASCADE,
 schema_version INTEGER NOT NULL CHECK(schema_version=1),
 visit TEXT NOT NULL CHECK(visit IN ('first','returning','skip')),
 focus TEXT NOT NULL CHECK(focus IN ('relaxation','movement','body-awareness','discuss')),
 pressure TEXT NOT NULL CHECK(pressure IN ('light','medium','firm','discuss')),
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
