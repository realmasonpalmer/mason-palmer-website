-- Extend massage package eligibility from three to six calendar months
-- from the first visit. Existing credits and refund/settlement checks are unchanged.
-- Apply as one atomic D1 migration; do not run these statements separately.
DROP VIEW IF EXISTS practice_quick_book_packages;
CREATE VIEW practice_quick_book_packages AS
SELECT p.id,p.client_id,p.plan,p.sessions,b.starts_at AS first_visit,
 date(b.starts_at,'start of month','+6 months', printf('+%d days', min(
  CAST(strftime('%d',b.starts_at) AS INTEGER),
  CAST(strftime('%d',date(b.starts_at,'start of month','+7 months','-1 day')) AS INTEGER)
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
