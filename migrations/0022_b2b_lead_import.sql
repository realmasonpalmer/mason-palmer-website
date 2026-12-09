CREATE TABLE IF NOT EXISTS practice_business_lead_sources (
 lead_id TEXT PRIMARY KEY REFERENCES practice_business_leads(id) ON DELETE CASCADE,
 company_website TEXT NOT NULL DEFAULT '',
 job_title TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL DEFAULT '',
 source_url TEXT NOT NULL,
 fit_reason TEXT NOT NULL,
 imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
