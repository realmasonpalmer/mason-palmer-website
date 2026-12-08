PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS practice_package_grants (
  purchase_id TEXT PRIMARY KEY REFERENCES purchases(id),
  source_payment_intent_id TEXT NOT NULL UNIQUE CHECK(length(source_payment_intent_id) > 3),
  allotted_sessions INTEGER NOT NULL CHECK(allotted_sessions IN (3, 6, 12)),
  active_from TEXT NOT NULL CHECK(length(active_from) = 24 AND substr(active_from, 24) = 'Z'),
  expires_at TEXT NOT NULL CHECK(length(expires_at) = 24 AND substr(expires_at, 24) = 'Z' AND expires_at > active_from),
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','revoked')),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS practice_package_adjustments (
  entry_id TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES practice_package_grants(purchase_id),
  delta INTEGER NOT NULL CHECK(delta IN (-1, 1)),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 240),
  actor TEXT NOT NULL CHECK(length(trim(actor)) BETWEEN 1 AND 254),
  remaining_after INTEGER NOT NULL CHECK(remaining_after >= 0),
  adjusted_at TEXT NOT NULL CHECK(length(adjusted_at) = 24 AND substr(adjusted_at, 24) = 'Z')
);
CREATE INDEX IF NOT EXISTS practice_package_adjustments_purchase ON practice_package_adjustments(purchase_id);

CREATE TRIGGER IF NOT EXISTS practice_package_adjustment_no_update
BEFORE UPDATE ON practice_package_adjustments
BEGIN
  SELECT RAISE(ABORT, 'Package adjustment entries are append-only');
END;

CREATE TRIGGER IF NOT EXISTS practice_package_adjustment_no_delete
BEFORE DELETE ON practice_package_adjustments
BEGIN
  SELECT RAISE(ABORT, 'Package adjustment entries are append-only');
END;
