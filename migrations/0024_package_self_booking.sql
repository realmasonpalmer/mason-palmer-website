-- Apply as one atomic production migration. Owner quick-book rules are unchanged;
-- monthly package credits require a per-operation claim from the verified client route.
CREATE TABLE IF NOT EXISTS practice_self_package_ops (
 id TEXT PRIMARY KEY, package_id TEXT NOT NULL REFERENCES purchases(id), starts_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS practice_self_package_recovery (
 bucket TEXT PRIMARY KEY, starts_at INTEGER NOT NULL, count INTEGER NOT NULL
);
CREATE VIEW IF NOT EXISTS practice_self_book_packages AS
SELECT p.id,p.client_id,p.plan,p.sessions,b.starts_at AS first_visit,
 date(b.starts_at,'start of month','+6 months', printf('+%d days', min(
  CAST(strftime('%d',b.starts_at) AS INTEGER),
  CAST(strftime('%d',date(b.starts_at,'start of month','+7 months','-1 day')) AS INTEGER)
 )-1)) AS expires_on,
 p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining, b.id AS booking_id, pay.stripe_intent_id, f.schedule_id
FROM purchases p JOIN practice_bookings b ON b.purchase_id=p.id AND b.client_id=p.client_id
 JOIN practice_payments pay ON pay.booking_id=b.id
 LEFT JOIN practice_fixed_installments f ON f.booking_id=b.id AND f.plan=p.plan AND f.stripe_payment_intent_id=pay.stripe_intent_id AND f.state='scheduled'
WHERE (p.plan IN ('3-full','6-full','12-full') OR (p.plan IN ('6-2','6-3','12-2','12-3') AND f.schedule_id IS NOT NULL)) AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL
 AND EXISTS (SELECT 1 FROM session_ledger l WHERE l.purchase_id=p.id AND l.event_id=b.id AND l.delta=-1)
 AND NOT EXISTS (
   SELECT 1 FROM practice_admin_refunds r WHERE r.stripe_intent_id=pay.stripe_intent_id
    AND (r.stripe_status IN ('succeeded','pending','requires_action') OR (r.attempted_ms IS NOT NULL AND r.stripe_status IS NULL))
 );

DROP TRIGGER IF EXISTS manual_reserve_package;
CREATE TRIGGER IF NOT EXISTS manual_reserve_package AFTER INSERT ON practice_manual_visits
WHEN NEW.package_id IS NOT NULL AND NEW.state='pending'
BEGIN
 SELECT RAISE(ABORT,'quick_booking_package_changed')
 WHERE NOT EXISTS(SELECT 1 FROM practice_quick_book_packages q
   WHERE q.id=NEW.package_id AND q.client_id=NEW.client_id AND q.remaining=NEW.credits_before
    AND q.remaining>0 AND NEW.starts_at>q.first_visit AND date(NEW.starts_at)<q.expires_on)
 AND NOT EXISTS(SELECT 1 FROM practice_self_package_ops o JOIN practice_self_book_packages q ON q.id=o.package_id
    WHERE o.id=NEW.id AND o.package_id=NEW.package_id AND o.starts_at=NEW.starts_at AND o.created_at=NEW.created_at
    AND q.client_id=NEW.client_id AND q.remaining=NEW.credits_before AND q.remaining>0
    AND NEW.starts_at>q.first_visit AND date(NEW.starts_at)<q.expires_on);
 INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES('quick:'||NEW.id||':reserve',NEW.package_id,NEW.id,-1);
END;

