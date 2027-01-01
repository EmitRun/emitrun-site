// "I'll take it" link from a job-alert email or push notification.
// GET shows the job and a confirm button (so mail scanners cannot claim).
// POST claims the job once. Buyer contact is ONLY shown after BOTH the buyer submits AND this maker claims.
import { changePrint, loadProgress, printControls } from "../_shared/print-progress.js";
import { verifyToken, claimState, claimJob, roughArea, modelLinks, escapeHtml, page } from "../_shared/jobs.js";
import { PAYMENT_METHODS, defaultPriceUsd, savePayment, loadPayment, formatPrice, methodLabels } from "../_shared/payments.js";
import { materialSummary, logMaterialChange, MATERIALS } from "../_shared/materials.js";

import { homePrintOnlyPayload, printYourself } from "../_shared/parts-catalog.js";
const e = escapeHtml;

function summary(req) {
  const p = req.payload || {};
  const links = modelLinks(p);
  let h = "<p><strong>Part:</strong> " + e(p.project || p.part_description || "Requested part") +
    "<br><strong>Rough area:</strong> " + e(roughArea(req.region)) + "<br><strong>Reference:</strong> " + e(req.id) + "</p>";
  if (p.mesh && Array.isArray(p.mesh.size_mm)) h += "<p><strong>Measured file:</strong> " + e(p.mesh.size_mm.join(" × ")) + " mm<br><strong>Estimated material:</strong> " + e(String(p.mesh.grams)) + " g PLA per part" + (p.mesh.watertight ? "" : "<br>The mesh may not be closed and may need repair.") + "</p>";
  const mats = materialSummary(p);
  if (mats.length) h += "<p><strong>Inferred material:</strong> " + e(mats.join("; ")) + "<br>Guidance, not a guarantee. Confirm this material or suggest another before printing. The estimate is not the final price.</p>";
  if (links.partPage) h += '<p><a href="' + e(links.partPage) + '">Part page</a></p>';
  if (links.printables) h += '<p><a href="' + e(links.printables) + '">Matched model on Printables</a>. On that page, pick the file and choose &ldquo;Open in Bambu Studio&rdquo; (Printables may ask you to log in), or download the file and open it in Bambu Studio.</p>';
  else if (links.otherModel) h += '<p><a href="' + e(links.otherModel) + '">Model link</a></p>';
  return h;
}


function materialChoiceHtml(req) {
  const parts = req && req.payload && Array.isArray(req.payload.parts) ? req.payload.parts : [];
  const current = (parts[0] && parts[0].material) || (req && req.payload && req.payload.material) || "";
  if (!current) return "";
  const options = Object.keys(MATERIALS).map((name) =>
    '<option value="' + e(name) + '"' + (name === current ? " selected" : "") + ">" + e(name) + "</option>"
  ).join("");
  return '<p><label for="material"><strong>Material</strong></label><br>' +
    '<select id="material" name="material">' + options + "</select></p>" +
    '<p class="field-help">Confirm the inferred material, or suggest another before printing.</p>';
}

function priceForm(req, token, pay, error) {
  const price = pay ? (pay.price_cents / 100).toFixed(2) : defaultPriceUsd(req.payload).toFixed(2);
  const chosen = new Set(pay ? pay.methods : ["cash"]);
  const boxes = PAYMENT_METHODS.map(([id, label]) =>
    '<label class="pill-check"><input type="checkbox" name="methods" value="' + id + '"' + (chosen.has(id) ? " checked" : "") + " /><span>" + label + "</span></label>"
  ).join("");
  return (error ? '<p class="field-err">' + e(error) + "</p>" : "") +
    '<form method="post" action="/jobs/claim">' +
    '<input type="hidden" name="t" value="' + e(token) + '" />' +
    '<p><label for="price"><strong>Final price (USD)</strong></label><br>' +
    '<input id="price" name="price" inputmode="decimal" maxlength="8" value="' + e(price) + '" required /></p>' +
    '<p class="field-help">Prefilled from the estimate. Change it if you and the buyer agree a different price.</p>' +
    materialChoiceHtml(req) +
    '<fieldset><legend>How the buyer can pay you</legend><div class="pill-checks">' + boxes + "</div></fieldset>" +
    '<p><label for="handle">Payment handle or note, shown only to this buyer</label><br>' +
    '<input id="handle" name="handle" maxlength="80" value="' + e(pay ? pay.handle : "") + '" placeholder="For example a Venmo or PayPal name" /></p>' +
    '<p>The buyer pays you directly at handover. EmitRun never holds or processes the money.</p>' +
    '<button type="submit" class="btn-primary">I\'ll take it</button></form>';
}

