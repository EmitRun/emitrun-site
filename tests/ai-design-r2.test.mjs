import test from "node:test";
import assert from "node:assert/strict";
import { isPreviewHost } from "../functions/_shared/printer-fleet.js";
import { onRequest as aiDesign } from "../functions/api/ai-design.js";
import { onRequestGet as previewGet } from "../functions/jobs/preview.js";
import { writeJobFile } from "../functions/_shared/job-file-store.js";
import { R2_LIMITS } from "../functions/_shared/r2-quota.js";

const photo = () => {
  const fd = new FormData();
  fd.append("photo", new Blob([new Uint8Array(64).fill(9)]), "photo.jpg");
  fd.append("label", "dryer knob");
  return fd;
};

test("preview hosts exclude production aliases and deployment hashes", () => {
  assert.equal(isPreviewHost({ url: "https://emitrun.com/api/ai-design" }), false);
  assert.equal(isPreviewHost({ url: "https://www.emitrun.com/api/ai-design" }), false);
  assert.equal(isPreviewHost({ url: "https://emitrun.pages.dev/api/ai-design" }), false);
  assert.equal(isPreviewHost({ url: "https://09a1e82d.emitrun.pages.dev/api/ai-design" }), false);
  assert.equal(isPreviewHost({ url: "https://0cfe8297.emitrun.pages.dev/jobs/preview" }), false);
  assert.equal(isPreviewHost({ url: "https://cursor-ai-design-grok-csg-19.emitrun.pages.dev/api/ai-design" }), true);
});

test("production AI drafts fail closed when R2 storage is unavailable", async () => {
  const req = new Request("https://09a1e82d.emitrun.pages.dev/api/ai-design", { method: "POST", body: photo() });
  const res = await aiDesign({
    request: req,
    env: { AI_DESIGN: "on", AI_DESIGN_PROVIDER: "recorded" }
  });
  assert.notEqual(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.mesh_url, undefined);
  assert.doesNotMatch(JSON.stringify(body), /\/jobs\/preview\?mesh=/);
});

test("preview may render in memory after a failed store, without claiming an R2 file", async () => {
  const req = new Request("https://cursor-ai-design-grok-csg-19.emitrun.pages.dev/api/ai-design", { method: "POST", body: photo() });
  const res = await aiDesign({ request: req, env: {} });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.match(body.mesh_url, /^\/jobs\/preview\?mesh=knob&file=glb$/);
});

test("preview mesh route is hidden on production hash hosts", async () => {
  const res = await previewGet({
    request: new Request("https://09a1e82d.emitrun.pages.dev/jobs/preview?mesh=knob&file=glb"),
    env: {}
  });
  assert.equal(res.status, 404);
});

test("preview draft screens fit the whole mesh in the canvas", async () => {
  const res = await previewGet({
    request: new Request("https://cursor-ai-design-grok-csg-19.emitrun.pages.dev/jobs/preview?screen=ai-clip"),
    env: {}
  });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /fitMesh:true/);
  assert.match(html, /<h1>AI design \(draft\) · cable clip<\/h1>/);
  assert.doesNotMatch(html, /pm-card-model">AI design \(draft\)/);
  assert.doesNotMatch(html, /<p>AI design \(draft\)<\/p>/);
});

test("AI draft writes still go through the R2 visitor cap and fail closed", async () => {
  assert.equal(R2_LIMITS.visitorDailyUploads, 10);
  assert.equal(R2_LIMITS.fileBytes, 25 * 1024 * 1024);
  assert.equal(R2_LIMITS.monthlyUploads, 500_000);
  assert.equal(R2_LIMITS.storageBytes, 8_000_000_000);
  const env = {
    DB: {
      prepare() {
        return {
          bind() { return this; },
          async run() { return { success: true }; },
          async first() { return null; },
          async all() { return { success: true, results: [] }; }
        };
      }
    },
    FILES: {
      puts: 0,
      async put() { this.puts++; return {}; },
      async delete() {}
    }
  };
  const ok = await writeJobFile(env, new Request("https://emitrun.com/api/ai-design"), "ai-design/AIABCDEFGHJK/model.stl", new Uint8Array(32), {});
  assert.equal(ok, false);
  assert.equal(env.FILES.puts, 0);
});
