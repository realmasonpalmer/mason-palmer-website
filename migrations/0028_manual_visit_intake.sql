CREATE TABLE IF NOT EXISTS practice_manual_visit_intake (
 visit_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_manual_visits(id) ON DELETE CASCADE,
 schema_version INTEGER NOT NULL CHECK(schema_version=1),
 visit TEXT NOT NULL CHECK(visit IN ('first','returning','skip')),
 focus TEXT NOT NULL CHECK(focus IN ('relaxation','movement','body-awareness','discuss')),
 pressure TEXT NOT NULL CHECK(pressure IN ('light','medium','firm','discuss')),
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS practice_manual_confirmation_copy (
 visit_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_manual_visits(id) ON DELETE CASCADE,
 payload TEXT NOT NULL
);
