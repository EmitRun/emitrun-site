import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
await import("./notify.test.mjs");
const read = name => readFileSync(root + name, "utf8");
const pages = readdirSync(root).filter(name => name.endsWith(".html"));
const sitemap = [...read("sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);

for (const page of pages) {
  const html = read(page);
  const titles = [...html.matchAll(/<title>(.*?)<\/title>/gs)].map(m => m[1]);
  const desc = [...html.matchAll(/<meta name="description" content="([^"]*)"\s*\/?>/g)].map(m => m[1]);
  assert.equal(titles.length, 1, page + " title");
  assert.equal(desc.length, 1, page + " description");
  for (const value of [...titles, ...desc]) {
    assert.match(value, /\bEmitRun\b/, page + ": " + value);
    assert.match(value, /manufacturing|made nearby/i, page + ": " + value);
    assert.doesNotMatch(value, /\bEmit[ -]Run\b/i, page + ": " + value);
  }
  for (const [attr, key, expected] of [
    ["property", "og:title", titles[0]],
    ["property", "og:description", desc[0]],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", titles[0]],
    ["name", "twitter:description", desc[0]]
  ]) {
    const tags = [...html.matchAll(new RegExp('<meta ' + attr + '="' + key + '" content="([^"]*)"', "g"))];
    assert.equal(tags.length, 1, page + " " + key);
    assert.equal(tags[0][1], expected, page + " " + key);
  }
  for (const m of html.matchAll(/<meta (?:property|name)="(?:og|twitter):(title|description)" content="([^"]*)"/g)) {
    assert.equal(m[2], m[1] === "title" ? titles[0] : desc[0], page + " sharing metadata");
  }
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    assert.ok(/\bsrc=/.test(m[1]) || /type="application\/ld\+json"/.test(m[1]), page + " inline executable script");
  }
  if (page !== "404.html") {
    const url = "https://emitrun.com/" + (page === "index.html" ? "" : page.slice(0, -5));
    assert.ok(sitemap.includes(url), page + " missing from sitemap");
    assert.ok(html.includes('<link rel="canonical" href="' + url + '"'), page + " canonical");
  }
}

const home = read("index.html");
assert.ok(home.match(/<meta name="description" content="([^"]*)"/)[1].includes("let your AI agent dispatch it"));

const blocks = [...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
assert.equal(blocks.length, 1);
const ld = JSON.parse(blocks[0][1]);
assert.equal(ld["@context"], "https://schema.org");
const org = ld["@graph"].find(x => x["@type"] === "Organization");
const site = ld["@graph"].find(x => x["@type"] === "WebSite");
for (const item of [org, site]) {
  assert.equal(item.name, "EmitRun");
  assert.equal(item.url, "https://emitrun.com/");
  assert.ok(item.description);
}
assert.equal(site.publisher["@id"], org["@id"]);
assert.deepEqual(org.sameAs, ["https://x.com/EmitRun", "https://github.com/EmitRun"]);
assert.ok(existsSync(root + new URL(org.logo.url).pathname.slice(1)));
const forbidden = ["address", "location", "founder", "employee", "founder", "areaServed"];
function inspect(value) {
  if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) {
    assert.ok(!forbidden.includes(k), "Unexpected structured-data field: " + k);
    inspect(v);
  }
}
inspect(ld);
assert.ok(read("_headers").includes("script-src 'self' https://challenges.cloudflare.com;"));

assert.equal(new Set(sitemap).size, sitemap.length);
for (const item of sitemap) {
  const u = new URL(item);
  assert.equal(u.origin, "https://emitrun.com");
  const path = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
  assert.ok(existsSync(root + path) || existsSync(root + path + ".html"), item);
}
for (const path of ["agent-setup/prompt.md", "llms.txt", "terms.json"]) {
  assert.ok(sitemap.includes("https://emitrun.com/" + path));
}
assert.ok(!sitemap.some(u => u.includes("404") || u.includes("/api/")));
const robots = read("robots.txt");
assert.match(robots, /^User-agent: \*$/m);
assert.match(robots, /^Allow: \/$/m);
assert.doesNotMatch(robots, /^Disallow:\s*\S+/im);
assert.match(robots, /^Sitemap: https:\/\/emitrun\.com\/sitemap\.xml$/m);
assert.ok(read("llms.txt").split("\n").slice(0, 8).includes("EmitRun (emitrun.com) is a local, on-demand manufacturing network. It is not emit.run, the cloud job queue for software developers."));

const keys = readdirSync(root).filter(name => /^[0-9a-f]{32}\.txt$/.test(name));
assert.equal(keys.length, 1);
assert.equal(read(keys[0]).trim(), keys[0].slice(0, -4));

const dry = spawnSync("bash", [root + "scripts/indexnow-ping.sh", "--dry-run"], { encoding: "utf8" });
assert.equal(dry.status, 0, dry.stderr);
const payload = JSON.parse(dry.stdout);
assert.deepEqual(payload.urlList, sitemap);
assert.equal(payload.host, "emitrun.com");
assert.equal(payload.key, keys[0].slice(0, -4));

const workflow = read(".github/workflows/deploy-cloudflare-pages.yml");
const notify = workflow.indexOf("- name: Notify IndexNow after production deployment");
assert.ok(notify > workflow.indexOf("- name: Deploy to Cloudflare Pages"));
assert.ok(workflow.slice(notify).includes("github.ref == 'refs/heads/main'"));
assert.ok(workflow.slice(notify).includes("github.event_name == 'push' || github.event_name == 'workflow_dispatch'"));

console.log("SEO tests passed: " + pages.length + " pages, " + sitemap.length + " sitemap URLs.");

await import("./ai-answer.test.mjs");

await import("./parts-search.test.mjs");

await import("./agent-flow.test.mjs");
await import("./public-models.test.mjs");

await import("./designer-links.test.mjs");
await import("./theme.test.mjs");
