import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchPartTerms, detectLanguage, expandSearchQuery, partTermCounts, PART_TERM_LANGS } from "../functions/_shared/part-terms.js";
import { searchParts } from "../functions/_shared/parts-catalog.js";
import { searchRepairIndex } from "../functions/_shared/repair-index.js";
import { searchPartsResult } from "../functions/_shared/agent.js";
import { inferFitClass } from "../functions/_shared/fit-model.js";
import { suggestedMatches } from "../functions/_shared/identify-parts.js";
import { onRequest as transcribe } from "../functions/api/transcribe.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { logPhraseTermMatch } from "../functions/_shared/part-term-log.js";
import { sqliteDb } from "./sqlite-helper.mjs";

const data = JSON.parse(readFileSync(new URL("../data/part-terms.json", import.meta.url), "utf8"));

const CASES = [
  ["en", "the little wheel under the dishwasher basket", "rack_wheel"],
  ["en", "screw that sits flush", "countersunk_screw"],
  ["en", "rack weel", "rack_wheel"],
  ["en", "the round thing you turn on the oven", "knob"],
  ["en", "the little door on the back of the remote", "battery_cover"],
  ["en", "the little peg that holds a shelf up", "shelf_pin"],
  ["en", "the rail the drawer slides on", "drawer_runner"],
  ["zh", "洗碗机篮子下面的小轮子", "rack_wheel"],
  ["zh", "拧进去后表面齐平的螺丝", "countersunk_screw"],
  ["zh", "烤箱上用手拧的那个圆钮", "knob"],
  ["zh", "遥控器背面装电池的小盖", "battery_cover"],
  ["zh", "托住隔板的小钉子", "shelf_pin"],
  ["zh", "抽屉来回滑动的那条轨", "drawer_runner"],
  ["hi", "डिशवॉशर की टोकरी के नीचे वाला छोटा पहिया", "rack_wheel"],
  ["hi", "वह पेंच जो सतह के बराबर बैठता है", "countersunk_screw"],
  ["hi", "ओवन पर घुमाने वाला गोल बटन", "knob"],
  ["hi", "रिमोट के पीछे बैटरी वाला छोटा ढक्कन", "battery_cover"],
  ["hi", "शेल्फ को ऊपर रखने वाली छोटी खूंटी", "shelf_pin"],
  ["es", "la ruedita debajo de la cesta del lavavajillas", "rack_wheel"],
  ["es", "el tornillo que queda a ras de la superficie", "countersunk_screw"],
  ["es", "la pieza redonda que se gira en el horno", "knob"],
  ["es", "la tapita de atrás del mando a distancia", "battery_cover"],
  ["es", "la clavija que sostiene el estante", "shelf_pin"],
  ["ar", "العجلة الصغيرة تحت سلة غسالة الصحون", "rack_wheel"],
  ["ar", "البرغي الذي يستوي مع السطح", "countersunk_screw"],
  ["ar", "الشيء الدائري الذي تديره على الفرن", "knob"],
  ["ar", "الباب الصغير في ظهر جهاز التحكم", "battery_cover"],
  ["ar", "الوتد الصغير الذي يحمل الرف", "shelf_pin"],
  ["fr", "la petite roue sous le panier du lave-vaisselle", "rack_wheel"],
  ["fr", "la vis qui reste au ras de la surface", "countersunk_screw"],
  ["fr", "la pièce ronde que l'on tourne sur le four", "knob"],
  ["fr", "la petite porte au dos de la télécommande", "battery_cover"],
  ["fr", "la petite cheville qui tient l'étagère", "shelf_pin"],
  ["id", "roda kecil di bawah keranjang mesin cuci piring", "rack_wheel"],
  ["id", "sekrup yang duduk rata dengan permukaan", "countersunk_screw"],
  ["id", "benda bulat yang diputar di oven", "knob"],
  ["id", "pintu kecil di belakang remote", "battery_cover"],
  ["id", "pasak kecil yang menahan rak", "shelf_pin"],
  ["en", "grub screw", "set_screw"],
  ["en", "threaded rod", "threaded_rod"],
  ["en", "the rubber ring that lines a hole for a cable", "grommet"],
  ["zh", "碗架轮", "rack_wheel"],
  ["es", "rueda de rejilla", "rack_wheel"],
  ["fr", "roulette de panier", "rack_wheel"]
];

test("term list is original, versioned, and covers 150+ terms in 7 languages", () => {
  assert.equal(data.version, "1.0.0");
  assert.ok(data.term_count >= 150);
  assert.equal(data.terms.length, data.term_count);
  assert.match(data.licence, /Original EmitRun/);
  assert.match(data.review, /machine-generated/);
  assert.deepEqual(data.languages, ["en", "zh", "hi", "es", "ar", "fr", "id"]);
  const ids = new Set();
  for (const term of data.terms) {
    assert.ok(!ids.has(term.id), term.id);
    ids.add(term.id);
    assert.ok(["slide", "press", "snap", "thread", "tube_sleeve", "free"].includes(term.fit), term.id);
    for (const lang of PART_TERM_LANGS) {
      assert.ok(term.synonyms[lang] && term.synonyms[lang].length, term.id + " " + lang);
      if (lang !== "en") assert.equal(term.translation_status[lang], "machine_generated_needs_review");
    }
  }
  const counts = partTermCounts();
  for (const lang of PART_TERM_LANGS) assert.ok(counts[lang] >= data.term_count, lang);
  const blob = JSON.stringify(data).toLowerCase();
  assert.equal(blob.includes("cadterms"), false);
  assert.equal(blob.includes("gpl"), false);
});

