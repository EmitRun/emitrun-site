import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanPrice, cleanMethods, cleanHandle, paymentLines, formatPrice } from "../functions/_shared/payments.js";

test("payment details are cleaned and describe the marketplace fee without a percentage", () => {
  assert.equal(cleanPrice("12.50"), 1250);
  assert.equal(cleanPrice("nope"), null);
  assert.deepEqual(cleanMethods(["cash", "venmo", "card", "venmo"]), ["cash", "venmo"]);
  assert.equal(cleanHandle("  @maker <x>  "), "@maker x");
  assert.equal(formatPrice(1250), "$12.50");
  const lines = paymentLines({ price_cents: 1250, currency: "USD", methods: ["cash", "paypal"], handle: "paypal.me/example" });
  assert.ok(lines.some((l) => l.includes("$12.50")));
  assert.ok(lines.some((l) => /platform fee/.test(l)));
  assert.ok(lines.some((l) => /nothing is charged yet/i.test(l)));
  assert.ok(!lines.some((l) => /\d+\s*%/.test(l)));
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(home.includes("Snap a photo"));
  assert.ok(!home.includes("pay the maker directly"));
  const terms = readFileSync(new URL("../terms.html", import.meta.url), "utf8");
  assert.ok(terms.includes("platform fee"));
  assert.ok(terms.includes("independent"));
});