function termsHtml(pay) {
  if (!pay) return "<p>Confirm the final price and how the buyer can pay you, so they can see it.</p>";
  let h = "<p><strong>Final price:</strong> " + e(formatPrice(pay.price_cents, pay.currency)) +
    "<br><strong>Payment:</strong> " + e(methodLabels(pay.methods).join(", ") || "not set") + "</p>";
  if (pay.handle) h += "<p><strong>Your payment details for this buyer:</strong> " + e(pay.handle) + "</p>";
  h += "<p>The buyer sees the full price upfront. EmitRun takes a platform fee and the rest goes to you. During the invite-only pilot nothing is charged yet.</p>";
  return h;
}

function won(req, pay) {
  return "<p>You took this job. Thank you!</p>" + summary(req) +
    "<p><strong>Buyer area:</strong> " + e(req.region || "") + "<br><strong>Buyer contact:</strong> " + e(req.contact || "none provided") + "</p>" +
    "<p>Please contact the buyer to arrange Pickup or Delivery.</p>" + termsHtml(pay);
}

function reserved(req, pay) {
  return "<p>You reserved this job! Thank you.</p>" + summary(req) +
    "<p>The buyer is still finishing their request. As soon as they submit, we will email you their contact so you can arrange Pickup or Delivery.</p>" +
    "<p>If they do not finish within 10 minutes, the request is cancelled automatically.</p>" + termsHtml(pay);
}

async function rememberMaterial(db, req, form, actor) {
  if (!form || !req) return;
  const chosen = String(form.get("material") || "");
  if (!MATERIALS[chosen]) return;
  const parts = req.payload && Array.isArray(req.payload.parts) ? req.payload.parts : [];
  const first = parts[0] || {};
  const inferred = first.material || (req.payload && req.payload.material) || "";
  if (chosen === inferred) {
    await logMaterialChange(db, {
      request_id: req.id, part_label: first.label || "", inferred_material: inferred,
      chosen_material: chosen, inference_source: first.material_recommendation && first.material_recommendation.inference_source, actor
    });
    return;
  }
  await logMaterialChange(db, {
    request_id: req.id, part_label: first.label || "", inferred_material: inferred,
    chosen_material: chosen, inference_source: first.material_recommendation && first.material_recommendation.inference_source, actor
  });
}

const MESSAGES = {
  taken: ["Already taken", "<p>Another maker already took this job. Thanks for offering!</p>"],
  cancelled: ["No longer needed", "<p>This request is no longer needed because the buyer did not finish submitting it. Thanks for checking!</p>"],
  closed: ["Request closed", "<p>This request is closed.</p>"],
  missing: ["Link not valid", "<p>This link is not valid or has expired.</p>"]
};

async function readPost(request) {
  if (request.method !== "POST") return { token: new URL(request.url).searchParams.get("t") || "", form: null };
  const form = await request.formData().catch(() => null);
  return { token: form ? String(form.get("t") || "") : "", form };
}

