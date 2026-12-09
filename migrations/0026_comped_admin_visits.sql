-- Apply before offering complimentary sessions. Every existing visit stays 90 minutes.
ALTER TABLE practice_manual_visits ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 90
 CHECK (duration_minutes IN (30,90) AND (duration_minutes=90 OR package_id IS NULL));
