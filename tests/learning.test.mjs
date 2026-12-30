import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { wantedLabel, labelAllowed, mergeWanted, logPhotoMiss, loadWanted } from "../functions/_shared/wanted.js";
import { validateLearnedVector, encodeInt16, knownPart, plausibleForPart, saveLearnedVector, loadLearnedVectors, LEARN_LIMITS } from "../functions/_shared/learned.js";
import { checkPhotoSafety, stripUnsafeWord } from "../functions/_shared/safety.js";
import { renderWanted, onRequest as wanted } from "../functions/wanted.js";
import { PICTURE_INDEX } from "../functions/_shared/picture-index.js";
import { decodeVec } from "../functions/_shared/picture-match.js";

function db() {
  const d = sqliteDb();
  for (const f of ["0005_part_search_misses.sql", "0010_learning.sql"]) d.sql.exec(readFileSync(new URL("../migrations/" + f, import.meta.url), "utf8"));
  return d;
}

test("wanted labels are short, normalized and stripped of contact details", () => {
  assert.equal(wantedLabel("Unsafe, Mouse, scroll wheel, black"), "mouse scroll wheel");
  assert.equal(wantedLabel("mouse scroll wheel mouse"), "mouse scroll wheel");
  assert.equal(wantedLabel("keycap, mail me at bob@example.com"), "keycap mail me at");
  assert.equal(wantedLabel("call 0612345678"), "call");
  assert.equal(wantedLabel("a b"), "");
  assert.ok(wantedLabel("one two three four five six seven").split(" ").length <= 5);
});

test("wanted label filter skips unsafe, offensive and rare labels", () => {
  assert.equal(labelAllowed("mouse scroll wheel"), true);
  assert.equal(labelAllowed("mains plug"), false);
  assert.equal(labelAllowed("brake lever"), false);
  assert.equal(labelAllowed("shit hook"), false);
  const items = mergeWanted(
    [{ label: "mouse scroll wheel", count: 2 }, { label: "keycap", count: 1 }, { label: "porn clip", count: 5 }],
    [{ query: "mouse scroll wheel", count: 1 }, { query: "cable protector", count: 3 }, { query: "gas valve knob", count: 4 }]
  );
  assert.deepEqual(items, [{ label: "cable protector", count: 3 }, { label: "mouse scroll wheel", count: 3 }]);
});

test("photo misses are counted and the board renders aggregated labels only", async () => {
  const d = db();
  assert.equal(await logPhotoMiss({ DB: d }, "mouse, scroll wheel"), true);
  assert.deepEqual(await loadWanted(d), []);
  await logPhotoMiss({ DB: d }, "Mouse scroll wheel, black");
  d.sql.exec("INSERT INTO part_search_misses (day, query, source, count) VALUES ('2026-12-30', 'iphone cable protector', 'web', 2)");
  const items = await loadWanted(d);
  assert.deepEqual(items.map((i) => i.label).sort(), ["iphone cable protector", "mouse scroll wheel"]);
  const html = renderWanted(items);
  assert.match(html, /Wanted: mouse scroll wheel<\/span> <span class="wanted-count">&mdash; 2 requests/);
  const designerHtml = html.split('<div class="wanted-designers">')[1].split("</div>")[0];
  assert.ok(designerHtml.includes("<p>Designed one of these? Tell us, or learn more about making parts with EmitRun.</p>"));
  assert.equal((designerHtml.match(/<a class="wanted-action"/g) || []).length, 2);
  assert.ok(designerHtml.includes('href="mailto:hello@emitrun.com"'));
  assert.ok(designerHtml.includes('href="/designers"'));
  assert.match(renderWanted([]), /No wanted parts yet/);
  const r = await wanted({ request: new Request("https://emitrun.com/wanted?format=json"), env: { DB: d } });
  assert.equal((await r.json()).wanted.length, 2);
  assert.deepEqual(await loadWanted(null), []);
});

test("learned vectors are validated for length and numeric values", () => {
  const v = Array.from(decodeVec(PICTURE_INDEX.models[0]));
  const enc = encodeInt16(v);
  assert.equal(enc.length, 2048);
  assert.equal(validateLearnedVector(enc), enc);
  assert.equal(typeof validateLearnedVector(v), "string");
  assert.equal(validateLearnedVector(v.slice(0, 767)), null);
  assert.equal(validateLearnedVector(enc.slice(0, 2044)), null);
  assert.equal(validateLearnedVector(v.map((x, i) => (i === 3 ? "a" : x))), null);
  assert.equal(validateLearnedVector(v.map((x, i) => (i === 3 ? NaN : x))), null);
  assert.equal(validateLearnedVector(new Array(768).fill(0)), null);
  assert.equal(validateLearnedVector({}), null);
  assert.equal(validateLearnedVector("<script>"), null);
  const slug = PICTURE_INDEX.models[0].slug;
  assert.equal(knownPart(slug), true);
  assert.equal(knownPart("not-a-part"), false);
  assert.equal(plausibleForPart(enc, slug), true);
});

test("learned vectors respect per-part caps and 30-day expiry", async () => {
  const d = db();
  const slug = PICTURE_INDEX.models[0].slug;
  const enc = encodeInt16(Array.from(decodeVec(PICTURE_INDEX.models[0])));
  const old = Date.now() - (LEARN_LIMITS.keepDays + 1) * 86400000;
  await saveLearnedVector(d, slug, enc, "OLD", old);
  for (let i = 0; i < LEARN_LIMITS.perPart + 3; i++) assert.equal(await saveLearnedVector(d, slug, enc, "R" + i), true);
  const rows = await loadLearnedVectors(d, [slug]);
  assert.equal(rows.length, LEARN_LIMITS.perPart);
  assert.equal(d.sql.prepare("SELECT COUNT(*) AS n FROM learned_vectors WHERE created_at = ?").get(new Date(old).toISOString()).n, 0);
  assert.equal(d.sql.prepare("SELECT COUNT(*) AS n FROM learned_vectors WHERE source_request_id IS NOT NULL").get().n, 0);
  assert.deepEqual(await loadLearnedVectors(d, []), []);
});

test("an 'unsafe' word from the vision model alone never blocks a harmless part", () => {
  assert.equal(stripUnsafeWord("Unsafe, keyboard, keycap"), "keyboard, keycap");
  assert.equal(checkPhotoSafety("Unsafe, keyboard, keycap"), null);
  assert.ok(checkPhotoSafety("unsafe, wall socket"));
});

test("logging a photo miss removes wanted counters older than 365 days", async () => {
  const d = db();
  const now = Date.parse("2027-12-30T12:00:00.000Z");
  await logPhotoMiss({ DB: d }, "old cabinet hinge", now - 366 * 86400000);
  await logPhotoMiss({ DB: d }, "recent drawer handle", now - 364 * 86400000);
  await logPhotoMiss({ DB: d }, "mouse scroll wheel", now);
  assert.deepEqual(d.sql.prepare("SELECT label FROM photo_misses ORDER BY label").all().map((r) => r.label), ["mouse scroll wheel", "recent drawer handle"]);
});
