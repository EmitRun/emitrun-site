// Permanent job dataset, state transitions, and part passports.
import { hmacHex } from "./hash.js";
import { priceEstimate } from "./estimate.js";
import { requestNeeds } from "./printers.js";
import { compensationFor } from "./fit-model.js";
import { loadFleet } from "./printer-fleet.js";
import { qrSvg } from "./qr.js";

export const JOB_STATES = Object.freeze(["requested", "accepted", "printing", "finished", "shipped", "picked_up", "declined"]);
const NEXT = {
  requested: ["accepted", "declined"],
  accepted: ["printing"],
  printing: ["finished"],
  finished: ["shipped", "picked_up"]
};

const iso = (now) => new Date(now).toISOString();

export function designSha256(fileSha, payload) {
  const p = payload || {};
  const candidates = [fileSha, p.file && p.file.sha256, p.source && p.source.sha256, p.sha256, p.design_sha256];
  for (const value of candidates) {
    if (typeof value === "string" && /^[a-f0-9]{64}$/.test(value)) return value;
  }
  return null;
}

export async function buyerEmailHash(env, email) {
  if (!email || typeof email !== "string" || !email.includes("@")) return null;
  const secret = (env && (env.JOB_LINK_SECRET || env.ADMIN_TOKEN)) || "emitrun-buyer-hash";
  return hmacHex(secret, "buyer|" + email.trim().toLowerCase());
}

function jobId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "ER-JOB-" + s;
}

export function passportId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "ER-PART-" + s;
}

export async function recordRequestedJob(env, { requestId, payload, contact, region, createdAt, fileSha }) {
  if (!env || !env.DB || !requestId) return null;
  const p = payload || {};
  const needs = requestNeeds(p);
  const est = priceEstimate({ slug: p.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: p.quantity });
  const mid = Math.round(((est.low + est.high) / 2) * 100) / 100;
  const emailHash = await buyerEmailHash(env, contact);
  let repeat = 0;
  if (emailHash) {
    try {
      const prev = await env.DB.prepare(
        "SELECT 1 FROM fulfilment_jobs WHERE buyer_email_hash = ?1 AND delivered_at IS NOT NULL LIMIT 1"
      ).bind(emailHash).first();
      if (prev) repeat = 1;
    } catch (e) { return null; }
  }
  const id = jobId();
  const now = createdAt || iso(Date.now());
  const designSha = designSha256(fileSha, p);
  try {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO fulfilment_jobs (job_id, request_id, design_sha256, design_license, material, colour, system_estimate_usd, requested_at, buyer_email_hash, buyer_region, fit_critical, state, repeat_buyer, updated_at) " +
      "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'requested', ?12, ?8)"
    ).bind(
      id, requestId, designSha, p.design_license || p.model_license || null,
      needs.material || p.material || null, p.colour || null, mid, now, emailHash, region || p.region || null,
      p.measurements_mm || p.fit_critical ? 1 : 0, repeat
    ).run();
    return id;
  } catch (e) {
    return null;
  }
}

export async function loadJobByRequest(db, requestId) {
  try {
    return await db.prepare("SELECT * FROM fulfilment_jobs WHERE request_id = ?1").bind(requestId).first();
  } catch (e) { return null; }
}

export async function loadJob(db, jobId) {
  try {
    return await db.prepare("SELECT * FROM fulfilment_jobs WHERE job_id = ?1").bind(jobId).first();
  } catch (e) { return null; }
}

export async function offerJobToMaker(db, requestId, makerId, now = Date.now()) {
  try {
    await db.prepare(
      "INSERT OR IGNORE INTO job_offers_dash (request_id, maker_id, offered_at) VALUES (?1, ?2, ?3)"
    ).bind(requestId, makerId, iso(now)).run();
  } catch (e) {}
}

