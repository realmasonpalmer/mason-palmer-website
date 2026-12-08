import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const page = slug => readFileSync(new URL(`../public/${slug}/index.html`, import.meta.url), "utf8");
const booking = page("book");

test("booking links to both policies and the policies link back", () => {
  for (const slug of ["privacy-policy", "sms-terms"]) {
    assert.ok(booking.includes(`href="/${slug}/"`));
    assert.ok(page(slug).includes('href="/book/"'));
    assert.ok(page(slug).includes("hello@masonpalmer.co"));
  }
});

test("checkbox starts off, stays disabled until explicitly enabled, and resets when phone changes", async () => {
  assert.match(booking, /<div class="sms-consent" id="smsConsent" hidden>/);
  const input = booking.match(/<input id="smsOptIn"[^>]*>/)?.[0];
  assert.ok(input?.includes("disabled"));
  assert.doesNotMatch(input, /\bchecked\b/);
  const consentRow = { hidden: true };
  const opt = { disabled: true, checked: false };
  const phone = {};
  const details = {};
  const refund={}, refundText={}, refundAck={};
  let enabled = "true";
  const sandbox = {
    Map, state: {},
    fetch: async () => ({ ok: true, json: async () => ({ smsOptInEnabled: enabled, slots: [] }) }),
    $: id => ({ "#smsConsent": consentRow, "#smsOptIn": opt, "#phone": phone, "#details": details, "#refundPolicy": refund, "#refundPolicyText": refundText, "#refundPolicyAck": refundAck }[id]),
    renderDays() {}, renderTimes() {}, update() {},
  };
  const js = booking.match(/async function load\(keepChoice\) \{[\s\S]*?\n\}/)?.[0];
  const inputHandler = booking.match(/\$\("#details"\)\.oninput = e => \{[\s\S]*?\n\};/)?.[0];
  vm.runInNewContext(js + "\n" + inputHandler, sandbox);
  await sandbox.load(false);
  assert.equal(consentRow.hidden, true);
  enabled = true;
  await sandbox.load(false);
  assert.equal(consentRow.hidden, false);
  assert.equal(opt.disabled, false);
  assert.equal(opt.checked, false);
  opt.checked = true;
  details.oninput({ target: phone });
  assert.equal(opt.checked, false);
  opt.checked = true;
  enabled = false;
  await sandbox.load(false);
  assert.equal(opt.checked, false);
  assert.equal(opt.disabled, true);
});
