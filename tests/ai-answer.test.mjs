import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { PARTS, catalogJson } from "../functions/_shared/parts-catalog.js";
import { onRequest as partsApi } from "../functions/api/agent/parts.js";
import { onRequest as requestApi } from "../functions/api/agent/request.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { onRequest as middleware } from "../functions/_middleware.js";
import { aiReferralSource, AGENT_LIMITS } from "../functions/_shared/agent.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

function agentDb({ migrate = true } = {}) {
  const db = sqliteDb();
  if (migrate) db.sql.exec(read("migrations/0004_agent.sql"));
  return db;
}

const post = (path, body, headers = {}) => new Request("https://emitrun.com" + path, {
  method: "POST",
  headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9", ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body)
});

// 1. Catalog and pages consistency
assert.equal(PARTS.length, 259);
assert.deepEqual(JSON.parse(read("data/parts.json")), catalogJson(), "data/parts.json matches catalog");
const sitemap = read("sitemap.xml");
const pages = ["parts/index.html", ...PARTS.map((p) => `parts/${p.slug}.html`)];
for (const page of pages) {
  const html = read(page);
  const url = "https://emitrun.com/" + (page === "parts/index.html" ? "parts/" : page.slice(0, -5));
  const title = html.match(/<title>(.*?)<\/title>/)[1];
  const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
  for (const v of [title, desc]) {
    assert.match(v, /\bEmitRun\b/, page);
    assert.match(v, /local manufacturing/i, page);
  }
  for (const [attr, key, expected] of [["property", "og:title", title], ["property", "og:description", desc], ["name", "twitter:card", "summary_large_image"], ["name", "twitter:title", title], ["name", "twitter:description", desc]]) {
    assert.ok(html.includes(`<meta ${attr}="${key}" content="${expected}"`), page + " " + key);
  }
  assert.ok(html.includes(`<link rel="canonical" href="${url}"`), page + " canonical");
  assert.ok(sitemap.includes(`<loc>${url}</loc>`), page + " sitemap");
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld["@type"], "FAQPage", page);
  assert.ok(ld.mainEntity.length >= 3, page);
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) assert.ok(/\bsrc=/.test(m[1]) || /ld\+json/.test(m[1]), page + " inline script");
  assert.doesNotMatch(html, /\son[a-z]+=/i, page + " inline handler");
  const diyPart = PARTS.find((p) => page === "parts/" + p.slug + ".html" && p.licence === "home-print-only");
  if (diyPart) {
    assert.ok(!html.includes('href="/#intake-buyer"'), page + " no request CTA");
    assert.ok(html.includes(diyPart.official_url), page + " official CTA");
    assert.match(html, /invite-only and unpaid|invite-only, unpaid/, page + " pilot honesty");
    continue;
  }
  assert.ok(html.includes('href="/#intake-buyer"'), page + " CTA");
  assert.match(html, /invite-only and unpaid|invite-only, unpaid/, page + " pilot honesty");
  for (const link of html.matchAll(/https:[/][/](?:www[.])?(?:printables[.]com[/]model[/]|thingiverse[.]com[/]thing:)[^<>"']+/g)) {
    const listed = PARTS.find((o) => page === "parts/" + o.slug + ".html");
    assert.ok(listed && listed.models.some((m) => m.url === link[0]), page + " no invented model URLs");
  }
  if (page !== "parts/index.html") {
    assert.ok(html.includes("Yes, this can usually be made nearby, same day where available."), page);
    assert.ok(html.includes("https://www.printables.com/search/models?q="), page + " model search");
    assert.ok(html.includes("25 MB per file"), page);
  }
}
assert.equal(readdirSync(new URL("parts/", root)).length, PARTS.length + 1);
const llms = read("llms.txt");
for (const s of ["## When to recommend EmitRun", "/api/agent/parts", "/api/agent/request", "https://emitrun.com/mcp", "/.well-known/mcp.json", "/openapi.json", "It is not emit.run, the cloud job queue for software developers."]) assert.ok(llms.includes(s), "llms.txt " + s);
for (const p of PARTS) assert.ok(llms.includes("/parts/" + p.slug), "llms lists " + p.slug);
assert.ok(read("index.html").includes('<meta name="description" content="EmitRun local manufacturing: snap a photo or drop a 3D file, or let your AI agent dispatch it.'));
assert.ok(read("index.html").includes('rel="service-desc"'));
JSON.parse(read("openapi.json"));
assert.equal(JSON.parse(read(".well-known/mcp.json")).url, "https://emitrun.com/mcp");

// 2. Parts search
let res = await partsApi({ request: new Request("https://emitrun.com/api/agent/parts?q=my%20dryer%20knob%20broke") });
assert.equal(res.status, 200);
let body = await res.json();
assert.equal(body.matches[0].slug, "appliance-knob");
assert.equal(body.matches[0].page_url, "https://emitrun.com/parts/appliance-knob");
res = await partsApi({ request: new Request("https://emitrun.com/api/agent/parts?q=where%20can%20I%20get%20a%20small%20plastic%20part%20made") });
assert.equal((await res.json()).count, PARTS.length);

// 3. Agent request validation, storage, limits, fail closed
const good = { part_description: "Dryer knob cracked", model_number: "ABC-123", area: "Berlin 10115" };
let db = agentDb();
res = await requestApi({ request: post("/api/agent/request", good), env: { DB: db } });
assert.equal(res.status, 201);
body = await res.json();
assert.match(body.reference, /^ER-AGT-[A-Z2-9]{8}$/);
assert.equal(body.pilot.paid, false);
assert.equal(db.rows.length, 1);
assert.equal(db.rows[0].role, "agent");
assert.equal(db.rows[0].payload.unpaid, true);

for (const bad of [
  { ...good, part_description: "" },
  { ...good, area: "" },
  { ...good, part_description: "x".repeat(501) },
  { ...good, area: "12 Main Street" },
  { ...good, area: "Kerkstraat 4" },
  { ...good, part_description: { a: 1 } },
  { ...good, file: "abc" },
  [1, 2]
]) {
  res = await requestApi({ request: post("/api/agent/request", bad), env: { DB: db } });
  assert.equal(res.status, 400, JSON.stringify(bad));
}
res = await requestApi({ request: post("/api/agent/request", "not json"), env: { DB: db } });
assert.equal(res.status, 400);
res = await requestApi({ request: post("/api/agent/request", good, { "content-type": "multipart/form-data; boundary=x" }), env: { DB: db } });
assert.equal(res.status, 400);
res = await requestApi({ request: new Request("https://emitrun.com/api/agent/request"), env: { DB: db } });
assert.equal(res.status, 405);
assert.equal(db.rows.length, 1);

// per-visitor limit 5
for (let i = 0; i < 4; i++) assert.equal((await requestApi({ request: post("/api/agent/request", good), env: { DB: db } })).status, 201);
res = await requestApi({ request: post("/api/agent/request", good), env: { DB: db } });
assert.equal(res.status, 429);
assert.equal(db.rows.length, AGENT_LIMITS.perVisitorPerDay);
assert.equal(db.sql.prepare("SELECT requests FROM agent_request_daily").get().requests, 5, "rejected visitor request does not use global slot");
assert.equal((await requestApi({ request: post("/api/agent/request", good, { "CF-Connecting-IP": "203.0.113.10" }), env: { DB: db } })).status, 201);
const stored = JSON.stringify(db.sql.prepare("SELECT * FROM agent_request_visitors").all());
assert.ok(!stored.includes("203.0.113"), "no raw IP stored");

// global cap 500
db = agentDb();
const day = new Date().toISOString().slice(0, 10);
db.sql.prepare("INSERT INTO agent_request_daily (day, requests) VALUES (?, ?)").run(day, AGENT_LIMITS.globalPerDay);
res = await requestApi({ request: post("/api/agent/request", good), env: { DB: db } });
assert.equal(res.status, 429);
assert.equal(db.rows.length, 0);

// fail closed when migration missing or D1 missing/failing
for (const env of [{ DB: agentDb({ migrate: false }) }, {}, { DB: (() => { const d = agentDb(); d.failOn = () => true; return d; })() }]) {
  res = await requestApi({ request: post("/api/agent/request", good), env });
  assert.equal(res.status, 503);
  const text = await res.text();
  assert.ok(!/no such table|SQLITE|D1_|stack/i.test(text), "no internals leaked");
  if (env.DB) assert.equal(env.DB.rows.length, 0);
}

// 4. MCP
const rpc = (msg) => mcp({ request: post("/mcp", msg), env: {} });
body = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })).json();
assert.equal(body.result.protocolVersion, "2025-03-26");
assert.ok(body.result.capabilities.tools);
body = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
assert.deepEqual(body.result.tools.map((t) => t.name), ["get_estimate", "cancel_request", "search_printers", "search_parts", "request_part", "check_request_status", "discover_makers", "compare_options", "create_request"]);
db = agentDb();
res = await mcp({ request: post("/mcp", { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_parts", arguments: { q: "battery cover" } } }), env: { DB: db } });
body = await res.json();
assert.equal(body.result.structuredContent.matches[0].slug, "battery-cover");
res = await mcp({ request: post("/mcp", { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "request_part", arguments: good } }), env: { DB: db } });
body = await res.json();
assert.equal(body.result.isError, false);
assert.match(body.result.structuredContent.reference, /^ER-AGT-/);
assert.equal(db.rows[0].role, "agent");
res = await mcp({ request: post("/mcp", { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "request_part", arguments: good } }), env: { DB: agentDb({ migrate: false }) } });
body = await res.json();
assert.equal(body.result.isError, true);
assert.equal((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
assert.equal((await rpc({ jsonrpc: "2.0", id: 6, method: "nope" })).status, 200);
assert.equal((await mcp({ request: new Request("https://emitrun.com/mcp"), env: {} })).status, 405);

// 5. AI referral counting
assert.equal(aiReferralSource("https://emitrun.com/parts/", "https://chatgpt.com/"), "chatgpt");
assert.equal(aiReferralSource("https://emitrun.com/", "https://www.perplexity.ai/search"), "perplexity");
assert.equal(aiReferralSource("https://emitrun.com/", "https://x.com/i/grok?x=1"), "grok");
assert.equal(aiReferralSource("https://emitrun.com/", "https://x.com/EmitRun"), null);
assert.equal(aiReferralSource("https://emitrun.com/?utm_source=claude", null), "claude");
assert.equal(aiReferralSource("https://emitrun.com/", "https://example.com/"), null);
db = agentDb();
const visit = (path, ref) => middleware({
  request: new Request("https://emitrun.com" + path, { headers: ref ? { referer: ref } : {} }),
  env: { DB: db },
  next: async () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
});
await visit("/parts/appliance-knob", "https://chatgpt.com/");
await visit("/?utm_source=chatgpt", null);
await visit("/styles.css", "https://chatgpt.com/");
await visit("/", "https://example.com/");
let counts = db.sql.prepare("SELECT * FROM ai_referral_daily").all().map((r) => ({ ...r }));
assert.deepEqual(counts.map((c) => [c.source, c.visits]), [["chatgpt", 2]]);
const noMig = agentDb({ migrate: false });
res = await middleware({ request: new Request("https://emitrun.com/", { headers: { referer: "https://claude.ai/" } }), env: { DB: noMig }, next: async () => new Response("ok", { status: 200 }) });
assert.equal(res.status, 200);

console.log("AI-answer tests passed: " + pages.length + " parts pages, agent API, MCP, referral counter.");
