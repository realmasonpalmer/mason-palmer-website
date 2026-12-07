const zone = "America/Los_Angeles";
const calendar = "c_a46c051f3318a9c412dc4146b015d7b554b7957708f9e76133aa2635244e87a1@group.calendar.google.com";
const ADDRESS = "1311 SE Miller St, Portland, OR 97202";
const SLOT = 1800000, LENGTH = 5400000, DAYS = 30, HOLD_SECONDS = 1800;

// One entry per Stripe price. installments > 1 means a monthly plan that stops after that many payments.
const PLANS = {
  "single": { price: "price_1Uk9Du1iTSsvutijll9W4woO", name: "Single session", sessions: 1, label: "Pay once", amount: "$225", note: "", installments: 1 },
  "6-full": { price: "price_1Uk9EC1iTSsvutijDOQpHPXI", name: "6 sessions", sessions: 6, label: "Pay in full", amount: "$1,080", note: "Save $120", installments: 1 },
  "6-2": { price: "price_1Uk9EI1iTSsvutijsL4UAaDS", name: "6 sessions", sessions: 6, label: "2 monthly payments", amount: "$600", note: "$1,200 total", installments: 2 },
  "6-3": { price: "price_1Uk9EN1iTSsvutijSmWBzKut", name: "6 sessions", sessions: 6, label: "3 monthly payments", amount: "$400", note: "$1,200 total", installments: 3 },
  "12-full": { price: "price_1Uk9EW1iTSsvutijCCBwL6mI", name: "12 sessions", sessions: 12, label: "Pay in full", amount: "$2,160", note: "Save $240", installments: 1 },
  "12-2": { price: "price_1Uk9Eb1iTSsvutijiOuoAsnI", name: "12 sessions", sessions: 12, label: "2 monthly payments", amount: "$1,200", note: "$2,400 total", installments: 2 },
  "12-3": { price: "price_1Uk9Eg1iTSsvutijKLVosQUg", name: "12 sessions", sessions: 12, label: "3 monthly payments", amount: "$800", note: "$2,400 total", installments: 3 },
};

const b64 = x => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const enc = x => b64(new TextEncoder().encode(JSON.stringify(x)));
const reply = (x, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
class Fail extends Error { constructor(code, status = 500) { super(code); this.status = status; } }

async function googleToken(env) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Fail("missing_secret");
  let s; try { s = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON); } catch { throw new Fail("invalid_secret_json"); }
  if (!s.client_email || !s.private_key) throw new Fail("missing_service_account_fields");
  const now = Math.floor(Date.now() / 1000);
  const msg = enc({ alg: "RS256", typ: "JWT" }) + "." + enc({ iss: s.client_email, scope: "https://www.googleapis.com/auth/calendar", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 300 });
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(s.private_key.replace(/-----[^-]+-----|\s/g, "")), c => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const assertion = msg + "." + b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(msg)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!r.ok) throw new Fail("google_auth_" + r.status);
  return (await r.json()).access_token;
}

