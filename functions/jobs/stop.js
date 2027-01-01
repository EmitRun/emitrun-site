// "Stop job emails" link from a job-alert email. GET shows a confirm button; POST (including one-click unsubscribe) opts the maker out.
import { verifyToken, stopJobEmails, escapeHtml, page } from "../_shared/jobs.js";

async function handle(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  let t = url.searchParams.get("t") || "";
  if (context.request.method === "POST" && !t) {
    const form = await context.request.formData().catch(() => null);
    t = form ? String(form.get("t") || "") : "";
  }
  const v = env.DB ? await verifyToken(env.JOB_LINK_SECRET, t, "stop") : null;
  if (!v) return page("Link not valid", "<p>This link is not valid. Email <!--email_off-->hello@emitrun.com<!--/email_off--> to stop job emails.</p>", 400);
  if (context.request.method === "GET") {
    return page("Stop job emails?", '<p>Stop receiving &ldquo;New job near you&rdquo; emails from EmitRun?</p>' +
      '<form method="post" action="/jobs/stop?t=' + encodeURIComponent(t) + '"><button type="submit" class="btn-primary">Stop job emails</button></form>');
  }
  const ok = await stopJobEmails(env, v.makerId);
  return ok
    ? page("Job emails stopped", "<p>You will not receive job emails from EmitRun anymore.</p>")
    : page("Not available", "<p>Could not save this right now. Please try again later or email <!--email_off-->hello@emitrun.com<!--/email_off-->.</p>", 503);
}

export const onRequestGet = handle;
export const onRequestPost = handle;
