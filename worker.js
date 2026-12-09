import {GIFT_FLOW,verifiedGift,issuePaidGift} from "./src/gift-card-cart.mjs";
import {reserveGiftRedemption,finishGiftRedemption,reconcileGiftRefunds} from "./src/gift-card-ledger.mjs";
import {quickPackages,confirmQuickBooking,changeManualVisit} from "./src/admin-quick-booking.mjs";
import {installmentPlan,installmentCheckout,installmentDisclosure,ensureInstallmentSchedule,TERMS_VERSION} from "./src/fixed-installments.mjs";
import {prepareAdminRefund, confirmAdminRefund} from "./src/admin-refunds.mjs";
import {applySchedulingAction} from "./src/admin-scheduling.mjs";
import {listEmailTemplates,previewEmailTemplate,saveEmailTemplate,resetEmailTemplate} from "./src/admin-templates.mjs";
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

const BOOKING_FLOW = "masonpalmer-co-massage-preview-v1";
const EXPECTED_CENTS = {
  single: 25000, "3-full": 72000, "6-full": 120000, "6-2": 64500, "6-3": 45000,
  "12-full": 228000, "12-2": 123000, "12-3": 86000,
};
const isTestKey = (key) => /^(?:sk|rk)_test_\S+$/.test(key || "");
// Sandbox fixtures are from Mason Palmer sandbox only. Never copy them to production.
const QA_INSTALLMENT_PRICES=Object.freeze({"6-2":"price_1UkYKa1iTSsvutijZqhM1frT"});
const qaPrice=id=>Object.hasOwn(QA_INSTALLMENT_PRICES,id||"")?QA_INSTALLMENT_PRICES[id]:null;


function sandboxCalendarId(env) {
  const id = (env.GOOGLE_CALENDAR_ID || "").trim();
  return id && id !== calendar && /^[^\s@]+@group\.calendar\.google\.com$/.test(id) ? id : null;
}

function checkoutConfig(env) {
  const invalid = [];
  if (env.STRIPE_BOOKING_MODE !== "sandbox") invalid.push("booking_mode");
  if (!isTestKey(env.STRIPE_SECRET_KEY)) invalid.push("stripe_test_key");
  if (!sandboxCalendarId(env) || !env.GOOGLE_SERVICE_ACCOUNT_JSON) invalid.push("sandbox_calendar");
  if (!env.BOOKING_LOCK) invalid.push("booking_lock");
  if (!/^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET || "")) invalid.push("webhook_signing_secret");
  if (!/^price_[A-Za-z0-9]+$/.test(env.STRIPE_SANDBOX_SINGLE_PRICE_ID || "")) invalid.push("single_price");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.SANDBOX_TEST_EMAIL || "")) invalid.push("test_recipient");
  if (invalid.length) {
    console.warn("Booking sandbox config check failed: " + invalid.join(", "));
    return null;
  }
  return { live:false,priceIds:{single:env.STRIPE_SANDBOX_SINGLE_PRICE_ID,...(env.PRACTICE_DB?QA_INSTALLMENT_PRICES:{})} };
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

async function googleToken(env) {
  const scope = "https://www.googleapis.com/auth/calendar";
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Fail("missing_secret");
  let s; try { s = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON); } catch { throw new Fail("invalid_secret_json"); }
  if (!s.client_email || !s.private_key) throw new Fail("missing_service_account_fields");
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: s.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 300 };
  const msg = enc({ alg: "RS256", typ: "JWT" }) + "." + enc(claims);
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(s.private_key.replace(/-----[^-]+-----|\s/g, "")), c => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const assertion = msg + "." + b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(msg)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!r.ok) throw new Fail("google_auth_" + r.status);
  return (await r.json()).access_token;
}

