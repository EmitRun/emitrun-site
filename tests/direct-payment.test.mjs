import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanPrice, cleanMethods, cleanHandle, paymentLines, formatPrice } from "../functions/_shared/payments.js";

test("claimed-job payment details stay cleaned and describe the marketplace fee without a percentage", () => {
  assert.equal(cleanPrice("12.50"), 1250);
  assert.equal(cleanPrice("nope"), null);
  assert.deepEqual(cleanMethods(["cash", "venmo", "card", "venmo"]), ["cash", "venmo"]);
  assert.equal(cleanHandle("  @maker <x>  "), "@maker x");
  assert.equal(formatPrice(1250), "$12.50");
  const lines = paymentLines({ price_cents: 1250, currency: "USD", methods: ["cash", "paypal"], handle: "paypal.me/example" });
  assert.ok(lines.some((l) => l.includes("$12.50")));
  assert.ok(lines.some((l) => /platform fee/.test(l)));
  assert.ok(lines.every((l) => !/\d+\s*%/.test(l)));
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(home.includes("Invite-only · opening city by city"));
  assert.ok(home.includes("Snap a photo"));
  const terms = readFileSync(new URL("../terms.html", import.meta.url), "utf8");
  assert.ok(terms.includes("marketplace that routes orders"));
  assert.ok(terms.includes("percentage platform fee"));
  assert.ok(!/pay the maker directly/.test(terms));
});
