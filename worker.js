const zone = "America/Los_Angeles";
const calendar = "c_a46c051f3318a9c412dc4146b015d7b554b7957708f9e76133aa2635244e87a1@group.calendar.google.com";
const ADDRESS = "1311 SE Miller St, Portland, OR 97202";
const SLOT = 1800000, LENGTH = 5400000, BUFFER = 1800000, DAYS = 30, HOLD_SECONDS = 1920;

// One entry per Stripe price. installments > 1 means a monthly plan that stops after that many payments.
// price null means the sandbox price is not created yet.
const PLANS = {
  "single": { price: "price_1Uk9Du1iTSsvutijll9W4woO", name: "Single session", sessions: 1, label: "Pay once", amount: "$250", note: "", installments: 1 },
  "3-full": { price: null, name: "3 sessions", sessions: 3, label: "Pay in full", amount: "$720", note: "$240 a session", installments: 1 },
  "6-full": { price: "price_1Uk9EC1iTSsvutijDOQpHPXI", name: "6 sessions", sessions: 6, label: "Pay in full", amount: "$1,200", note: "$200 a session", installments: 1 },
  "6-2": { price: "price_1Uk9EI1iTSsvutijsL4UAaDS", name: "6 sessions", sessions: 6, label: "2 monthly payments", amount: "$645", note: "$215 a session", installments: 2 },
  "6-3": { price: "price_1Uk9EN1iTSsvutijSmWBzKut", name: "6 sessions", sessions: 6, label: "3 monthly payments", amount: "$450", note: "$225 a session", installments: 3 },
  "12-full": { price: "price_1Uk9EW1iTSsvutijCCBwL6mI", name: "12 sessions", sessions: 12, label: "Pay in full", amount: "$2,280", note: "$190 a session", installments: 1 },
  "12-2": { price: "price_1Uk9Eb1iTSsvutijiOuoAsnI", name: "12 sessions", sessions: 12, label: "2 monthly payments", amount: "$1,230", note: "$205 a session", installments: 2 },
  "12-3": { price: "price_1Uk9Eg1iTSsvutijKLVosQUg", name: "12 sessions", sessions: 12, label: "3 monthly payments", amount: "$860", note: "$215 a session", installments: 3 },
};

const BOOKING_FLOW = "masonpalmer-co-massage-v1";
const EXPECTED_CENTS = {
  single: 25000, "3-full": 72000, "6-full": 120000, "6-2": 64500, "6-3": 45000,
  "12-full": 228000, "12-2": 123000, "12-3": 86000,
};
const LIVE_ORIGIN = "https://masonpalmer.co";
const LIVE_SINGLE = "price_1UkEOK1iTSsvutijxtyYEIht";
const isLiveKey = key => /^(?:sk|rk)_live_\S+$/.test(key || "");
const resendReady = key => /^re_[A-Za-z0-9_-]+$/.test(key || "");
const liveServices = env => Boolean(env.BOOKING_LOCK && env.GOOGLE_SERVICE_ACCOUNT_JSON
  && (env.GOOGLE_CALENDAR_ID || calendar) === calendar && isLiveKey(env.STRIPE_SECRET_KEY)
  && /^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET || "") && resendReady(env.RESEND_API_KEY));
function checkoutConfig(env) {
  if (env.STRIPE_BOOKING_MODE !== "live" || !liveServices(env)) return null;
  return { live: true, priceIds: { single: LIVE_SINGLE } };
}

function validStripePrice(price, planId, config) {
  const recurring = PLANS[planId].installments !== 1;
  return price?.active === true && price.livemode === config.live && price.currency === "usd"
    && price.unit_amount === EXPECTED_CENTS[planId]
    && (recurring ? price.type === "recurring" && price.recurring?.interval === "month" && price.recurring.interval_count === 1
      : price.type === "one_time" && !price.recurring);
}

function installmentStop(anchor, count) {
  const date = new Date(anchor * 1000);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const monthEnd = new Date(date);
  monthEnd.setUTCMonth(date.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, monthEnd.getUTCDate()));
  return Math.floor(date / 1000) - 3600;
}

