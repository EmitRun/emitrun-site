import { makerFromSession, originOk } from "../../_shared/maker-auth.js";
import { verifyMakerToken } from "../../_shared/jobs.js";
import {
  catalogList, deletePrinter, demoFleet, DEMO_FIT_JOB, DEMO_HOOK_JOB, DEMO_MATCH_JOB, fitColumnsReady, isPreviewHost, loadFleet, makerMatchReport, makerPrinterView, matchReport, publicCapability, saveCalibration, savePrinter
} from "../../_shared/printer-fleet.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

async function authMaker(env, request, body) {
  const session = await makerFromSession(env, request);
  if (session) return session;
  const t = (body && body.t) || new URL(request.url).searchParams.get("t") || "";
  if (t && env.JOB_LINK_SECRET) {
    const v = await verifyMakerToken(env.JOB_LINK_SECRET, t);
    if (v) return v;
  }
  return null;
}

export async function onRequest(context) {
  const env = context.env || {};
  const request = context.request;
  const url = new URL(request.url);
  const previewDemo = isPreviewHost(request) && url.searchParams.get("demo") === "1";

  if (request.method === "GET") {
    if (previewDemo) {
      const printers = demoFleet();
      return json({
        ok: true,
        demo: true,
        tables_ready: false,
        catalog: catalogList(),
        printers: printers.map(makerPrinterView),
        capability: publicCapability(printers),
        calibration_ready: true,
        match_example: { job: { name: "Everyday outdoor bracket", material: DEMO_MATCH_JOB.material, grams: DEMO_MATCH_JOB.grams }, results: makerMatchReport(printers, DEMO_MATCH_JOB) },
        fit_example: { job: { name: "Vacuum tube that must fit tightly" }, results: makerMatchReport(printers, DEMO_FIT_JOB) },
        hook_example: { job: { name: "Wall hook" }, results: makerMatchReport(printers, DEMO_HOOK_JOB) }
      });
    }
    const maker = await authMaker(env, request, null);
    if (!maker) return json({ ok: false, error: "Sign in required." }, 401);
    const fleet = await loadFleet(env.DB, maker.makerId);
    return json({
      ok: true,
      demo: false,
      tables_ready: fleet.ready,
      coming_soon: !fleet.ready,
      catalog: catalogList(),
      printers: fleet.printers.map(makerPrinterView),
      capability: publicCapability(fleet.printers),
      calibration_ready: fleet.ready ? await fitColumnsReady(env.DB) : false
    });
  }

  if (request.method !== "POST") return json({ ok: false, error: "Use GET or POST." }, 405);
  if (!originOk(request) && request.headers.get("Origin")) return json({ ok: false, error: "Invalid origin." }, 403);
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
  if (isPreviewHost(request) && body && body.demo) {
    return json({ ok: false, error: "Demo printers stay on this preview and are not saved." }, 400);
  }
  const maker = await authMaker(env, request, body);
  if (!maker) return json({ ok: false, error: "Sign in required." }, 401);
  if (body.action === "calibrate") {
    const result = await saveCalibration(env.DB, maker.makerId, body);
    return json(result, result.ok ? 200 : (result.status || 400));
  }
  if (body.action === "delete") {
    const result = await deletePrinter(env.DB, maker.makerId, String(body.printer_id || ""));
    return json(result, result.ok ? 200 : (result.status || 400));
  }
  const result = await savePrinter(env.DB, maker.makerId, body);
  return json(result, result.ok ? 200 : (result.status || 400));
}
