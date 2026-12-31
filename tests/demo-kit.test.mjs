import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("homepage demo uses the real Philips Fixables kit and plain words", () => {
  const home = read("index.html");
  const stage = home.slice(home.indexOf('id="stage"'), home.indexOf('id="makerSnap"'));
  assert.match(stage, /<p class="eyebrow">Demo<\/p>/);
  assert.match(stage, /Philips Fixables kit · 5 parts/);
  for (const s of ["The object", "It splits into parts", "Each part goes to a printer nearby", "It comes back together"]) assert.ok(stage.includes(s), s);
  assert.match(stage, /Join as a maker →/);
  assert.match(stage, /href="#makerSnap">Snap your printer/);
  assert.doesNotMatch(stage, /Sensor Enclosure|Desk Lamp|Explode|Quorum|Swarm status/);
  assert.match(home, /id="heroSnap"[^>]*>&#128247; Snap a photo<\/label>/);
  assert.match(home, /<h1 id="heroTitle">Broken\? Snap it\. Get the part made nearby\.<\/h1>/);
  assert.match(home, /let your AI agent dispatch it/);

  const js = read("demo-kit.js");
  const slugs = [...js.matchAll(/slug: "(official-philips-[a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(slugs.length, 5);
  for (const slug of slugs) assert.ok(existsSync(new URL("../parts/" + slug + ".html", import.meta.url)), slug);
  assert.match(js, /g \* 0\.03 \+ 0\.25 \* 27 \+ \(g \/ 30\) \* 3 \+ 2/);
  assert.match(read("demo-kit.css"), /height:64vh/);
});