const b64 = x => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const enc = x => b64(new TextEncoder().encode(JSON.stringify(x)));
const reply = (x, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
class Fail extends Error { constructor(code, status = 500) { super(code); this.status = status; } }

async function googleToken(env, scope = "https://www.googleapis.com/auth/calendar", sub) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Fail("missing_secret");
  let s; try { s = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON); } catch { throw new Fail("invalid_secret_json"); }
  if (!s.client_email || !s.private_key) throw new Fail("missing_service_account_fields");
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: s.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 300, ...(sub ? { sub } : {}) };
  const msg = enc({ alg: "RS256", typ: "JWT" }) + "." + enc(claims);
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
  if (t % SLOT || t < now + LENGTH / 2 || t + LENGTH > now + DAYS * 86400000) return false;
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  // Sessions start every 2 hours from 9 AM: 90 minutes of massage plus 30 minutes to reset.
  if (!["Mon", "Tue", "Wed"].includes(p.weekday) || m < 540 || (m - 540) % 120 || m + 120 > 1020) return false;
  return !busy.some(([s, e]) => s < t + LENGTH + BUFFER && e > t);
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
    status, visibility: "private", location: ADDRESS,
    description: [`${plan.name} · ${plan.label}`, `Email: ${m.email}`, m.phone && `Phone: ${m.phone}`, m.note && `Note: ${m.note}`].filter(Boolean).join("\n"),
    start: { dateTime: new Date(start).toISOString(), timeZone: zone },
    end: { dateTime: new Date(start + LENGTH).toISOString(), timeZone: zone },
    extendedProperties: { private: { booking: status === "confirmed" ? "paid" : "hold", stripe: m.session || "" } },
  };
}


const SENDER = "hello@masonpalmer.co";
const RESEND_SENDER = "Mason Palmer <hello@bookings.masonpalmer.co>";
const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const firstName = n => String(n || "").trim().split(/\s+/)[0] || "there";

function icsFor(m) {
  const s = new Date(m.start), e = new Date(s.getTime() + LENGTH), z = d => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mason Palmer//Booking//EN", "METHOD:REQUEST", "BEGIN:VEVENT",
    `UID:${m.event}@masonpalmer.co`, `DTSTAMP:${z(new Date(m.createdAt || m.start))}`, `DTSTART:${z(s)}`, `DTEND:${z(e)}`,
    "SUMMARY:Massage with Mason Palmer", `LOCATION:${ADDRESS}`, `ORGANIZER;CN=Mason Palmer:mailto:${SENDER}`,
    `ATTENDEE;CN=${m.name.replace(/[;:,]/g, " ")};RSVP=FALSE:mailto:${m.email}`, "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}

async function sendMail(env, idempotency, { to, subject, text, html, ics }) {
  if (!resendReady(env.RESEND_API_KEY)) throw new Fail("resend_key_not_configured");
  const payload = { from: RESEND_SENDER, to: [to], reply_to: SENDER, subject, text, ...(html ? { html } : {}),
    ...(ics ? { attachments: [{ filename: "invite.ics", content: btoa(String.fromCharCode(...new TextEncoder().encode(ics))) }] } : {}) };
  let r;
  try {
    r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json",
        "Idempotency-Key": idempotency },
      body: JSON.stringify(payload)
    });
  } catch { throw new Fail("resend_request_failed"); }
  if (!r.ok) throw new Fail("resend_send_" + r.status);
  if (!(await r.json().catch(() => null))?.id) throw new Fail("resend_receipt_missing");
}