export async function markAccepted(env, requestId, makerId, makerEstimate, now = Date.now()) {
  const db = env.DB;
  const job = await loadJobByRequest(db, requestId);
  if (!job) return null;
  if (job.accepted_at && job.maker_id && job.maker_id !== makerId) return job;
  let node = null;
  let machine = null;
  try {
    const profile = await db.prepare("SELECT node_id, printers_json FROM maker_profiles WHERE maker_id = ?1").bind(makerId).first();
    if (profile) {
      node = profile.node_id;
      try { machine = (JSON.parse(profile.printers_json || "[]")[0] || {}).model || null; } catch (e) {}
    }
  } catch (e) {}
  const at = iso(now);
  await db.prepare(
    "UPDATE fulfilment_jobs SET maker_id = ?2, maker_node_id = ?3, machine = COALESCE(?4, machine), maker_estimate_usd = COALESCE(?5, maker_estimate_usd), accepted_at = COALESCE(accepted_at, ?6), state = CASE WHEN state = 'requested' THEN 'accepted' ELSE state END, updated_at = ?6 WHERE request_id = ?1"
  ).bind(requestId, makerId, node, machine, makerEstimate == null ? null : makerEstimate, at).run();
  try {
    const fleet = await loadFleet(db, makerId);
    const printer = (fleet.printers || []).find((p) => p.calibrated_at) || null;
    const req = await db.prepare("SELECT payload_json FROM requests WHERE id = ?1").bind(requestId).first();
    let payload = {};
    try { payload = JSON.parse((req && req.payload_json) || "{}"); } catch (e) { payload = {}; }
    const needs = requestNeeds(payload);
    const comp = compensationFor(printer, needs, (printer && (printer.name || printer.model)) || machine);
    if (comp) {
      await db.prepare(
        "UPDATE fulfilment_jobs SET fit_class = ?2, compensation_mm = ?3, compensation_note = ?4 WHERE request_id = ?1"
      ).bind(requestId, comp.fit_class, comp.compensation_mm, comp.note).run();
    }
  } catch (e) {}
  try {
    await db.prepare(
      "UPDATE job_offers_dash SET decision = 'accepted', maker_estimate_usd = ?3, decided_at = ?4 WHERE request_id = ?1 AND maker_id = ?2"
    ).bind(requestId, makerId, makerEstimate == null ? null : makerEstimate, at).run();
  } catch (e) {}
  return loadJobByRequest(db, requestId);
}

export async function declineJob(db, requestId, makerId, now = Date.now()) {
  const at = iso(now);
  try {
    await db.prepare(
      "INSERT INTO job_offers_dash (request_id, maker_id, offered_at, decision, decided_at) VALUES (?1, ?2, ?3, 'declined', ?3) " +
      "ON CONFLICT(request_id, maker_id) DO UPDATE SET decision = 'declined', decided_at = ?3"
    ).bind(requestId, makerId, at).run();
    return true;
  } catch (e) { return false; }
}

export async function transitionJob(env, { job, makerId, next, finalPrice, measurements, now = Date.now() }) {
  if (!job || job.maker_id !== makerId) return { ok: false, error: "This job is not assigned to you." };
  const allowed = NEXT[job.state] || [];
  if (!allowed.includes(next)) return { ok: false, error: "That step is not available from the current stage." };
  const at = iso(now);
  const sets = ["state = ?2", "updated_at = ?3"];
  const args = [job.job_id, next, at];
  if (next === "printing") { sets.push("production_started_at = COALESCE(production_started_at, ?3)"); }
  if (next === "finished") { sets.push("finished_at = COALESCE(finished_at, ?3)"); }
  if (next === "shipped" || next === "picked_up") { sets.push("delivered_at = COALESCE(delivered_at, ?3)"); }
  if (finalPrice != null) { sets.push("final_price_usd = ?" + (args.length + 1)); args.push(finalPrice); }
  if (measurements) { sets.push("measurements_json = ?" + (args.length + 1)); args.push(JSON.stringify(measurements)); }
  await env.DB.prepare("UPDATE fulfilment_jobs SET " + sets.join(", ") + " WHERE job_id = ?1 AND maker_id = ?" + (args.length + 1)).bind(...args, makerId).run();
  const updated = await loadJob(env.DB, job.job_id);
  if (next === "finished") {
    const issued = await issuePassport(env, updated, now);
    try {
      const { isEmail, sendMail } = await import("./notify.js");
      const req = await env.DB.prepare("SELECT contact FROM submissions WHERE id = ?1").bind(job.request_id).first();
      if (issued && issued.passport_id && req && isEmail(req.contact)) {
        const tok = issued.fit_token || await fitToken(env, issued.passport_id);
        const link = "https://emitrun.com/fit?p=" + encodeURIComponent(issued.passport_id) + "&t=" + encodeURIComponent(tok || "");
        await sendMail(env, true, {
          to: [req.contact.trim()],
          subject: "Confirm fit for your EmitRun part",
          text: "Your part is finished. Passport: https://emitrun.com/p/" + issued.passport_id + "\nConfirm fit or request a reprint within 14 days: " + link + "\n\nDuring the pilot nothing is charged.\n\nEmitRun"
        });
      }
    } catch (e) {}
  }
  return { ok: true, job: await loadJob(env.DB, job.job_id) };
}

async function evidenceFor(db, jobId) {
  try {
    return (await db.prepare("SELECT id, kind, object_key, content_type FROM job_evidence WHERE job_id = ?1 ORDER BY created_at").bind(jobId).all()).results || [];
  } catch (e) { return []; }
}