async function gcal(env, path, method = "GET", body, {ifMatch} = {}) {
  const id = encodeURIComponent(sandboxCalendarId(env));
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${id}/events${path}`, {
    method, headers: { Authorization: "Bearer " + await googleToken(env), "Content-Type": "application/json", ...(ifMatch?{"If-Match":ifMatch}:{}) }, body: body && JSON.stringify(body),
  });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Fail("calendar_write_" + r.status);
  return r.status === 204 ? {} : r.json();
}

async function busyTimes(env, from, to) {
  const id = sandboxCalendarId(env);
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

async function stripe(env, path, params, method = params ? "POST" : "GET", idempotencyKey,apiVersion) {
  if (!isTestKey(env.STRIPE_SECRET_KEY))throw new Fail("stripe_test_only");
  if (!env.STRIPE_SECRET_KEY) throw new Fail("missing_stripe_key");
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method, headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded", ...(idempotencyKey?{"Idempotency-Key":idempotencyKey}:{}),...(apiVersion?{"Stripe-Version":apiVersion}:{}) },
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


const SENDER = "hello@masonpalmer.co";

const GMAIL_SETUP_ORIGIN = "https://draft-booking-sandbox-isolated-mason-palmer-website.realmasonpalmer.workers.dev";
const GMAIL_SETUP = "/api/booking/email/connect";
const GMAIL_CALLBACK = "/api/booking/email/callback";
const GMAIL_REDIRECT = GMAIL_SETUP_ORIGIN + GMAIL_CALLBACK;
const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const GMAIL_STORE = "booking-mail-refresh-v1";
const GMAIL_COOKIE = "__Host-booking-mail";
const transientCookie = (value, maxAge) => GMAIL_COOKIE + "=" + value
  + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + maxAge;
const mailHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff" };
const mailText = (body, status=200, extra={}) => new Response(body, {
  status, headers: { ...mailHeaders, "Content-Type": "text/plain; charset=utf-8", ...extra },
});
const mailRedirect = (url, cookie) => new Response(null, {
  status: 303, headers: { ...mailHeaders, Location: String(url), "Set-Cookie": cookie },
});
function mailConfigured(env) {
  return env.STRIPE_BOOKING_MODE === "sandbox" && Boolean(env.BOOKING_LOCK)
    && /^[\w.-]+\.apps\.googleusercontent\.com$/.test(env.GMAIL_OAUTH_CLIENT_ID || "")
    && Boolean(env.GMAIL_OAUTH_CLIENT_SECRET);
}
const b64decode = x => Uint8Array.from(atob(x.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const shaBytes = x => crypto.subtle.digest("SHA-256", new TextEncoder().encode(x));
async function mailCipher(env) {
  return crypto.subtle.importKey("raw", await shaBytes("masonpalmer booking mail v1:" + env.GMAIL_OAUTH_CLIENT_SECRET),
    "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function sealMail(env, value, purpose) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(purpose) },
    await mailCipher(env), new TextEncoder().encode(value));
  return b64(iv) + "." + b64(encrypted);
}
async function unsealMail(env, value, purpose) {
  const [iv, bytes, ...rest] = (value || "").split(".");
  if (rest.length || !iv || !bytes) throw new Fail("gmail_invalid_envelope", 400);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64decode(iv), additionalData: new TextEncoder().encode(purpose) },
    await mailCipher(env), b64decode(bytes));
  return new TextDecoder().decode(plain);
}
async function mailOAuthToken(env, params) {
  let r;
  try {
    r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", redirect: "manual",
      body: new URLSearchParams({ client_id: env.GMAIL_OAUTH_CLIENT_ID.trim(), client_secret: env.GMAIL_OAUTH_CLIENT_SECRET.trim(), ...params }) });
  } catch { throw new Fail("gmail_token_request_failed"); }
  if (!r.ok) {
    const info = await r.json().catch(() => ({}));
    const label = ["invalid_client", "invalid_grant", "unauthorized_client", "invalid_scope", "access_denied"].includes(info.error) ? "_" + info.error : "";
    throw new Fail("gmail_oauth_token_" + r.status + label);
  }
  const token = await r.json();
  if (!token.access_token || !String(token.scope || "").split(/\s+/).includes(GMAIL_SCOPE))
    throw new Fail("gmail_send_scope_missing", 403);
  let me;
  try { me = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { redirect: "manual",
    headers: { Authorization: "Bearer " + token.access_token } }); } catch { throw new Fail("gmail_identity_request_failed"); }
  if (!me.ok) throw new Fail("gmail_identity_" + me.status);
  const identity = await me.json();
  if (identity.email !== SENDER || identity.email_verified !== true)
    throw new Fail("gmail_wrong_mailbox", 403);
  return token;
}
function mailVault(env) {
  return env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("sandbox-gmail-v1"));
}
async function ownerMailFlow(req, env, u) {
  if (u.origin !== GMAIL_SETUP_ORIGIN || req.method !== "GET") return mailText("Not found.", 404);
  if (u.pathname === "/api/booking/email/connected") {
    try {
      const proof = (req.headers.get("Cookie") || "").split(/;\s*/).find(x => x.startsWith(GMAIL_COOKIE + "="))?.slice(GMAIL_COOKIE.length + 1);
      if (Number(await unsealMail(env, proof, "connected")) > Date.now())
        return mailText("Booking email connected. You can close this tab.", 200, { "Set-Cookie": transientCookie("", 0) });
    } catch {}
    return mailText("Open the booking email connection link to start.", 400);
  }
  if (!mailConfigured(env)) return mailText("Booking email setup is waiting for the Google OAuth client.", 503);
  if (u.pathname === GMAIL_SETUP) {
    const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
    const state = b64(crypto.getRandomValues(new Uint8Array(32)));
    const sealed = await sealMail(env, JSON.stringify({ verifier, state, expires: Date.now() + 600000 }), "flow");
    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.search = new URLSearchParams({ client_id: env.GMAIL_OAUTH_CLIENT_ID, redirect_uri: GMAIL_REDIRECT, response_type: "code",
      access_type: "offline", prompt: "consent", login_hint: SENDER, scope: "openid email " + GMAIL_SCOPE,
      state, code_challenge: b64(await shaBytes(verifier)), code_challenge_method: "S256" }).toString();
    return mailRedirect(auth, transientCookie(sealed, 600));
  }
  if (u.pathname !== GMAIL_CALLBACK) return mailText("Not found.", 404);
  const clear = { "Set-Cookie": transientCookie("", 0) };
  try {
    const rawCookie = (req.headers.get("Cookie") || "").split(/;\s*/).find(x => x.startsWith(GMAIL_COOKIE + "="));
    const session = JSON.parse(await unsealMail(env, rawCookie?.slice(GMAIL_COOKIE.length + 1), "flow"));
    const code = u.searchParams.get("code");
    if (!code || code.length > 4096 || !session.state || session.state !== u.searchParams.get("state") || session.expires < Date.now())
      return mailText("The connection expired or was canceled. Start again from the booking email link.", 400, clear);
    try {
      const token = await mailOAuthToken(env, { grant_type: "authorization_code", code,
        code_verifier: session.verifier, redirect_uri: GMAIL_REDIRECT });
      if (!token.refresh_token) throw new Fail("gmail_refresh_not_granted", 400);
      await saveMailboxKey(env, token.refresh_token);
    } catch (e) {
      const error = e instanceof Fail ? e.message : "gmail_callback_internal";
      console.warn("Sandbox Gmail setup:", error);
      return mailText(error === "gmail_wrong_mailbox" ? "Use hello@masonpalmer.co, not another Google account."
        : "The mailbox could not be connected. Setup code: " + error, 400, clear);
    }
    const proof = await sealMail(env, String(Date.now() + 60000), "connected");
    return mailRedirect(GMAIL_SETUP_ORIGIN + "/api/booking/email/connected", transientCookie(proof, 60));
  } catch {
    return mailText("The connection expired or was canceled. Start again from the booking email link.", 400, clear);
  }
}
async function saveMailboxKey(env, refreshToken) {
  let sealed;
  try { sealed = await sealMail(env, refreshToken, "refresh"); } catch { throw new Fail("gmail_vault_encrypt_failed"); }
  const result = await mailVault(env).fetch(new Request("https://gmail.internal/internal/mail/connect", {
    method: "POST", headers: { "Content-Type": "text/plain" }, body: sealed,
  }));
  if (!result.ok) throw new Fail("gmail_vault_write_" + result.status);
}
async function mailboxAccess(env) {
  if (!mailConfigured(env)) throw new Fail("gmail_mailbox_not_configured");
  const response = await mailVault(env).fetch(new Request("https://gmail.internal/internal/mail/token", { method: "POST" }));
  if (!response.ok) throw new Fail(response.status === 404 ? "gmail_mailbox_not_connected" : "gmail_vault_read_" + response.status);
  let refresh_token;
  try { refresh_token = await unsealMail(env, await response.text(), "refresh"); } catch { throw new Fail("gmail_vault_decrypt_failed"); }
  const token = await mailOAuthToken(env, { grant_type: "refresh_token", refresh_token });
  if (token.refresh_token && token.refresh_token !== refresh_token) await saveMailboxKey(env, token.refresh_token);
  return token.access_token;
}
const wrap76 = x => x.replace(/(.{76})/g, "$1\r\n");
const b64utf = x => wrap76(btoa(String.fromCharCode(...new TextEncoder().encode(x))));
const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const firstName = n => String(n || "").trim().split(/\s+/)[0] || "there";

function icsFor(m) {
  const s = new Date(m.start), e = new Date(s.getTime() + LENGTH), z = d => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mason Palmer//Booking//EN", "METHOD:REQUEST", "BEGIN:VEVENT",
    `UID:${m.event}@masonpalmer.co`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(s)}`, `DTEND:${z(e)}`,
    "SUMMARY:Massage with Mason Palmer", `LOCATION:${ADDRESS}`, `ORGANIZER;CN=Mason Palmer:mailto:${SENDER}`,
    `ATTENDEE;CN=${m.name.replace(/[;:,]/g, " ")};RSVP=FALSE:mailto:${m.email}`, "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}

const RESEND_SENDER = "Mason Palmer <hello@bookings.masonpalmer.co>";

async function sendResendConfirmation(env, session, { to, subject, text, html, ics }) {
  if (env.STRIPE_BOOKING_MODE !== "sandbox" || !/^cs_test_[A-Za-z0-9]+$/.test(session || ""))
    throw new Fail("resend_sandbox_only", 403);
  if (!env.SANDBOX_TEST_EMAIL || to.toLowerCase() !== env.SANDBOX_TEST_EMAIL.toLowerCase())
    throw new Fail("sandbox_recipient_denied", 403);
  const key = String(env.RESEND_API_KEY || "").trim();
  if (!/^re_[A-Za-z0-9_-]+$/.test(key)) throw new Fail("resend_key_not_configured");
  const idempotency = Array.from(new Uint8Array(await shaBytes(session)), n => n.toString(16).padStart(2, "0")).join("");
  let result;
  try {
    result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
        "Idempotency-Key": "sandbox-booking-client/" + idempotency },
      body: JSON.stringify({ from: RESEND_SENDER, to: [to], reply_to: SENDER,
        subject: "[Sandbox] " + subject, text, html,
        attachments: [{ filename: "invite.ics", content: btoa(String.fromCharCode(...new TextEncoder().encode(ics))) }] }),
    });
  } catch { throw new Fail("resend_request_failed"); }
  if (!result.ok) throw new Fail("resend_send_" + result.status);
  const receipt = await result.json().catch(() => null);
  if (!receipt?.id) throw new Fail("resend_receipt_missing");
  return receipt.id;
}

