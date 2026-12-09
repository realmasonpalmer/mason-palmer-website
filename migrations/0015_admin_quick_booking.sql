-- Manual visits are distinct from paid checkout bookings; they never create Stripe objects.
CREATE TABLE IF NOT EXISTS practice_manual_visits (
 id TEXT PRIMARY KEY NOT NULL,
 client_id TEXT NOT NULL REFERENCES clients(id),
 starts_at TEXT NOT NULL,
 package_id TEXT REFERENCES purchases(id),
 credits_before INTEGER,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed','released')),
 mail_state TEXT NOT NULL DEFAULT 'unsent' CHECK(mail_state IN ('unsent','pending','accepted','needs_review')),
 mail_attempted_at INTEGER,
 calendar_attempted_at INTEGER,
 created_at TEXT NOT NULL,
 booked_at TEXT,
 CHECK((package_id IS NULL AND credits_before IS NULL) OR (package_id IS NOT NULL AND credits_before > 0))
);
CREATE UNIQUE INDEX IF NOT EXISTS manual_active_slot ON practice_manual_visits(starts_at) WHERE state IN ('pending','confirmed');
CREATE INDEX IF NOT EXISTS manual_client_visits ON practice_manual_visits(client_id,starts_at);

-- Conservative rollout: only settled pay-in-full packages with an intact charge and first booking.
-- Appointments start during Pacific daytime; their stored UTC dates are the same as local dates.
CREATE VIEW IF NOT EXISTS practice_quick_book_packages AS
SELECT p.id,p.client_id,p.plan,p.sessions,b.starts_at AS first_visit,
 date(b.starts_at,'start of month','+3 months', printf('+%d days', min(
  CAST(strftime('%d',b.starts_at) AS INTEGER),
  CAST(strftime('%d',date(b.starts_at,'start of month','+4 months','-1 day')) AS INTEGER)
 )-1)) AS expires_on,
 p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining
FROM purchases p JOIN practice_bookings b ON b.purchase_id=p.id AND b.client_id=p.client_id
 JOIN practice_payments pay ON pay.booking_id=b.id
WHERE p.plan IN ('3-full','6-full','12-full') AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL
 AND EXISTS (SELECT 1 FROM session_ledger l WHERE l.purchase_id=p.id AND l.event_id=b.id AND l.delta=-1)
 AND NOT EXISTS (
   SELECT 1 FROM practice_admin_refunds r WHERE r.stripe_intent_id=pay.stripe_intent_id
    AND (r.stripe_status IN ('succeeded','pending','requires_action') OR (r.attempted_ms IS NOT NULL AND r.stripe_status IS NULL))
 );

-- Recheck and debit in the same SQLite transaction as the durable manual reservation.
CREATE TRIGGER IF NOT EXISTS manual_reserve_package AFTER INSERT ON practice_manual_visits
WHEN NEW.package_id IS NOT NULL AND NEW.state='pending'
BEGIN
 SELECT RAISE(ABORT,'quick_booking_package_changed')
 WHERE NOT EXISTS(SELECT 1 FROM practice_quick_book_packages q
   WHERE q.id=NEW.package_id AND q.client_id=NEW.client_id AND q.remaining=NEW.credits_before
    AND q.remaining>0 AND NEW.starts_at>q.first_visit AND date(NEW.starts_at)<q.expires_on);
 INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES('quick:'||NEW.id||':reserve',NEW.package_id,NEW.id,-1);
END;

-- Only explicit, safely reconciled releases restore a credit; an ambiguous Calendar result does not.
CREATE TRIGGER IF NOT EXISTS manual_release_package AFTER UPDATE OF state ON practice_manual_visits
WHEN OLD.state='pending' AND NEW.state='released' AND OLD.package_id IS NOT NULL
BEGIN
 INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES('quick:'||OLD.id||':release',OLD.package_id,OLD.id,1);
END;
