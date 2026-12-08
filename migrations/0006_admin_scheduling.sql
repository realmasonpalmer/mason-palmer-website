ALTER TABLE practice_bookings ADD COLUMN cancelled_at TEXT;
CREATE TABLE practice_schedule_actions (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES practice_bookings(id),
  kind TEXT NOT NULL CHECK(kind IN ('cancel','reschedule')),
  expected_start TEXT NOT NULL,
  target_start TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending','completed','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notice_subject TEXT,
  notice_body TEXT,
  CHECK((kind='cancel' AND target_start IS NULL) OR (kind='reschedule' AND target_start IS NOT NULL))
);
CREATE UNIQUE INDEX practice_schedule_pending ON practice_schedule_actions(booking_id) WHERE status='pending';
CREATE INDEX practice_schedule_history ON practice_schedule_actions(booking_id,created_at);