async function sendMail(env, token, { to, subject, text, html, ics }) {
  if (![SENDER, env.SANDBOX_TEST_EMAIL].some(x => x && x.toLowerCase() === to.toLowerCase())) throw new Fail("sandbox_recipient_denied", 403);
  subject = "[Sandbox] " + subject;
  const B1 = "mixed-" + crypto.randomUUID(), B2 = "alt-" + crypto.randomUUID();
  const parts = [
    `From: Mason Palmer <${SENDER}>`, `To: ${to}`, `Reply-To: ${SENDER}`,
    `Subject: =?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(subject)))}?=`,
    "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${B1}"`, "",
    `--${B1}`, `Content-Type: multipart/alternative; boundary="${B2}"`, "",
    `--${B2}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64utf(text), "",
    `--${B2}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64utf(html), "",
    `--${B2}--`, `--${B1}`,
    'Content-Type: text/calendar; method=REQUEST; charset=UTF-8', "Content-Transfer-Encoding: base64", "", b64utf(ics), "",
    `--${B1}--`, "",
  ].join("\r\n");
  const raw = b64(new TextEncoder().encode(parts));
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ raw }),
  });
  if (!r.ok) throw new Fail("gmail_send_" + r.status);
  return (await r.json().catch(() => null))?.id || null;
}

// Reconcile one verified paid checkout without storing intake notes or card details.
async function recordSingleBooking(db, session, m, status) {
  if (!db || (m.plan!=="single"&&!qaPrice(m.plan))) return;
  const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const email = String(m.email || "").trim().toLowerCase();
  if (!/^pi_[A-Za-z0-9]+$/.test(pi || "") || !email || !Number.isFinite(m.createdAt) || m.createdAt <= 0
      || !Number.isFinite(Date.parse(m.start))) throw new Fail("practice_record_missing_source");
  const paidAt = new Date(m.createdAt).toISOString(), start = new Date(m.start).toISOString();
  const plan=m.plan, sessions=PLANS[plan].sessions, booking=m.event, purchaseId=plan+":"+session.id;
  await db.batch([
    db.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),email,m.name),
    db.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) SELECT ?,id,?,?,? FROM clients WHERE email=? ON CONFLICT(stripe_session_id) DO NOTHING").bind(purchaseId,session.id,plan,sessions,email),
    db.prepare(`INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status)
      SELECT ?,client_id,id,?,? FROM purchases WHERE stripe_session_id=? AND plan=?
      ON CONFLICT(id) DO UPDATE SET calendar_status=excluded.calendar_status, updated_at=CURRENT_TIMESTAMP
      WHERE practice_bookings.purchase_id=excluded.purchase_id AND practice_bookings.calendar_status='pending'
        AND excluded.calendar_status='confirmed'`).bind(booking,start,status,session.id,plan),
    // Do not silently accept mismatched stable identifiers on replay.
    db.prepare(`INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES(?,?,?,?,?)
      ON CONFLICT(stripe_intent_id) DO UPDATE SET booking_id=CASE WHEN booking_id=excluded.booking_id
      AND amount_cents=excluded.amount_cents AND currency=excluded.currency THEN booking_id ELSE NULL END`).bind(pi,booking,session.amount_total,session.currency,paidAt),
    ...(qaPrice(plan)?[db.prepare(`INSERT INTO session_ledger(id,purchase_id,event_id,delta)
      SELECT ?,b.purchase_id,b.id,-1 FROM practice_bookings b JOIN practice_payments p ON p.booking_id=b.id
      WHERE b.id=? AND b.purchase_id=? AND p.stripe_intent_id=?
      ON CONFLICT(purchase_id,event_id,delta) DO NOTHING`).bind(purchaseId+":first",booking,purchaseId,pi)]:[]),
  ]);
}

async function recordConfirmation(db, booking, key, status, providerId = null) {
  if (!db) return;
  const template = key === "clientSent" ? "booking_confirmation" : "owner_booking_notice";
  await db.prepare(`INSERT INTO email_attempts(id,booking_id,template_id,status,provider_message_id) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,provider_message_id=COALESCE(excluded.provider_message_id,email_attempts.provider_message_id)
    WHERE email_attempts.status<>'accepted' OR excluded.status='accepted'`)
    .bind(booking + ":" + key,booking,template,status,providerId).run();
}

// Client confirmation plus a copy to Mason. A failed email never blocks the booking; it is logged.
async function notify(env, m) {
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
  // A configured key opts only the sandbox client into Resend. Owner alerts stay in Gmail.
  const useResend = Boolean(env.RESEND_API_KEY);
  let access;
  const gmail = () => access ||= mailboxAccess(env);
  try {
    const email = { to: m.email, subject: `You're booked: ${when}`, text, html, ics };
    const receipt = useResend ? await sendResendConfirmation(env, m.session, email) : await sendMail(env, await gmail(), email);
    await recordConfirmation(env.PRACTICE_DB, m.event, "clientSent", "accepted", receipt);

  } catch (e) {
    await recordConfirmation(env.PRACTICE_DB, m.event, "clientSent", "failed").catch(() => {});
    console.error("Client email failed", e instanceof Fail ? e.message : "unexpected_error");
  }
  try {
    const alert = `New booking: ${m.name}\n${when}\n${m.email}${m.phone ? "\n" + m.phone : ""}\n${plan.name}, ${plan.label}${m.note ? "\n\nNote: " + m.note : ""}`;
    await sendMail(env, await gmail(), { to: SENDER, subject: `New booking: ${m.name}, ${when}`, text: alert, html: `<pre style="font-family:inherit;white-space:pre-wrap">${esc(alert)}</pre>`, ics });
  } catch (e) { console.error("Owner alert failed", e instanceof Fail ? e.message : "unexpected_error"); }
}

