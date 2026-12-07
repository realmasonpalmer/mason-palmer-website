// Stripe sandbox setup for the massage booking project. Node 20+.
// Dry run: node scripts/stripe-booking-catalog.mjs
// Provision sandbox products/prices only: inject STRIPE_SECRET_KEY securely, then add --apply-sandbox.
// Never use a live key. This script cannot take a payment or create an appointment.
import { pathToFileURL } from "node:url";

const option = (key, sessions, cents, payments, total) => Object.freeze({
  key, sessions, cents, payments, total, recurring: payments > 1,
  label: sessions === 1 ? "Single 90-minute session"
    : sessions + "-session package" + (payments === 1 ? " — paid in full" : " — " + payments + " monthly payments"),
});
export const catalog = Object.freeze([
  option("massage_single", 1, 22500, 1, 22500),
  option("massage_6_full", 6, 108000, 1, 108000),
  option("massage_6_2mo", 6, 60000, 2, 120000),
  option("massage_6_3mo", 6, 40000, 3, 120000),
  option("massage_12_full", 12, 216000, 1, 216000),
  option("massage_12_2mo", 12, 120000, 2, 240000),
  option("massage_12_3mo", 12, 80000, 3, 240000),
]);

// Stripe Billing request fields for a future, authenticated fulfillment handler.
// Use only after validating the actual sandbox Price; priceId must come from our catalog
// lookup, not from the visitor. No request is sent here.
export function installmentSchedule(key, { customerId, paymentMethodId, priceId }) {
  const item = catalog.find(x => x.key === key && x.recurring);
  if (!item || !/^cus_[A-Za-z0-9]+$/.test(customerId) ||
      !/^pm_[A-Za-z0-9]+$/.test(paymentMethodId) || !/^price_[A-Za-z0-9]+$/.test(priceId)) {
    throw new Error("Invalid installment option or Stripe IDs");
  }
  return {
    customer: customerId, start_date: "now", end_behavior: "cancel",
    "default_settings[collection_method]": "charge_automatically",
    "default_settings[default_payment_method]": paymentMethodId,
    "phases[0][duration][interval]": "month",
    "phases[0][duration][interval_count]": item.payments,
    "phases[0][items][0][price]": priceId,
    "phases[0][items][0][quantity]": 1,
    "metadata[booking_option]": key,
  };
}
export async function provisionSandbox(key, fetchImpl = fetch) {
  if (!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key ?? "")) throw new Error("Provide a Stripe sandbox secret or restricted key; live keys are refused.");
  const api = async (path, body, idem) => {
    const r = await fetchImpl("https://api.stripe.com/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + key,
        "Stripe-Version": "2026-11-18.endive",
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": idem } : {}),
      },
      ...(body ? { body: new URLSearchParams(body) } : {}),
    });
    if (!r.ok) throw new Error("Stripe sandbox request failed (HTTP " + r.status + "). Check the sandbox's API logs.");
    return r.json();
  };
  const results = [];
  for (const o of catalog) {
    const lookup = "mason_palmer_" + o.key + "_usd_v1";
    const listed = await api("prices?" + new URLSearchParams({ "lookup_keys[0]": lookup, limit: "2" }));
    if (!Array.isArray(listed.data) || listed.data.length > 1 || listed.has_more) throw new Error("Ambiguous catalog lookup: " + lookup);
    const price = listed.data[0] ?? await api("prices", {
      currency: "usd", unit_amount: String(o.cents), lookup_key: lookup, nickname: o.label,
      "product_data[name]": o.label,
      "metadata[booking_option]": o.key,
      "metadata[payment_count]": String(o.payments),
      "metadata[total_cents]": String(o.total),
      ...(o.recurring ? { "recurring[interval]": "month" } : {}),
    }, lookup);
    if (price.livemode !== false || !price.active || price.lookup_key !== lookup ||
        price.currency !== "usd" || price.unit_amount !== o.cents ||
        (o.recurring ? price.recurring?.interval !== "month" || price.recurring?.interval_count !== 1 : price.recurring != null) ||
        (price.metadata?.payment_count != null && price.metadata.payment_count !== String(o.payments)) ||
        (price.metadata?.total_cents != null && price.metadata.total_cents !== String(o.total))) {
      throw new Error("Existing catalog price differs from specification: " + lookup);
    }
    results.push({ option: o.key, priceId: price.id, paymentCount: o.payments });
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length && args[0] !== "--apply-sandbox")) throw new Error("Run with no arguments for a dry run, or --apply-sandbox.");
    console.table(args.length ? await provisionSandbox(process.env.STRIPE_SECRET_KEY) : catalog);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
