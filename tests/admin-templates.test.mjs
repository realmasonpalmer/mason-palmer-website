import test from "node:test";
import assert from "node:assert/strict";
import { listEmailTemplates, previewEmailTemplate, saveEmailTemplate, resetEmailTemplate, renderEmailTemplate } from "../src/admin-templates.mjs";

const ID = "booking_confirmation";
const copy = { subject:"Your session with Mason", body:"Hi {{first_name}}\n\n{{appointment_date}}\n{{location}}\n{{support_email}}" };
function store() {
  const rows = new Map();
  return { rows, prepare(sql) {
    return { bind(id, subject, body, updated_at) {
      return { async first() { assert.match(sql, /^SELECT/); return rows.get(id) ?? null; },
        async run() {
          if (sql.startsWith("INSERT")) rows.set(id, {subject,body,updated_at});
          else if (sql.startsWith("DELETE")) rows.delete(id);
          else assert.fail("unexpected statement");
        } };
    } };
  } };
}
test("default, durable saved copy, and reset", async () => {
  const db = store();
  const [initial] = await listEmailTemplates(db);
  assert.equal(initial.isDefault,true);
  assert.equal(initial.updatedAt,null);
  assert.equal(await renderEmailTemplate(db,ID),null);
  const saved = await saveEmailTemplate(db,ID,copy);
  assert.equal(saved.isDefault,false);
  assert.ok(Date.parse(saved.updatedAt));
  assert.deepEqual((await listEmailTemplates(db))[0],saved);
  const ctx = {first_name:"Jo",appointment_date:"Tuesday",location:"Portland",support_email:"hello@example.test"};
  assert.match((await renderEmailTemplate(db,ID,ctx)).text,/Jo/);
  assert.deepEqual(await resetEmailTemplate(db,ID),initial);
  assert.equal(await renderEmailTemplate(db,ID,ctx),null);
});
test("validates stored copy and refuses unsupported templates, tokens, or header breaks", async () => {
  const db = store();
  for (const [data,code] of [
    [{ ...copy, subject:"Subject\r\nBcc: hi@example.test" },"invalid_subject"],
    [{ ...copy, subject:"Hey {{private_notes}}" },"unknown_placeholder"],
    [{ ...copy, body: copy.body + "{{Location}}" },"invalid_placeholder"],
    [{ ...copy, body: "Missing" },"missing_appointment_details"],
    [{ ...copy, body: copy.body + "\u0000" },"invalid_body"],
  ]) await assert.rejects(saveEmailTemplate(db,ID,data), { code });
  await assert.rejects(saveEmailTemplate(db,"owner_booking_notice",copy), { code:"unknown_template" });
  assert.equal(db.rows.size,0);
});
test("preview escapes both authored text and replacements and never expands replacement tokens", () => {
  const result = previewEmailTemplate(ID,{subject:"Hello {{first_name}}",body:copy.body + "\n<script>&'</script>"},{
    first_name:"<img src=x onerror=1>\n{{location}}", appointment_date:"Tuesday",location:"Portland",
    support_email:"hello@example.test",
  });
  assert.equal(result.subject,"Hello <img src=x onerror=1> {{location}}");
  assert.match(result.html,/&lt;img src=x onerror=1&gt; \{\{location\}\}/);
  assert.match(result.html,/&lt;script&gt;&amp;&#39;&lt;\/script&gt;/);
  assert.doesNotMatch(result.html,/<(?:img|script)/);
});
test("missing/corrupt storage or context preserve immutable production fallback", async () => {
  const db = store(); let fallback;
  db.rows.set(ID,{subject:"No",body:"<broken>"});
  assert.equal(await renderEmailTemplate(db,ID,{}, {onError: code => { fallback=code; }}),null);
  assert.equal(fallback,"email_template_fallback");
  assert.equal(await renderEmailTemplate({prepare(){ throw new Error("D1"); }},ID,{}),null);
  assert.equal(await renderEmailTemplate(null,ID,{}),null);
  await saveEmailTemplate(db,ID,copy);
  assert.equal(await renderEmailTemplate(db,ID,{}),null);
});
