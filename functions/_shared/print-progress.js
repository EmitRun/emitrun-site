// Camera-free print progress estimated from the time entered by the claiming maker.
import { ESTIMATE, priceEstimate } from "./estimate.js";
import { requestNeeds } from "./printers.js";
import { isEmail, sendMail } from "./notify.js";
import { statusToken } from "./status-link.js";
import { R2_LIMITS } from "./r2-quota.js";

const COLUMNS = [["started_at","TEXT"],["print_duration_minutes","INTEGER"],["done_at","TEXT"],["print_adjusted_at","TEXT"],["print_adjusted_percent","REAL"],["print_adjusted_minutes","INTEGER"]];
const FIELDS = COLUMNS.map((c) => c[0]).join(", ");
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const missing = (e) => /no such column|no such table/i.test(String(e && e.message || e));

export function progressOf(row, now = Date.now()) {
  if (!row || (!row.started_at && !row.done_at)) {
    return { started_at: null, print_duration_minutes: null, done_at: null, percent: 0, remaining_minutes: null };
  }
  let exact = 100, remainingMs = 0;
  if (!row.done_at) {
    const adjusted = Boolean(row.print_adjusted_at);
    const from = Date.parse(adjusted ? row.print_adjusted_at : row.started_at);
    const base = adjusted ? Number(row.print_adjusted_percent || 0) : 0;
    const total = Number(adjusted ? row.print_adjusted_minutes : row.print_duration_minutes) * 60000;
    const elapsed = Math.max(0, now - from);
    const fraction = total > 0 ? Math.min(1, elapsed / total) : 1;
    exact = Math.min(100, Math.max(0, base + (100 - base) * fraction));
    remainingMs = Math.max(0, total - elapsed);
  }
  return {
    started_at: row.started_at || null,
    print_duration_minutes: row.print_duration_minutes ?? null,
    done_at: row.done_at || null,
    exact_percent: row.done_at ? 100 : exact,
    percent: row.done_at ? 100 : Math.min(99, Math.max(0, Math.floor(exact + 1e-8))),
    remaining_minutes: Math.ceil(remainingMs / 60000),
    segment_started_at: row.print_adjusted_at || row.started_at || null,
    segment_percent: row.print_adjusted_at ? Number(row.print_adjusted_percent || 0) : 0,
    segment_minutes: row.print_adjusted_at ? Number(row.print_adjusted_minutes) : (row.print_duration_minutes ?? null)
  };
}

