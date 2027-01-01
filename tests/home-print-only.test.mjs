import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PARTS, publicPart, findHomePrintOnly } from "../functions/_shared/parts-catalog.js";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequestPost as early } from "../functions/api/early-search.js";
import { onRequest as agent } from "../functions/api/agent/request.js";
import { onRequest as photo } from "../functions/api/photo-match.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { dispatchJobs } from "../functions/_shared/jobs.js";

const url = "https://www.printables.com/model/663699-3d4u-by-miele-micro-handle-small-hose";
const message = "Miele allows these files for home printing only, so EmitRun makers can't sell them.";
const restricted = PARTS.filter((p) => p.licence === "home-print-only");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const post = (path, body) => new Request("https://emitrun.com" + path, {
  method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body)
});
const noStorage = { get DB() { throw new Error("A refused request must not reach storage"); }, get FILES() { throw new Error("A refused request must not store files"); } };
async function call(name, args) {
  const r = await mcp({ request: post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), env: noStorage });
  return (await r.json()).result.structuredContent;
}

test("home-print-only Miele and Philips pages offer only the official print-yourself action", () => {
  assert.equal(restricted.length, 9);
  for (const p of restricted) {
    assert.ok(p.brand === "Miele" || p.brand === "Philips", p.slug);
    const html = read("parts/" + p.slug + ".html");
    const label = p.brand === "Philips" ? "Print it yourself, free from Philips" : "Print it yourself";
    const brandMessage = p.brand + " allows these files for home printing only, so EmitRun makers can't sell them.";
    assert.ok(html.includes('href="' + p.official_url + '"') && html.includes(label), p.slug);
    assert.doesNotMatch(p.official_url, /miele\.com\/?$/);
    assert.ok(html.includes(brandMessage), p.slug);
    assert.ok(!html.includes("#intake-buyer") && !html.includes("#intake?tab=buyer"), p.slug);
    assert.equal(publicPart(p).request_url, p.official_url);
  }
  const philipsParts = PARTS.filter((p) => p.brand === "Philips" && p.official);
  assert.equal(philipsParts.length, 5);
  for (const p of philipsParts) {
    assert.equal(p.licence, "home-print-only");
    const html = read("parts/" + p.slug + ".html");
    assert.ok(html.includes("CC BY-NC-ND 4.0 (home printing only)"), p.slug);
    assert.ok(!html.includes("free and open source"), p.slug);
    assert.ok(!html.includes("Request a " + p.name.toLowerCase()), p.slug);
  }
  assert.equal(findHomePrintOnly("Philips shaver or trimmer comb clip"), null);
  assert.equal(findHomePrintOnly("Philips 7000 comb"), null);
  assert.equal(findHomePrintOnly("https://www.printables.com/model/1344860-philips-fixables-hair-clipper-comb-7-24-mm").slug, "official-philips-hair-clipper-comb-7-24mm");
  for (const p of PARTS) assert.equal(Boolean(findHomePrintOnly(p.title)), p.licence === "home-print-only", p.title);
  assert.equal(findHomePrintOnly("coffee clip"), null);
});

test("home-print-only requests are refused before storage across APIs, photos and agents", async () => {
  for (const p of restricted) {
    const r1 = await agent({ request: post("/api/agent/request", { part_description: p.name, area: "Example City" }), env: noStorage });
    assert.equal(r1.status, 422);
    const b1 = await r1.json();
    assert.equal(b1.message, p.brand + " allows these files for home printing only, so EmitRun makers can't sell them.");
    assert.equal(b1.print_yourself_url, p.official_url);

    const fd = new FormData();
    fd.append("payload", JSON.stringify({ role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true, data: { project: "clip", chosen_part: p.slug, region: "Example City", needed_within: "asap" } }));
    fd.append("photo", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xd9])], { type: "image/jpeg" }), "photo.jpg");
    const r2 = await intake({ request: new Request("https://emitrun.com/api/intake", { method: "POST", body: fd }), env: noStorage });
    assert.equal(r2.status, 422);
    assert.equal((await r2.json()).code, "home_print_only");

    const earlyDb = { prepare() { throw new Error("must not store"); } };
    const r3 = await early({ request: post("/api/early-search", { project: p.title, region: "10115 DE" }), env: { DB: earlyDb, JOB_LINK_SECRET: "test" } });
    assert.equal(r3.status, 422);

    for (const result of [
      await call("request_part", { part_description: p.slug, area: "Example City" }),
      await call("get_estimate", { part: p.name }),
      await call("search_parts", { q: p.name })
    ]) {
      assert.equal(result.licence, "home-print-only");
      assert.equal(result.message, p.brand + " allows these files for home printing only, so EmitRun makers can't sell them.");
      assert.equal(result.print_yourself_url, p.official_url);
    }
    assert.deepEqual(await dispatchJobs({ DB: earlyDb, JOB_LINK_SECRET: "test" }, { id: "ER-BUY-ABCDEFGH", payload: { project: p.name }, area: "10115 DE" }), []);
  }
  const search = await call("search_parts", { q: "Miele" });
  assert.ok(search.matches.some((m) => m.licence === "home-print-only" && m.message === message));
  const philips = await call("get_estimate", { part: "Philips OneBlade beard comb 5 mm" });
  assert.equal(philips.licence, "home-print-only");
  assert.equal(philips.message, "Philips allows these files for home printing only, so EmitRun makers can't sell them.");

  const quota = { prepare() { return { bind() { return { async first() { return { calls: 1 }; } }; } }; } };
  const env = { DB: quota, AI: { async run(model, input) {
    if (input.messages && input.messages[0] && !Array.isArray(input.messages[0])) return { choices: [{ message: { content: "coffee clip, Miele" } }] };
    throw new Error("no embedding");
  } } };
  const fd = new FormData();
  fd.append("photo", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }), "photo.jpg");
  const r = await photo({ request: new Request("https://emitrun.com/api/photo-match", { method: "POST", body: fd }), env });
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.code, "home_print_only");
  assert.equal(d.message, message);
  assert.equal(d.request_url, "https://www.printables.com/model/663693-3d4u-by-miele-coffee-clip");
  assert.deepEqual(d.matches, []);
});