async function handle(context) {
  const env = context.env || {};
  const posted = await readPost(context.request);
  const t = posted.token;
  const v = env.DB ? await verifyToken(env.JOB_LINK_SECRET, t, "claim") : null;
  if (!v) return page("Link not valid", MESSAGES.missing[1], 400);
  if (context.request.method === "POST" && posted.form && posted.form.has("print_action")) {
    try {
      const state = await claimState(env, v.requestId, v.makerId);
      if (state.state !== "mine") {
        const m = MESSAGES[state.state];
        return page(m ? m[0] : "Not available", m ? m[1] : "<p>You can update print progress after you take this submitted job.</p>", 409);
      }
      const changed = await changePrint(context, v, state.req, posted.form);
      if (!changed.ok) {
        return page("Print progress", printControls(state.req, t, await loadProgress(env.DB, v.requestId), changed.error), changed.status);
      }
      return new Response(null, { status: 303, headers: { Location: "/jobs/claim?t=" + encodeURIComponent(t) + "#print-progress", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    } catch (err) {
      return page("Not available", "<p>Print progress is not available right now. Please try again later.</p>", 503);
    }
  }
  let r;
  try {
    r = context.request.method === "POST" ? await claimJob(env, v.requestId, v.makerId) : await claimState(env, v.requestId, v.makerId);
  } catch (err) {
    return page("Not available", "<p>Jobs are not available right now. Please try again later.</p>", 503);
  }
  const restricted = r && r.state === "open" ? printYourself(homePrintOnlyPayload(r.req && r.req.payload)) : null;
  if (restricted) return page("Print it yourself", "<p>" + e(restricted.message) + '</p><p><a class="btn-primary" style="background:#F6821F;color:#06060E" href="' + e(restricted.print_yourself_url) + '" target="_blank" rel="noopener">Print it yourself</a></p>', 422);
  const envDb = env.DB;
  if (context.request.method === "POST" && posted.form && (r.state === "open" || r.state === "won" || r.state === "mine" || r.state === "reserved")) {
    if (r.state === "open") {
      const methods = posted.form.getAll("methods");
      const saved = await savePayment(envDb, v.requestId, v.makerId, {
        price: posted.form.get("price") || defaultPriceUsd(r.req.payload).toFixed(2),
        methods: methods.length ? methods : ["cash"],
        handle: posted.form.get("handle")
      });
      if (!saved.ok) {
        return page("Take this job?", summary(r.req) + priceForm(r.req, t, null, saved.error), 400);
      }
      await rememberMaterial(envDb, r.req, posted.form, "maker");
      r = await claimJob(env, v.requestId, v.makerId);
      if (r.state !== "won" && r.state !== "mine" && r.state !== "reserved") {
        try { await envDb.prepare("DELETE FROM job_payments WHERE request_id = ?1 AND maker_id = ?2").bind(v.requestId, v.makerId).run(); } catch (e) {}
      }
    } else {
      const laterMethods = posted.form.getAll("methods");
      const saved = await savePayment(envDb, v.requestId, v.makerId, {
        price: posted.form.get("price") || defaultPriceUsd(r.req.payload).toFixed(2),
        methods: laterMethods.length ? laterMethods : ["cash"],
        handle: posted.form.get("handle")
      });
      if (!saved.ok) return page("Payment details", "<p>" + e(saved.error) + "</p>", 400);
      await rememberMaterial(envDb, r.req, posted.form, "maker");
    }
  }
  const pay = (r.state === "won" || r.state === "mine" || r.state === "reserved") ? await loadPayment(envDb, v.requestId) : null;
  if (r.state === "won" || r.state === "mine") {
    const edit = pay ? "" : priceForm(r.req, t, null, "");
    let controls = "";
    try { controls = printControls(r.req, t, await loadProgress(env.DB, v.requestId)); } catch (err) {}
    return page("You took this job", won(r.req, pay) + controls + edit);
  }
  if (r.state === "reserved") return page("Job reserved", reserved(r.req, pay));
  if (r.state === "open") {
    return page("Take this job?", summary(r.req) +
      "<p>The first maker to accept gets the job. After you accept (and the buyer finishes submitting), you receive the buyer's contact to arrange Pickup or Delivery.</p>" +
      priceForm(r.req, t, null, ""));
  }
  const m = MESSAGES[r.state] || MESSAGES.missing;
  return page(m[0], m[1], r.state === "missing" ? 404 : 200);
}

export const onRequestGet = handle;
export const onRequestPost = handle;