// Only transaction details leave the booking app for email. Never send intake notes to Resend.
async function notify(env, m, event) {
  const when = `${whenFmt.format(new Date(m.start))} Pacific`;
  const plan = PLANS[m.plan];
  const map = "https://maps.apple.com/?q=" + encodeURIComponent(ADDRESS);
  const text = [
    `Hi ${firstName(m.name)},`, "",
    "You're booked for a 90-minute session with Mason.", "",
    `When: ${when}`, `Where: ${ADDRESS}`, `Map: ${map}`, `Plan: ${plan.name}, ${plan.label.toLowerCase()}`, "",
    "Need to change your time? Just reply to this email.", "", "See you soon,", "Mason",
  ].join("\n");
  const html = `<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1d1f">
<p>Hi ${esc(firstName(m.name))},</p><p>You're booked for a 90-minute session with Mason.</p>
<p><b>When:</b> ${esc(when)}<br><b>Where:</b> ${esc(ADDRESS)}<br><b>Plan:</b> ${esc(plan.name + ", " + plan.label.toLowerCase())}</p>
<p><a href="${map}">Open directions</a> · Need to change your time? Just reply to this email.</p><p>See you soon,<br>Mason</p></div>`;
  const ics = icsFor(m);
  const state = { ...event.extendedProperties?.private };
  let failed = false;
  const messages = [
    ["clientSent", { to: m.email, subject: `You're booked: ${when}`, text, html, ics }],
    ["ownerSent", { to: SENDER, subject: `New paid booking: ${when}`,
      text: `A single session was booked for ${when}. Open your private booking calendar for the details.` }],
  ];
  for (const [key, message] of messages) {
    if (state[key] === "yes") continue;
    try {
      await sendMail(env, `live-booking/${m.event}/${key}`, message);
      state[key] = "yes";
      const saved = await gcal(env, "/" + m.event, "PATCH", { extendedProperties: { private: state } });
      if (!saved) throw new Fail("calendar_notification_state_missing");
    } catch (e) {
      failed = true;
      console.error("Booking notification failed:", key, e instanceof Fail ? e.message : "unknown");
    }
  }
  return failed;
}

// Only a paid, correctly priced live session can convert its own Calendar hold.
async function confirm(env, session, { notifyClient = true } = {}) {
  if (session.metadata?.flow !== BOOKING_FLOW || session.livemode !== true
      || !/^cs_live_[A-Za-z0-9]+$/.test(session.id || "")) return { status: "not_found" };
  if (session.status !== "complete" || session.payment_status !== "paid") return { status: "pending" };
  const m = { ...session.metadata, session: session.id, createdAt: Number(session.created) * 1000 };
  if (m.plan !== "single" || session.mode !== "payment" || session.amount_total !== 25000 || session.currency !== "usd"
      || !/^[0-9a-f]{32}$/.test(m.event || "")) throw new Fail("paid_session_mismatch");
  let event = await gcal(env, "/" + m.event);
  const state = event?.extendedProperties?.private;
  if (!event || event.status === "cancelled" || state?.stripe !== session.id) throw new Fail("paid_calendar_hold_missing");
  if (state.booking !== "paid") {
    // Keep the original notes in Calendar, not in Stripe or the email provider.
    event = await gcal(env, "/" + m.event, "PATCH", { status: "confirmed", summary: `Massage · ${m.name}`,
      extendedProperties: { private: { ...state, booking: "paid" } } });
    if (!event) throw new Fail("calendar_confirmation_missing");
  }
  if (notifyClient && await notify(env, m, event)) throw new Fail("booking_confirmation_email_pending");
  return { status: "confirmed", start: m.start, name: m.name, plan: m.plan, address: ADDRESS };
}

