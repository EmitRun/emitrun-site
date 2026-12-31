import test from "node:test";
import assert from "node:assert/strict";
import { notAPart, clarifyingQuestion } from "../functions/_shared/match-quality.js";
import { checkSafety, checkPhotoSafety } from "../functions/_shared/safety.js";
import { PARTS, searchParts } from "../functions/_shared/parts-catalog.js";
import { PICTURE_INDEX } from "../functions/_shared/picture-index.js";
import { onRequest as searchPage } from "../functions/parts/search.js";
import { logOutcome, readOutcomes } from "../functions/_shared/match-outcomes.js";

test("stored Santa descriptions are not treated as parts", () => {
  assert.ok(notAPart("Santa Claus, hat, face, cartoon, illustration, angry, red, yellow"));
  assert.ok(notAPart("Santa, costume, hat, eyes, mouth, blood, graphic, illustration"));
  assert.equal(notAPart("broken drawer clip"), null);
  assert.equal(notAPart("broken coat hook"), null);
});

test("stored oven heating coil is unsafe, oven knob is not", () => {
  assert.equal(checkPhotoSafety("oven, element, heating, coil, broken")?.category, "heat");
  assert.equal(checkSafety("oven, element, heating, coil, broken")?.category, "heat");
  assert.equal(checkSafety("oven knob"), null);
});

test("catalog grew to 250 and every part has a picture-index text vector", () => {
  assert.equal(PARTS.length, 250);
  const idx = new Set(PICTURE_INDEX.parts.map((p) => p.slug));
  assert.equal(idx.size, 250);
  for (const p of PARTS) assert.ok(idx.has(p.slug), p.slug);
  assert.ok(searchParts("vacuum roller brush handle pink")[0].part.slug === "vacuum-roller-brush-end-cap");
  assert.ok(searchParts("water bottle lid missing")[0].part.slug === "water-bottle-lid");
});

test("one clarifying question when scores are close", () => {
  const q = clarifyingQuestion([
    { slug: "a", name: "Knob", score: 4 },
    { slug: "b", name: "Hinge", score: 4 },
    { slug: "c", name: "Clip", score: 3.8 }
  ]);
  assert.ok(q && q.options.length === 3);
  assert.match(q.question, /Which is closest/);
  assert.equal(clarifyingQuestion([{ slug: "a", name: "Knob", score: 9 }, { slug: "b", name: "Clip", score: 2 }]), null);
});

test("typed search refuses Santa and heating coil and can re-rank a choice", async () => {
  const get = (qs) => searchPage({ request: new Request("https://emitrun.com/parts/search?" + qs), env: {} });
  const santa = await (await get("q=" + encodeURIComponent("Santa Claus hat cartoon illustration"))).text();
  assert.match(santa, /doesn't look like a broken household part/);
  assert.doesNotMatch(santa, /coat hook/i);
  const coil = await (await get("q=" + encodeURIComponent("oven, element, heating, coil, broken"))).text();
  assert.match(coil, /can't make this one safely/);
  assert.doesNotMatch(coil, /appliance-knob/);
  const pick = await (await get("q=drawer%20clip&pick=drawer-divider-clip")).text();
  const first = pick.indexOf("/parts/drawer-divider-clip");
  const other = pick.indexOf("/parts/drawer-shelf-clip");
  assert.ok(first > 0 && (other < 0 || first < other));
});

test("outcome log stores only cleaned aggregate fields", async () => {
  const rows = [];
  const db = {
    prepare(sql) {
      return {
        bind(...args) { this.args = args; return this; },
        async run() { if (this.args) rows.push(this.args); return { meta: { changes: 1 } }; },
        async all() { return { results: [] }; }
      };
    }
  };
  assert.equal(await logOutcome({ DB: db }, "not_a_part", "photo", "Santa Claus, hat, face, cartoon"), true);
  const stored = rows.find((r) => r.length === 4);
  assert.ok(stored);
  assert.equal(stored[1], "not_a_part");
  assert.equal(stored[2], "photo");
  assert.doesNotMatch(String(stored[3]), /@/);
  assert.deepEqual(await readOutcomes(db, "2026-01-01"), []);
});
