import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { onRequest as printPage } from "../functions/print.js";
import { onRequest as searchPage } from "../functions/parts/search.js";
import { onRequest as intakePage } from "../functions/api/intake.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = name => readFileSync(root + name, "utf8");
const built = spawnSync(process.execPath, [root + "scripts/build-parts-pages.mjs"], { cwd: root, encoding: "utf8" });
assert.equal(built.status, 0, built.stderr);

const pages = new Map();
function collect(dir = "") {
  for (const entry of readdirSync(root + dir, { withFileTypes: true })) {
    const name = dir + entry.name;
    if (entry.isDirectory()) {
      if (![".git", "vendor", "node_modules"].includes(name)) collect(name + "/");
    } else if (name.endsWith(".html")) pages.set(name, read(name));
  }
}
collect();

async function dynamic(name, handler, path, init) {
  const response = await handler({ request: new Request("https://emitrun.com" + path, init), env: {} });
  assert.match(response.headers.get("content-type") || "", /text\/html/, name);
  pages.set(name, await response.text());
  return response;
}
await dynamic("print", printPage, "/print?model=" + encodeURIComponent("https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher"));
await dynamic("print error", printPage, "/print?model=invalid");
await dynamic("parts search", searchPage, "/parts/search");
const intake = await dynamic("intake result", intakePage, "/api/intake", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", accept: "text/html" },
  body: "role=buyer"
});

function check(condition, message) { assert.ok(condition, message); }
for (const [name, html] of pages) {
  const head = (html.match(/<head>([\s\S]*?)<\/head>/i) || [])[1] || "";
  check(/<script src="\/theme\.js\?v=[^"]+"><\/script>/.test(head), name + ": synchronous theme bootstrap in head");
  check(head.includes('<meta name="color-scheme" content="dark light" />'), name + ": color-scheme");
  check(head.includes('<meta name="theme-color" content="#06060E" />'), name + ": dark theme-color");
  const header = (html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i) || [])[1] || "";
  const buttons = [...header.matchAll(/<button\b[^>]*>/g)].map(m => m[0]).filter(b => b.includes("data-theme-toggle"));
  assert.equal(buttons.length, 1, name + ": header theme toggle");
  check(buttons[0].includes('type="button"') && buttons[0].includes('aria-label="Switch to light mode"'), name + ": accessible toggle");
  check(!/data-theme\s*=\s*["']?light/i.test(html), name + ": default must be dark");
}

const css = read("styles.css");
check(css.includes('[data-theme="light"]'), "light theme CSS");
check(!css.includes('html[data-theme="dark"]'), "dark styles apply without JavaScript");
check(!/prefers-color-scheme/.test(css), "default does not follow system preference");

const js = read("theme.js");
function boot(saved, blocked = false) {
  const attrs = {};
  runInNewContext(js, {
    document: {
      documentElement: { setAttribute: (k, v) => attrs[k] = v, getAttribute: k => attrs[k] },
      querySelector: () => null, querySelectorAll: () => [], readyState: "loading", addEventListener() {}
    },
    window: { addEventListener() {} },
    localStorage: { getItem(k) { if (blocked) throw new Error("blocked"); assert.equal(k, "emitrun-theme"); return saved; } }
  });
  return attrs["data-theme"];
}
assert.equal(boot(null), "dark");
assert.equal(boot("light"), "light");
assert.equal(boot("dark"), "dark");
assert.equal(boot(null, true), "dark");
check(!/prefers-color-scheme|matchMedia/.test(js), "theme script ignores system preference");
check(intake.headers.get("content-security-policy").includes("script-src https://emitrun.com/theme.js;"), "intake CSP allows only theme script");

// All form fields must use theme variables in both modes.
const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
for (const m of cleanCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selector = m[1].trim();
  if (selector.includes("::selection")) continue;
  if (!/\binput\b|\btextarea\b|\bselect\b|\.copy-box|\.currency-field/.test(selector)) continue;
  for (const d of m[2].split(";")) {
    const colon = d.indexOf(":");
    if (colon < 0) continue;
    const prop = d.slice(0, colon).trim();
    const value = d.slice(colon + 1).trim();
    if (/^background(?:-color)?$/.test(prop)) {
      assert.doesNotMatch(value, /#fff(?:fff)?\b|\bwhite\b|rgba?\(\s*255\s*,\s*255\s*,\s*255/i,
        selector + ": hard-coded white form background");
    }
  }
}
for (const selector of [".copy-box", ".print-form input", ".parts-search input[type=search]"]) {
  const rules = [...cleanCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim() === selector);
  check(rules.some(m => m[2].includes("background:var(--field-bg)") && m[2].includes("color:var(--field-ink)")),
    selector + ": themed background and text");
}
const darkRoot = cleanCss.match(/:root\{([^}]*)\}/)[1];
const lightRoot = cleanCss.match(/\[data-theme="light"\]\{([^}]*)\}/)[1];
check(darkRoot.includes("--field-bg:#0F121D") && darkRoot.includes("--field-ink:#F8FAFC"), "dark form fields");
check(lightRoot.includes("--field-bg:#FFFFFF") && lightRoot.includes("--field-ink:#0F172A"), "light form fields");
for (const palette of [darkRoot, lightRoot]) check(palette.includes("--field-placeholder:"), "themed placeholders");

console.log("Theme tests passed: " + pages.size + " pages, dark default, bootstrap and toggles.");
