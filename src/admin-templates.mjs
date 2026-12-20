export const bookingOpeningTemplate="You're booked for an {{appointment}} with Mason.";
const oldBookingOpening="You're booked for a 90-minute session with Mason.";
export function bookingAppointment(minutes,{complimentary=false}={}){
 return complimentary&&minutes===30?"introductory 30-minute massage":
   [30,60,90].includes(minutes)?"in-person "+minutes+"-minute massage":"in-person massage appointment";
}
export const bookingOpening=appointment=>bookingOpeningTemplate.replace("{{appointment}}",()=>appointment);
export const bookingEmailIntakeUrl="https://masonpalmer.co/intake";
const intakeUrlPattern=/https:\/\/masonpalmer\.co\/intake(?![\w/?#=%&.-])/g;
export const hasBookingEmailIntake=text=>typeof text==="string"&&text.search(intakeUrlPattern)>=0;
const intakeLine="Complete your intake before your visit: "+bookingEmailIntakeUrl;
const studioLine="My private massage studio is on the second floor of the Waterborne Apartments. Look for unit 1311.";
const parkingLine="Street parking is usually available nearby on SE Miller Street.";
const afterLocation=/^Where: [^\n]+/m;
export function bookingArrivalLines(text){
 const hasBuilding=/\bWaterborne\b/i.test(text);
 const hasFloor=/\b(?:second|2nd) (?:floor|level)\b|\b(?:floor|level) (?:2|two)\b/i.test(text);
 return [
   ...(!hasBuilding||!hasFloor?[studioLine]:[]),
   ...(!/\b(?:park(?:ing)?|street spots)\b/i.test(text)?[parkingLine]:[]),
 ];
}
function currentBookingTemplate(id,row){
 if(id!=="booking_confirmation"||typeof row?.body!=="string")return row;
 const body=row.body.replace(oldBookingOpening,bookingOpeningTemplate);
 const additions=[...bookingArrivalLines(body),...(hasBookingEmailIntake(body)?[]:[intakeLine])];
 if(!additions.length)return {...row,body};
 const block="\n\n"+additions.join("\n\n");
 return {...row,body:afterLocation.test(body)?body.replace(afterLocation,line=>line+block):body.trimEnd()+block};
}

// Transactional message copy only. This module never sends mail and callers must
// gate the admin entry points with owner authorization and CSRF protection.
const TEMPLATES = new Map(Object.entries({
  booking_confirmation: {
    name: "Booking confirmation",
    placeholders: ["first_name","appointment","appointment_date","location","support_email"],
    required: ["appointment_date","location"],
    missing: "missing_appointment_details",
    subject: "You're booked: {{appointment_date}}",
    body: "Hi {{first_name}},\n\n"+bookingOpeningTemplate+"\n\nWhen: {{appointment_date}}\nWhere: {{location}}\n\n"+studioLine+"\n\n"+parkingLine+"\n\n"+intakeLine+"\n\nNeed to change your time? Reply to this email or contact {{support_email}}.\n\nSee you soon,\nMason",
  },
  reschedule_confirmation: {
    name: "Reschedule confirmation",
    placeholders: ["previous_appointment_date","appointment_date","support_email"],
    required: ["appointment_date"],
    missing: "missing_appointment_details",
    subject: "Your massage appointment was rescheduled",
    body: "Your massage appointment moved from {{previous_appointment_date}} to {{appointment_date}}. Please reply if you have any questions.",
  },
  refund_confirmation: {
    name: "Refund confirmation",
    placeholders: ["refund_amount","support_email"],
    required: ["refund_amount"],
    missing: "missing_refund_amount",
    subject: "Your massage payment refund",
    body: "A refund of {{refund_amount}} was issued to your original payment method. Your payment provider may take several business days to show the refund. This refund does not change your appointment. Please reply with any questions.",
  },
  gift_card_confirmation: {
    name: "Gift Card confirmation",
    placeholders: ["gift_card_value","support_email"],
    required: [],
    draftOnly: true,
    subject: "Your Mason Palmer gift card",
    body: "Thank you for purchasing a Mason Palmer gift card. Your gift card value: {{gift_card_value}}. If you have any questions, contact {{support_email}}.",
  },
}));
const SAMPLE = Object.freeze({
  first_name: "Sample Client",
  previous_appointment_date: "Monday, May 17 at 9:00 AM Pacific",
  appointment: bookingAppointment(90),
  appointment_date: "Tuesday, May 18 at 10:00 AM Pacific",
  location: "Sample Studio, Portland, OR",
  refund_amount: "$50.00",
  gift_card_value: "$250.00",
  support_email: "hello@masonpalmer.co",
});
const TOKEN = /{{\s*([a-z_]+)\s*}}/g;
const UNSAFE_CHAR = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029]/u;
const INLINE_UNSAFE_CHAR = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/gu;

export class EmailTemplateError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
function definition(id) {
  const template=TEMPLATES.get(id);
  if (!template) throw new EmailTemplateError("unknown_template", 404);
  return template;
}
export const emailTemplateFields = id => [...definition(id).placeholders];
function checkDB(db) {
  if (typeof db?.prepare !== "function") throw new EmailTemplateError("templates_unavailable", 503);
}
function checkTemplate(input, template) {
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
      if (!template.placeholders.includes(name)) throw new EmailTemplateError("unknown_placeholder");
    }
    if (/{{|}}/.test(field.replace(TOKEN,""))) throw new EmailTemplateError("invalid_placeholder");
  }
  const bodyTokens = new Set(Array.from(body.matchAll(TOKEN), ([,name]) => name));
  if (template.required.some(key=>!bodyTokens.has(key))) {
    throw new EmailTemplateError(template.missing);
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
    + escapeHtml(text).split(/\n{2,}/).map(part => "<p>"+part.replace(intakeUrlPattern,()=>'<a href="'+bookingEmailIntakeUrl+'">'+bookingEmailIntakeUrl+"</a>").replace(/\n/g,"<br>")+"</p>").join("") + "</div>";
  return { subject, text, html };
}
function record(id, row) {
  const base=definition(id), data=row ? checkTemplate(currentBookingTemplate(id,row),base) : base;
  return { id, name: base.name, subject: data.subject, body: data.body,
    updatedAt: row?.updated_at ?? null, isDefault: !row, placeholders: [...base.placeholders],
    ...(base.draftOnly ? {draftOnly:true} : {}) };
}
function select(db, id) {
  return db.prepare("SELECT subject,body,updated_at FROM email_templates WHERE id=?").bind(id).first();
}
export async function getEmailTemplate(db, id) {
  definition(id);
  checkDB(db);
  return record(id,await select(db,id));
}
export async function listEmailTemplates(db) {
  return await Promise.all(Array.from(TEMPLATES.keys(),id=>getEmailTemplate(db,id)));
}
export function previewEmailTemplate(id, input, context = SAMPLE) {
  return render(checkTemplate(currentBookingTemplate(id,input),definition(id)), context);
}
export async function saveEmailTemplate(db, id, input) {
  const template = checkTemplate(currentBookingTemplate(id,input),definition(id));
  render(template, SAMPLE);
  checkDB(db);
  const updatedAt = new Date().toISOString();
  await db.prepare(`INSERT INTO email_templates(id,subject,body,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET subject=excluded.subject,body=excluded.body,updated_at=excluded.updated_at`)
    .bind(id, template.subject, template.body, updatedAt).run();
  return record(id,{ ...template, updated_at: updatedAt });
}
export async function resetEmailTemplate(db, id) {
  definition(id);
  checkDB(db);
  await db.prepare("DELETE FROM email_templates WHERE id=?").bind(id).run();
  return record(id,null);
}
// Null means send the existing immutable production message with its rich layout.
export async function renderEmailTemplate(db, id, context, { onError } = {}) {
  const template=definition(id);
  if (!db || template.draftOnly) return null;
  try {
    checkDB(db);
    const row = await select(db, id);
    return row ? render(checkTemplate(currentBookingTemplate(id,row),template), context) : null;
  } catch {
    if (typeof onError === "function") onError("email_template_fallback");
    return null;
  }
}