test("language detection and 40+ phrase matches across 7 languages", () => {
  assert.ok(CASES.length >= 40);
  const langs = new Set(CASES.map((c) => c[0]));
  for (const lang of PART_TERM_LANGS) assert.ok(langs.has(lang), lang);
  for (const [lang, phrase, id] of CASES) {
    if (lang !== "en") assert.equal(detectLanguage(phrase), lang, phrase);
    const hit = matchPartTerms(phrase).matches[0];
    assert.ok(hit, phrase);
    assert.equal(hit.id, id, phrase + " -> " + (hit && hit.id));
    assert.ok(hit.confidence >= 0.7, phrase);
  }
});

test("plain phrases expand to canonical English without changing empty queries", () => {
  assert.equal(expandSearchQuery(""), "");
  assert.match(expandSearchQuery("the little wheel under the dishwasher basket"), /rack wheel/);
  assert.match(expandSearchQuery("洗碗机篮子下面的小轮子"), /rack wheel/);
  assert.equal(inferFitClass("screw that sits flush"), "thread");
});

test("existing catalog and repair searches do not get worse", () => {
  assert.equal(searchParts("bosch").length, 2);
  assert.equal(searchParts("vacuum roller brush handle pink")[0].part.slug, "vacuum-roller-brush-end-cap");
  assert.equal(searchParts("water bottle lid missing")[0].part.slug, "water-bottle-lid");
  const rack = searchRepairIndex({ q: "Bosch rack wheel", limit: 10 });
  assert.ok(rack.total >= 1);
  const numbered = searchRepairIndex({ q: "611475", limit: 10 });
  assert.ok(numbered.matches.some((p) => p.id === "bsh-spare-wheel-00611475"));
  const agent = searchPartsResult("bosch");
  assert.equal(agent.count, 2);
  assert.equal(agent.query, "bosch");
});

test("multilingual describe, repair search and MCP land on the same rack wheel idea", async () => {
  const phrases = [
    "the little wheel under the dishwasher basket",
    "la ruedita debajo de la cesta del lavavajillas",
    "洗碗机篮子下面的小轮子"
  ];
  const slugs = [];
  for (const phrase of phrases) {
    const parts = searchParts(phrase);
    assert.ok(parts.length, phrase);
    assert.match(parts[0].part.slug, /rack-wheel/);
    slugs.push(parts[0].part.slug.replace(/^(bosch|miele|beko)-/, ""));
    const repair = searchRepairIndex({ q: phrase, limit: 10 });
    assert.ok(repair.total >= 1, phrase);
    assert.match(repair.matches[0].part_type + " " + repair.matches[0].name, /rack.?wheel|wheel/i);
    const fd = new FormData();
    fd.set("text", phrase);
    const res = await transcribe({
      request: new Request("https://emitrun.com/api/transcribe", { method: "POST", body: fd }),
      env: {}
    });
    const body = await res.json();
    assert.equal(body.ok, true, phrase);
    assert.equal(body.description, phrase.slice(0, 150));
    assert.ok(body.matches.some((m) => /rack-wheel/.test(m.slug)), phrase);
    assert.equal(JSON.stringify(body).includes("rack_wheel"), false);
  }
  assert.equal(new Set(slugs).size, 1);

  const mcpCall = async (name, q) => {
    const res = await mcp({
      request: new Request("https://emitrun.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { q, limit: 5 } } })
      }),
      env: {}
    });
    return (await res.json()).result.structuredContent;
  };
  const en = await mcpCall("search_parts", phrases[0]);
  const es = await mcpCall("search_parts", phrases[1]);
  const zh = await mcpCall("search_parts", phrases[2]);
  assert.match(en.matches[0].slug, /rack-wheel/);
  assert.equal(en.matches[0].slug, es.matches[0].slug);
  assert.equal(en.matches[0].slug, zh.matches[0].slug);
  const repairZh = await mcpCall("search_repair_index", phrases[2]);
  assert.ok(repairZh.total >= 1);
});

test("Printables query building uses the canonical English term", async () => {
  const matches = await suggestedMatches("洗碗机篮子下面的小轮子", "", async () => ({ ok: false }));
  const link = matches.find((m) => m.search_link && /printables/.test(m.url));
  assert.ok(link);
  assert.match(decodeURIComponent(link.url), /rack wheel/i);
});

test("phrase logging uses 0020 columns and optional 0022 columns, and fails soft", async () => {
  const none = await logPhraseTermMatch({}, { phrase: "rack wheel" });
  assert.equal(none.stored, false);
  const db = sqliteDb();
  const missing = await logPhraseTermMatch({ DB: db }, { phrase: "the little wheel under the dishwasher basket" });
  assert.equal(missing.stored, false);
  db.sql.exec(readFileSync(new URL("../migrations/0020_snap_match_events.sql", import.meta.url), "utf8"));
  const stored = await logPhraseTermMatch({ DB: db }, { phrase: "the little wheel under the dishwasher basket", snapId: "term-test-1" });
  assert.equal(stored.stored, true);
  const row = db.sql.prepare("SELECT identified_type, outcome FROM snap_match_events WHERE snap_id = ?").get("term-test-1");
  assert.equal(row.identified_type, "rack_wheel");
  assert.equal(row.outcome, "phrase_term");
  db.sql.exec(readFileSync(new URL("../migrations/0022_snap_phrase_terms.sql", import.meta.url), "utf8"));
  const stored2 = await logPhraseTermMatch({ DB: db }, { phrase: "la ruedita debajo de la cesta del lavavajillas", snapId: "term-test-2" });
  assert.equal(stored2.stored, true);
  const row2 = db.sql.prepare("SELECT phrase, term_id, language FROM snap_match_events WHERE snap_id = ?").get("term-test-2");
  assert.equal(row2.term_id, "rack_wheel");
  assert.equal(row2.language, "es");
});
