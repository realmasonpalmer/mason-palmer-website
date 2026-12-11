-- DM draft and notes for Facebook leads (B2C rows with entry_cta admin-facebook*),
-- matching the Instagram funnel. App code caps dm_draft at 600 and notes at 1000 chars.
ALTER TABLE practice_checkout_leads ADD COLUMN dm_draft TEXT NOT NULL DEFAULT '';
ALTER TABLE practice_checkout_leads ADD COLUMN notes TEXT NOT NULL DEFAULT '';
