import { loadPassport, publicPassport, passportDisplay, passportHtml, qrSvg } from "../_shared/fulfilment.js";
import { page } from "../_shared/jobs.js";

const PHOTO_READS_PER_DAY = 20000;

function notFound() {
  return page("Passport not found", "<p>No part passport with that id.</p>", 404);
}

async function allowPhotoRead(db, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    const row = await db.prepare(
      "INSERT INTO passport_reads_daily (day, reads) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET reads = reads + 1 WHERE reads < ?2 RETURNING reads"
    ).bind(day, PHOTO_READS_PER_DAY).first();
    return Boolean(row);
  } catch (e) {
    return false;
  }
}

export async function onRequestGet(context) {
  const env = context.env || {};
  const parts = context.params.path;
  const segs = Array.isArray(parts) ? parts : String(parts || "").split("/").filter(Boolean);
  if (!segs.length) return notFound();
  let id = segs[0];
  const host = new URL(context.request.url).hostname;
  if (id.replace(/\.json$/i, "").toUpperCase() === "ER-PART-DEMOPREVIEW" && host.endsWith(".pages.dev")) {
    const demo = {
      passport_id: "ER-PART-DEMOPREVIEW",
      design_sha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      revision: "1",
      material: "PETG",
      process: "fdm",
      maker_node_id: "node_demo",
      machine_id: "machine_bambu_lab_p1s",
      produced_at: "2027-01-01T15:00:00Z",
      inspection: { measurements: [{ feature: "bore", nominal_mm: 8, measured_mm: 8.1, tool: "digital caliper" }], photos: [], self_reported: true },
      buyer_acceptance: { accepted: false, at: "2027-01-01T15:00:00Z" },
      history: [{ event: "produced", at: "2027-01-01T15:00:00Z", detail: "DEMO DATA — preview only, not production" }]
    };
    if (id.endsWith(".json") || segs[1] === "json") {
      return new Response(JSON.stringify(demo), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const display = { ...demo, printer_model: "Bambu Lab P1S", colour: "black", maker_handle: "maker-demo", coarse_region: "Rotterdam", measurement_label: "self-reported by maker", buyer_fit_confirmed: null, reprint_history: [] };
    return page("Part passport DEMO", '<p class="legal-banner"><strong>DEMO DATA — preview only, not production</strong></p>' + passportHtml(display, qrSvg(new URL(context.request.url).origin + "/p/ER-PART-DEMOPREVIEW"), null));
  }
  const wantsJson = id.endsWith(".json") || segs[1] === "json";
  if (id.endsWith(".json")) id = id.slice(0, -5);
  id = id.toUpperCase();
  if (!/^ER-PART-[A-Z0-9-]{4,64}$/.test(id)) return notFound();
  if (!env.DB) return notFound();
  const loaded = await loadPassport(env.DB, id);
  if (!loaded || !loaded.job) return notFound();
  const job = loaded.job;
  let profile = null;
  try { profile = await env.DB.prepare("SELECT handle, coarse_region FROM maker_profiles WHERE maker_id = ?1").bind(job.maker_id).first(); } catch (e) {}
  let evidence = [];
  try { evidence = (await env.DB.prepare("SELECT id, kind FROM job_evidence WHERE job_id = ?1").bind(job.job_id).all()).results || []; } catch (e) {}
  const origin = new URL(context.request.url).origin;
  const passport = publicPassport(job, profile, evidence, origin);
  const display = passportDisplay(job, profile, passport);

  if (segs[1] === "photo" && segs[2]) {
    const photo = evidence.find((e) => e.id === segs[2]);
    if (!photo || !env.FILES) return new Response("Not found", { status: 404 });
    if (!(await allowPhotoRead(env.DB))) return new Response("Photo reads paused", { status: 503 });
    let obj;
    try {
      const row = await env.DB.prepare("SELECT object_key, content_type FROM job_evidence WHERE id = ?1 AND job_id = ?2").bind(photo.id, job.job_id).first();
      if (!row) return new Response("Not found", { status: 404 });
      obj = await env.FILES.get(row.object_key);
      if (!obj) return new Response("Not found", { status: 404 });
      return new Response(obj.body, {
        headers: {
          "Content-Type": row.content_type || "image/jpeg",
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'"
        }
      });
    } catch (e) {
      return new Response("Not found", { status: 404 });
    }
  }

  if (wantsJson) {
    return new Response(JSON.stringify(passport), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
    });
  }

  const url = origin + "/p/" + id;
  const html = passportHtml(display, qrSvg(url), null);
  return page("Part passport " + id, html);
}
