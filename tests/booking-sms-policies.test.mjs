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
  assert.match(booking,/id="entry-sms-slot"/);
  assert.match(booking,/Message frequency varies\./);
  const consentRow={hidden:true}, opt={disabled:true,checked:false}, phone={};
  const details={}, entryForm={};
  let moved=false;
  const misc={};
  const entrySlot={append(node){assert.equal(node,consentRow);moved=true;}};
  const nodes={"#smsConsent":consentRow,"#smsOptIn":opt,"#phone":phone,"#details":details,"#entry-form":entryForm,"#entry-sms-slot":entrySlot};
  const sandbox={gift:null,requested:null,state:{},entryMessage(){},update(){},$:id=>nodes[id]||misc};
  const visibility=booking.match(/function setSmsAvailable\(visible\) \{[\s\S]*?\n\}|function setSmsAvailable\(visible\)\{[\s\S]*?\n\}/)?.[0];
  const entry=booking.match(/function showEntry\(enabled,smsOptIn=false\)\{[\s\S]*?\n\}/)?.[0];
  const initialInput=booking.split("\n").find(line=>line.startsWith('$("#entry-form").oninput='));
  const reviewInput=booking.match(/\$\("#details"\)\.oninput = e => \{[\s\S]*?\n\};/)?.[0];
  vm.runInNewContext("let entryAttempt;\n"+[visibility,entry,initialInput,reviewInput].join("\n"),sandbox);
  sandbox.showEntry(true,false); assert.equal(moved,false);
  sandbox.showEntry(true,true); assert.equal(moved,true);
  assert.equal(consentRow.hidden,false); assert.equal(opt.disabled,false); assert.equal(opt.checked,false);
  opt.checked=true; entryForm.oninput({target:{name:"phone"}}); assert.equal(opt.checked,false);
  opt.checked=true; details.oninput({ target:phone }); assert.equal(opt.checked,false);
  opt.checked=true; sandbox.setSmsAvailable(false); assert.equal(opt.checked,false); assert.equal(opt.disabled,true);
});
