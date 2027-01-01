import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (name) => readFileSync(root + name, "utf8");
const PILOT = "Pilot: invite-only, opening to makers and buyers worldwide in waves.";

function htmlFiles(dir = "") {
  const base = root + dir;
  const out = [];
  for (const name of readdirSync(base, { withFileTypes: true })) {
    const rel = dir + name.name;
    if (name.isDirectory()) {
      if (name.name === "vendor" || name.name === "node_modules") continue;
      out.push(...htmlFiles(rel + "/"));
    } else if (name.name.endsWith(".html")) out.push(rel);
  }
  return out;
}

test("intake tab links use real anchors and JS switches tabs on load and click", () => {
  const home = read("index.html");
  const app = read("app.js");
  assert.ok(home.includes('id="intake-maker"'));
  assert.ok(home.includes('id="intake-buyer"'));
  assert.ok(home.includes('href="#intake-maker"'));
  assert.ok(home.includes('href="#intake-buyer"') || home.includes('href="/#intake-buyer"'));
  assert.doesNotMatch(home, /#intake\?tab=/);
  assert.match(app, /function requestedIntakeTab\(/);
  assert.match(app, /URLSearchParams\(location\.search\)\.get\("tab"\)/);
  assert.match(app, /#intake-maker/);
  assert.match(app, /#intake-buyer/);
  assert.match(app, /data-intake-tab/);
  assert.match(app, /setIntakeTab\(t\.dataset\.tab/);
  assert.match(app, /applyHashTab\(true\)/);
  assert.match(app, /hashchange/);
  assert.doesNotMatch(app, /#intake\?tab=/);

  const start = app.indexOf("  function requestedIntakeTab() {");
  const end = app.indexOf("  function applyHashTab(", start);
  assert.ok(start > 0 && end > start);
  const context = {
    location: { search: "", hash: "" },
    URLSearchParams
  };
  vm.runInNewContext(app.slice(start, end) + "\nthis.requestedIntakeTab = requestedIntakeTab;", context);
  context.location = { search: "?tab=maker", hash: "#intake" };
  assert.equal(context.requestedIntakeTab(), "maker");
  context.location = { search: "?tab=buyer", hash: "#intake" };
  assert.equal(context.requestedIntakeTab(), "buyer");
  context.location = { search: "", hash: "#intake-maker" };
  assert.equal(context.requestedIntakeTab(), "maker");
  context.location = { search: "", hash: "#intake-buyer" };
  assert.equal(context.requestedIntakeTab(), "buyer");
  context.location = { search: "", hash: "#intake?tab=maker" };
  assert.equal(context.requestedIntakeTab(), "maker");
});

test("hello@ addresses are wrapped so Cloudflare email obfuscation cannot hide them", () => {
  const pages = htmlFiles();
  assert.ok(pages.includes("index.html"));
  assert.ok(pages.includes("terms.html"));
  assert.ok(pages.includes("privacy.html"));
  for (const page of pages) {
    const html = read(page);
    if (!html.includes("hello@emitrun.com")) continue;
    const stripped = html.replace(/<!--email_off-->[\s\S]*?<!--\/email_off-->/g, "");
    assert.equal(stripped.includes("hello@emitrun.com"), false, page + " has an unwrapped hello@ address");
    assert.match(html, /<!--email_off-->[\s\S]*hello@emitrun\.com[\s\S]*<!--\/email_off-->/, page);
  }
  for (const file of ["functions/parts/search.js", "functions/wanted.js", "functions/print.js"]) {
    const src = read(file);
    const stripped = src.replace(/<!--email_off-->[\s\S]*?<!--\/email_off-->/g, "");
    assert.equal(stripped.includes("hello@emitrun.com"), false, file);
  }
});

test("pilot scope uses one worldwide waves line and drops city-by-city wording", () => {
  const home = read("index.html");
  const terms = read("terms.html");
  const llms = read("llms.txt");
  assert.ok(home.includes(PILOT), "homepage pilot line");
  assert.ok(terms.includes(PILOT), "terms pilot line");
  assert.ok(llms.includes(PILOT), "llms.txt pilot line");
  assert.doesNotMatch(home, /city by city/i);
  assert.doesNotMatch(terms, /city by city/i);
  assert.doesNotMatch(llms, /city by city/i);
  assert.doesNotMatch(home, /Global marketplace/);
  assert.equal([...home.matchAll(/Pilot: invite-only, opening to makers and buyers worldwide in waves\./g)].length >= 1, true);
  const footer = home.slice(home.indexOf('<footer class="footer">'));
  assert.equal([...footer.matchAll(/Pilot: invite-only, opening to makers and buyers worldwide in waves\./g)].length, 1);
  assert.match(read("hero-switch.css"), /#photoMatch \.hero-kicker\{display:block;height:auto;[^}]*white-space:normal/);
  assert.doesNotMatch(read("printers.html"), /city by city/i);
  assert.doesNotMatch(read("functions/_shared/parts-catalog.js"), /city by city/i);
  assert.doesNotMatch(read("functions/_shared/agent.js"), /city by city/i);
});
