import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { searchRepairIndex, getRepairPart, repairCounts, repairIndex, normalizePartNumber } from "../functions/_shared/repair-index.js";
import { onRequest as searchApi } from "../functions/api/repair/search.js";
import { onRequest as partApi } from "../functions/api/repair/parts/[[id]].js";
import { onRequest as downloadApi } from "../functions/api/repair/download.js";
import { onRequest as mcp } from "../functions/mcp.js";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const index = JSON.parse(read("data/repair-index.json"));
const ROUTES = new Set(["printable_file_found", "buy_off_the_shelf", "needs_designer", "not_printable"]);
const SAFETY = new Set(["printable", "caution", "not_printable"]);

function expectedRoute(part) {
  if (part.safety_class === "not_printable") return "not_printable";
  if (part.printable_files && part.printable_files.length) return "printable_file_found";
  if (part.availability && part.availability.oem_sells === true) return "buy_off_the_shelf";
  return "needs_designer";
}

test("seed has 100 sourced Annex II parts and no file without a licence", () => {
  assert.equal(index.parts.length, 100);
  assert.equal(index.licence, "CC BY 4.0");
  assert.match(index.licence_note, /keep their own licences/);
  const products = Object.fromEntries(index.products.map((p) => [p.id, p]));
  const ids = new Set();
  for (const part of index.parts) {
    assert.ok(!ids.has(part.id), part.id);
    ids.add(part.id);
    assert.ok(products[part.product_id], part.id);
    assert.equal(products[part.product_id].annex_ii, true, part.id);
    assert.ok(Array.isArray(part.sources) && part.sources.length, part.id + " source");
    for (const source of part.sources) {
      assert.match(source.url, /^https:\/\//, part.id);
      assert.ok(source.title, part.id);
    }
    assert.ok(SAFETY.has(part.safety_class), part.id);
    assert.ok(part.safety_reason, part.id);
    assert.ok(ROUTES.has(part.route), part.id);
    assert.equal(part.route, expectedRoute(part), part.id);
    assert.deepEqual(part.proofs.part_passport_ids, []);
    assert.equal(part.proofs.fit_confirmed_count, 0);
    for (const file of part.printable_files || []) {
      assert.ok(file.licence, part.id);
      assert.match(file.url, /^https:\/\/www\.printables\.com\/model\//, file.url);
      assert.equal(file.sha256, null);
      if (/NC|ND/i.test(file.licence_id || file.licence)) assert.equal(file.commercial_ok, false, file.url);
    }
    if (part.availability.oem_price != null) {
      assert.ok(part.availability.oem_currency, part.id);
      assert.ok(part.availability.oem_url, part.id);
    }
    if (part.part_numbers != null) {
      assert.ok(Array.isArray(part.part_numbers) && part.part_numbers.length, part.id);
      for (const pn of part.part_numbers) assert.ok(String(pn).trim(), part.id);
    }
  }
  assert.ok(index.parts.filter((p) => p.part_numbers && p.part_numbers.length).length >= 30);
});

test("search, part JSON and downloads work without D1", async () => {
  const found = searchRepairIndex({ q: "Bosch rack wheel", limit: 10 });
  assert.ok(found.total >= 1);
  assert.ok(found.matches[0].answers.can_you_buy_it);
  assert.match(found.matches[0].answers.is_it_safe, /^(Printable|Caution|Not printable): /);
  const one = getRepairPart("bosch-top-rack-wheel-clip");
  assert.equal(one.id, "bosch-top-rack-wheel-clip");
  const search = await searchApi({ request: new Request("https://emitrun.com/api/repair/search?q=sim+tray&limit=5") });
  const body = await search.json();
  assert.equal(body.ok, true);
  assert.ok(body.matches.length >= 1);
  const part = await partApi({ request: new Request("https://emitrun.com/api/repair/parts/samsung-s8-sim-tray.json"), params: { id: "samsung-s8-sim-tray.json" } });
  assert.equal((await part.json()).part.id, "samsung-s8-sim-tray");
  const csv = await downloadApi({ request: new Request("https://emitrun.com/api/repair/download?format=csv") });
  assert.match(csv.headers.get("content-type"), /csv/);
  assert.match(await csv.text(), /bosch-top-rack-wheel-clip/);
  const counts = repairCounts();
  assert.equal(counts.parts, 100);
  assert.equal(counts.with_file, 83);
  assert.equal(normalizePartNumber("00611475"), "611475");
  assert.equal(normalizePartNumber("006-114-75"), "611475");
  const byNumber = searchRepairIndex({ q: "611475", limit: 10 });
  assert.ok(byNumber.matches.some((p) => p.id === "bsh-spare-wheel-00611475"));
  const dashed = searchRepairIndex({ q: "DC64 02768A", limit: 10 });
  assert.equal(dashed.matches[0].id, "samsung-dc64-knob");
  const numbered = getRepairPart("bsh-spare-wheel-00611475");
  assert.deepEqual(numbered.part_numbers, ["00611475"]);
  assert.ok(numbered.printable_files[0].file_material_hint);
});

test("MCP tool search_repair_index returns compact index hits", async () => {
  const listed = await mcp({ request: new Request("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), env: {} });
  const tools = (await listed.json()).result.tools.map((t) => t.name);
  assert.ok(tools.includes("search_repair_index"));
  const called = await mcp({ request: new Request("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "search_repair_index", arguments: { q: "Miele", limit: 5 } } }) }), env: {} });
  const result = (await called.json()).result.structuredContent;
  assert.ok(result.total >= 1);
  assert.ok(result.matches.length <= 5);
});

test("migration and seed SQL stay additive and load in SQLite", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(read("migrations/0017_repair_index.sql"));
  db.exec(read("migrations/0018_repair_index_part_numbers.sql"));
  db.exec(read("scripts/seed-repair-index.sql"));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM repair_parts").get().n, 100);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM repair_printable_files WHERE licence IS NULL OR licence = ''").get().n, 0);
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM repair_parts WHERE part_numbers_json IS NOT NULL").get().n >= 30);
  const bytes = read("data/repair-index.json").length;
  assert.ok(bytes < 400000, "index JSON should stay small: " + bytes);
  assert.equal(repairIndex().size_budget.estimated_d1_bytes_per_part, 1400);
});
