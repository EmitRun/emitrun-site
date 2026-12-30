import test from "node:test";
import assert from "node:assert/strict";
import { PARTS } from "../functions/_shared/parts-catalog.js";
import { searchPartsResult } from "../functions/_shared/agent.js";

test("public model links are HTTPS links on Printables or Thingiverse", () => {
  const matches = searchPartsResult("").matches;
  for (const p of PARTS) {
    assert.ok(Array.isArray(p.models), p.slug);
    assert.deepEqual(matches.find((m) => m.slug === p.slug).models, p.models, p.slug);
    for (const m of p.models) {
      const url = new URL(m.url);
      assert.equal(url.protocol, "https:", m.url);
      assert.ok(["printables.com", "www.printables.com", "thingiverse.com", "www.thingiverse.com"].includes(url.hostname), m.url);
      for (const key of ["title", "designer", "license", "source"]) assert.ok(typeof m[key] === "string" && m[key].trim(), p.slug + " " + key);
    }
  }
});