// Make a paid session's calendar event final. Safe to run more than once.
async function confirm(env, session) {
  if (session.metadata?.flow !== BOOKING_FLOW) return { status: "not_found" };
  if (session.status !== "complete" || session.payment_status !== "paid") return { status: "pending" };
  const m = { ...session.metadata, session: session.id, createdAt: Number(session.created) * 1000 };
  if (env.PRACTICE_DB && (env.STRIPE_BOOKING_MODE !== "sandbox" || session.livemode !== false || !/^cs_test_[A-Za-z0-9]+$/.test(session.id || "")
      || (m.plan!=="single"&&!qaPrice(m.plan)) || session.mode!=="payment" || session.amount_total!==EXPECTED_CENTS[m.plan] || session.currency !== "usd"
      || !/^[0-9a-f]{32}$/.test(m.event || "") || !env.SANDBOX_TEST_EMAIL
      || String(m.email || "").toLowerCase() !== env.SANDBOX_TEST_EMAIL.toLowerCase())) throw new Fail("sandbox_ledger_denied");
  const existing = m.event && await gcal(env, "/" + m.event);
  if(qaPrice(m.plan)){
    if(!existing||existing.status==="cancelled"||existing.extendedProperties?.private?.stripe!==session.id)throw new Fail("sandbox_hold_missing");
    await recordSingleBooking(env.PRACTICE_DB,session,m,"pending");
    try{
      await ensureInstallmentSchedule({db:env.PRACTICE_DB,transport:(...a)=>stripe(env,...a),bookingId:m.event,
        session,plan:m.plan,priceId:qaPrice(m.plan),live:false});
    }catch(e){console.warn("Sandbox installment schedule not saved",e.message);throw new Fail("sandbox_installment_schedule_pending");}
  }

  let firstConfirm = true;
  if (existing && existing.status !== "cancelled") {
    firstConfirm = existing.extendedProperties?.private?.booking !== "paid";
    if (firstConfirm) await gcal(env, "/" + m.event, "PATCH", eventBody(m, "confirmed"));
  } else {
    await gcal(env, "", "POST", eventBody(m, "confirmed"));
  }
  await recordSingleBooking(env.PRACTICE_DB, session, m, "confirmed");
  if (firstConfirm) await notify(env, m);
  const plan = PLANS[m.plan];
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

// Temporary fixture-only verification. No production keys, calendars, or recipients are accepted.
async function verifyPracticeActions(req,env,u) {
  const cfg=checkoutConfig(env), digest=env.PRACTICE_ACTION_TEST_SHA256||"", auth=req.headers.get("Authorization")||"";
  if(u.origin!==GMAIL_SETUP_ORIGIN||!cfg||cfg.live!==false||!env.PRACTICE_DB
      ||!/^[0-9a-f]{64}$/.test(digest)||!/^Bearer [0-9a-f]{64}$/.test(auth))return reply({error:"Not found"},404);
  const check=Array.from(new Uint8Array(await shaBytes(auth.slice(7))),b=>b.toString(16).padStart(2,"0")).join("");
  if([...check].reduce((acc,c,i)=>acc|(c.charCodeAt(0)^digest.charCodeAt(i)),0))return reply({error:"Not found"},404);
  const db=env.PRACTICE_DB, actor=SENDER;
  let marker="fixture";
  try{
    const task=(await req.json().catch(()=>null))?.task;
    if(task==="quick-booking"){
      marker="quick-booking";
      return await verifyQuickBookingSandbox(env,auth.slice(7),cfg);
    }
    const b=await db.prepare(`SELECT b.id,b.starts_at,b.cancelled_at,p.stripe_session_id
       FROM practice_bookings b JOIN clients c ON c.id=b.client_id JOIN purchases p ON p.id=b.purchase_id
       WHERE c.name=? AND c.email=? AND p.plan='single' ORDER BY b.created_at DESC LIMIT 1`)
      .bind("Sandbox Practice Ledger Dec 8",env.SANDBOX_TEST_EMAIL.toLowerCase()).first();
    if(!b||!/^cs_test_[A-Za-z0-9]+$/.test(b.stripe_session_id))throw new Fail("sandbox_fixture_missing");
    const stripeSession=await stripe(env,"checkout/sessions/"+b.stripe_session_id);
    if(stripeSession.livemode!==false||stripeSession.payment_status!=="paid"||stripeSession.amount_total!==25000||
      stripeSession.metadata?.event!==b.id||stripeSession.metadata?.flow!==BOOKING_FLOW)throw new Fail("sandbox_fixture_mismatch");
    const ready={db,env:{...env,PRACTICE_SCHEDULING_MODE:"enabled"},gcal,busyTimes,slotOk,length:LENGTH};
    if(task==="schedule"){
      marker="schedule";
      if(b.cancelled_at)return reply({error:"fixture_already_cancelled"},409);
      const duration=Date.now()+DAYS*86400000, earliest=Date.now()+24*3600000, busy=await busyTimes(env,earliest,duration);
      const t=Array.from({length:Math.ceil((duration-earliest)/SLOT)},(_,i)=>Math.ceil(earliest/SLOT)*SLOT+i*SLOT).find(t=>slotOk(t,busy,Date.now()));
      if(!t)throw new Fail("sandbox_target_unavailable");
      const nextStart=new Date(t).toISOString();
      const a={actionId:crypto.randomUUID(),action:"reschedule",bookingId:b.id,expectedStart:b.starts_at,nextStart};
      const moved=await applySchedulingAction(ready,a), replay=await applySchedulingAction(ready,a);
      const c={actionId:crypto.randomUUID(),action:"cancel",bookingId:b.id,expectedStart:nextStart};
      const cancelled=await applySchedulingAction(ready,c), cReplay=await applySchedulingAction(ready,c);
      const stored=await db.prepare("SELECT starts_at,cancelled_at FROM practice_bookings WHERE id=?").bind(b.id).first();
      const valid=moved.status==="completed"&&replay.status==="completed"&&cancelled.status==="completed"&&cReplay.status==="completed"&&stored.starts_at===nextStart&&Boolean(stored.cancelled_at);
      return reply({ok:valid, rescheduled:moved.status,cancelled:cancelled.status,duplicateSafe:replay.status==="completed"&&cReplay.status==="completed",noticeWasOnlyDrafted:true},valid?200:503);
    }
    if(task==="refund"){
      marker="refund";
      const ctx={db,stripe:(path,options={})=>stripe(env,path,options.body,options.method||"GET",options.idempotencyKey),live:false,actor,bookingId:b.id};
      const part=await prepareAdminRefund({...ctx,amountCents:500});
      const submitted=await confirmAdminRefund({...ctx,operationId:part.operationId});
      const replay=await confirmAdminRefund({...ctx,operationId:part.operationId});
      const remainder=await prepareAdminRefund({...ctx,amountCents:null});
      if(remainder.amountCents!==24500||submitted.stripeRefundId!==replay.stripeRefundId)throw new Fail("sandbox_refund_mismatch");
      const full=await confirmAdminRefund({...ctx,operationId:remainder.operationId});
      const valid=full.status==="succeeded"&&submitted.status==="succeeded";
      return reply({ok:valid,partialCents:part.amountCents,remainingRefundCents:remainder.amountCents,duplicateSafe:true,status:full.status},valid?200:503);
    }
    if(task==="template"){
      marker="template";
      const initial=(await listEmailTemplates(db))[0];
      if(!initial?.isDefault)throw new Fail("sandbox_template_already_customized");
      try{
        await saveEmailTemplate(db,initial.id,{subject:"Sandbox test: {{first_name}}",body:"{{first_name}}: {{appointment_date}} at {{location}}."});
        const edited=(await listEmailTemplates(db))[0], preview=previewEmailTemplate(edited.id,edited);
        const valid=!edited.isDefault&&Boolean(preview.text)&&!preview.text.includes("{{");
        return reply({ok:valid,templateSavedAndRendered:valid,noEmailSent:true},valid?200:503);
      } finally {await resetEmailTemplate(db,initial.id);}
    }
    return reply({error:"Unknown test"},400);
  }catch(e){return reply({ok:false,stage:marker,code:e?.code||(e instanceof Fail?e.message:"test_service_failed")},503);}
}

// Only reached after signed test authorization; no production service or customer data.
async function verifyQuickBookingSandbox(env,token,cfg){
  if(env.STRIPE_BOOKING_MODE!=="sandbox"||cfg.live!==false||!sandboxCalendarId(env))throw new Fail("quick_test_guard");
  const db=env.PRACTICE_DB, now=Date.now(), email=env.SANDBOX_TEST_EMAIL.toLowerCase();
  const stamp=async tag=>[...new Uint8Array(await shaBytes(token+":"+tag))].slice(0,16).map(x=>x.toString(16).padStart(2,"0")).join("");
  const visitId=await stamp("visit"), moveId=await stamp("move"), cancelId=await stamp("cancel");
  const fixtureId=await stamp("purchase"), firstVisit=await stamp("first");
  const first=new Date(now-7*86400000).toISOString(), name="Quick Booking Sandbox";
  await db.batch([
    db.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(await stamp("client"),email,name),
    db.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) SELECT ?,id,?,'6-full',6 FROM clients WHERE email=? ON CONFLICT(id) DO NOTHING").bind(fixtureId,"cs_test_quickfixture"+fixtureId,email),
    db.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) SELECT ?,client_id,id,?,'confirmed' FROM purchases WHERE id=? ON CONFLICT(id) DO NOTHING").bind(firstVisit,first,fixtureId),
    db.prepare("INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES(?,?,120000,'usd',?) ON CONFLICT(stripe_intent_id) DO NOTHING").bind("pi_quickfixture"+fixtureId,firstVisit,first),
    db.prepare("INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES(?,?,?,-1) ON CONFLICT(id) DO NOTHING").bind("fixture:"+fixtureId,fixtureId,firstVisit),
  ]);
  const client=await db.prepare("SELECT id,name,email FROM clients WHERE email=?").bind(email).first();
  const pick=async ()=>{
    const busy=await busyTimes(env,now,now+7*86400000);
    return Array.from({length:336},(_,i)=>Math.ceil((now+86400000)/SLOT)*SLOT+i*SLOT).find(t=>slotOk(t,busy,now));
  };
  const t=await pick();if(!t)throw new Fail("quick_test_no_slot");
  const start=new Date(t).toISOString();
  const admissible=await quickPackages(db,client.id,start);
  if(!admissible.some(q=>q.id===fixtureId&&q.remaining===5))throw new Fail("quick_test_fixture");
  let confirmationSent=0;
  const base={db,env,gcal,busyTimes,slotOk,length:LENGTH,buffer:BUFFER,now,
    sendMail:async(_,key,content)=>{
      if(content.to!==email)throw new Fail("quick_test_recipient");
      confirmationSent+=1;
      const ics=content.ics||icsFor({event:visitId,start:content.starts||start,name:"Sandbox Quick Booking",email,createdAt:now});
      return sendResendConfirmation(env,"cs_test_quick"+key.replace(/[^a-z0-9]/gi,""),{...content,ics,html:"<p>Sandbox quick booking test.</p>"});
    }
  };
  const args={operationId:visitId,slot:start,clientId:client.id,reviewedName:client.name,reviewedEmail:email,selectedPackage:fixtureId,creditsBefore:5};
  const creation={...base,
    eventFactory(v){return {id:v.id,summary:"[Sandbox] Admin Quick Booking",visibility:"private",status:"confirmed",
      start:{dateTime:v.starts_at,timeZone:zone},end:{dateTime:new Date(Date.parse(v.starts_at)+LENGTH).toISOString(),timeZone:zone},
      extendedProperties:{private:{manualBooking:v.id}}};},
    emailFactory(v){return {to:v.email,subject:"Admin quick booking test",text:"Isolated test booking.",starts:v.starts_at};}
  };
  const created=await confirmQuickBooking(creation,args);
  const replay=await confirmQuickBooking(creation,args);
  const t2=await pick();if(!t2||t===t2)throw new Fail("quick_test_no_move_slot");
  const change={...base,emailFactory(v,a){return {to:v.email,subject:"Admin quick booking test "+a.kind,text:"Isolated booking change.",starts:v.starts_at};}};
  const nextStart=new Date(t2).toISOString();
  const moved=await changeManualVisit(change,{operationId:moveId,visitId,kind:"move",expectedStart:start,targetStart:nextStart,reviewedEmail:email,reviewedName:client.name});
  const subtract=await db.prepare("SELECT sum(delta) AS total FROM session_ledger WHERE event_id=?").bind(visitId).first();
  const cancellation={operationId:cancelId,visitId,kind:"cancel",expectedStart:nextStart,reviewedEmail:email,reviewedName:client.name};
  const stopped=await changeManualVisit(change,cancellation);
  await changeManualVisit(change,cancellation);
  const removal=await gcal(env,"/"+visitId);
  const remaining=await db.prepare("SELECT count(*) AS rows, sum(delta) AS total FROM session_ledger WHERE event_id=?").bind(visitId).first();
  const ok=created?.state==="confirmed"&&replay?.id===created?.id&&moved?.visit?.starts_at===nextStart&&subtract?.total===-1
    &&stopped?.visit?.state==="released"&&(!removal||removal.status==="cancelled")&&remaining.total===0&&remaining.rows===2&&confirmationSent===3;
  return reply({ok,bookingConfirmed:created.state==="confirmed",moved:moved.visit?.starts_at===nextStart,cancelled:stopped.visit?.state==="released",
    creditReservedOnce:subtract?.total===-1,creditRestoredOnce:remaining.total===0&&remaining.rows===2,testEmailsAccepted:
    created.mail_state==="accepted"&&moved.action?.mail_state==="accepted"&&stopped.action?.mail_state==="accepted",stripeWasNotCalled:true},ok?200:503);
}

