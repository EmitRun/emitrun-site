// "I'll take it" link from a job-alert email or push notification.
// GET shows the job and a confirm button (so mail scanners cannot claim).
// POST claims the job once. Buyer contact is ONLY shown after BOTH the buyer submits AND this maker claims.
import { verifyToken, claimState, claimJob, roughArea, modelLinks, escapeHtml, page } from "../_shared/jobs.js";

const e = escapeHtml;

function summary(req) {
  const p = req.payload || {};
  const links = modelLinks(p);
  let h = "<p><strong>Part:</strong> " + e(p.project || p.part_description || "Requested part") +
    "<br><strong>Rough area:</strong> " + e(roughArea(req.region)) + "<br><strong>Reference:</strong> " + e(req.id) + "</p>";
  if (links.partPage) h += '<p><a href="' + e(links.partPage) + '">Part page</a></p>';
  if (links.printables) h += '<p><a href="' + e(links.printables) + '">Matched model on Printables</a>. On that page, pick the file and choose &ldquo;Open in Bambu Studio&rdquo; (Printables may ask you to log in), or download the file and open it in Bambu Studio.</p>';
  else if (links.otherModel) h += '<p><a href="' + e(links.otherModel) + '">Model link</a></p>';
  return h;
}

function won(req) {
  return "<p>You took this job. Thank you!</p>" + summary(req) +
    "<p><strong>Buyer area:</strong> " + e(req.region || "") + "<br><strong>Buyer contact:</strong> " + e(req.contact || "none provided") + "</p>" +
    "<p>Please contact the buyer to arrange pickup or delivery. This is an unpaid early-access request: agree any price directly with the buyer. EmitRun charges nothing.</p>";
}

function reserved(req) {
  return "<p>You reserved this job! Thank you.</p>" + summary(req) +
    "<p>The buyer is still finishing their request. As soon as they submit, we will email you their contact so you can arrange pickup or delivery.</p>" +
    "<p>If they do not finish within 10 minutes, the request is cancelled automatically.</p>";
}

const MESSAGES = {
  taken: ["Already taken", "<p>Another maker already took this job. Thanks for offering!</p>"],
  cancelled: ["No longer needed", "<p>This request is no longer needed because the buyer did not finish submitting it. Thanks for checking!</p>"],
  closed: ["Request closed", "<p>This request is closed.</p>"],
  missing: ["Link not valid", "<p>This link is not valid or has expired.</p>"]
};

async function tokenFrom(request) {
  const url = new URL(request.url);
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    return form ? String(form.get("t") || "") : "";
  }
  return url.searchParams.get("t") || "";
}

async function handle(context) {
  const env = context.env || {};
  const t = await tokenFrom(context.request);
  const v = env.DB ? await verifyToken(env.JOB_LINK_SECRET, t, "claim") : null;
  if (!v) return page("Link not valid", MESSAGES.missing[1], 400);
  let r;
  try {
    r = context.request.method === "POST" ? await claimJob(env, v.requestId, v.makerId) : await claimState(env, v.requestId, v.makerId);
  } catch (err) {
    return page("Not available", "<p>Jobs are not available right now. Please try again later.</p>", 503);
  }
  if (r.state === "won" || r.state === "mine") return page("You took this job", won(r.req));
  if (r.state === "reserved") return page("Job reserved", reserved(r.req));
  if (r.state === "open") {
    return page("Take this job?", summary(r.req) +
      "<p>The first maker to accept gets the job. After you accept (and the buyer finishes submitting), you receive the buyer's contact to arrange pickup or delivery.</p>" +
      '<form method="post" action="/jobs/claim"><input type="hidden" name="t" value="' + e(t) + '" /><button type="submit" class="btn-primary">I\'ll take it</button></form>');
  }
  const m = MESSAGES[r.state] || MESSAGES.missing;
  return page(m[0], m[1], r.state === "missing" ? 404 : 200);
}

export const onRequestGet = handle;
export const onRequestPost = handle;
