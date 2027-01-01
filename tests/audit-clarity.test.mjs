import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("file privacy states are explicit on the homepage, buyer form, and privacy page", () => {
  const home = read("index.html");
  const privacy = read("privacy.html");
  for (const page of [home, privacy]) {
    assert.match(page, /Quote preview/);
    assert.match(page, /stays in your browser/);
    assert.match(page, /never uploaded/);
    assert.match(page, /Sending a request/);
    assert.match(page, /only if you choose to attach/);
    assert.match(page, /deleted after 30 days/);
    assert.match(page, /location data is removed/);
  }
  assert.match(home, /id="buyerCadHelp"/);
  assert.match(home, /Printer and part photos/);
  assert.match(privacy, /Three file and photo states/);
  assert.match(privacy, /A printer photo is not stored/);
  assert.match(home, /Full inspection and mesh repair work on STL today/);
  assert.match(home, /3MF gets a size check/);
  assert.match(home, /STEP gets an approximate size check/);
});

test("buyer FAQ has five collapsible questions", () => {
  const home = read("index.html");
  const faq = home.slice(home.indexOf('id="faq"'), home.indexOf('id="stage"'));
  assert.match(faq, /Can you make my part\?/);
  assert.match(faq, /How much\?/);
  assert.match(faq, /How fast\?/);
  assert.match(faq, /Who makes it\?/);
  assert.match(faq, /What if it doesn't fit\?/);
  assert.equal((faq.match(/<details>/g) || []).length, 5);
  assert.match(faq, /full price upfront/);
  assert.match(faq, /nothing is charged yet/);
  assert.match(faq, /within 14 days with photos/);
  assert.match(home, /worldwide in waves/);
  assert.doesNotMatch(home, /city by city/);
});
