import { loadPassport, fitToken } from "./_shared/fulfilment.js";
import { safeEqual } from "./_shared/hash.js";
import { page, escapeHtml } from "./_shared/jobs.js";
import { originOk } from "./_shared/maker-auth.js";

const e = escapeHtml;

async function tokenOk(env, passportId, token) {
  const want = await fitToken(env, passportId);
  if (!want || !token) return false;
  return safeEqual(want, token);
}

export async function onRequest(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  const id = (url.searchParams.get("p") || "").toUpperCase();
  const token = url.searchParams.get("t") || "";
  if (!/^ER-PART-[A-Z0-9-]{4,64}$/.test(id) || !env.DB) {
    return page("Link not valid", "<p>This fit-confirmation link is not valid.</p>", 404);
  }
  const loaded = await loadPassport(env.DB, id);
  if (!loaded || !(await tokenOk(env, id, token))) {
    return page("Link not valid", "<p>This fit-confirmation link is not valid.</p>", 404);
  }
  if (context.request.method === "GET") {
    const body =
      "<p>Tell us whether this part fits. If it does not fit as specified, you can request a reprint within 14 days. Include photos when you report a fit problem.</p>" +
      '<form method="post" action="/fit?p=' + e(id) + "&t=" + e(token) + '">' +
      '<p><label><input type="radio" name="fit" value="yes" required /> Yes, it fits</label></p>' +
      '<p><label><input type="radio" name="fit" value="no" /> No, it does not fit</label></p>' +
      '<p><label><input type="radio" name="fit" value="reprint" /> Request a reprint</label></p>' +
      '<p><label for="reason">If it does not fit, say why</label><br><input id="reason" name="reason" maxlength="300" /></p>' +
      '<button type="submit" class="btn-primary">Send</button></form>' +
      "<p>During the pilot nothing is charged. The maker reprints free of charge when the Terms reprint rule applies.</p>";
    return page("Confirm fit", body);
  }
  if (context.request.method !== "POST") return page("Method not allowed", "<p>Use GET or POST.</p>", 405);
  if (!originOk(context.request) && context.request.headers.get("Origin")) {
    return page("Could not save", "<p>Invalid origin.</p>", 403);
  }
  const form = await context.request.formData();
  const fit = String(form.get("fit") || "");
  if (!["yes", "no", "reprint"].includes(fit)) return page("Could not save", "<p>Choose whether the part fits.</p>", 400);
  const reason = String(form.get("reason") || "").slice(0, 300);
  const now = new Date().toISOString();
  const reprint = fit === "reprint" || fit === "no" ? 1 : 0;
  await env.DB.prepare(
    "UPDATE fulfilment_jobs SET buyer_fit_confirmed = ?2, reprint_required = ?3, reprint_reason = ?4, updated_at = ?5 WHERE job_id = ?1"
  ).bind(loaded.job.job_id, fit, reprint, reprint ? (reason || "Buyer reported a fit problem") : null, now).run();
  return page("Thank you", "<p>Your fit confirmation was saved. " + (reprint ? "A reprint request was recorded. The 14-day reprint rule in the Terms applies when you provided the correct dimensions or photo and report with photos." : "Thank you for confirming.") + "</p><p><a href=\"/p/" + e(id) + "\">View the part passport</a></p>");
}
