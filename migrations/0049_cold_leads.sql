-- Cold leads stage on the B2B, B2C and Facebook boards. Apply before deploying the code that uses it.
-- SQLite cannot alter a CHECK, so the stage table is rebuilt with 'cold' allowed.
CREATE TABLE practice_lead_pipeline_stages_new (
  segment TEXT NOT NULL CHECK(segment IN ('b2b','b2c')),
  lead_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(segment,lead_id),
  CHECK((segment='b2b' AND stage IN ('cold','new','contacted','conversation','won','closed'))
     OR (segment='b2c' AND stage IN ('cold','new','past','contacted','checkout','closed')))
);
INSERT INTO practice_lead_pipeline_stages_new SELECT segment,lead_id,stage,revision,updated_at FROM practice_lead_pipeline_stages;
DROP TABLE practice_lead_pipeline_stages;
ALTER TABLE practice_lead_pipeline_stages_new RENAME TO practice_lead_pipeline_stages;

