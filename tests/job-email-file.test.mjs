import test from "node:test";
import assert from "node:assert/strict";
import { humanPartName, jobFacts, jobFile } from "../functions/_shared/job-file.js";
import { jobEmail } from "../functions/_shared/jobs.js";
import { dfmCheck, draftMesh, encodeStl, parseStl } from "../functions/_shared/mesh-preview.js";
import { aiDesignEnabled, checkGenerated, runProvider } from "../functions/_shared/ai-design.js";

test("label soup becomes a human part name", () => {
  assert.equal(humanPartName({ project: "orange, plastic, figurine, toy" }), "Orange plastic figurine");
  assert.equal(humanPartName({ project: "Broken Dryer or Oven Knob", chosen_part: "appliance-knob" }), "Broken Dryer or Oven Knob");
});

test("figurine facts use PLA and one print time", () => {
  const facts = jobFacts({ project: "orange, plastic, figurine, toy", quantity: 1 });
  assert.equal(facts.material, "PLA");
  assert.equal(facts.name, "Orange plastic figurine");
  assert.ok(facts.minutes > 0);
  assert.doesNotMatch(facts.pay, /to confirm/);
});

test("photo-only job email always carries a file path and the human name", () => {
  const msg = jobEmail({
    id: "ER-BUY-GLX5B7Z3",
    payload: { project: "orange, plastic, figurine, toy", quantity: 1, file: { format: "JPEG", stored: "r2" } },
    area: "90706 US",
    claimUrl: "https://emitrun.com/jobs/claim?t=abc",
    stopUrl: "https://emitrun.com/jobs/stop?t=abc",
    makerUrl: null,
    photo: null
  });
  assert.match(msg.subject, /Orange plastic figurine/);
  assert.doesNotMatch(msg.subject, /orange, plastic, figurine, toy/);
  assert.match(msg.text, /Photo-only job/);
  assert.match(msg.text, /Download print file/);
  assert.match(msg.html, /Accept/);
  assert.match(msg.html, /Download print file \(\.3mf\)/);
  assert.match(msg.html, /PLA/);
  assert.doesNotMatch(msg.html, /Material to confirm/);
  assert.doesNotMatch(msg.html, /to confirm/);
  assert.ok(msg.html.indexOf(">Accept<") < msg.html.indexOf("Download print file"));
  const file = jobFile({ project: "orange, plastic, figurine, toy", file: { format: "JPEG", stored: "r2" } }, { claimToken: "abc" });
  assert.equal(file.kind, "photo");
  assert.match(file.download, /\/jobs\/file\?t=abc/);
  assert.match(file.photoUrl, /\/jobs\/photo\?t=abc/);
});

test("matched knob email still carries the part page and Printables model", () => {
  const msg = jobEmail({
    id: "ER-BUY-LTEMTU6S",
    payload: { project: "Broken Dryer or Oven Knob", chosen_part: "appliance-knob", model_url: "https://www.printables.com/model/907886-universal-knob" },
    area: "3011 NL",
    claimUrl: "https://emitrun.com/jobs/claim?t=abc",
    stopUrl: "https://emitrun.com/jobs/stop?t=abc"
  });
  assert.match(msg.text, /Part page: https:\/\/emitrun.com\/parts\/appliance-knob/);
  assert.match(msg.html, /Open model on Printables/);
  assert.match(msg.text, /Open in Bambu Studio/);
});

test("AI design stays off on production and the mock draft passes the print check", async () => {
  assert.equal(aiDesignEnabled({}, { url: "https://emitrun.com/api/ai-design" }), false);
  assert.equal(aiDesignEnabled({}, { url: "https://job-email-maker-flow-7544.emitrun.pages.dev/api/ai-design" }), true);
  assert.equal(aiDesignEnabled({ AI_DESIGN: "off" }, { url: "https://preview.emitrun.pages.dev/" }), false);
  const made = await runProvider({}, { url: "https://preview.emitrun.pages.dev/" }, new Uint8Array([1, 2, 3, 4]));
  const dfm = checkGenerated(made.tris);
  assert.equal(dfm.ok, true, dfm.reason);
  const back = parseStl(encodeStl(made.tris));
  assert.ok(back.length > 10);
  const open = draftMesh("block").rawTris.slice(1);
  assert.equal(dfmCheck(open).ok, false);
});

test("rewriting the same AI draft key does not crash", async () => {
  const { writeJobFile } = await import("../functions/_shared/job-file-store.js");
  const env = {
    DB: {
      prepare() {
        return {
          bind() { return this; },
          async run() { return { success: true }; },
          async first() { throw new Error("UNIQUE constraint failed: intake_r2_objects.object_key"); },
          async all() { return { success: true, results: [] }; }
        };
      }
    },
    FILES: { async put() { return {}; }, async delete() {} }
  };
  const ok = await writeJobFile(env, new Request("https://preview.emitrun.pages.dev/api/ai-design"), "ai-design/AIABCDEFGHJK/meta.json", new Uint8Array([1, 2, 3, 4]), {});
  assert.equal(ok, true);
});