export function publicPassport(job, profile, evidence, origin) {
  const measurements = [];
  try {
    const raw = JSON.parse(job.measurements_json || "[]");
    if (Array.isArray(raw)) {
      for (const m of raw) {
        if (!m || typeof m !== "object") continue;
        measurements.push({
          feature: String(m.feature || "feature").slice(0, 80),
          nominal_mm: Number(m.nominal_mm) || 0,
          measured_mm: Number(m.measured_mm) || 0,
          tool: String(m.tool || "digital caliper").slice(0, 40)
        });
      }
    }
  } catch (e) {}
  const photos = (evidence || []).filter((e) => e.kind === "finished" || e.kind === "caliper").map((e) => origin + "/p/" + job.passport_id + "/photo/" + e.id);
  const produced = job.finished_at || job.updated_at;
  const history = [{ event: "produced", at: produced, detail: "Finished part recorded" }];
  if (job.buyer_fit_confirmed) history.push({ event: "buyer_fit_" + job.buyer_fit_confirmed, at: job.updated_at });
  if (job.reprint_required) history.push({ event: "reprint_required", at: job.updated_at, detail: job.reprint_reason || "Buyer requested a reprint" });
  const accepted = job.buyer_fit_confirmed === "yes";
  return {
    passport_id: job.passport_id,
    design_sha256: (job.design_sha256 && /^[a-f0-9]{64}$/.test(job.design_sha256)) ? job.design_sha256 : "0".repeat(64),
    revision: "1",
    material: job.material || "unspecified",
    process: "fdm",
    maker_node_id: job.maker_node_id || "node_unknown",
    machine_id: job.machine ? "machine_" + String(job.machine).toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 32) : "machine_unknown",
    produced_at: produced,
    inspection: {
      measurements,
      photos,
      self_reported: true
    },
    buyer_acceptance: {
      accepted,
      at: job.buyer_fit_confirmed ? job.updated_at : produced
    },
    history
  };
}

export function passportDisplay(job, profile, passport) {
  return {
    ...passport,
    printer_model: job.machine || null,
    colour: job.colour || null,
    maker_handle: profile ? profile.handle : "maker",
    coarse_region: profile ? profile.coarse_region : null,
    measurement_label: "self-reported by maker",
    verified: false,
    buyer_fit_confirmed: job.buyer_fit_confirmed || null,
    reprint_history: job.reprint_required ? [{ reason: job.reprint_reason, reprint_job_id: job.reprint_job_id }] : [],
    fingerprint_note: "A fingerprint proves the record wasn't changed, not the part's strength.",
  };
}

export async function fitToken(env, passportId) {
  if (!env || !env.JOB_LINK_SECRET || !passportId) return null;
  return hmacHex(env.JOB_LINK_SECRET, "fit|" + passportId);
}

export async function issuePassport(env, job, now = Date.now()) {
  if (!job || job.passport_id) return job && job.passport_id;
  const id = passportId();
  const token = await fitToken(env, id);
  const tokenHash = token || "unissued";
  const evidence = await evidenceFor(env.DB, job.job_id);
  let profile = null;
  try { profile = await env.DB.prepare("SELECT handle, coarse_region FROM maker_profiles WHERE maker_id = ?1").bind(job.maker_id).first(); } catch (e) {}
  const withId = { ...job, passport_id: id };
  const pub = publicPassport(withId, profile, evidence, "https://emitrun.com");
  try {
    await env.DB.prepare(
      "INSERT INTO part_passports (passport_id, job_id, public_json, fit_token_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)"
    ).bind(id, job.job_id, JSON.stringify(pub), tokenHash, iso(now)).run();
    await env.DB.prepare("UPDATE fulfilment_jobs SET passport_id = ?2, updated_at = ?3 WHERE job_id = ?1").bind(job.job_id, id, iso(now)).run();
  } catch (e) { return null; }
  return { passport_id: id, fit_token: token };
}

export async function loadPassport(db, passportId) {
  try {
    const row = await db.prepare("SELECT * FROM part_passports WHERE passport_id = ?1").bind(passportId).first();
    if (!row) return null;
    const job = await db.prepare("SELECT * FROM fulfilment_jobs WHERE job_id = ?1").bind(row.job_id).first();
    return { row, job };
  } catch (e) { return null; }
}

