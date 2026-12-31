import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequest as jobStatus } from "../functions/api/job-status.js";
import { onRequestGet as statusPage } from "../functions/status.js";
import { PRINTERS, makerCanMake, parseSize, requestNeeds, cleanPrinterIds } from "../functions/_shared/printers.js";
import { priceEstimate, ESTIMATE } from "../functions/_shared/estimate.js";
import { statusToken } from "../functions/_shared/status-link.js";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const SECRET = "test-secret-not-real";

function fresh() {
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql"]) DB.sql.exec(read("migrations/" + m));
  return { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: SECRET };
}
let calls = [];
globalThis.fetch = async (url, init) => { calls.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); };
async function post(env, body) {
  const pending = [];
  const res = await intake({
    request: new Request("https://emitrun.com/api/intake", { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify(body) }),
    env, waitUntil: (p) => pending.push(p)
  });
  const json = await res.json();
  await Promise.all(pending);
  return { status: res.status, json };
}
const jobMails = () => calls.filter((c) => /^New job near you/.test(c.subject));

test("printer list has specs and no brand logos", () => {
  assert.ok(PRINTERS.length >= 15);
  for (const p of PRINTERS) {
    assert.ok(p.brand && p.model && Array.isArray(p.materials) && p.materials.length);
    if (p.build) assert.ok(p.build.length === 3 && p.build.every((n) => n > 50));
  }
  assert.deepEqual(cleanPrinterIds(["bambu-p2s", "bambu-p2s", "nope", 5]), ["bambu-p2s"]);
  const html = read("index.html");
  assert.ok(!html.includes('class="printer-tile"'));
  assert.ok(read("printers.html").includes('id="bambu-p2s"'));
  assert.ok(!/logo\.(svg|png)/i.test(html.slice(html.indexOf("makerPrinters"), html.indexOf("makerModels"))));
});

test("printer-fit matching: size and material filter, otherwise postal rule only", async () => {
  assert.deepEqual(parseSize("40 x 25 x 10 mm"), [10, 25, 40]);
  assert.equal(parseSize("no size"), null);
  // A1 mini (180 cube) cannot fit a 200 mm part; P1S can.
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini"] }, { size: [50, 100, 200] }), false);
  assert.equal(makerCanMake({ printers: ["bambu-p1s"] }, { size: [50, 100, 200] }), true);
  // Rotated parts fit: 170 x 170 x 30 fits the A1 mini.
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini"] }, { size: [30, 170, 170] }), true);
  // A1 mini does not do ASA; P1S does; a resin printer does not do PETG.
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini"] }, { material: "ASA" }), false);
  assert.equal(makerCanMake({ printers: ["bambu-p1s"] }, { material: "ASA" }), true);
  assert.equal(makerCanMake({ printers: ["elegoo-mars-5-ultra"] }, { material: "PETG" }), false);
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini"], materials: "ASA" }, { material: "ASA" }), true, "maker's own materials list counts");
  // Several printers: one fitting printer is enough.
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini", "bambu-h2d"] }, { size: [50, 100, 200] }), true);
  // No info, or maker without stored printers: no filtering.
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini"] }, {}), true);
  assert.equal(makerCanMake({ models: "Bambu Lab A1 mini" }, { size: [50, 100, 200] }), true);
  assert.equal(requestNeeds({ measurements_mm: "200x100x50", file_details: "print in ASA" }).material, "ASA");

  const env = fresh();
  const ins = env.DB.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, 'maker', ?, ?, '10115', '2026-01-01')");
  ins.run("ER-MKR-AAAAAAAA", JSON.stringify({ printers: ["bambu-a1-mini"] }), "mini@example.com");
  ins.run("ER-MKR-BBBBBBBB", JSON.stringify({ printers: ["bambu-h2d"] }), "h2d@example.com");
  ins.run("ER-MKR-CCCCCCCC", JSON.stringify({ models: "Old signup" }), "old@example.com");
  calls = [];
  const r = await post(env, { role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
    data: { project: "Large bracket", needed_within: "24h", region: "10119", file_details: "Size about 200 x 100 x 50 mm" } });
  assert.equal(r.status, 201);
  const to = jobMails().map((m) => m.to[0]).sort();
  assert.deepEqual(to, ["h2d@example.com", "old@example.com"]);
});

