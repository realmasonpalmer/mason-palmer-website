// Transactional message copy only. This module never sends mail and callers must
// gate the admin entry points with owner authorization and CSRF protection.
const PLACEHOLDERS = Object.freeze(["first_name","appointment_date","location","support_email"]);
const allowed = new Set(PLACEHOLDERS);
const ID = "booking_confirmation";
const DEFAULT = Object.freeze({
  id: ID,
  name: "Client booking confirmation",
  subject: "You're booked: {{appointment_date}}",
  body: "Hi {{first_name}},\n\nYou're booked for a 90-minute session with Mason.\n\nWhen: {{appointment_date}}\nWhere: {{location}}\n\nNeed to change your time? Reply to this email or contact {{support_email}}.\n\nSee you soon,\nMason",
});
const SAMPLE = Object.freeze({
  first_name: "Sample Client",
  appointment_date: "Tuesday, May 18 at 10:00 AM Pacific",
  location: "Sample Studio, Portland, OR",
  support_email: "hello@masonpalmer.co",
});
const TOKEN = /{{\s*([a-z_]+)\s*}}/g;
const UNSAFE_CHAR = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029]/u;
const INLINE_UNSAFE_CHAR = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/gu;

export class EmailTemplateError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
function checkID(id) {
  if (id !== ID) throw new EmailTemplateError("unknown_template", 404);
}
function checkDB(db) {
  if (typeof db?.prepare !== "function") throw new EmailTemplateError("templates_unavailable", 503);
}
function checkTemplate(input) {
  if (typeof input?.subject !== "string" || typeof input?.body !== "string") {
    throw new EmailTemplateError("invalid_template");
  }
  const subject = input.subject.trim(), body = input.body.replace(/\r\n?/g,"\n").trim();
  if (!subject || subject.length > 160 || /[\r\n\t]/u.test(input.subject) || UNSAFE_CHAR.test(input.subject)) {
    throw new EmailTemplateError("invalid_subject");
  }
  if (!body || body.length > 4000 || UNSAFE_CHAR.test(body)) throw new EmailTemplateError("invalid_body");
  for (const field of [subject, body]) {
    for (const [,name] of field.matchAll(TOKEN)) {
      if (!allowed.has(name)) throw new EmailTemplateError("unknown_placeholder");
    }
    if (/{{|}}/.test(field.replace(TOKEN,""))) throw new EmailTemplateError("invalid_placeholder");
  }
  const bodyTokens = new Set(Array.from(body.matchAll(TOKEN), ([,name]) => name));
  if (!bodyTokens.has("appointment_date") || !bodyTokens.has("location")) {
    throw new EmailTemplateError("missing_appointment_details");
  }
  return { subject, body };
}
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, x => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[x]);
}
function render(template, context) {
  const replace = line => line.replace(TOKEN, (_, key) => {
    const value = context?.[key];
    if (typeof value !== "string" || !value.trim()) throw new EmailTemplateError("missing_template_context");
    return value.replace(INLINE_UNSAFE_CHAR, " ").trim().slice(0, 300);
  });
  const subject = replace(template.subject).trim(), text = replace(template.body);
  if (!subject || subject.length > 250) throw new EmailTemplateError("invalid_rendered_subject");
  const html = '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1d1d1f">'
    + escapeHtml(text).split(/\n{2,}/).map(part => "<p>"+part.replace(/\n/g,"<br>")+"</p>").join("") + "</div>";
  return { subject, text, html };
}
function record(row) {
  const data = row ? checkTemplate(row) : DEFAULT;
  return { id: ID, name: DEFAULT.name, subject: data.subject, body: data.body,
    updatedAt: row?.updated_at ?? null, isDefault: !row, placeholders: [...PLACEHOLDERS] };
}
function select(db, id) {
  return db.prepare("SELECT subject,body,updated_at FROM email_templates WHERE id=?").bind(id).first();
}
export async function listEmailTemplates(db) {
  checkDB(db);
  return [record(await select(db, ID))];
}
export function previewEmailTemplate(id, input, context = SAMPLE) {
  checkID(id);
  return render(checkTemplate(input), context);
}
export async function saveEmailTemplate(db, id, input) {
  checkID(id);
  const template = checkTemplate(input);
  render(template, SAMPLE);
  checkDB(db);
  const updatedAt = new Date().toISOString();
  await db.prepare(`INSERT INTO email_templates(id,subject,body,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET subject=excluded.subject,body=excluded.body,updated_at=excluded.updated_at`)
    .bind(id, template.subject, template.body, updatedAt).run();
  return record({ ...template, updated_at: updatedAt });
}
export async function resetEmailTemplate(db, id) {
  checkID(id);
  checkDB(db);
  await db.prepare("DELETE FROM email_templates WHERE id=?").bind(id).run();
  return record(null);
}
// Null means send the existing immutable production message with its rich layout.
export async function renderEmailTemplate(db, id, context, { onError } = {}) {
  checkID(id);
  if (!db) return null;
  try {
    checkDB(db);
    const row = await select(db, id);
    return row ? render(checkTemplate(row), context) : null;
  } catch {
    if (typeof onError === "function") onError("email_template_fallback");
    return null;
  }
}
