-- Apply after 0015. Existing manual visits continue unchanged with both fields NULL.
ALTER TABLE practice_manual_visits ADD COLUMN last_change_id TEXT;
ALTER TABLE practice_manual_visits ADD COLUMN cancelled_at TEXT;

CREATE TABLE IF NOT EXISTS practice_manual_schedule_actions (
 id TEXT PRIMARY KEY NOT NULL,
 visit_id TEXT NOT NULL REFERENCES practice_manual_visits(id),
 kind TEXT NOT NULL CHECK(kind IN ('move','cancel')),
 expected_start TEXT NOT NULL,
 target_start TEXT,
 started_at TEXT NOT NULL,
 recipient_email TEXT NOT NULL,
 recipient_name TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','applied','rejected')),
 calendar_attempted_at INTEGER,
 mail_state TEXT NOT NULL DEFAULT 'unsent' CHECK(mail_state IN ('unsent','pending','accepted','needs_review')),
 mail_attempted_at INTEGER,
 CHECK((kind='move' AND target_start IS NOT NULL AND expected_start<>target_start)
       OR (kind='cancel' AND target_start IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS manual_change_pending_visit ON practice_manual_schedule_actions(visit_id) WHERE state='pending';
CREATE UNIQUE INDEX IF NOT EXISTS manual_change_pending_target ON practice_manual_schedule_actions(target_start) WHERE state='pending' AND kind='move';
CREATE INDEX IF NOT EXISTS manual_change_visit ON practice_manual_schedule_actions(visit_id,started_at);

-- A verified, owner-confirmed cancellation returns exactly the original debit.
-- The initial pending-to-released compensation remains a separate trigger in 0015.
CREATE TRIGGER IF NOT EXISTS manual_cancel_package AFTER UPDATE OF state ON practice_manual_visits
WHEN OLD.state='confirmed' AND NEW.state='released' AND OLD.package_id IS NOT NULL
 AND NEW.cancelled_at IS NOT NULL
 AND EXISTS (SELECT 1 FROM practice_manual_schedule_actions a
   WHERE a.id=NEW.last_change_id AND a.visit_id=OLD.id AND a.kind='cancel' AND a.state='pending')
BEGIN
 INSERT INTO session_ledger(id,purchase_id,event_id,delta)
 VALUES('quick:'||OLD.id||':release',OLD.package_id,OLD.id,1) ON CONFLICT(purchase_id,event_id,delta) DO NOTHING;
END;