// Presentation for the owner preview only. The sample can never be redeemed.
export function renderGiftCardConfirmationPreview(draft) {
  return '<section aria-label="Gift card confirmation sample" style="max-width:700px;background:#fbf7ef;color:#28241f;border:1px solid #d4c5b4;border-radius:14px;padding:clamp(16px,4vw,28px)">'
    + '<p style="margin:0 0 8px;color:#6b5949;font-size:12px;font-weight:700;letter-spacing:.12em">CONFIRMATION PREVIEW</p>'
    + '<h2 style="margin:0 0 8px;font:500 clamp(1.7rem,4vw,2.45rem)/1.15 Georgia,serif">Your gift card is ready.</h2>'
    + '<p style="margin:0 0 16px;color:#5b5148">A little time to reset, wrapped and ready to share.</p>'
    + '<div role="group" aria-label="Sample digital massage gift card" style="background:#29221e;background-image:radial-gradient(circle at 100% 0,transparent 22%,#937052 22.2%,transparent 22.5%,transparent 35%,#937052 35.2%,transparent 35.5%,transparent 48%,#937052 48.2%,transparent 48.5%);color:#fff5eb;border:1px solid #a78466;border-radius:14px;padding:clamp(16px,4vw,24px)">'
    + '<p style="margin:0 0 16px;display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700"><img src="/images/mp-monogram.webp" width="24" height="24" alt="" style="border-radius:50%;object-fit:cover">MASON PALMER</p>'
    + '<p style="margin:0;color:#edc29b;font-size:12px;font-weight:700;letter-spacing:.08em">MASSAGE GIFT CARD</p>'
    + '<p style="margin:2px 0 8px;font:500 clamp(2.8rem,8vw,4.6rem)/1.12 Georgia,serif">' + escapeHtml(SAMPLE.gift_card_value) + '</p>'
    + '<p style="margin:0 0 16px">One private, 90-minute massage</p>'
    + '<p style="border-top:1px solid #957a67;padding-top:12px;margin:0;color:#edc29b;font-size:12px;font-weight:700;letter-spacing:.08em">SAMPLE GIFT CARD CODE</p>'
    + '<p style="margin:4px 0 0"><code style="font-size:1.05rem">MP-DEMO-7K4Q</code></p></div>'
    + '<h3 style="margin:18px 0 6px;font:500 1.4rem/1.2 Georgia,serif">How to use it</h3>'
    + '<p style="margin:0 0 14px;color:#5b5148">Share the confirmation with your recipient so they have the code when they book.</p>'
    + '<p style="margin:0 0 6px"><strong>Subject:</strong> ' + escapeHtml(draft.subject) + '</p>'
    + '<div aria-label="Draft email copy" style="white-space:pre-wrap;overflow-wrap:anywhere;color:#5b5148">' + escapeHtml(draft.text) + '</div>'
    + '<p style="margin:16px 0 0;color:#6b5949;font-size:13px">Preview only. This code is not redeemable.</p></section>';
}