async function sandboxGiftExercise(env,u,b){
  if(env.STRIPE_BOOKING_MODE!=="sandbox"||!isTestKey(env.STRIPE_SECRET_KEY)||!sandboxCalendarId(env)||!env.PRACTICE_DB||
    !/^cs_test_[A-Za-z0-9]+$/.test(b.id||""))return reply({error:"Sandbox only"},403);
  const db=env.PRACTICE_DB;
  if((await db.prepare("SELECT isolated FROM sandbox_gift_qa_marker WHERE isolated=1").first())?.isolated!==1)
    return reply({error:"Isolated gift ledger is not bound"},409);
  const checkout=await stripe(env,"checkout/sessions/"+b.id);
  if(checkout.livemode!==false||checkout.metadata?.flow!=="gift-checkout-preview"||checkout.metadata?.gift_sku!=="500"||
    ![50000,75000].includes(checkout.amount_total))return reply({error:"Not an isolated gift verification payment"},409);
  const serviceCents=checkout.amount_total-50000;
  const s={...checkout,metadata:{...checkout.metadata,flow:serviceCents?"sandbox-gift-mixed":GIFT_FLOW},customer_details:{email:env.SANDBOX_TEST_EMAIL}};
  const gift=verifiedGift(s,{live:false,serviceCents}),recipient=String(env.SANDBOX_TEST_EMAIL||"").trim().toLowerCase();
  if(!gift||!recipient||!/^pi_[A-Za-z0-9]+$/.test(s.payment_intent||""))return reply({error:"Test checkout has not paid"},409);
  const email=async(key,msg)=>{
    const reseller=String(env.RESEND_API_KEY||"").trim();
    if(!/^re_[A-Za-z0-9_-]+$/.test(reseller)||msg.to!==recipient)throw new Fail("gift_sandbox_delivery_unavailable");
    const rr=await fetch("https://api.resend.com/emails",{method:"POST",headers:{
      Authorization:"Bearer "+reseller,"Content-Type":"application/json","Idempotency-Key":"sandbox/"+key},
      body:JSON.stringify({from:RESEND_SENDER,to:[recipient],subject:"[Sandbox] "+msg.subject,reply_to:SENDER,
        text:msg.text.replaceAll("https://masonpalmer.co/book/gift/redeem/",u.origin+"/book/gift/"),
        html:msg.html.replaceAll("https://masonpalmer.co/book/gift/redeem/",u.origin+"/book/gift/")})});
    const ack=await rr.json().catch(()=>null);
    if(!rr.ok||!ack?.id)throw new Fail("gift_sandbox_delivery_failed");
    return ack.id;
  };
  await issuePaidGift(db,s,gift,email);
  await issuePaidGift(db,s,gift,email);
  const card=await db.prepare("SELECT code,email_accepted_at FROM practice_gift_cards WHERE stripe_session_id=?").bind(s.id).first();
  if(!card?.code||!card.email_accepted_at)throw new Fail("gift_sandbox_issue_failed");
  const identity={operationId:"qa:"+s.id,bookingRef:"qa-booking:"+s.id};
  const hold=await reserveGiftRedemption(db,{...identity,code:card.code,amountCents:25000});
  const debit=await finishGiftRedemption(db,{...identity,outcome:"redeemed"});
  const replay=await reserveGiftRedemption(db,{...identity,code:card.code,amountCents:25000});
  const codeCount=(await db.prepare("SELECT COUNT(*) AS n FROM practice_gift_cards WHERE stripe_session_id=?").bind(s.id).first())?.n;
  const redemptionCount=(await db.prepare("SELECT COUNT(*) AS n FROM practice_gift_redemptions WHERE stripe_session_id=?").bind(s.id).first())?.n;
  if(!["reserved","redeemed"].includes(hold.status)||debit.status!=="redeemed"||replay.status!=="redeemed"||codeCount!==1||redemptionCount!==1)
    throw new Fail("gift_sandbox_debit_failed");
  const before=await db.prepare("SELECT remaining_cents,revoked_at FROM practice_gift_cards WHERE stripe_session_id=?").bind(s.id).first();
  if(before.remaining_cents!==25000&&!before.revoked_at)throw new Fail("gift_sandbox_balance_mismatch");
  return reply({testMode:true,payment:"paid",giftCents:gift.cents,issueCount:codeCount,deliveryAccepted:true,debitCount:redemptionCount,
    remainingCents:before.remaining_cents,noAppointmentCreated:true});
}
async function sandboxGiftRefundExercise(env,b){
  if(env.STRIPE_BOOKING_MODE!=="sandbox"||!isTestKey(env.STRIPE_SECRET_KEY)||!sandboxCalendarId(env)||
    !env.PRACTICE_DB||!/^cs_test_[A-Za-z0-9]+$/.test(b.id||""))return reply({error:"Sandbox only"},403);
  const db=env.PRACTICE_DB;
  if((await db.prepare("SELECT isolated FROM sandbox_gift_qa_marker WHERE isolated=1").first())?.isolated!==1)
    return reply({error:"Isolated gift ledger is not bound"},409);
  const session=await stripe(env,"checkout/sessions/"+b.id);
  if(session.livemode!==false||session.metadata?.flow!=="gift-checkout-preview"||
      session.payment_status!=="paid"||!/^pi_[A-Za-z0-9]+$/.test(session.payment_intent||""))return reply({error:"Sandbox payment not found"},404);
  const card=await db.prepare("SELECT booking_cents,value_cents,email_accepted_at FROM practice_gift_cards WHERE stripe_session_id=? AND stripe_intent_id=?").bind(b.id,session.payment_intent).first();
  const debits=(await db.prepare("SELECT count(*) AS n FROM practice_gift_redemptions WHERE stripe_session_id=? AND state='redeemed'").bind(b.id).first())?.n;
  if(!card?.email_accepted_at||card.value_cents!==50000||debits!==1||!([0,25000].includes(card.booking_cents)))return reply({error:"Run the sandbox gift redemption test first"},409);
  const target=card.booking_cents?"booking":"gift";
  const result=await stripe(env,"refunds",{payment_intent:session.payment_intent,amount:"25000","metadata[practice_line]":target},"POST","sandbox-gift-refund:"+session.id);
  if(result.livemode===true||result.status!=="succeeded"||result.amount!==25000)throw new Fail("sandbox_gift_refund_unconfirmed");
  const payment=await stripe(env,"payment_intents/"+session.payment_intent);
  if(payment.livemode!==false||!/^ch_[A-Za-z0-9]+$/.test(payment.latest_charge||""))throw new Fail("sandbox_gift_refund_unconfirmed");
  const charge=await stripe(env,"charges/"+payment.latest_charge);
  const refundList=await stripe(env,"refunds?"+new URLSearchParams({charge:charge.id,limit:"100"}));
  if(refundList.has_more!==false)throw new Fail("sandbox_gift_refund_history_incomplete");
  const assigned=await reconcileGiftRefunds(db,charge,refundList.data,{live:false});
  const remaining=(await db.prepare("SELECT remaining_cents FROM practice_gift_cards WHERE stripe_session_id=?").bind(b.id).first())?.remaining_cents;
  if(assigned.status!=="allocated"||assigned[target+"Cents"]!==25000||remaining!==(target==="booking"?25000:0))
    throw new Fail("sandbox_gift_refund_allocation_failed");
  return reply({testMode:true,refund:result.status,refundedLine:target,amountCents:25000,giftBalanceAfterRefund:remaining});
}
// Short-lived test-only pipeline; it cannot address any live Stripe object or calendar.
const giftFlowDeadline=1796802354126;
async function giftFlowDb(env){
  if(Date.now()>giftFlowDeadline||env.STRIPE_BOOKING_MODE!=="sandbox"||!isTestKey(env.STRIPE_SECRET_KEY)||!sandboxCalendarId(env)||!env.SANDBOX_TEST_EMAIL||!env.PRACTICE_DB)return null;
  const db=env.PRACTICE_DB;
  return (await db.prepare("SELECT isolated FROM sandbox_gift_qa_marker WHERE isolated=1").first().catch(()=>null))?.isolated===1?db:null;
}
async function giftFlowCommand(env,b,u){
  const db=await giftFlowDb(env);
  if(!db)return reply({error:"Isolated setup unavailable"},404);
  if(b.case==="flow-setup"){
    await db.prepare("CREATE TABLE IF NOT EXISTS sandbox_gift_flow (id INTEGER PRIMARY KEY, endpoint TEXT, secret TEXT, session TEXT, slot TEXT, paid_event TEXT, refund_event TEXT)").run();
    let existing=await db.prepare("SELECT endpoint FROM sandbox_gift_flow WHERE id=1").first();
    if(!existing?.endpoint){
      const e=await stripe(env,"webhook_endpoints",{url:u.origin+"/api/booking/sandbox-gift-event","enabled_events[0]":"checkout.session.completed","enabled_events[1]":"refund.created","enabled_events[2]":"charge.refunded",description:"Temporary gift QA — sandbox only"},"POST","gift-flow-qa-webhook-v1");
      if(e.livemode!==false||!/^we_[A-Za-z0-9]+$/.test(e.id||"")||!/^whsec_[A-Za-z0-9]+$/.test(e.secret||""))throw new Fail("sandbox_webhook_bad_details");
      await db.prepare("INSERT INTO sandbox_gift_flow(id,endpoint,secret) VALUES(1,?,?)").bind(e.id,e.secret).run();
    }
    return reply({testMode:true,endpointReady:true});
  }
  const state=await db.prepare("SELECT * FROM sandbox_gift_flow WHERE id=1").first();
  if(!state?.secret)return reply({error:"Set up the sandbox callback first"},409);
  if(b.case==="flow-create"){
    const s=await stripe(env,"checkout/sessions",{mode:"payment","payment_method_types[0]":"card",
      "metadata[flow]":"sandbox-gift-full-run","metadata[gift_sku]":"500",
      "line_items[0][price_data][currency]":"usd","line_items[0][price_data][product_data][name]":"Private 90-minute massage",
      "line_items[0][price_data][unit_amount]":"25000","line_items[0][quantity]":"1",
      "line_items[1][price_data][currency]":"usd","line_items[1][price_data][product_data][name]":"Massage gift card · 2 sessions",
      "line_items[1][price_data][unit_amount]":"50000","line_items[1][quantity]":"1",
      success_url:u.origin+"/book/gift/?paid=1",cancel_url:u.origin+"/book/gift/"},"POST","gift-flow-qa-mixed-v1");
    if(s.livemode!==false||!/^cs_test_[A-Za-z0-9]+$/.test(s.id||""))throw new Fail("stripe_test_only");
    await db.prepare("UPDATE sandbox_gift_flow SET session=? WHERE id=1 AND session IS NULL").bind(s.id).run();
    return reply({testMode:true,url:s.url});
  }
  if(!/^cs_test_[A-Za-z0-9]+$/.test(state.session||""))return reply({error:"No sandbox checkout"},409);
  const card=await db.prepare("SELECT * FROM practice_gift_cards WHERE stripe_session_id=?").bind(state.session).first();
  const now=Date.now(), op=[...new Uint8Array(await shaBytes("gift-flow:"+state.session))].slice(0,16).map(x=>x.toString(16).padStart(2,"0")).join("");
  if(b.case==="flow-status"){
    const event=state.slot?await gcal(env,"/"+op):null;
    return reply({testMode:true,signedPayment:!!state.paid_event,mailAccepted:!!card?.email_accepted_at,giftBalance:card?.remaining_cents??null,
      calendarConfirmed:event?.status==="confirmed"&&event.id===op,refundSeen:!!state.refund_event,bookingRefund:card?.booking_refunded_cents??null,giftRefund:card?.gift_refunded_cents??null});
  }
  if(!state.paid_event||!card?.email_accepted_at)return reply({error:"Waiting for verified payment delivery"},409);
  if(b.case==="flow-redeem"){
    const email=env.SANDBOX_TEST_EMAIL.toLowerCase();
    let slot=state.slot;
    if(!slot){
      const busy=await busyTimes(env,now,now+8*86400000);
      const t=Array.from({length:336},(_,i)=>Math.ceil((now+86400000)/SLOT)*SLOT+i*SLOT).find(time=>slotOk(time,busy,now));
      if(!t)throw new Fail("sandbox_gift_no_available_slot");
      slot=new Date(t).toISOString();
      await db.prepare("UPDATE sandbox_gift_flow SET slot=? WHERE id=1 AND slot IS NULL").bind(slot).run();
    }
    const ident={operationId:op,bookingRef:op};
    const hold=await reserveGiftRedemption(db,{...ident,code:card.code,amountCents:25000});
    if(!["reserved","redeemed"].includes(hold.status))throw new Fail("sandbox_gift_reserve_failed");
    const client=await db.prepare("SELECT id,name,email FROM clients WHERE email=?").bind(email).first();
    const name=client?.name||"Gift flow sandbox";
    const mail=async(_,key,content)=>{
      if(content.to!==email||(await finishGiftRedemption(db,{...ident,outcome:"redeemed"})).status!=="redeemed")throw new Fail("sandbox_gift_completion_not_safe");
      return sendResendConfirmation(env,"cs_test_gift"+key.replace(/[^a-z0-9]/gi,""),{...content,ics:icsFor({event:op,start:slot,name,email,createdAt:now})});
    };
    const visit=await confirmQuickBooking({db,env,gcal,busyTimes,slotOk,length:LENGTH,buffer:BUFFER,now,sendMail:mail,
      eventFactory:v=>({id:v.id,summary:"[Sandbox] Gift card redemption",visibility:"private",status:"confirmed",start:{dateTime:slot,timeZone:zone},end:{dateTime:new Date(Date.parse(slot)+LENGTH).toISOString(),timeZone:zone},extendedProperties:{private:{manualBooking:v.id}}}),
      emailFactory:v=>({to:v.email,subject:"Sandbox gift redemption",html:"<p>Sandbox only: your gift redeemed.</p>",text:"Sandbox only: your gift redeemed."})
    },{operationId:op,slot,clientId:client?.id,reviewedName:name,reviewedEmail:email,name,email,selectedPackage:null});
    const calendarEntry=await gcal(env,"/"+op);
    const debit=await db.prepare("SELECT count(*) AS n FROM practice_gift_redemptions WHERE stripe_session_id=? AND state='redeemed'").bind(state.session).first();
    const balance=await db.prepare("SELECT remaining_cents FROM practice_gift_cards WHERE stripe_session_id=?").bind(state.session).first();
    if(visit.state!=="confirmed"||visit.mail_state!=="accepted"||calendarEntry?.id!==op||calendarEntry.status!=="confirmed"||debit?.n!==1||balance?.remaining_cents!==25000)throw new Fail("sandbox_gift_calendar_or_debit_failed");
    return reply({testMode:true,calendarConfirmed:true,confirmationAccepted:true,debitCount:1,remainingCents:25000});
  }
  if(b.case==="flow-refund"){
    const debit=await db.prepare("SELECT state FROM practice_gift_redemptions WHERE operation_id=?").bind(op).first();
    if(debit?.state!=="redeemed")return reply({error:"Complete sandbox booking first"},409);
    const s=await stripe(env,"checkout/sessions/"+state.session);
    if(s.livemode!==false||s.payment_intent!==card.stripe_intent_id||s.amount_total!==75000)throw new Fail("sandbox_gift_refund_mismatch");
    const r=await stripe(env,"refunds",{payment_intent:card.stripe_intent_id,amount:"25000","metadata[practice_line]":"booking"},"POST","gift-flow-qa-refund-v1");
    if(r.livemode===true||r.status!=="succeeded"||r.amount!==25000)throw new Fail("sandbox_gift_refund_not_paid");
    return reply({testMode:true,refundSubmitted:true});
  }
  if(b.case==="flow-cleanup"){
    const event=await gcal(env,"/"+op);
    if(event?.summary==="[Sandbox] Gift card redemption"&&event.extendedProperties?.private?.manualBooking===op)await gcal(env,"/"+op,"DELETE");
    if(!/^we_[A-Za-z0-9]+$/.test(state.endpoint||""))throw new Fail("sandbox_webhook_cleanup");
    await stripe(env,"webhook_endpoints/"+state.endpoint,{},"DELETE");
    await db.prepare("UPDATE sandbox_gift_flow SET secret=NULL WHERE id=1").run();
    return reply({testMode:true,cleaned:true});
  }
  return reply({error:"Unknown sandbox command"},400);
}
async function giftFlowEvent(req,env,u){
  if(u.origin!==GMAIL_SETUP_ORIGIN)return reply({error:"Not found"},404);
  const db=await giftFlowDb(env);
  if(!db)return reply({error:"Not found"},404);
  const state=await db.prepare("SELECT * FROM sandbox_gift_flow WHERE id=1").first().catch(()=>null);
  if(!state?.secret||!state.session)return reply({error:"Not ready"},404);
  const event=await verifyWebhook(req,{STRIPE_WEBHOOK_SECRET:state.secret}), s=event.data?.object;
  if(event.livemode!==false||!/^evt_[A-Za-z0-9]+$/.test(event.id||""))return reply({received:true});
  if(event.type==="checkout.session.completed"&&s?.id===state.session&&s.metadata?.flow==="sandbox-gift-full-run"){
    const gift=verifiedGift(s,{live:false,serviceCents:25000}), email=env.SANDBOX_TEST_EMAIL.toLowerCase();
    if(!gift)throw new Fail("sandbox_gift_event_mismatch");
    await issuePaidGift(db,{...s,customer_details:{email}},gift,async(key,msg)=>{
      if(msg.to!==email)throw new Fail("sandbox_gift_email_guard");
      const rr=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"sandbox/"+key},
        body:JSON.stringify({from:RESEND_SENDER,to:[email],subject:"[Sandbox] "+msg.subject,text:msg.text.replaceAll("https://masonpalmer.co/book/gift/redeem/",u.origin+"/book/gift/"),html:msg.html.replaceAll("https://masonpalmer.co/book/gift/redeem/",u.origin+"/book/gift/")})});
      const out=await rr.json();
      if(!rr.ok||!out?.id)throw new Fail("sandbox_gift_email_not_accepted");
      return out.id;
    });
    await db.prepare("UPDATE sandbox_gift_flow SET paid_event=? WHERE id=1").bind(event.id).run();
  }
  if(["refund.created","charge.refunded"].includes(event.type)&&typeof s?.payment_intent==="string"){
    const card=await db.prepare("SELECT stripe_intent_id FROM practice_gift_cards WHERE stripe_session_id=?").bind(state.session).first();
    if(card?.stripe_intent_id!==s.payment_intent)return reply({received:true});
    const pi=await stripe(env,"payment_intents/"+card.stripe_intent_id);
    if(pi.livemode!==false||!/^ch_[A-Za-z0-9]+$/.test(pi.latest_charge||""))throw new Fail("sandbox_gift_refund_source_mismatch");
    const charge=await stripe(env,"charges/"+pi.latest_charge), list=await stripe(env,"refunds?"+new URLSearchParams({charge:charge.id,limit:"100"}));
    if(list.has_more!==false)throw new Fail("sandbox_gift_refund_source_mismatch");
    const a=await reconcileGiftRefunds(db,charge,list.data,{live:false});
    if(a.status==="allocated"&&a.bookingCents===25000&&a.giftCents===0)
      await db.prepare("UPDATE sandbox_gift_flow SET refund_event=? WHERE id=1").bind(event.id).run();
  }
  return reply({received:true});
}

