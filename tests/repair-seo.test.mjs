import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const built = spawnSync(process.execPath, [root + "scripts/build-repair-pages.mjs"], { cwd: root, encoding: "utf8" });
assert.equal(built.status, 0, built.stderr);

const read = (name) => readFileSync(root + name, "utf8");
const index = JSON.parse(read("data/repair-index.json"));
const sitemap = read("sitemap.xml");

test("each repair part has a pre-rendered indexable page", () => {
  assert.equal(index.parts.length, 100);
  for (const part of index.parts) {
    const path = "repair/" + part.id + ".html";
    assert.ok(existsSync(root + path), path);
    const html = read(path);
    assert.match(html, /<h1>/);
    assert.match(html, /Can you buy it\?/);
    assert.match(html, /Can you print it\?/);
    assert.match(html, /Proven by makers\?/);
    assert.match(html, /Is it safe\?/);
    assert.match(html, /Early access pilot/);
    assert.match(html, /Information, not legal advice/);
    assert.match(html, /application\/ld\+json/);
    assert.match(html, /"@type":"Product"/);
    assert.doesNotMatch(html, /aggregateRating|offers/);
    assert.ok(html.includes('<link rel="canonical" href="https://emitrun.com/repair/' + part.id + '"'));
    assert.ok(sitemap.includes("<loc>https://emitrun.com/repair/" + part.id + "</loc>"));
    assert.ok(existsSync(root + "repair/og/" + part.id + ".svg"));
  }
});

test("part number 00611475 resolves to a canonical part page", () => {
  const html = read("repair/bsh-spare-wheel-00611475.html");
  assert.match(html, /00611475/);
  assert.match(html, /"mpn":"00611475"/);
  const redirects = read("_redirects");
  const chooser = existsSync(root + "repair/pn/00611475.html");
  assert.ok(chooser || redirects.includes("/repair/pn/00611475"));
  assert.ok(existsSync(root + "repair/dishwasher.html"));
  assert.ok(sitemap.includes("<loc>https://emitrun.com/repair/dishwasher</loc>"));
});

test("llms.txt and MCP mention part-number lookup", () => {
  assert.match(read("llms.txt"), /repair\/pn\/00611475/);
  assert.match(read("functions/mcp.js"), /repair\/pn\/00611475/);
});