export async function loadPrintRow(db, id) {
  try {
    return await db.prepare("SELECT maker_id, " + FIELDS + " FROM job_claims WHERE request_id = ?1").bind(id).first();
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

export async function loadProgress(db, id, now = Date.now()) {
  return progressOf(await loadPrintRow(db, id), now);
}

async function ensureColumns(db) {
  const info = await db.prepare("PRAGMA table_info(job_claims)").bind().all();
  const have = new Set((info.results || []).map((r) => r.name));
  for (const [name, type] of COLUMNS) {
    if (have.has(name)) continue;
    try {
      await db.prepare("ALTER TABLE job_claims ADD COLUMN " + name + " " + type).bind().run();
    } catch (e) {
      if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
    }
  }
}

export function estimatedMinutes(payload) {
  const p = payload || {};
  const needs = requestNeeds(p);
  const known = needs.meshGrams !== undefined || needs.size || (p.chosen_part && Object.hasOwn(ESTIMATE.categoryGrams, p.chosen_part));
  if (!known) return null;
  const est = priceEstimate({ slug: p.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: p.quantity });
  return Math.max(1, Math.round(est.grams / ESTIMATE.gramsPerHour * 60));
}

function minutesFrom(form, allowZero) {
  const h = String(form.get("hours") ?? "").trim();
  const m = String(form.get("minutes") ?? "").trim();
  if ((!h && !m) || (h && !/^\d{1,3}$/.test(h)) || (m && !/^\d{1,2}$/.test(m))) return null;
  const hours = Number(h || 0), mins = Number(m || 0);
  if (mins > 59) return null;
  const total = hours * 60 + mins;
  if (total < (allowZero ? 0 : 1) || total > 720 * 60) return null;
  return total;
}

export async function changePrint(context, v, req, form, now = Date.now()) {
  const env = context.env;
  const db = env.DB;
  const action = String(form.get("print_action") || "");
  if (!["start", "update", "done"].includes(action)) return { ok: false, error: "Unknown print action.", status: 400 };
  const closed = await db.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(v.requestId).first().catch(() => null);
  if (closed && closed.status === "closed") return { ok: false, error: "This request is closed.", status: 409 };
  await ensureColumns(db);
  const iso = new Date(now).toISOString();
  if (action === "done") {
    const r = await db.prepare("UPDATE job_claims SET done_at = ?3 WHERE request_id = ?1 AND maker_id = ?2 AND done_at IS NULL")
      .bind(v.requestId, v.makerId, iso).run();
    if (Number(r && r.meta && r.meta.changes) === 1 && isEmail(req.contact) && env.RESEND_API_KEY) {
      const token = await statusToken(env, v.requestId);
      const part = String((req.payload && (req.payload.project || req.payload.part_description)) || "Requested part").replace(/[\r\n\t]+/g, " ").slice(0, 160);
      const paragraphs = [
        "Ready for pickup: your maker marked " + part + " as finished.",
        "Reference: " + v.requestId + ".",
        ...(token ? ["View your part: https://emitrun.com/status?r=" + encodeURIComponent(v.requestId) + "&t=" + token] : []),
        "Arrange pickup with your maker. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the maker. Early access pilot. Nothing is charged yet.",
        "EmitRun"
      ];
      const task = sendMail(env, true, {
        to: [req.contact.trim()],
        html: "<h2>On the way</h2><p>Your EmitRun part " + v.requestId + " is ready for pickup or delivery. The maker will contact you. Early access pilot. Nothing is charged yet.</p>",
        subject: "Ready for pickup: your EmitRun part " + v.requestId,
        text: paragraphs.join("\n\n")
      }).catch(() => {});
      if (typeof context.waitUntil === "function") context.waitUntil(task);
      else await task;
    }
    return { ok: true };
  }
  const minutes = minutesFrom(form, action === "update");
  if (minutes === null) return { ok: false, error: "Enter a print time in hours and minutes (0 to 59), up to 720 hours.", status: 400 };
  if (action === "start") {
    await db.prepare("UPDATE job_claims SET started_at = ?3, print_duration_minutes = ?4 WHERE request_id = ?1 AND maker_id = ?2 AND started_at IS NULL AND done_at IS NULL")
      .bind(v.requestId, v.makerId, iso, minutes).run();
    return { ok: true };
  }
  const row = await loadPrintRow(db, v.requestId);
  if (!row || row.maker_id !== v.makerId || !row.started_at || row.done_at) {
    return { ok: false, error: "Time left can only be updated while the part is printing.", status: 409 };
  }
  const current = progressOf(row, now);
  const r = await db.prepare(
    "UPDATE job_claims SET print_adjusted_at = ?3, print_adjusted_percent = ?4, print_adjusted_minutes = ?5 " +
    "WHERE request_id = ?1 AND maker_id = ?2 AND done_at IS NULL AND started_at IS NOT NULL AND COALESCE(print_adjusted_at, '') = ?6"
  ).bind(v.requestId, v.makerId, iso, Math.min(current.exact_percent, 99), minutes, row.print_adjusted_at || "").run();
  if (!Number(r && r.meta && r.meta.changes)) return { ok: false, error: "The job changed. Open your job page again and retry.", status: 409 };
  return { ok: true };
}

export function formatLeft(minutes) {
  const m = Math.max(0, Math.ceil(Number(minutes) || 0));
  const h = Math.floor(m / 60), rest = m % 60;
  return h ? h + " h" + (rest ? " " + rest + " min" : "") : rest + " min";
}

function progressLabel(p) {
  if (p.done_at) return "100% · Ready for pickup";
  if (!p.started_at) return "";
  return "Printing… " + p.percent + "% · " + (p.remaining_minutes > 0 ? "about " + formatLeft(p.remaining_minutes) + " left" : "waiting for the maker to mark it done");
}

export function printControls(req, token, p, error = "") {
  let h = '<link rel="stylesheet" href="/job-status.css?v=3" /><section class="print-maker" id="print-progress"><h2>Print progress</h2>';
  if (error) h += '<p role="alert" class="field-err">' + esc(error) + "</p>";
  if (p.done_at) return h + "<p><strong>100% · Ready for pickup</strong></p></section>";
  const open = (action) => '<form method="post" action="/jobs/claim"><input type="hidden" name="t" value="' + esc(token) + '" /><input type="hidden" name="print_action" value="' + action + '" />';
  const time = (prefix, label, value) => {
    const hours = value == null ? "" : Math.floor(value / 60);
    const mins = value == null ? "" : value % 60;
    return '<fieldset><legend>' + label + '</legend><div class="print-time">' +
      '<label for="' + prefix + '-hours">Hours<input id="' + prefix + '-hours" name="hours" type="number" inputmode="numeric" min="0" max="720" step="1" value="' + hours + '" placeholder="0" /></label>' +
      '<label for="' + prefix + '-minutes">Minutes<input id="' + prefix + '-minutes" name="minutes" type="number" inputmode="numeric" min="0" max="59" step="1" value="' + mins + '" placeholder="0" /></label>' +
      "</div></fieldset>";
  };
  if (!p.started_at) {
    const estimate = estimatedMinutes(req.payload);
    h += open("start") + time("print-start", "Print time", estimate) +
      (estimate != null ? '<p class="field-help">Prefilled from the estimate. Check it against your slicer.</p>' : "") +
      '<button type="submit" class="btn-primary">Start printing</button></form>';
  } else {
    h += "<p><strong>" + esc(progressLabel(p)) + "</strong></p>" +
      '<details><summary>Update time left (optional)</summary>' + open("update") +
      time("print-left", "Time left", p.remaining_minutes) +
      '<button type="submit" class="btn-ghost">Update time left</button></form></details>';
  }
  h += open("done") + '<button type="submit" class="btn-primary">Print finished</button></form>' +
    '<p class="field-help">Next, add a photo of the finished part. Your buyer sees estimated progress.</p></section>';
  return h;
}

export async function modelInfo(env, id, payload, createdAt, now = Date.now()) {
  const f = payload && payload.file;
  if (!f || f.stored !== "r2" || !env.FILES) return null;
  const format = String(f.format || "").toUpperCase();
  if (format !== "STL" && format !== "3MF") return null;
  const key = typeof f.storage_ref === "string" ? f.storage_ref : "";
  if (!key.startsWith("intake/" + id + "/")) return null;
  let uploaded = Date.parse(createdAt || "");
  try {
    const o = await env.DB.prepare("SELECT uploaded_at FROM intake_r2_objects WHERE object_key = ?1").bind(key).first();
    if (o) uploaded = Number(o.uploaded_at);
  } catch (e) {}
  if (!Number.isFinite(uploaded) || now - uploaded >= R2_LIMITS.retentionMs) return null;
  return { key, format };
}