const routes = {
  "POST /api/booking/sandbox-gift-event":giftFlowEvent,
  "POST /api/booking/sandbox-gift-checkout": async (req,env,u) => {
    const provided=(req.headers.get("Authorization")||"").slice(0,90);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(provided.replace(/^Bearer /,""))))).map(b=>b.toString(16).padStart(2,"0")).join("");
    let mismatch=0, expected="ce86947a2b5c0edfe530ef8c3728e2e22df30fe589df82a80b892a4337e3d829";
    for(let i=0;i<expected.length;i++)mismatch|=digest.charCodeAt(i)^expected.charCodeAt(i);
    if(mismatch||!provided.startsWith("Bearer ")||Date.now()>giftFlowDeadline||u.origin!==GMAIL_SETUP_ORIGIN||!isTestKey(env.STRIPE_SECRET_KEY))return reply({error:"Not found"},404);
    const b=await req.json().catch(()=>null);
    if(typeof b?.case==="string"&&b.case.startsWith("flow-")){ try{return await giftFlowCommand(env,b,u);}catch(e){const c=e instanceof Fail?e.message:e?.code;return reply({testMode:true,error:/^[a-z_0-9]{2,70}$/.test(c||"")?c:"sandbox_flow_unexpected"},409);} }
    if(b?.case==="refund"){
      try{return await sandboxGiftRefundExercise(env,b);}
      catch(e){
        const code=e instanceof Fail&&/^(sandbox_gift_[a-z_]+|stripe_[0-9]+)$/.test(e.message)?e.message:"sandbox_gift_unexpected";
        return reply({error:code,testMode:true},409);
      }
    }
    if(b?.case==="exercise")return sandboxGiftExercise(env,u,b);
    if(b?.case==="status"){
      if(!/^cs_test_[a-zA-Z0-9]+$/.test(b.id||""))return reply({error:"Not found"},404);
      const s=await stripe(env,"checkout/sessions/"+b.id);
      if(s.livemode!==false||s.metadata?.flow!=="gift-checkout-preview")return reply({error:"Not found"},404);
      const items=await stripe(env,"checkout/sessions/"+b.id+"/line_items");
      return reply({testMode:true,status:s.payment_status,total:s.amount_total,items:items.data.map(x=>({label:x.description,total:x.amount_total}))});
    }
    if(!["standalone","mixed"].includes(b?.case))return reply({error:"Bad case"},400);
    const k=b.case==="mixed"?1:0;
    const item=`line_items[${k}]`;
    const fields={mode:"payment","payment_method_types[0]":"card",
      "metadata[flow]":"gift-checkout-preview","metadata[gift_sku]":"500",
      [item+"[price_data][currency]"]:"usd",
      [item+"[price_data][product_data][name]"]:"Massage gift card · 2 sessions",
      [item+"[price_data][unit_amount]"]:"50000",[item+"[quantity]"]:"1",
      success_url:u.origin+"/book/gift/?paid=1",cancel_url:u.origin+"/book/gift/"};
    if(k===1){
      fields["line_items[0][price_data][currency]"]="usd";
      fields["line_items[0][price_data][product_data][name]"]="Private 90-minute massage";
      fields["line_items[0][price_data][unit_amount]"]="25000";
      fields["line_items[0][quantity]"]="1";
    }
    const s=await stripe(env,"checkout/sessions",fields,"POST","gift-preview-20261209-"+b.case);
    if(s.livemode!==false||!/^cs_test_[a-zA-Z0-9]+$/.test(s.id||""))throw new Fail("stripe_test_only");
    return reply({id:s.id,url:s.url,testMode:true});
  },
  "POST /api/booking/sandbox-practice-check": verifyPracticeActions,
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
    if (!plan || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !Number.isFinite(start)) return reply({ error: "Please check your details." }, 400);
    const config = checkoutConfig(env);
    if (!config) throw new Fail("checkout_not_configured");
    if (email.toLowerCase() !== env.SANDBOX_TEST_EMAIL.toLowerCase()) return reply({ error: "Use the designated sandbox test inbox." }, 403);
    const priceId = config.priceIds[b.plan];
    if (!priceId) return reply({ error: "This option opens soon. Please pick another." }, 400);
    if(qaPrice(b.plan)){
      if(b.installmentTerms!==TERMS_VERSION)return reply({error:"Accept the fixed sandbox payment terms first."},400);
      try{await env.PRACTICE_DB.prepare("SELECT checkout_session_id FROM practice_fixed_installments LIMIT 0").bind().run();}
      catch{throw new Fail("sandbox_installment_migration_missing");}
    }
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
        mode:"payment",
        "payment_method_types[0]": "card",
        "line_items[0][price]": priceId, "line_items[0][quantity]": "1",
        customer_email: m.email,
        expires_at: String(Math.floor(Date.now() / 1000) + HOLD_SECONDS),
        success_url: `${u.origin}/book/?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${u.origin}/book/?release=${m.event}&plan=${b.plan}`,
        "custom_text[submit][message]": `${whenFmt.format(start)} Pacific · ${ADDRESS}. Your time is held for about 30 minutes.`,
      };
      params["metadata[flow]"] = BOOKING_FLOW;
      for (const [k, v] of Object.entries(m)) params[`metadata[${k}]`] = v;
      params["payment_intent_data[description]"]=`[Sandbox] ${plan.name} · ${whenFmt.format(start)} Pacific`;
      params.customer_creation="always";
      if(recurring){
        delete params["line_items[0][price]"];
        Object.assign(params,installmentCheckout({plan:b.plan,price}));
        params["custom_text[submit][message]"]=installmentDisclosure(b.plan);
      }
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
    if (!/^cs_test_[A-Za-z0-9_]+$/.test(id)) return reply({ error: "Not found" }, 404);
    return reply(await confirm(env, await stripe(env, "checkout/sessions/" + id)));
  },

  "POST /api/booking/release": async (req, env) => {
    const { event } = await req.json().catch(() => ({}));
    if (/^[0-9a-f]{32}$/.test(event || "")) await release(env, event);
    return reply({ ok: true });
  },

  "POST /api/stripe/webhook": async (req, env) => {
    const evt = await verifyWebhook(req, env), s = evt.data?.object;
    if (evt.livemode !== false || s?.livemode !== false || s?.metadata?.flow !== BOOKING_FLOW) return reply({ received: true });
    if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded") await confirm(env, s);
    if (evt.type === "checkout.session.expired" && s.metadata?.event) await release(env, s.metadata.event);
    return reply({ received: true });
  },
};

