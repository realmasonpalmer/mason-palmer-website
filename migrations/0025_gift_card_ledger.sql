CREATE TABLE IF NOT EXISTS practice_gift_cards (
  stripe_session_id TEXT PRIMARY KEY,
  stripe_intent_id TEXT NOT NULL UNIQUE,
  gift_sku TEXT NOT NULL CHECK (gift_sku IN ('250','500','750')),
  value_cents INTEGER NOT NULL CHECK (value_cents = CAST(gift_sku AS INTEGER) * 100),
  remaining_cents INTEGER NOT NULL CHECK (remaining_cents >= 0 AND remaining_cents <= value_cents),
  booking_cents INTEGER NOT NULL DEFAULT 0 CHECK (booking_cents >= 0),
  gift_refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK (gift_refunded_cents BETWEEN 0 AND value_cents),
  booking_refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK (booking_refunded_cents BETWEEN 0 AND booking_cents),
  refund_review INTEGER NOT NULL DEFAULT 0 CHECK (refund_review IN (0,1)),
  refund_hold INTEGER NOT NULL DEFAULT 0 CHECK (refund_hold IN (0,1)),
  code TEXT NOT NULL UNIQUE,
  purchaser_email TEXT NOT NULL,
  paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  email_attempted_at INTEGER,
  email_accepted_at TEXT,
  provider_message_id TEXT,
  revoked_at TEXT
);


-- Each operation and each booking is unique. Debits and releases run inside
-- the same SQLite statement as the operation state transition.
CREATE TABLE IF NOT EXISTS practice_gift_redemptions (
  operation_id TEXT PRIMARY KEY,
  stripe_session_id TEXT NOT NULL REFERENCES practice_gift_cards(stripe_session_id),
  booking_ref TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  state TEXT NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','redeemed','released')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS practice_gift_redemptions_card ON practice_gift_redemptions(stripe_session_id,state);

CREATE TRIGGER IF NOT EXISTS practice_gift_reserve_before
BEFORE INSERT ON practice_gift_redemptions
BEGIN
  SELECT CASE WHEN NEW.state<>'reserved' OR NOT EXISTS (
    SELECT 1 FROM practice_gift_cards WHERE stripe_session_id=NEW.stripe_session_id
      AND revoked_at IS NULL AND refund_review=0 AND refund_hold=0
      AND remaining_cents>=NEW.amount_cents
  ) THEN RAISE(ABORT, 'gift_unavailable') END;
END;
CREATE TRIGGER IF NOT EXISTS practice_gift_reserve_after
AFTER INSERT ON practice_gift_redemptions
BEGIN
  UPDATE practice_gift_cards SET remaining_cents=remaining_cents-NEW.amount_cents
    WHERE stripe_session_id=NEW.stripe_session_id;
END;
CREATE TRIGGER IF NOT EXISTS practice_gift_redemption_transition
BEFORE UPDATE ON practice_gift_redemptions
BEGIN
  SELECT CASE WHEN OLD.operation_id<>NEW.operation_id OR OLD.stripe_session_id<>NEW.stripe_session_id
    OR OLD.booking_ref<>NEW.booking_ref OR OLD.amount_cents<>NEW.amount_cents
    OR OLD.state<>'reserved' OR NEW.state NOT IN ('redeemed','released')
    OR (NEW.state='redeemed' AND NOT EXISTS (
      SELECT 1 FROM practice_gift_cards c WHERE c.stripe_session_id=NEW.stripe_session_id
        AND revoked_at IS NULL AND refund_review=0 AND refund_hold=0
        AND c.value_cents-c.gift_refunded_cents>=(
          SELECT COALESCE(SUM(amount_cents),0) FROM practice_gift_redemptions
          WHERE stripe_session_id=c.stripe_session_id AND state IN ('reserved','redeemed')
        )
    )) THEN RAISE(ABORT, 'gift_invalid_transition') END;
END;
CREATE TRIGGER IF NOT EXISTS practice_gift_release_after
AFTER UPDATE OF state ON practice_gift_redemptions
WHEN NEW.state='released'
BEGIN
  UPDATE practice_gift_cards SET remaining_cents=MAX(0,value_cents-gift_refunded_cents-(
    SELECT COALESCE(SUM(amount_cents),0) FROM practice_gift_redemptions
    WHERE stripe_session_id=NEW.stripe_session_id AND state IN ('reserved','redeemed')
  )) WHERE stripe_session_id=NEW.stripe_session_id;
END;