// Free a held time when checkout is abandoned.
async function release(env, eventId) {
  const ev = await gcal(env, "/" + eventId);
  const p = ev?.extendedProperties?.private;
  if (!ev || p?.booking !== "hold") return;
  if (p.stripe) {
    const s = await stripe(env, "checkout/sessions/" + p.stripe);
    if (s.status === "complete") return confirm(env, s, { notifyClient: false });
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

const hexSha = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  n => n.toString(16).padStart(2, "0")).join("");
async function launchCheck(req, env, u) {
  // Temporary owner-approved operational check. Off unless explicitly configured, and always disabled once checkout opens.
  const expected = env.BOOKING_PREFLIGHT_SHA256 || "";
  const proof = req.headers.get("Authorization") || "";
  if (env.STRIPE_BOOKING_MODE === "live" || u.origin !== LIVE_ORIGIN || !/^[0-9a-f]{64}$/.test(expected)
      || !/^Bearer [0-9a-f]{64}$/.test(proof)) return reply({ error: "Not found" }, 404);
  const hash = await hexSha(proof.slice(7));
  if ([...hash].reduce((diff, c, i) => diff | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0)) return reply({ error: "Not found" }, 404);
  if (!liveServices(env)) return reply({ error: "production_credentials_missing" }, 503);
  const checks = {};
  try {
    const price = await stripe(env, "prices/" + LIVE_SINGLE);
    checks.stripePrice = validStripePrice(price, "single", { live: true });
  } catch (e) { checks.stripePrice = e instanceof Fail ? e.message : "failed"; }
  if (checks.stripePrice === true) {
    try {
      const checkout = await stripe(env, "checkout/sessions", { mode: "payment", "payment_method_types[0]": "card",
        "line_items[0][price]": LIVE_SINGLE, "line_items[0][quantity]": "1",
        success_url: LIVE_ORIGIN + "/book/", cancel_url: LIVE_ORIGIN + "/book/" });
      if (checkout?.livemode !== true || !/^cs_live_[A-Za-z0-9]+$/.test(checkout.id || "") || checkout.payment_status !== "unpaid")
        throw new Fail("stripe_live_session_mismatch");
      const expired = await stripe(env, "checkout/sessions/" + checkout.id + "/expire", {});
      checks.stripeCheckout = expired.status === "expired" && expired.payment_status === "unpaid";
    } catch (e) { checks.stripeCheckout = e instanceof Fail ? e.message : "failed"; }
  }
  const id = crypto.randomUUID().replaceAll("-", ""), start = Date.now() + 60 * 86400000;
  try {
    const created = await gcal(env, "", "POST", { id, summary: "Booking launch check (no appointment)", visibility: "private",
      transparency: "transparent", start: { dateTime: new Date(start).toISOString() }, end: { dateTime: new Date(start + 60000).toISOString() } });
    if (created?.id !== id) throw new Fail("calendar_probe_create_failed");
    const patched = await gcal(env, "/" + id, "PATCH", { summary: "Booking launch check verified (no appointment)" });
    checks.calendarWrite = patched?.id === id && patched.transparency === "transparent";
  } catch (e) { checks.calendarWrite = e instanceof Fail ? e.message : "failed"; }
  finally {
    try {
      await gcal(env, "/" + id, "DELETE");
      const removed = await gcal(env, "/" + id);
      checks.calendarCleanup = !removed || removed.status === "cancelled";
    } catch (e) { checks.calendarCleanup = e instanceof Fail ? e.message : "failed"; }
  }
  try {
    await sendMail(env, "production-launch/" + hash.slice(0, 32), { to: SENDER,
      subject: "[Test] Production booking email check",
      text: "The production booking worker can send through Resend. No appointment or payment was made." });
    checks.resendAccepted = true;
  } catch (e) { checks.resendAccepted = e instanceof Fail ? e.message : "failed"; }
  const ok = ["stripePrice", "stripeCheckout", "calendarWrite", "calendarCleanup", "resendAccepted"].every(key => checks[key] === true);
  return reply({ ok, checks }, ok ? 200 : 503);
}

const routes = {
  "POST /api/booking/launch-check": launchCheck,
  "GET /api/booking/availability": async (req, env) => {
    const now = Date.now(), end = now + DAYS * 86400000, busy = await busyTimes(env, now, end), slots = [];
    for (let t = Math.ceil(now / SLOT) * SLOT; t + LENGTH <= end; t += SLOT) if (slotOk(t, busy, now)) slots.push(new Date(t).toISOString());
    const config = checkoutConfig(env);
    const plans = Object.entries(PLANS).map(([id, p]) => ({ id, name: p.name, label: p.label, amount: p.amount, note: p.note, installments: p.installments, available: Boolean(config?.priceIds[id]) }));
    return reply({ slots, timeZone: zone, durationMinutes: 90, address: ADDRESS, plans, bookingEnabled: Boolean(config) });
  },

  "POST /api/booking/checkout": async (req, env, u) => {
    const b = await req.json().catch(() => ({}));
    const plan = typeof b.plan === "string" && Object.hasOwn(PLANS, b.plan) && PLANS[b.plan];
    const start = Date.parse(b.start), now = Date.now(), name = clean(b.name, 80), email = clean(b.email, 120);
    if (!plan || !name || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) || !Number.isFinite(start)) return reply({ error: "Please check your details." }, 400);
    const config = checkoutConfig(env);
    if (!config || u.origin !== LIVE_ORIGIN) throw new Fail("checkout_not_configured");
    const priceId = config.priceIds[b.plan];
    if (!priceId) return reply({ error: "This option opens soon. Please pick another." }, 400);
    const price = await stripe(env, "prices/" + priceId);
    if (!validStripePrice(price, b.plan, config)) throw new Fail("stripe_price_mismatch");
    const m = { plan: b.plan, start: new Date(start).toISOString(), name, email, phone: clean(b.phone, 30), note: clean(b.note, 400) };
    if (!slotOk(start, await busyTimes(env, start - LENGTH, start + 2 * LENGTH), now)) return reply({ error: "taken" }, 409);

    m.event = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
    const held = await gcal(env, "", "POST", { id: m.event, ...eventBody(m, "tentative") });
    if (held?.id !== m.event) throw new Fail("calendar_hold_not_created");

    try {
      const recurring = plan.installments !== 1;
      const params = {
        mode: recurring ? "subscription" : "payment",
        "payment_method_types[0]": "card",
        "line_items[0][price]": priceId, "line_items[0][quantity]": "1",
        customer_email: m.email,
        expires_at: String(Math.floor(Date.now() / 1000) + HOLD_SECONDS),
        success_url: `${u.origin}/book/?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${u.origin}/book/?release=${m.event}&plan=${b.plan}`,
        "custom_text[submit][message]": `${whenFmt.format(start)} Pacific · ${ADDRESS}. Your time is held for about 30 minutes.`,
      };
      params["metadata[flow]"] = BOOKING_FLOW;
      for (const k of ["plan", "start", "name", "email", "event"]) params[`metadata[${k}]`] = m[k];
      if (recurring) params["subscription_data[description]"] = `${plan.name} · ${plan.label}`;
      else { params["payment_intent_data[description]"] = `${plan.name} · ${whenFmt.format(start)} Pacific`; params.customer_creation = "always"; }
      const session = await stripe(env, "checkout/sessions", params);
      try {
        const updated = await gcal(env, "/" + m.event, "PATCH", { extendedProperties: { private: { booking: "hold", stripe: session.id } } });
        if (!updated) throw new Fail("calendar_hold_missing");
      } catch (e) {
        await stripe(env, "checkout/sessions/" + session.id + "/expire", {}).catch(() => {});
        throw e;
      }
      return reply({ url: session.url });
    } catch (e) {
      await gcal(env, "/" + m.event, "DELETE").catch(() => {});
      throw e;
    }
  },

  "GET /api/booking/confirm": async (req, env, u) => {
    const id = u.searchParams.get("session_id") || "";
    if (!/^cs_live_[A-Za-z0-9]+$/.test(id)) return reply({ error: "Not found" }, 404);
    return reply(await confirm(env, await stripe(env, "checkout/sessions/" + id), { notifyClient: false }));
  },

  "POST /api/booking/release": async (req, env) => {
    const { event } = await req.json().catch(() => ({}));
    if (/^[0-9a-f]{32}$/.test(event || "")) await release(env, event);
    return reply({ ok: true });
  },

  "POST /api/stripe/webhook": async (req, env) => {
    const evt = await verifyWebhook(req, env), s = evt.data?.object;
    if (evt.livemode !== true || s?.livemode !== true || s?.metadata?.flow !== BOOKING_FLOW) return reply({ received: true });
    if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded") await confirm(env, s);
    if (evt.type === "checkout.session.expired" && s.metadata?.event) await release(env, s.metadata.event);
    return reply({ received: true });
  },
};

