CREATE TABLE IF NOT EXISTS practice_lead_magnets (
 id TEXT PRIMARY KEY,
 slug TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 cta TEXT NOT NULL,
 destination TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Anonymous aggregate event counts only. No IP, cookie, referrer, or contact ID.
CREATE TABLE IF NOT EXISTS practice_lead_magnet_days (
 magnet_id TEXT NOT NULL REFERENCES practice_lead_magnets(id),
 day TEXT NOT NULL,
 views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
 clicks INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
 PRIMARY KEY (magnet_id, day)
);
