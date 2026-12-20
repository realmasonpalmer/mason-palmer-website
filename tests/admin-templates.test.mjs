import test from "node:test";
import assert from "node:assert/strict";
import { bookingAppointment, getEmailTemplate, listEmailTemplates, previewEmailTemplate, saveEmailTemplate, resetEmailTemplate, renderEmailTemplate, renderGiftCardConfirmationPreview } from "../src/admin-templates.mjs";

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

test("all four confirmations have independent edits, defaults, and placeholders",async()=>{
  const db=store();
  const drafts=await listEmailTemplates(db);
  assert.deepEqual(drafts.map(d=>d.id),["booking_confirmation","reschedule_confirmation","refund_confirmation","gift_card_confirmation"]);
  for (const d of drafts) assert.ok(previewEmailTemplate(d.id,d).text);
  await saveEmailTemplate(db,"reschedule_confirmation",{subject:"New time",body:"Moved to {{appointment_date}}."});
  await saveEmailTemplate(db,"refund_confirmation",{subject:"Refund complete",body:"Refunded {{refund_amount}}."});
  assert.equal((await renderEmailTemplate(db,"reschedule_confirmation",{appointment_date:"Tuesday afternoon Pacific"})).text,"Moved to Tuesday afternoon Pacific.");
  assert.equal((await renderEmailTemplate(db,"refund_confirmation",{refund_amount:"$125.00"})).text,"Refunded $125.00.");
  for (const [id,body,code] of [
    ["reschedule_confirmation","Moved to {{refund_amount}}.","unknown_placeholder"],
    ["reschedule_confirmation","Moved.","missing_appointment_details"],
    ["refund_confirmation","Refunded.","missing_refund_amount"],
    ["gift_card_confirmation","Here is your code: {{gift_card_code}}.","unknown_placeholder"],
  ]) await assert.rejects(saveEmailTemplate(db,id,{subject:"Update",body}),{code});
  await resetEmailTemplate(db,"reschedule_confirmation");
  assert.equal((await getEmailTemplate(db,"reschedule_confirmation")).isDefault,true);
  assert.equal((await getEmailTemplate(db,"refund_confirmation")).isDefault,false);
  assert.equal((await getEmailTemplate(db,"booking_confirmation")).isDefault,true);
});

test("gift card is previewable and saveable but will never render for delivery",async()=>{
  const db=store(),id="gift_card_confirmation";
  const saved=await saveEmailTemplate(db,id,{subject:"Gift card",body:"Gift card value: {{gift_card_value}}."});
  assert.equal(saved.draftOnly,true);
  assert.match(previewEmailTemplate(id,saved).text,/\$250\.00/);
  assert.equal(await renderEmailTemplate(db,id,{gift_card_value:"$50.00"}),null);
});

test("gift confirmation art previews a fixed, nonredeemable code and escapes custom copy", () => {
  const draft=previewEmailTemplate("gift_card_confirmation",{subject:"Gift card <sample>",body:"Value: {{gift_card_value}}. <img src=x>"});
  const html=renderGiftCardConfirmationPreview(draft);
  assert.match(html,/Sample digital massage gift card/);
  assert.match(html,/\$250\.00/);
  assert.match(html,/MP-DEMO-7K4Q/);
  assert.match(html,/code is not redeemable/);
  assert.match(html,/Gift card &lt;sample&gt;/);
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img src=x>/);
});

test("booking email preview and saved template render the actual appointment type",async()=>{
  const db=store(),initial=await getEmailTemplate(db,ID);
  assert.ok(initial.placeholders.includes("appointment"));
  assert.match(initial.body,/You're booked for an {{appointment}} with Mason\./);
  const body=initial.body.replace("See you soon","Looking forward to it");
  db.rows.set(ID,{subject:initial.subject,body:body.replace("an {{appointment}}","a 90-minute session")});
  assert.match((await getEmailTemplate(db,ID)).body,/an {{appointment}}/);
  const context={first_name:"Jo",appointment_date:"Tuesday",location:"Portland",support_email:"hello@example.test"};
  for(const [minutes,complimentary,expected] of [[30,true,"introductory 30-minute massage"],[60,false,"in-person 60-minute massage"],[90,false,"in-person 90-minute massage"]]){
    const {text,html}=await renderEmailTemplate(db,ID,{...context,appointment:bookingAppointment(minutes,{complimentary})});
    assert.ok(text.includes("You're booked for an "+expected+" with Mason."));
    assert.ok(html.includes(expected));assert.ok(text.includes("Looking forward to it"));
  }
});

test("booking intake is editable, backfilled in old templates, and linkified once",async()=>{
 const db=store(),url="https://masonpalmer.co/intake";
 const base=await getEmailTemplate(db,ID);
 assert.equal(base.body.split(url).length,2);
 db.rows.set(ID,{subject:base.subject,body:copy.body});
 const legacy=await getEmailTemplate(db,ID);
 assert.equal(legacy.body.split(url).length,2);
 assert.match(legacy.body,/Hi {{first_name}}/);
 const clean={...legacy,body:base.body.replace("Complete your intake before your visit: "+url+"\n\n","")+"\n\nIntake: "+url};
 const saved=await saveEmailTemplate(db,ID,clean);
 assert.equal(saved.body.split(url).length,2);
 assert.ok(saved.body.endsWith("Intake: "+url));
 const rendered=previewEmailTemplate(ID,saved);
 assert.equal(rendered.text.split(url).length,2);
 assert.ok(rendered.html.includes('href="'+url+'"'));
});

test("first booking email preserves custom wording and adds missing studio and parking details once",async()=>{
  const db=store();
  const standard=await getEmailTemplate(db,ID);
  const matchStudio=/second floor of the Waterborne Apartments/i;
  const matchParking=/street parking is usually available nearby on SE Miller Street/i;
  assert.match(standard.body,matchStudio);
  assert.match(standard.body,matchParking);

  const custom={...copy,body:"See you on the second level of the Waterborne Apartments.\n\nWhere: {{location}}\nWhen: {{appointment_date}}"};
  db.rows.set(ID,custom);
  const loaded=await getEmailTemplate(db,ID);
  assert.equal(loaded.body.match(/Waterborne Apartments/g).length,1);
  assert.match(loaded.body,matchParking);
  const saved=await saveEmailTemplate(db,ID,loaded);
  assert.equal(saved.body,loaded.body);
  const {html,text}=await renderEmailTemplate(db,ID,{appointment_date:"Tuesday",location:"Portland"});
  for(const version of [html,text]){
    assert.match(version,matchParking);
    assert.match(version,/second level of the Waterborne Apartments/);
  }
});
