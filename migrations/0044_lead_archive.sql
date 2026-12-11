-- Archive is reversible. It does not mutate a pipeline stage or remove a lead.
CREATE TABLE IF NOT EXISTS practice_lead_archive (
  archive_key TEXT PRIMARY KEY NOT NULL,
  lead_name TEXT NOT NULL,
  lead_source TEXT NOT NULL,
  stage_label TEXT NOT NULL,
  archived_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS practice_lead_archive_by_date ON practice_lead_archive (archived_at DESC, archive_key);
