-- Engaged is now a stored B2C/Facebook stage meaning the person replied.
-- Apply this before deploying the code that writes engaged.
-- SQLite cannot alter a CHECK, so the stage table is rebuilt. Existing rows are copied unchanged.
-- Nobody is marked engaged by this migration. Facebook likes/comments stay derived from the lead source.
CREATE TABLE practice_lead_pipeline_stages_new (
  segment TEXT NOT NULL CHECK(segment IN ('b2b','b2c')),
  lead_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(segment,lead_id),
  CHECK((segment='b2b' AND stage IN ('cold','new','contacted','conversation','won','closed'))
     OR (segment='b2c' AND stage IN ('cold','new','past','contacted','engaged','checkout','closed')))
);
INSERT INTO practice_lead_pipeline_stages_new SELECT segment,lead_id,stage,revision,updated_at FROM practice_lead_pipeline_stages;
DROP TABLE practice_lead_pipeline_stages;
ALTER TABLE practice_lead_pipeline_stages_new RENAME TO practice_lead_pipeline_stages;
