import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { PARTS, catalogJson, searchParts } from "../functions/_shared/parts-catalog.js";
import { normalizeMissQuery, logSearchMiss, MISS_LIMITS } from "../functions/_shared/search-miss.js";
import { onRequest as searchPage, NO_MATCH_TEXT } from "../functions/parts/search.js";
import { onRequest as partsApi } from "../functions/api/agent/parts.js";
import { onRequest as mcp } from "../functions/mcp.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
function db5({ migrate = true } = {}) {
  const db = sqliteDb();
  db.sql.exec(read("migrations/0004_agent.sql"));
  if (migrate) db.sql.exec(read("migrations/0005_part_search_misses.sql"));
  return db;
}
const rows = (db) => db.sql.prepare("SELECT day, query, source, count FROM part_search_misses ORDER BY query, source").all().map((r) => ({ ...r }));

// 1. Catalog and brand pages consistency
const brandPages = PARTS.filter((p) => p.brand || p.parent);
assert.equal(brandPages.length, 21);
assert.deepEqual(JSON.parse(read("data/parts.json")), catalogJson());
const sitemap = read("sitemap.xml");
assert.equal(readdirSync(new URL("parts/", root)).length, PARTS.length + 1);
for (const p of brandPages) {
  const html = read(`parts/${p.slug}.html`);
  const url = "https://emitrun.com/parts/" + p.slug;
  const title = html.match(/<title>(.*?)<\/title>/)[1];
  const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
  for (const v of [title, desc]) { assert.match(v, /\bEmitRun\b/); assert.match(v, /local manufacturing/i); }
  for (const tag of [`<meta property="og:title" content="${title}"`, `<meta property="og:description" content="${desc}"`, `<meta name="twitter:card" content="summary_large_image"`, `<meta name="twitter:title" content="${title}"`, `<link rel="canonical" href="${url}"`]) assert.ok(html.includes(tag), p.slug + " " + tag);
  assert.ok(sitemap.includes(`<loc>${url}</loc>`), p.slug + " sitemap");
  assert.equal(JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@type"], "FAQPage");
  if (p.brand) assert.ok(html.includes(`not affiliated with ${p.brand}; brand names only describe compatibility`), p.slug + " affiliation");
  if (p.licence === "home-print-only") {
    assert.ok(!html.includes('href="/#intake?tab=buyer"'), p.slug + " no request CTA");
    assert.ok(html.includes(p.official_url) && html.includes("Print it yourself"), p.slug + " print yourself");
    continue;
  }
  assert.ok(html.includes("https://www.printables.com/search/models?q=") && html.includes("https://www.thingiverse.com/search?q="), p.slug + " model search");
  for (const link of html.matchAll(/https:[/][/](?:www[.])?(?:printables[.]com[/]model[/]|thingiverse[.]com[/]thing:)[^<>"']+/g)) {
    const listed = p;
    assert.ok(listed && listed.models.some((m) => m.url === link[0]), p.slug + " no invented model URLs");
  }
  assert.ok(html.includes("25 MB per file") && /invite-only, unpaid/.test(html), p.slug + " honest wording");
  assert.ok(html.includes('href="/#intake?tab=buyer"'));
}
const index = read("parts/index.html");
assert.ok(index.includes('<form class="field parts-search" action="/parts/search" method="get" role="search"'));
assert.ok(index.includes('src="/parts-search.js'));
for (const p of brandPages) assert.ok(index.includes(`href="/parts/${p.slug}"`), "index lists " + p.slug);
assert.ok(!read("index.html").includes("parts-search"), "front page unchanged");
assert.ok(read("parts-search.js").includes("/data/parts.json"));
assert.match(read("styles.css"), /\.parts-search input\[type=search\]\{[^}]*font-size:16px/);
assert.match(read("privacy.html"), /finds no matching part page, we count that search anonymously/);
assert.equal(searchParts("bosch").length, 2);

// 2. Sanitizer
assert.equal(normalizeMissQuery("  Bosch   Dishwasher Rack Wheel "), "bosch dishwasher rack wheel");
assert.equal(normalizeMissQuery("knob for jan@example.com"), "knob for");
assert.equal(normalizeMissQuery("call +31 6 1234 5678 knob"), "call knob");
assert.equal(normalizeMissQuery("0612345678"), "");
assert.equal(normalizeMissQuery("Damstraat 12 clip"), "clip");
assert.equal(normalizeMissQuery("12 Main Street knob"), "knob");
assert.equal(normalizeMissQuery("1012 AB Damstraat knob"), "knob");
assert.equal(normalizeMissQuery("see www.example.com/x gear"), "see gear");
assert.equal(normalizeMissQuery("x".repeat(200)).length, MISS_LIMITS.maxQueryChars);
assert.equal(normalizeMissQuery("<b>gear</b>"), "b gear b");

// 3. No-JS search page: results, no match + logging, missing table fails open
let db = db5();
let res = await searchPage({ request: new Request("https://emitrun.com/parts/search?q=bosch"), env: { DB: db } });
let html = await res.text();
assert.equal(res.status, 200);
assert.match(res.headers.get("content-type"), /text\/html/);
assert.ok(html.includes('/parts/bosch-dishwasher-rack-wheel') && html.includes('/parts/bosch-dishwasher-cutlery-basket-clip'));
assert.ok(html.includes('value="bosch"') && html.includes('action="/parts/search" method="get"'));
assert.equal(rows(db).length, 0, "matches are not logged");
res = await searchPage({ request: new Request("https://emitrun.com/parts/search?q=zzzz"), env: { DB: db } });
html = await res.text();
assert.equal(res.status, 200);
assert.ok(html.includes(NO_MATCH_TEXT) && html.includes('href="/#intake?tab=buyer"'));
assert.ok(!html.includes("<script>alert"), "escaped");
assert.deepEqual(rows(db).map((r) => [r.query, r.source, r.count]), [["zzzz", "web", 1]]);
await searchPage({ request: new Request("https://emitrun.com/parts/search?q=ZZZZ"), env: { DB: db } });
assert.equal(rows(db)[0].count, 2, "upsert increments");
res = await searchPage({ request: new Request("https://emitrun.com/parts/search?q=%3Cscript%3Ealert(1)%3C%2Fscript%3Ezzzzq"), env: { DB: db } });
assert.ok(!(await res.text()).includes("<script>alert"));
const noTable = db5({ migrate: false });
res = await searchPage({ request: new Request("https://emitrun.com/parts/search?q=qqqq"), env: { DB: noTable } });
assert.equal(res.status, 200);
assert.ok((await res.text()).includes(NO_MATCH_TEXT));
res = await searchPage({ request: new Request("https://emitrun.com/parts/search?q=qqqq"), env: {} });
assert.equal(res.status, 200);
res = await searchPage({ request: new Request("https://emitrun.com/parts/search"), env: { DB: db } });
assert.equal(res.status, 200);
assert.equal((await searchPage({ request: new Request("https://emitrun.com/parts/search", { method: "POST" }), env: {} })).status, 405);

// 4. Daily cap on distinct rows
const capDb = db5();
const day = new Date().toISOString().slice(0, 10);
const ins = capDb.sql.prepare("INSERT INTO part_search_misses (day, query, source, count) VALUES (?, ?, 'web', 1)");
for (let i = 0; i < MISS_LIMITS.maxDistinctPerDay; i++) ins.run(day, "miss " + i);
assert.equal(await logSearchMiss({ DB: capDb }, "brand new miss", "web"), false, "new row beyond cap ignored");
assert.equal(await logSearchMiss({ DB: capDb }, "miss 5", "web"), true, "existing row still increments");
assert.equal(capDb.sql.prepare("SELECT COUNT(*) AS n FROM part_search_misses").get().n, MISS_LIMITS.maxDistinctPerDay);
assert.equal(await logSearchMiss({ DB: noTable }, "anything here", "web"), false);

// 5. Agent API and MCP misses logged with source agent
db = db5();
res = await partsApi({ request: new Request("https://emitrun.com/api/agent/parts?q=bosch"), env: { DB: db } });
assert.equal((await res.json()).count, 2);
assert.equal(rows(db).length, 0);
res = await partsApi({ request: new Request("https://emitrun.com/api/agent/parts?q=flux%20capacitor%200612345678"), env: { DB: db } });
assert.equal((await res.json()).count, 0);
const rpc = (q, env) => mcp({ request: new Request("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_parts", arguments: { q } } }) }), env });
res = await rpc("hoverboard flux capacitor", { DB: db });
assert.equal((await res.json()).result.structuredContent.count, 0);
assert.equal((await (await rpc("bosch", { DB: db })).json()).result.structuredContent.count, 2);
assert.deepEqual(rows(db).map((r) => [r.query, r.source, r.count]), [["flux capacitor", "agent", 1], ["hoverboard flux capacitor", "agent", 1]]);
res = await partsApi({ request: new Request("https://emitrun.com/api/agent/parts?q=qqqq"), env: { DB: noTable } });
assert.equal(res.status, 200);
assert.equal((await rpc("qqqq", { DB: noTable })).status, 200);

console.log("Parts-search tests passed: " + brandPages.length + " brand pages, search page, miss sanitizer, caps, agent + MCP misses.");
