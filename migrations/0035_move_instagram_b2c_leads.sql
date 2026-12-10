-- Instagram has its own funnel (practice_instagram_leads, keyed by profile handle).
-- Copy every B2C record that came from an Instagram source and has a usable
-- profile URL into it. The original B2C rows are left in place (payment history),
-- but the admin no longer shows them on the B2C board. Re-running is safe.
-- Records with no profile URL cannot be keyed by handle, so they stay on B2C.
INSERT OR IGNORE INTO practice_instagram_leads(handle,display_name,source,warm,stage,created_at)
WITH s AS (
  SELECT l.id,l.name,l.entry_cta,l.created_at,
    lower(substr(l.instagram_url,instr(lower(l.instagram_url),'instagram.com/')+14)) AS rest
  FROM practice_checkout_leads l
  WHERE l.entry_cta IN ('admin-instagram','admin-instagram-engaged')
    AND instr(lower(l.instagram_url),'instagram.com/')>0
), q AS (
  SELECT s.*,CASE WHEN instr(rest,'?')>0 THEN substr(rest,1,instr(rest,'?')-1) ELSE rest END AS r1 FROM s
), h AS (
  SELECT q.*,CASE WHEN instr(r1,'/')>0 THEN substr(r1,1,instr(r1,'/')-1) ELSE r1 END AS handle FROM q
)
SELECT h.handle,h.name,'moved from B2C',CASE WHEN h.entry_cta='admin-instagram-engaged' THEN 1 ELSE 0 END,
  CASE p.stage WHEN 'closed' THEN 'not_now' WHEN 'contacted' THEN 'dmed' ELSE 'new' END,h.created_at
FROM h LEFT JOIN practice_lead_pipeline_stages p ON p.segment='b2c' AND p.lead_id=h.id
WHERE h.handle<>'' AND length(h.handle)<=30 AND h.handle NOT GLOB '*[^a-z0-9._]*'
ORDER BY h.created_at DESC;
