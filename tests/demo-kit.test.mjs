import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("homepage demo uses the real Philips Fixables kit and plain words", () => {
  const home = read("index.html");
  const stage = home.slice(home.indexOf('id="stage"'), home.indexOf('id="agents"'));
  assert.match(stage, /<p class="eyebrow">Demo <span class="sim-badge">Simulation<\/span><\/p>/);
  assert.match(stage, /Philips Fixables kit · 5 parts/);
  for (const s of ["The object", "It splits into parts", "Each part goes to a printer nearby", "It comes back together"]) assert.ok(stage.includes(s), s);
  assert.match(stage, /href="#makerSnap">Got a 3D printer\? Snap it →<\/a>/);
  assert.equal([...stage.matchAll(/Got a 3D printer\? Snap it →/g)].length, 1);
  assert.doesNotMatch(stage, /data-intake-tab="maker"|>Snap your printer</);
  assert.match(read("demo-kit.js"), /getElementById\("makerSnapBtn"\)/);
  assert.match(read("demo-kit.js"), /scrollIntoView\(\{ behavior: reduced \? "auto" : "smooth"/);
  assert.match(read("demo-kit.css"), /clamp\(260px,calc\(100vh - 370px\),520px\)/);
  assert.doesNotMatch(stage, /Sensor Enclosure|Desk Lamp|Explode|Quorum|Swarm status/);
  assert.match(home, /id="heroSnap"[^>]*>&#128247; Snap a photo<\/label>/);
  assert.match(home.replaceAll('<br class="hero-mobile-break">', ""), /<h1 id="heroTitle">Broken\? Snap it\. Get the part made nearby\.<\/h1>/);
  assert.match(home, /let your AI agent dispatch it/);

  const js = read("demo-kit.js");
  const slugs = [...js.matchAll(/slug: "(official-philips-[a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(slugs.length, 5);
  for (const slug of slugs) assert.ok(existsSync(new URL("../parts/" + slug + ".html", import.meta.url)), slug);
  assert.match(js, /g \* 0\.03 \+ 0\.25 \* 27 \+ \(g \/ 30\) \* 3 \+ 2/);
  assert.match(read("demo-kit.css"), /height:64vh/);
});

test("Philips demo kit is home-print-only and the screw organizer kit uses real CC BY files", () => {
  const home = read("index.html");
  assert.match(home, /data-kit="philips"/);
  assert.match(home, /data-kit="screw"/);
  const js = read("demo-kit.js");
  assert.match(js, /Print it yourself, free from Philips/);
  assert.ok(js.includes("Philips allows these files for home printing only, so EmitRun makers can"));
  assert.match(js, /Shown as a simple stand-in shape, not the Philips file\./);
  assert.match(js, /Each part can be printed at home from the official Philips file\./);
  assert.equal([...js.matchAll(/url: "https:\/\/www\.printables\.com\/model\//g)].length, 5);
  assert.match(js, /Printers that fit/);
  assert.match(js, /Design by Ivan Marchand · CC BY 4\.0/);
  const credits = read("demo-models/CREDITS.txt");
  assert.match(credits, /Ivan Marchand/);
  assert.match(credits, /CC BY 4\.0/);
  assert.match(credits, /github\.com\/ivan-marchand\/parametric-screw-organizer/);
  for (const f of ["screw-organizer-cabinet-3-bay.stl", "screw-organizer-drawer-m2.stl", "screw-organizer-drawer-m3.stl", "screw-organizer-drawer-m4.stl"]) {
    const size = readFileSync(new URL("../demo-models/" + f, import.meta.url)).length;
    assert.ok(size > 80 && size < 1024 * 1024, f + " " + size);
  }
});

test("demo viewer fits each kit and step to the canvas", () => {
  const js = read("demo-kit.js");
  assert.match(js, /Fit the current parts, printer outlines and label anchors to this canvas/);
  assert.doesNotMatch(js, /var spread = narrow/);
});
