CREATE TABLE IF NOT EXISTS practice_admin_refunds (
 id TEXT PRIMARY KEY,
 stripe_intent_id TEXT NOT NULL REFERENCES practice_payments(stripe_intent_id),
 stripe_charge_id TEXT NOT NULL,
 booking_id TEXT NOT NULL REFERENCES practice_bookings(id),
 requested_by TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
 currency TEXT NOT NULL,
 livemode INTEGER NOT NULL CHECK(livemode IN (0,1)),
 created_ms INTEGER NOT NULL,
 attempted_ms INTEGER,
 stripe_refund_id TEXT UNIQUE,
 stripe_status TEXT CHECK(stripe_status IN ('pending','requires_action','succeeded','failed','canceled')),
 updated_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS practice_admin_refunds_booking ON practice_admin_refunds(booking_id,created_ms);
CREATE UNIQUE INDEX IF NOT EXISTS practice_admin_refunds_inflight
 ON practice_admin_refunds(stripe_intent_id) WHERE attempted_ms IS NOT NULL AND stripe_refund_id IS NULL;