// One coordinator per Worker environment serializes availability checks and holds
// for the dedicated booking calendar, including overlapping start times.
export class BookingLock {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.tail = Promise.resolve();
  }
  async handleMail(req, path) {
    if (req.method !== "POST" || !mailConfigured(this.env)) return mailText("Not configured.", 503);
    try {
      if (path === "/internal/mail/connect") {
        const sealed = await req.text();
        if (!/^[\w-]{16}\.[\w-]{30,4096}$/.test(sealed)) return mailText("Invalid envelope.", 400);
        await this.storage.put(GMAIL_STORE, sealed);
        return mailText("Connected.");
      }
      if (path !== "/internal/mail/token") return mailText("Not found.", 404);
      const sealed = await this.storage.get(GMAIL_STORE);
      return sealed ? mailText(sealed) : mailText("Mailbox not connected.", 404);
    } catch {
      console.warn("Sandbox Gmail vault:", path === "/internal/mail/connect" ? "write_failed" : "read_failed");
      return mailText("Mailbox storage unavailable.", 503);
    }
  }
  fetch(req) {
    const path = new URL(req.url).pathname;
    const task = this.tail.then(() => path.startsWith("/internal/mail/")
      ? this.handleMail(req, path) : routes["POST /api/booking/checkout"](req, this.env, new URL(req.url)));
    this.tail = task.then(() => undefined, () => undefined);
    return task.catch(e => bookingError(e, "/api/booking/checkout"));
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
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Practice admin</title><style>body{background:#f5f0e8;color:#292723;font:16px system-ui;margin:0}main{max-width:960px;margin:auto;padding:32px}section{background:#fffaf3;padding:24px;margin:20px 0;border:1px solid #ddd3c5;border-radius:12px}h1,h2{font-family:Georgia,serif}table{width:100%;text-align:left;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #ddd}a{color:#69452e}</style><main><h1>Practice administration</h1><p>Private practice overview · Pacific time</p><section><h2>Upcoming paid bookings</h2><table>${rows}</table><a href="https://calendar.google.com/">Manage calendar and availability</a></section><section><h2>Recent paid checkout sessions</h2><p>Latest 100 checkout sessions scanned; not a revenue ledger.</p><table>${payments}</table><a href="https://dashboard.stripe.com/">Manage payments, clients and subscriptions</a></section><section><h2>Packages and gift cards</h2><p>Session balances and gift card redemption tracking are not yet implemented.</p></section><section><h2>Email</h2><p>Confirmation sender: hello@masonpalmer.co. Delivery status and template editing are not yet implemented.</p><a href="https://mail.google.com/">Open business email</a></section></main></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'","Referrer-Policy":"no-referrer"}});
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/admin" || u.pathname.startsWith("/admin/")) return new Response("Admin is disabled on this booking preview.", { status: 403 });
    if (u.pathname.startsWith("/internal/")) return mailText("Not found.", 404);
    if (u.pathname.startsWith("/api/booking/email/")) return ownerMailFlow(req, env, u);
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const route = routes[`${req.method} ${u.pathname}`];
    if (!route) return reply({ error: "Not found" }, 404);
    try {
      if (!sandboxCalendarId(env)) return reply({ error: "Sandbox calendar not configured", bookingEnabled: false }, 503);
      if (u.pathname !== "/api/booking/availability" && !checkoutConfig(env)) return reply({ error: "Sandbox checkout not configured" }, 503);
      if (u.pathname === "/api/booking/checkout") {
        return await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(req);
      }
      return await route(req, env, u);
    } catch (e) { return bookingError(e, u.pathname); }
  },
};