export function passportHtml(display, qr, fitUrl) {
  const e = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const meas = (display.inspection.measurements || []).map((m) =>
    "<li>" + e(m.feature) + ": " + e(m.measured_mm) + " mm (nominal " + e(m.nominal_mm) + " mm, " + e(m.tool) + ") — self-reported by maker</li>"
  ).join("") || "<li>No measurements recorded.</li>";
  const photos = (display.inspection.photos || []).map((u) => '<img src="' + e(u) + '" alt="Finished part" width="240" />').join("");
  const reprints = (display.reprint_history || []).map((r) => "<li>" + e(r.reason || "Reprint") + (r.reprint_job_id ? " (" + e(r.reprint_job_id) + ")" : "") + "</li>").join("") || "<li>None</li>";
  return (
    "<p class=\"legal-banner\">A fingerprint proves the record wasn't changed, not the part's strength.</p>" +
    "<p>" + qr + "</p>" +
    "<p><strong>Passport:</strong> " + e(display.passport_id) +
    "<br><strong>Design fingerprint (SHA-256):</strong> <code>" + e(display.design_sha256) + "</code>" +
    "<br><strong>Material:</strong> " + e(display.material) + (display.colour ? " · " + e(display.colour) : "") +
    "<br><strong>Process:</strong> " + e(display.process) +
    "<br><strong>Printer model:</strong> " + e(display.printer_model || display.machine_id) +
    "<br><strong>Maker:</strong> " + e(display.maker_handle) + (display.coarse_region ? " · " + e(display.coarse_region) : "") +
    "<br><strong>Produced:</strong> " + e(display.produced_at) + "</p>" +
    (photos ? "<h2>Finished-part photo</h2><p>" + photos + "</p>" : "") +
    "<h2>Measurements</h2><p>These values are <strong>self-reported by maker</strong>. They are not independently verified.</p><ul>" + meas + "</ul>" +
    "<h2>Buyer fit confirmation</h2><p>" + e(display.buyer_fit_confirmed || "Not confirmed yet") + "</p>" +
    "<h2>Reprint history</h2><ul>" + reprints + "</ul>" +
    (fitUrl ? '<p><a class="btn-primary" href="' + e(fitUrl) + '">Confirm fit or request a reprint</a></p>' : "") +
    '<p><a href="/p/' + e(display.passport_id) + '.json">JSON record</a></p>'
  );
}

export { qrSvg };

export function median(values) {
  const a = values.filter((n) => Number.isFinite(n)).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

export async function opsMetrics(db) {
  const jobs = ((await db.prepare("SELECT * FROM fulfilment_jobs WHERE demo = 0").bind().all()).results) || [];
  const requests = jobs.length;
  const fulfilled = jobs.filter((j) => j.delivered_at).length;
  const acceptHours = jobs.filter((j) => j.accepted_at && j.requested_at).map((j) => (Date.parse(j.accepted_at) - Date.parse(j.requested_at)) / 3600000);
  const errFinalSys = jobs.filter((j) => j.final_price_usd != null && j.system_estimate_usd).map((j) => Math.abs(j.final_price_usd - j.system_estimate_usd) / j.system_estimate_usd * 100);
  const errFinalMaker = jobs.filter((j) => j.final_price_usd != null && j.maker_estimate_usd).map((j) => Math.abs(j.final_price_usd - j.maker_estimate_usd) / j.maker_estimate_usd * 100);
  const reprints = jobs.filter((j) => j.reprint_required).length;
  const delivered = jobs.filter((j) => j.delivered_at);
  const repeats = delivered.filter((j) => j.repeat_buyer).length;
  const makersByRegion = {};
  const requestsByRegion = {};
  try {
    const makers = ((await db.prepare("SELECT coarse_region, country, status FROM maker_profiles").bind().all()).results) || [];
    for (const m of makers) {
      const k = (m.coarse_region || "") + (m.country ? " (" + m.country + ")" : "");
      makersByRegion[k] = (makersByRegion[k] || 0) + 1;
    }
  } catch (e) {}
  for (const j of jobs) {
    const k = j.buyer_region || "unknown";
    requestsByRegion[k] = (requestsByRegion[k] || 0) + 1;
  }
  return {
    requests,
    fulfilled,
    pct_fulfilled: requests ? Math.round(fulfilled / requests * 1000) / 10 : 0,
    median_hours_to_acceptance: median(acceptHours),
    median_pct_error_final_vs_system: median(errFinalSys),
    median_pct_error_final_vs_maker: median(errFinalMaker),
    reprint_rate: requests ? Math.round(reprints / requests * 1000) / 10 : 0,
    repeat_buyer_pct: delivered.length ? Math.round(repeats / delivered.length * 1000) / 10 : 0,
    makers_by_region: makersByRegion,
    requests_by_region: requestsByRegion,
    jobs
  };
}

export function jobsCsv(jobs) {
  const cols = ["job_id", "request_id", "design_sha256", "design_license", "maker_node_id", "machine", "material", "colour", "system_estimate_usd", "maker_estimate_usd", "final_price_usd", "requested_at", "accepted_at", "production_started_at", "finished_at", "delivered_at", "buyer_fit_confirmed", "reprint_required", "reprint_reason", "reprint_job_id", "repeat_buyer", "state", "fit_class", "compensation_mm", "compensation_note"];
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [cols.join(",")].concat(jobs.map((j) => cols.map((c) => esc(j[c])).join(","))).join("\n") + "\n";
}
