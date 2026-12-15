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

test("SMS disclosure has no checkbox and shows only when SMS is enabled", async () => {
  assert.match(booking, /<div class="sms-consent" id="smsConsent" hidden>/);
  assert.doesNotMatch(booking, /id="smsOptIn"/);
  assert.match(booking,/id="entry-sms-slot"/);
  assert.match(booking,/By entering your phone number you agree to receive SMS from Mason Palmer regarding bookings and massage\./);
  assert.match(booking,/smsOptIn: !\$\("#smsConsent"\)\.hidden/);
  const consentRow={hidden:true};
  let moved=false;
  const misc={};
  const entrySlot={append(node){assert.equal(node,consentRow);moved=true;}};
  const nodes={"#smsConsent":consentRow,"#entry-sms-slot":entrySlot};
  const sandbox={gift:null,requested:null,state:{},$:id=>nodes[id]||misc};
  const visibility=booking.match(/function setSmsAvailable\(visible\)\{[\s\S]*?\n\}/)?.[0];
  const entry=booking.match(/function showEntry\(enabled,smsOptIn=false\)\{[\s\S]*?\n\}/)?.[0];
  vm.runInNewContext([visibility,entry].join("\n"),sandbox);
  sandbox.showEntry(true,false); assert.equal(moved,false); assert.equal(consentRow.hidden,true);
  sandbox.showEntry(true,true); assert.equal(moved,true); assert.equal(consentRow.hidden,false);
  sandbox.setSmsAvailable(false); assert.equal(consentRow.hidden,true);
});
