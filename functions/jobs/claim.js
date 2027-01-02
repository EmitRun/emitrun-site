// "I'll take it" link from a job-alert email or push notification.
// GET shows the job and a confirm button (so mail scanners cannot claim).
// POST claims the job once. Buyer contact is ONLY shown after BOTH the buyer submits AND this maker claims.
import { changePrint, loadProgress, printControls } from "../_shared/print-progress.js";
import { verifyToken, claimState, claimJob, roughArea, escapeHtml, page } from "../_shared/jobs.js";
import { humanPartName, jobFacts, jobFile } from "../_shared/job-file.js";
import { aiDesignEnabled } from "../_shared/ai-design.js";
import { PAYMENT_METHODS, defaultPriceUsd, savePayment, loadPayment, formatPrice, methodLabels } from "../_shared/payments.js";
import { materialSummary, logMaterialChange, MATERIALS } from "../_shared/materials.js";

import { homePrintOnlyPayload, printYourself } from "../_shared/parts-catalog.js";
const e = escapeHtml;

function steps(now) {
  const labels = ["Accept", "Print", "Photo", "Handoff", "Done"];
  return '<ol class="job-steps" aria-label="Job progress">' + labels.map((label, i) =>
    '<li class="' + (i < now ? "is-done" : i === now ? "is-now" : "") + '"><span class="visually-hidden">' + label + "</span></li>"
  ).join("") + "</ol>";
}

function partVisual(file, name) {
  if (file.photoUrl) return '<img class="job-photo" src="' + e(file.photoUrl) + '" alt="Buyer photo" />';
  if (file.thumbUrl) return '<img class="job-photo" src="' + e(file.thumbUrl) + '" alt="' + e(name) + '" />';
  return '<div class="job-photo job-photo-fallback">' + e(name) + "</div>";
}

function summary(req, token, step) {
  const p = req.payload || {};
  const file = jobFile(p, { claimToken: token });
  const facts = jobFacts(p);
  let h = '<link rel="stylesheet" href="/job-flow.css?v=2" /><div class="job-card">' + steps(step || 0);
  h += partVisual(file, facts.name);
  h += "<p class=\"job-earn\"><strong>" + e(facts.pay) + "</strong></p>";
  h += "<p class=\"job-meta\">" + e(roughArea(req.region)) + " · " + e(facts.meta) + "</p>";
  h += "<p>" + e(facts.name) + "</p>";
  h += "<p>" + e(file.summary) + "</p>";
  if (file.partPage) h += '<p><a href="' + e(file.partPage) + '">Part page</a></p>';
  if (file.printables) h += '<p><a href="' + e(file.printables) + '">Matched model on Printables</a>. On that page, pick the file and choose &ldquo;Open in Bambu Studio&rdquo;, or download the file and open it in Bambu Studio.</p>';
  if (step && file.photoUrl) {
    h += '<p class="job-toggle"><button type="button" class="btn-ghost" data-show="photo">Buyer photo</button> <button type="button" class="btn-ghost" data-show="file">Print file</button></p>';
    h += '<div class="job-file-preview" hidden>' + (file.pending ? '<div class="job-photo job-photo-fallback">Print file coming</div>' : '<img class="job-photo" src="' + e(file.thumbUrl || file.photoUrl) + '" alt="Print file preview" />') + "</div>";
    h += '<script src="/job-preview.js?v=1" defer></script>';
  }
  if (step && file.download) h += '<p><a class="btn-primary job-primary" href="' + e(file.download) + '">' + e(file.downloadLabel || "Download print file") + "</a></p>";
  else if (step && file.pending) h += "<p>Print file coming: we're preparing it. We'll email you when it is ready.</p>";
  h += "</div>";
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
    '<button type="submit" class="btn-primary job-primary">Accept</button></form>';
}

function termsHtml(pay) {
  if (!pay) return "<p>Confirm the final price and how the buyer can pay you, so they can see it.</p>";
  let h = "<p><strong>Final price:</strong> " + e(formatPrice(pay.price_cents, pay.currency)) +
    "<br><strong>Payment:</strong> " + e(methodLabels(pay.methods).join(", ") || "not set") + "</p>";
  if (pay.handle) h += "<p><strong>Your payment details for this buyer:</strong> " + e(pay.handle) + "</p>";
  h += "<p>The buyer sees the full price upfront. EmitRun takes a platform fee and the rest goes to you. Early access pilot. Nothing is charged yet.</p>";
  return h;
}

function won(req, pay, token) {
  return "<p>You took this job. Thank you!</p>" + summary(req, token, 1) +
    "<p><strong>Buyer area:</strong> " + e(req.region || "") + "<br><strong>Buyer contact:</strong> " + e(req.contact || "none provided") + "</p>" +
    "<p>Please contact the buyer to arrange Pickup or Delivery.</p>" + termsHtml(pay);
}

function reserved(req, pay, token) {
  return "<p>You reserved this job! Thank you.</p>" + summary(req, token, 1) +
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
        return page("Take this job?", summary(r.req, t, 0) + priceForm(r.req, t, null, saved.error), 400);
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
    const ai = aiDesignEnabled(env, context.request) ? '<p><button type="button" class="btn-ghost" id="aiDesignBtn" data-claim="' + e(t) + '">Let AI design it</button></p><p class="job-note" id="aiDesignMsg"></p><script src="/ai-design.js?v=1" defer></script>' : "";
    return page("You took this job", won(r.req, pay, t) + controls + ai + edit);
  }
  if (r.state === "reserved") return page("Job reserved", reserved(r.req, pay, t));
  if (r.state === "open") {
    return page("Take this job?", summary(r.req, t, 0) +
      "<p>First maker to accept gets the job. After you accept, and the buyer finishes, you get their contact for pickup or delivery.</p>" +
      priceForm(r.req, t, null, ""));
  }
  const m = MESSAGES[r.state] || MESSAGES.missing;
  return page(m[0], m[1], r.state === "missing" ? 404 : 200);
}

export const onRequestGet = handle;
export const onRequestPost = handle;
