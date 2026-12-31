// Live status for the buyer's own request. Needs the reference plus its signed token.
// Returns only the status, search stage, the claiming maker's printer model and the estimate. Never contact details or the area.
import { checkStatusToken } from "../_shared/status-link.js";
import { advanceSearches, JOB_LIMITS } from "../_shared/jobs.js";
import { priceEstimate } from "../_shared/estimate.js";
import { requestNeeds, printerById, printerLabel } from "../_shared/printers.js";
import { REQUEST_STATUSES } from "../_shared/agent.js";
import { loadProgress, modelInfo } from "../_shared/print-progress.js";
import { loadPayment, formatPrice, methodLabels } from "../_shared/payments.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
});
const NOT_FOUND = { ok: false, error: "This status link is not valid." };

export async function onRequest(context) {
  const env = context.env || {};
  if (context.request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  const url = new URL(context.request.url);
  const id = (url.searchParams.get("r") || "").trim().toUpperCase();
  const t = url.searchParams.get("t") || "";
  if (!env.DB || !(await checkStatusToken(env, id, t))) return json(NOT_FOUND, 404);
  try {
    const row = await env.DB.prepare("SELECT id, payload_json, created_at FROM submissions WHERE id = ?1 AND role IN ('buyer', 'agent')").bind(id).first();
    if (!row) return json(NOT_FOUND, 404);
    let payload = {};
    try { payload = JSON.parse(row.payload_json); } catch (e) {}
    let status = "received";
    try {
      const s = await env.DB.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(id).first();
      if (s && REQUEST_STATUSES.includes(s.status)) status = s.status;
    } catch (e) {}
    // Secondary trigger if cron is delayed; the independent cron also runs when this page is closed.
    try {
      const due = await env.DB.prepare(
        "SELECT request_id FROM job_searches WHERE request_id = ?1 AND cancelled_at IS NULL AND " +
        "((stage IN (1, 2) AND next_step_at IS NOT NULL AND next_step_at <= ?2) OR (finalized_at IS NULL AND started_at <= ?3))"
      ).bind(id, new Date().toISOString(), new Date(Date.now() - JOB_LIMITS.draftMinutes * 60000).toISOString()).first();
      if (due) {
        await advanceSearches(env, Date.now(), id);
        const updated = await env.DB.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(id).first();
        if (updated && REQUEST_STATUSES.includes(updated.status)) status = updated.status;
      }
    } catch (e) {}
    let searchStage = 1;
    try {
      const js = await env.DB.prepare("SELECT stage, cancelled_at FROM job_searches WHERE request_id = ?1").bind(id).first();
      if (js) {
        if (js.cancelled_at) status = "closed";
        else searchStage = Number(js.stage) || 1;
      }
    } catch (e) {}
    let printer = null;
    try {
      const c = await env.DB.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?1").bind(id).first();
      if (c) {
        status = status === "closed" ? status : "claimed";
        const m = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role = 'maker'").bind(c.maker_id).first();
        let mp = {};
        try { mp = JSON.parse((m && m.payload_json) || "{}"); } catch (e) {}
        const first = Array.isArray(mp.printers) ? printerById(mp.printers[0]) : null;
        printer = first ? printerLabel(first) : (typeof mp.models === "string" && mp.models ? mp.models.slice(0, 60) : null);
      }
    } catch (e) {}
    const needs = requestNeeds(payload);
    const est = priceEstimate({ slug: payload.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: payload.quantity });
    let payment = null;
    let pickup = null;
    if (status === "claimed" || status === "maker_matched") {
      const pay = await loadPayment(env.DB, id);
      if (pay) payment = { price: formatPrice(pay.price_cents, pay.currency), methods: methodLabels(pay.methods), handle: pay.handle || "" };
      try {
        const c = await env.DB.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?1").bind(id).first();
        if (c) {
          const m = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role = 'maker'").bind(c.maker_id).first();
          let mp = {};
          try { mp = JSON.parse((m && m.payload_json) || "{}"); } catch (e) {}
          if (mp.business_name && mp.walk_in_pickup === true) pickup = "Pickup at " + String(mp.business_name).slice(0, 80);
        }
      } catch (e) {}
    }
    let print = null;
    if (status === "claimed" || status === "maker_matched") {
      try {
        const p = await loadProgress(env.DB, id);
        if (p.started_at || p.done_at) {
          const model = await modelInfo(env, id, payload, row.created_at);
          print = { ...p, server_time: new Date().toISOString(), model: model ? model.format : null };
        }
      } catch (e) {}
    }
    return json({ ok: true, reference: id, status, search_stage: searchStage, printer, estimate: { text: est.text, label: est.label }, payment, pickup, print });
  } catch (e) {
    return json({ ok: false, error: "Status is not available right now." }, 503);
  }
}
