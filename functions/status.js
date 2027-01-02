// Shareable live status page: /status?r=ER-BUY-XXXXXXXX&t=<signed token>
import { checkStatusToken } from "./_shared/status-link.js";
import { page, escapeHtml } from "./_shared/jobs.js";

export async function onRequestGet(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  const id = (url.searchParams.get("r") || "").trim().toUpperCase();
  const t = url.searchParams.get("t") || "";
  if (!(await checkStatusToken(env, id, t))) {
    return page("Status link not valid", "<p>This status link is not valid. Use the link shown after you sent your request, or email <!--email_off-->hello@emitrun.com<!--/email_off--> with your reference.</p>", 404);
  }
  const body = '<div class="job-live" id="jobLive" data-ref="' + escapeHtml(id) + '" data-token="' + escapeHtml(t) + '"></div>' +
    '<noscript><p>Turn on JavaScript to see live updates, or check your email. Your reference is ' + escapeHtml(id) + '.</p></noscript>' +
    '<link rel="stylesheet" href="/job-status.css?v=3" /><link rel="stylesheet" href="/job-flow.css?v=1" /><script src="/job-status.js?v=4" defer></script>';
  return page("Your part request", body);
}