test("maker form stores picked printers and builds the models text", async () => {
  const env = fresh();
  const r = await post(env, { role: "maker", contact: "maker@example.com", pilot_terms_accepted: true,
    data: { categories: ["Home 3D Printer (FDM/SLA/SLS)"], printers: ["bambu-p2s", "prusa-mk4s", "bogus"], region: "10115" } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const row = env.DB.rows.find((x) => x.role === "maker");
  assert.deepEqual(row.payload.printers, ["bambu-p2s", "prusa-mk4s"]);
  assert.equal(row.payload.models, "Bambu Lab P2S, Prusa MK4S");
  const bad = await post(env, { role: "maker", contact: "maker@example.com", pilot_terms_accepted: true,
    data: { categories: ["Home 3D Printer (FDM/SLA/SLS)"], printers: ["bogus"], region: "10115" } });
  assert.equal(bad.status, 400);
});

test("estimate formula", async () => {
  assert.equal(priceEstimate({ slug: "drawer-shelf-clip" }).text, "about $8–12");
  assert.equal(priceEstimate({ slug: "small-gear-bracket" }).text, "about $10–15");
  assert.equal(priceEstimate({ slug: "usb-lightning-cable-protector" }).text, "about $7–12");
  assert.equal(priceEstimate({ size: [10, 25, 40] }).text, "about $7–12");
  // Two 6 g clips: material 0.36 + hands-on 20 min (9.00) + machine 0.4 h (1.20) + 2 = $12.56.
  assert.equal(priceEstimate({ slug: "drawer-shelf-clip", quantity: 2 }).text, "about $10–16");
  // Single 25 g part: TPU +0.25 = 12.25; resin +0.75 = 12.75.
  assert.equal(priceEstimate({ slug: "small-gear-bracket", material: "TPU" }).text, "about $10–16");
  assert.equal(priceEstimate({ slug: "small-gear-bracket", material: "Resin" }).text, "about $10–16");
  assert.equal(ESTIMATE.ratePerHour, 27);
  assert.equal(priceEstimate({}).label, "Estimate. You pay nothing now; the early-access pilot takes no payments.");
  for (const slug of [undefined, "appliance-knob", "cable-hose-clip"]) {
    const e = priceEstimate({ slug });
    assert.ok(e.low >= 5 && e.high > e.low);
    assert.ok(e.low <= e.grams * 0.03 + 0.25 * 27 + (e.grams / 30) * 3 + 2);
    assert.ok(!e.text.includes("€"));
  }
  // Browser copy uses the same numbers.
  const browser = read("estimate.js");
  for (const s of ["0.25 * 27", "(g / 30) * 3", "g * 0.03", "+ 2;", "mid * 0.85", "mid * 1.25", '"drawer-shelf-clip": 6', '"small-gear-bracket": 25', '"usb-lightning-cable-protector": 5']) assert.ok(browser.includes(s), s);
  assert.ok(!/€|\\u20ac/i.test(browser));
  const env = fresh();
  const r = await post(env, { role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true, data: { project: "Broken clip", needed_within: "24h", region: "10119" } });
  assert.match(r.json.estimate.text, /^about \$\d+–\d+$/);
  assert.ok(r.json.status_url.startsWith("/status?r=" + r.json.id + "&t="));
});

test("status URL does not leak other requests", async () => {
  const env = fresh();
  calls = [];
  const a = await post(env, { role: "buyer", contact: "alice@example.com", pilot_terms_accepted: true, data: { project: "Clip A", needed_within: "24h", region: "10119" } });
  const b = await post(env, { role: "buyer", contact: "bob@example.com", pilot_terms_accepted: true, data: { project: "Clip B", needed_within: "24h", region: "20119" } });
  const idA = a.json.id, idB = b.json.id;
  const tA = new URL("https://emitrun.com" + a.json.status_url).searchParams.get("t");
  const get = async (r, t) => { const res = await jobStatus({ request: new Request("https://emitrun.com/api/job-status?r=" + r + "&t=" + t), env }); return { status: res.status, text: await res.text() }; };
  const ok = await get(idA, tA);
  assert.equal(ok.status, 200);
  assert.ok(!ok.text.includes("alice@example.com") && !ok.text.includes("10119") && !ok.text.includes("Clip A"));
  assert.equal((await get(idA, "")).status, 404, "reference alone is not enough");
  assert.equal((await get(idB, tA)).status, 404, "token for A does not open B");
  assert.equal((await get(idB, await statusToken(env, idA))).status, 404);
  const page = await statusPage({ request: new Request("https://emitrun.com/status?r=" + idB + "&t=" + tA), env });
  assert.equal(page.status, 404);
  const goodPage = await statusPage({ request: new Request("https://emitrun.com" + a.json.status_url), env });
  assert.equal(goodPage.status, 200);
  const html = await goodPage.text();
  assert.ok(html.includes("jobLive") && !html.includes("alice@example.com"));

  // Claim by a maker: status shows claimed and the printer model only.
  env.DB.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES ('ER-MKR-DDDDDDDD', 'maker', ?, 'maker@example.com', '10115', '2026-01-01')")
    .run(JSON.stringify({ printers: ["bambu-p2s"], models: "Bambu Lab P2S" }));
  env.DB.sql.prepare("INSERT INTO job_claims (request_id, maker_id, claimed_at) VALUES (?, 'ER-MKR-DDDDDDDD', '2026-01-02')").run(idA);
  const claimed = JSON.parse((await get(idA, tA)).text);
  assert.equal(claimed.status, "claimed");
  assert.equal(claimed.printer, "Bambu Lab P2S");
  assert.ok(!JSON.stringify(claimed).includes("maker@example.com"));
});