async function gcal(env, path, method = "GET", body) {
  const id = encodeURIComponent(env.GOOGLE_CALENDAR_ID || calendar);
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${id}/events${path}`, {
    method, headers: { Authorization: "Bearer " + await googleToken(env), "Content-Type": "application/json" }, body: body && JSON.stringify(body),
  });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Fail("calendar_write_" + r.status);
  return r.status === 204 ? {} : r.json();
}

async function busyTimes(env, from, to) {
  const id = env.GOOGLE_CALENDAR_ID || calendar;
  const r = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST", headers: { Authorization: "Bearer " + await googleToken(env), "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id }] }),
  });
  if (!r.ok) throw new Fail("calendar_http_" + r.status);
  const c = (await r.json()).calendars?.[id];
  if (!c || c.errors?.length || !Array.isArray(c.busy)) throw new Fail("calendar_access_or_response");
  return c.busy.map(b => [Date.parse(b.start), Date.parse(b.end)]);
}

const partsFmt = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function slotOk(t, busy, now) {
  if (t % SLOT || t < now + SLOT || t + LENGTH > now + DAYS * 86400000) return false;
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  if (!["Mon", "Tue", "Wed"].includes(p.weekday) || m < 540 || m + 90 > 1020) return false;
  return !busy.some(([s, e]) => s < t + LENGTH && e > t);
}

async function stripe(env, path, params, method = params ? "POST" : "GET") {
  if (!env.STRIPE_SECRET_KEY) throw new Fail("missing_stripe_key");
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method, headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded" },
    body: params && new URLSearchParams(params),
  });
  const data = await r.json();
  if (!r.ok) { console.error("Stripe error", path.split("/")[0], data.error?.code || r.status); throw new Fail("stripe_" + r.status); }
  return data;
}

const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const whenFmt = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

function eventBody(m, status) {
  const plan = PLANS[m.plan] || PLANS.single, start = Date.parse(m.start);
  return {
    summary: status === "confirmed" ? `Massage · ${m.name}` : `HOLD · ${m.name} (awaiting payment)`,
    status, location: ADDRESS,
    description: [`${plan.name} · ${plan.label}`, `Email: ${m.email}`, m.phone && `Phone: ${m.phone}`, m.note && `Note: ${m.note}`].filter(Boolean).join("\n"),
    start: { dateTime: new Date(start).toISOString(), timeZone: zone },
    end: { dateTime: new Date(start + LENGTH).toISOString(), timeZone: zone },
    extendedProperties: { private: { booking: status === "confirmed" ? "paid" : "hold", stripe: m.session || "" } },
  };
}

// Make a paid session's calendar event final. Safe to run more than once.
async function confirm(env, session) {
  const m = { ...session.metadata, session: session.id };
  if (session.status !== "complete" || !["paid", "no_payment_required"].includes(session.payment_status)) return { status: "pending" };
  const existing = m.event && await gcal(env, "/" + m.event);
  if (existing && existing.status !== "cancelled") {
    if (existing.extendedProperties?.private?.booking !== "paid") await gcal(env, "/" + m.event, "PATCH", eventBody(m, "confirmed"));
  } else {
    await gcal(env, "", "POST", eventBody(m, "confirmed"));
  }
  const plan = PLANS[m.plan];
  if (session.subscription && plan?.installments > 1) {
    const sub = await stripe(env, "subscriptions/" + session.subscription);
    if (!sub.cancel_at) {
      const end = new Date(sub.billing_cycle_anchor * 1000);
      end.setUTCMonth(end.getUTCMonth() + plan.installments);
      await stripe(env, "subscriptions/" + sub.id, { cancel_at: Math.floor(end / 1000) - 3600, proration_behavior: "none" });
    }
  }
  return { status: "confirmed", start: m.start, name: m.name, email: m.email, plan: m.plan, address: ADDRESS };
}

// Free a held time when checkout is abandoned.
async function release(env, eventId) {
  const ev = await gcal(env, "/" + eventId);
  const p = ev?.extendedProperties?.private;
  if (!ev || p?.booking !== "hold") return;
  if (p.stripe) {
    const s = await stripe(env, "checkout/sessions/" + p.stripe);
    if (s.status === "complete") return confirm(env, s);
    if (s.status === "open") await stripe(env, `checkout/sessions/${s.id}/expire`, {});
  }
  await gcal(env, "/" + eventId, "DELETE");
}

async function verifyWebhook(req, env) {
  const raw = await req.text(), sig = req.headers.get("stripe-signature") || "";
  if (!env.STRIPE_WEBHOOK_SECRET) throw new Fail("missing_webhook_secret");
  const parts = Object.fromEntries(sig.split(",").map(x => x.split("=")));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) throw new Fail("bad_signature", 400);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t + "." + raw)))].map(b => b.toString(16).padStart(2, "0")).join("");
  const given = sig.split(",").filter(x => x.startsWith("v1=")).map(x => x.slice(3));
  if (!given.some(g => g.length === mac.length && [...g].reduce((d, c, i) => d | (c.charCodeAt(0) ^ mac.charCodeAt(i)), 0) === 0)) throw new Fail("bad_signature", 400);
  return JSON.parse(raw);
}

const routes = {
  "GET /api/booking/availability": async (req, env) => {
    const now = Date.now(), end = now + DAYS * 86400000, busy = await busyTimes(env, now, end), slots = [];
    for (let t = Math.ceil(now / SLOT) * SLOT; t + LENGTH <= end; t += SLOT) if (slotOk(t, busy, now)) slots.push(new Date(t).toISOString());
    const plans = Object.entries(PLANS).map(([id, p]) => ({ id, name: p.name, label: p.label, amount: p.amount, note: p.note, installments: p.installments }));
    return reply({ slots, timeZone: zone, durationMinutes: 90, address: ADDRESS, plans, bookingEnabled: Boolean(env.STRIPE_SECRET_KEY) });
  },

  "POST /api/booking/checkout": async (req, env, u) => {
    const b = await req.json().catch(() => ({}));
    const plan = PLANS[b.plan], start = Date.parse(b.start), now = Date.now();
    const m = { plan: b.plan, start: new Date(start).toISOString(), name: clean(b.name, 80), email: clean(b.email, 120), phone: clean(b.phone, 30), note: clean(b.note, 400) };
    if (!plan || !m.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email) || !Number.isFinite(start)) return reply({ error: "Please check your details." }, 400);
    if (!env.STRIPE_SECRET_KEY) throw new Fail("missing_stripe_key");
    if (!slotOk(start, await busyTimes(env, start - LENGTH, start + 2 * LENGTH), now)) return reply({ error: "taken" }, 409);

    m.event = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
    await gcal(env, "", "POST", { id: m.event, ...eventBody(m, "tentative") });

    try {
      const price = await stripe(env, "prices/" + plan.price);
      const recurring = Boolean(price.recurring);
      const params = {
        mode: recurring ? "subscription" : "payment",
        "line_items[0][price]": plan.price, "line_items[0][quantity]": "1",
        customer_email: m.email,
        expires_at: String(Math.floor(now / 1000) + HOLD_SECONDS),
        success_url: `${u.origin}/book/?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${u.origin}/book/?release=${m.event}&plan=${b.plan}`,
        "custom_text[submit][message]": `${whenFmt.format(start)} Pacific · ${ADDRESS}. Your time is held for 30 minutes.`,
      };
      for (const [k, v] of Object.entries(m)) params[`metadata[${k}]`] = v;
      if (recurring) params["subscription_data[description]"] = `${plan.name} · ${plan.label}`;
      else { params["payment_intent_data[description]"] = `${plan.name} · ${whenFmt.format(start)} Pacific`; params.customer_creation = "always"; }
      const session = await stripe(env, "checkout/sessions", params);
      await gcal(env, "/" + m.event, "PATCH", { extendedProperties: { private: { booking: "hold", stripe: session.id } } });
      return reply({ url: session.url });
    } catch (e) {
      await gcal(env, "/" + m.event, "DELETE").catch(() => {});
      throw e;
    }
  },

  "GET /api/booking/confirm": async (req, env, u) => {
    const id = u.searchParams.get("session_id") || "";
    if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return reply({ error: "Not found" }, 404);
    return reply(await confirm(env, await stripe(env, "checkout/sessions/" + id)));
  },

  "POST /api/booking/release": async (req, env) => {
    const { event } = await req.json().catch(() => ({}));
    if (/^[0-9a-f]{32}$/.test(event || "")) await release(env, event);
    return reply({ ok: true });
  },

  "POST /api/stripe/webhook": async (req, env) => {
    const evt = await verifyWebhook(req, env), s = evt.data?.object;
    if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded") await confirm(env, s);
    if (evt.type === "checkout.session.expired" && s.metadata?.event) await release(env, s.metadata.event);
    return reply({ received: true });
  },
};

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const route = routes[`${req.method} ${u.pathname}`];
    if (!route) return reply({ error: "Not found" }, 404);
    try { return await route(req, env, u); }
    catch (e) {
      const code = e instanceof Fail ? e.message : "unexpected_error";
      console.error("Booking failed", u.pathname, code);
      return reply({ error: "Something went wrong. Please try again." }, e instanceof Fail && e.status < 500 ? e.status : 503);
    }
  },
};
