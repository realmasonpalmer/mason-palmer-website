const PLAN_SESSIONS = Object.freeze({
  "3-full": 3, "6-full": 6, "6-2": 6, "6-3": 6, "12-full": 12, "12-2": 12, "12-3": 12,
});
const OWNER = "hello@masonpalmer.co";

class PackageError extends Error {
  constructor(code) { super(code); this.name = "PackageError"; this.code = code; }
}
const reject = code => { throw new PackageError(code); };
const iso = (value, code) => {
  if (!(value instanceof Date) && (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value))) reject(code);
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) reject(code);
  const canonical = parsed.toISOString();
  if (canonical.length !== 24) reject(code);
  return canonical;
};
const identifier = input => typeof input === "string" && input.length <= 255 && /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(input);

export async function listActivePackages(db, { clientId, now = new Date() }) {
  if (!identifier(clientId)) reject("invalid_client");
  if (!db) return [];
  const at = iso(now, "invalid_client");
  const { results } = await db.prepare(`
    SELECT p.id AS packageId, g.allotted_sessions AS sessions,
      g.allotted_sessions + COALESCE((SELECT SUM(a.delta) FROM practice_package_adjustments a WHERE a.purchase_id = p.id), 0) AS remaining,
      g.active_from AS startsAt, g.expires_at AS expiresAt
    FROM practice_package_grants g JOIN purchases p ON p.id = g.purchase_id
    WHERE p.client_id = ? AND g.state = 'active' AND g.active_from <= ? AND g.expires_at > ?
    ORDER BY g.expires_at, p.id
  `).bind(clientId, at, at).all();
  return results || [];
}

// Future trusted fulfillment only: caller must verify settled Stripe payment for
// this purchase and supply explicit activation/expiry. No checkout or backfill here.
export async function recordVerifiedPackageGrant(db, { clientId, purchaseId, sourcePaymentIntentId, startsAt, expiresAt }) {
  if (!db || !identifier(clientId) || !identifier(purchaseId) || typeof sourcePaymentIntentId !== "string"
      || !/^pi_[A-Za-z0-9]{1,100}$/.test(sourcePaymentIntentId)) reject("invalid_package_grant");
  const start = iso(startsAt, "invalid_package_grant"), end = iso(expiresAt, "invalid_package_grant");
  if (start >= end) reject("invalid_package_grant");
  const p = await db.prepare("SELECT plan, sessions FROM purchases WHERE id = ? AND client_id = ?").bind(purchaseId, clientId).first();
  if (!p || !Object.hasOwn(PLAN_SESSIONS, p.plan) || p.sessions !== PLAN_SESSIONS[p.plan]) reject("unverified_package_purchase");
  await db.prepare(`
    INSERT INTO practice_package_grants (purchase_id, source_payment_intent_id, allotted_sessions, active_from, expires_at)
    SELECT id, ?, sessions, ?, ? FROM purchases WHERE id = ? AND client_id = ? AND plan = ? AND sessions = ?
    ON CONFLICT DO NOTHING
  `).bind(sourcePaymentIntentId, start, end, purchaseId, clientId, p.plan, p.sessions).run();
  const grant = await db.prepare(`SELECT source_payment_intent_id AS payment, allotted_sessions AS sessions,
    active_from AS startsAt, expires_at AS expiresAt FROM practice_package_grants WHERE purchase_id = ?`).bind(purchaseId).first();
  if (!grant || grant.payment !== sourcePaymentIntentId || grant.sessions !== p.sessions || grant.startsAt !== start || grant.expiresAt !== end)
    reject("package_grant_conflict");
  return { packageId: purchaseId, sessions: grant.sessions, startsAt: start, expiresAt: end };
}

const loadAdjustment = (db, entryId) => db.prepare(`
  SELECT a.entry_id AS entryId, a.purchase_id AS packageId, a.delta, a.reason, a.actor,
    a.remaining_after AS remaining, p.client_id AS clientId
  FROM practice_package_adjustments a JOIN purchases p ON p.id = a.purchase_id WHERE a.entry_id = ?
`).bind(entryId).first();

const response = (entry, input, replayed) => {
  if (entry.clientId !== input.clientId || entry.packageId !== input.packageId || entry.delta !== input.delta ||
      entry.actor !== input.actor || entry.reason !== input.reason) reject("adjustment_conflict");
  return { entryId: entry.entryId, packageId: entry.packageId, delta: entry.delta, remaining: entry.remaining, replayed };
};

export async function adjustPackageCredits(db, { clientId, packageId, delta, reason, actor, idempotencyKey, now = new Date() }) {
  if (!db || !identifier(clientId) || !identifier(packageId) || !identifier(idempotencyKey)
      || idempotencyKey.length < 16 || ![-1, 1].includes(delta) || actor !== OWNER || typeof reason !== "string") reject("invalid_adjustment");
  reason = reason.trim();
  if (!reason || reason.length > 240 || /[\u0000-\u001f\u007f]/.test(reason)) reject("invalid_adjustment");
  const at = iso(now, "invalid_adjustment");
  const input = { clientId, packageId, delta, reason, actor };
  const existing = await loadAdjustment(db, idempotencyKey);
  if (existing) return response(existing, input, true);

  // Balance calculation, guard and write occur in one SQLite write transaction.
  const result = await db.prepare(`
    WITH package_state AS (
      SELECT g.purchase_id, g.allotted_sessions,
        g.allotted_sessions + COALESCE((SELECT SUM(a.delta) FROM practice_package_adjustments a WHERE a.purchase_id = g.purchase_id), 0) AS balance
      FROM practice_package_grants g JOIN purchases p ON p.id = g.purchase_id
      WHERE g.purchase_id = ? AND p.client_id = ? AND g.state = 'active' AND g.active_from <= ? AND g.expires_at > ?
    )
    INSERT INTO practice_package_adjustments (entry_id, purchase_id, delta, reason, actor, remaining_after, adjusted_at)
    SELECT ?, purchase_id, ?, ?, ?, balance + ?, ? FROM package_state
    WHERE balance + ? BETWEEN 0 AND allotted_sessions
    ON CONFLICT(entry_id) DO NOTHING
  `).bind(packageId, clientId, at, at, idempotencyKey, delta, reason, actor, delta, at, delta).run();

  const saved = await loadAdjustment(db, idempotencyKey);
  if (saved) return response(saved, input, result?.meta?.changes !== 1);
  const grant = await db.prepare(`SELECT g.state, g.active_from AS startsAt, g.expires_at AS expiresAt
    FROM practice_package_grants g JOIN purchases p ON p.id = g.purchase_id
    WHERE g.purchase_id = ? AND p.client_id = ?`).bind(packageId, clientId).first();
  if (!grant) reject("package_not_found");
  if (grant.state !== "active" || at < grant.startsAt || at >= grant.expiresAt) reject("package_inactive");
  reject("credit_limit");
}
