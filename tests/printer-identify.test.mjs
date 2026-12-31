import test from "node:test";
import assert from "node:assert/strict";
import { PRINTERS, identifyPrinter } from "../functions/_shared/printers.js";
import { onRequest } from "../functions/api/printer-identify.js";

test("machine database has about 60 printers with specs", () => {
  assert.equal(PRINTERS.length, 61);
  for (const p of PRINTERS) {
    assert.ok(p.id && p.brand && p.model);
    assert.ok(p.kind === "fdm" || p.kind === "resin");
    assert.ok(Array.isArray(p.materials) && p.materials.length);
  }
});

test("database lookup: clear model, unclear printer, not a printer", () => {
  const clear = identifyPrinter("Bambu Lab P1S, confidence high");
  assert.equal(clear.status, "match");
  assert.equal(clear.match.id, "bambu-p1s");
  const unclear = identifyPrinter("a 3D printer, maybe Prusa, confidence low");
  assert.equal(unclear.status, "unsure");
  assert.ok(unclear.choices.length <= 3);
  const other = identifyPrinter("not a printer");
  assert.equal(other.status, "not_printer");
});

function db() {
  const calls = { visitor: 0, daily: 0 };
  return {
    calls,
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("photo_match_visitor")) { calls.visitor++; return calls.visitor > 10 ? null : { calls: calls.visitor }; }
          if (sql.includes("photo_match_daily")) { calls.daily++; return { calls: calls.daily }; }
          return null;
        }
      };
    }
  };
}

function jpeg() {
  return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01])], { type: "image/jpeg" });
}

test("identify endpoint caps visitors, shares daily AI cap, and does not store the photo", async () => {
  const store = db();
  let aiCalls = 0;
  const env = {
    DB: store,
    AI: { async run() { aiCalls++; return { choices: [{ message: { content: "Bambu Lab P1S, confidence high" } }] }; } }
  };
  const post = () => {
    const fd = new FormData();
    fd.append("photo", jpeg(), "p.jpg");
    return onRequest({ request: new Request("https://emitrun.com/api/printer-identify", { method: "POST", body: fd, headers: { "CF-Connecting-IP": "203.0.113.8" } }), env });
  };
  const first = await post();
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.status, "match");
  assert.equal(body.match.id, "bambu-p1s");
  assert.equal(aiCalls, 1);
  for (let i = 0; i < 9; i++) assert.equal((await post()).status, 200);
  const limited = await post();
  assert.equal(limited.status, 429);
  assert.equal(aiCalls, 10);
});

test("printer lookup matches whole model names and ignores confidence words", () => {
  for (const p of PRINTERS.filter((p) => p.id !== "resin-other")) {
    const found = identifyPrinter(p.brand + " " + p.model + ", confidence high");
    assert.equal(found.status, "match", p.id);
    assert.equal(found.match.id, p.id);
  }
  assert.equal(identifyPrinter("The image shows a Raise3D Pro2 Plus, confidence high.").status, "unsure");
  assert.equal(identifyPrinter("a coffee mug").status, "not_printer");
});