// One coordinator per Worker environment serializes availability checks and holds
// for the dedicated booking calendar, including overlapping start times.
export class BookingLock {
  constructor(_state, env) {
    this.env = env;
    this.tail = Promise.resolve();
  }
  fetch(req) {
    const u = new URL(req.url);
    const route = routes[`${req.method} ${u.pathname}`];
    if (!route) return reply({ error: "Not found" }, 404);
    const task = this.tail.then(() => route(req, this.env, u));
    this.tail = task.then(() => undefined, () => undefined);
    return task.catch(e => bookingError(e, u.pathname));
  }
}

function bookingError(e, path) {
  const code = e instanceof Fail ? e.message : "unexpected_error";
  console.error("Booking failed", path, code);
  return reply({ error: "Something went wrong. Please try again." }, e instanceof Fail && e.status < 500 ? e.status : 503);
}


async function adminIdentity(req, env) {
  const issuer = env.ADMIN_ACCESS_ISSUER, audience = env.ADMIN_ACCESS_AUD;
  if (!issuer || !audience || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return false;
  try {
    const token = req.headers.get("Cf-Access-Jwt-Assertion") || "";
    const [h,p,sig,...rest] = token.split(".");
    if (!sig || rest.length) return false;
    const decode = x => Uint8Array.from(atob(x.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(x.length/4)*4,"=")), c=>c.charCodeAt(0));
    const header = JSON.parse(new TextDecoder().decode(decode(h))), claims = JSON.parse(new TextDecoder().decode(decode(p)));
    const now = Date.now()/1000;
    if (header.alg !== "RS256" || claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience) || !(claims.exp > now) || (claims.nbf && claims.nbf > now) || claims.email !== SENDER) return false;
    const keys = await (await fetch(issuer + "/cdn-cgi/access/certs")).json();
    const jwk = keys.keys.find(k => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(sig),new TextEncoder().encode(h+"."+p));
  } catch { return false; }
}
async function adminPage(req,env) {
  if (!await adminIdentity(req,env)) return new Response("Admin access required",{status:403,headers:{"Cache-Control":"no-store"}});
  const now = new Date(), end = new Date(Date.now()+90*86400000);
  const results = await Promise.allSettled([
    gcal(env,"?singleEvents=true&orderBy=startTime&timeMin="+encodeURIComponent(now.toISOString())+"&timeMax="+encodeURIComponent(end.toISOString())+"&maxResults=250"),
    stripe(env,"checkout/sessions?limit=100")
  ]);
  const events = results[0].status==="fulfilled" ? results[0].value?.items || [] : null;
  const sessions = results[1].status==="fulfilled" ? results[1].value?.data || [] : null;
  const rows = events === null ? "<p>Calendar unavailable.</p>" : events.filter(e=>e.extendedProperties?.private?.booking==="paid").map(e=>"<tr><td>"+esc(e.summary)+"</td><td>"+esc(whenFmt.format(new Date(e.start.dateTime)))+"</td></tr>").join("");
  const payments = sessions === null ? "<p>Stripe unavailable.</p>" : sessions.filter(x=>x.metadata?.flow===BOOKING_FLOW && x.payment_status==="paid").map(x=>"<tr><td>"+esc(x.customer_details?.email || x.customer_email)+"</td><td>"+esc(x.metadata?.plan)+"</td><td>$"+esc((x.amount_total/100).toFixed(2))+"</td></tr>").join("");
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Practice admin</title><style>body{background:#f5f0e8;color:#292723;font:16px system-ui;margin:0}main{max-width:960px;margin:auto;padding:32px}section{background:#fffaf3;padding:24px;margin:20px 0;border:1px solid #ddd3c5;border-radius:12px}h1,h2{font-family:Georgia,serif}table{width:100%;text-align:left;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #ddd}a{color:#69452e}</style><main><h1>Practice administration</h1><p>Private practice overview · Pacific time</p><section><h2>Upcoming paid bookings</h2><table>${rows}</table><a href="https://calendar.google.com/">Manage calendar and availability</a></section><section><h2>Recent paid checkout sessions</h2><p>Latest 100 checkout sessions scanned; not a revenue ledger.</p><table>${payments}</table><a href="https://dashboard.stripe.com/">Manage payments, clients and subscriptions</a></section><section><h2>Packages and gift cards</h2><p>Session balances and gift card redemption tracking are not yet implemented.</p></section><section><h2>Email</h2><p>Confirmation sender: hello@bookings.masonpalmer.co. Delivery status and template editing are not yet implemented.</p><a href="https://mail.google.com/">Open business email</a></section></main></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'","Referrer-Policy":"no-referrer"}});
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/admin" || u.pathname.startsWith("/admin/")) return adminPage(req, env);
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const route = routes[`${req.method} ${u.pathname}`];
    if (!route) return reply({ error: "Not found" }, 404);
    try {
      if (["/api/booking/checkout", "/api/booking/confirm", "/api/booking/release", "/api/stripe/webhook"].includes(u.pathname)) {
        if (u.origin !== LIVE_ORIGIN || !env.BOOKING_LOCK) throw new Fail("booking_runtime_not_available");
        if (u.pathname === "/api/booking/checkout" && !checkoutConfig(env)) throw new Fail("checkout_not_configured");
        return await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(req);
      }
      return await route(req, env, u);
    } catch (e) { return bookingError(e, u.pathname); }
  },
};
