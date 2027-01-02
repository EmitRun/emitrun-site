import { opsMetrics, jobsCsv } from "./_shared/fulfilment.js";
import { page, escapeHtml } from "./_shared/jobs.js";
import { dispatchStep } from "./_shared/jobs.js";
import { offerJobToMaker } from "./_shared/fulfilment.js";
import { safeEqual } from "./_shared/hash.js";

const e = escapeHtml;

function adminToken(env, request) {
  if (!env || !env.ADMIN_TOKEN) return false;
  const url = new URL(request.url);
  const header = request.headers.get("X-Admin-Token") || "";
  const auth = request.headers.get("Authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const query = url.searchParams.get("token") || "";
  const cookie = /(?:^|;\s*)er_ops=([^;]+)/.exec(request.headers.get("Cookie") || "");
  const given = header || bearer || query || (cookie ? decodeURIComponent(cookie[1]) : "");
  return Boolean(given) && safeEqual(given, env.ADMIN_TOKEN);
}

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

function isPreview(request) {
  const host = new URL(request.url).hostname.toLowerCase();
  if (!host.endsWith(".pages.dev") || host === "emitrun.pages.dev") return false;
  if (/^[0-9a-f]{8}\.emitrun\.pages\.dev$/.test(host)) return false;
  return true;
}

function demoMetrics() {
  return {
    demo: true,
    label: "DEMO DATA — preview only, not production",
    requests: 12,
    fulfilled: 7,
    pct_fulfilled: 58.3,
    median_hours_to_acceptance: 3.5,
    median_pct_error_final_vs_system: 8.2,
    median_pct_error_final_vs_maker: 4.1,
    reprint_rate: 8.3,
    repeat_buyer_pct: 14.3,
    makers_by_region: { "Rotterdam (NL)": 3, "Austin 787 (US)": 2 },
    requests_by_region: { "Rotterdam": 5, "Austin 78701": 4, "Berlin 10115": 3 },
    jobs: []
  };
}

export async function onRequest(context) {
  const env = context.env || {};
  const request = context.request;
  if (!adminToken(env, request)) return notFound();

  const url = new URL(request.url);
  if (url.searchParams.get("export") === "csv") {
    let metrics;
    try { metrics = await opsMetrics(env.DB); } catch (e) { metrics = { jobs: [] }; }
    return new Response(jobsCsv(metrics.jobs || []), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
    });
  }

  if (request.method === "POST") {
    const form = await request.formData();
    const action = String(form.get("action") || "");
    if (action === "approve") {
      const makerId = String(form.get("maker_id") || "");
      await env.DB.prepare("UPDATE maker_profiles SET status = 'approved', updated_at = ?2 WHERE maker_id = ?1")
        .bind(makerId, new Date().toISOString()).run().catch(() => {});
    }
    if (action === "route") {
      const requestId = String(form.get("request_id") || "");
      const makerId = String(form.get("maker_id") || "");
      const sub = await env.DB.prepare("SELECT payload_json, region, contact FROM submissions WHERE id = ?1").bind(requestId).first().catch(() => null);
      if (sub) {
        let payload = {};
        try { payload = JSON.parse(sub.payload_json || "{}"); } catch (err) {}
        await offerJobToMaker(env.DB, requestId, makerId);
        await dispatchStep(env, { id: requestId, payload, area: sub.region, contact: sub.contact, photo: null, stage: 1, onlyMakers: [makerId] });
      }
    }
    return new Response(null, { status: 302, headers: { Location: "/ops?token=" + encodeURIComponent(url.searchParams.get("token") || ""), "Cache-Control": "no-store" } });
  }

  let metrics;
  try { metrics = env.DB ? await opsMetrics(env.DB) : demoMetrics(); } catch (e) { metrics = { requests: 0, jobs: [], makers_by_region: {}, requests_by_region: {} }; }
  const useDemo = isPreview(request) && url.searchParams.get("demo") === "1";
  if (useDemo) metrics = demoMetrics();

  let pending = [];
  try { pending = ((await env.DB.prepare("SELECT maker_id, handle, coarse_region, country, status FROM maker_profiles WHERE status = 'pending' LIMIT 50").bind().all()).results) || []; } catch (e) {}

  const token = url.searchParams.get("token") || "";
  const row = (k, v) => "<tr><th>" + e(k) + "</th><td>" + e(v == null ? "—" : v) + "</td></tr>";
  let html = "";
  if (metrics.demo) html += '<p class="legal-banner"><strong>' + e(metrics.label) + "</strong></p>";
  html += "<table>" +
    row("% requests fulfilled", metrics.pct_fulfilled) +
    row("Median time to maker acceptance (hours)", metrics.median_hours_to_acceptance) +
    row("Median % error, final vs system estimate", metrics.median_pct_error_final_vs_system) +
    row("Median % error, final vs maker estimate", metrics.median_pct_error_final_vs_maker) +
    row("Reprint rate %", metrics.reprint_rate) +
    row("Repeat-buyer %", metrics.repeat_buyer_pct) +
    "</table>";
  html += "<h2>Makers by region</h2><ul>" + Object.entries(metrics.makers_by_region || {}).map(([k, v]) => "<li>" + e(k) + ": " + e(v) + "</li>").join("") + "</ul>";
  html += "<h2>Requests by region</h2><ul>" + Object.entries(metrics.requests_by_region || {}).map(([k, v]) => "<li>" + e(k) + ": " + e(v) + "</li>").join("") + "</ul>";
  html += '<p><a href="/ops?export=csv&token=' + e(token) + '">Download job dataset CSV</a></p>';
  if (isPreview(request)) html += '<p><a href="/ops?demo=1&token=' + e(token) + '">Show labelled preview demo numbers</a></p>';
  html += "<h2>Approve makers</h2>";
  if (!pending.length) html += "<p>No makers waiting for approval.</p>";
  for (const m of pending) {
    html += '<form method="post" action="/ops?token=' + e(token) + '"><input type="hidden" name="action" value="approve" /><input type="hidden" name="maker_id" value="' + e(m.maker_id) + '" /><p>' + e(m.handle) + " · " + e(m.coarse_region) + " · " + e(m.maker_id) + ' <button type="submit">Approve</button></p></form>';
  }
  html += "<h2>Route a request to a maker</h2>" +
    '<form method="post" action="/ops?token=' + e(token) + '"><input type="hidden" name="action" value="route" />' +
    '<p><label>Request id <input name="request_id" required /></label></p>' +
    '<p><label>Maker id <input name="maker_id" required /></label></p>' +
    '<button type="submit">Route</button></form>';
  html += "<h2>Job dataset</h2><p>" + e(String((metrics.jobs || []).length)) + " jobs.</p>";
  const headers = { "Set-Cookie": "er_ops=" + encodeURIComponent(token || env.ADMIN_TOKEN) + "; Path=/ops; HttpOnly; Secure; SameSite=Lax" };
  const res = page("Ops", html);
  const out = new Response(res.body, res);
  if (token) out.headers.append("Set-Cookie", headers["Set-Cookie"]);
  return out;
}
