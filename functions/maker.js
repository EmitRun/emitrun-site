// Maker control page: /maker?t=<signed token> (no login).
// Lets a maker toggle online/offline (8h auto-expiry) and turn on Web Push phone pop-ups.
import { verifyMakerToken, getMakerPresence, escapeHtml, page } from "./_shared/jobs.js";

const e = escapeHtml;

export async function onRequestGet(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  const t = url.searchParams.get("t") || "";

  // If opened from the installed Home Screen app without ?t=, let client JS jump to the saved maker link.
  if (!t) {
    return page("Maker page",
      '<div id="makerRedirect" class="maker-panel"><p>Open your personal Maker link from your sign-up confirmation or any EmitRun job email. Once opened once on this device, this Home Screen icon opens it automatically.</p></div>' +
      '<script src="/maker.js?v=1" defer></script>');
  }

  const v = env.DB ? await verifyMakerToken(env.JOB_LINK_SECRET, t) : null;
  if (!v) {
    return page("Link not valid", "<p>This Maker link is not valid. Use the link from your sign-up confirmation or any EmitRun job email.</p>", 400);
  }
  const maker = await env.DB.prepare("SELECT id, region, payload_json FROM submissions WHERE id = ?1 AND role = 'maker'").bind(v.makerId).first().catch(() => null);
  if (!maker) {
    return page("Link not valid", "<p>This Maker link is not valid.</p>", 404);
  }
  let payload = {};
  try { payload = JSON.parse(maker.payload_json || "{}"); } catch (err) {}
  const presence = await getMakerPresence(env.DB, maker.id);
  const pushCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM maker_push_subs WHERE maker_id = ?1").bind(maker.id).first().catch(() => ({ n: 0 }));

  const body =
    '<div class="maker-panel" id="makerApp" data-token="' + e(t) + '" data-online="' + (presence.online ? "1" : "0") +
    '" data-until="' + e(presence.onlineUntil || "") + '" data-push="' + (Number(pushCount && pushCount.n) > 0 ? "1" : "0") +
    '" data-vapid="' + e(env.VAPID_PUBLIC_KEY || "") + '">' +
      '<p><strong>Reference:</strong> ' + e(maker.id) +
      '<br><strong>Area:</strong> ' + e(maker.region || "") +
      '<br><strong>Printers:</strong> ' + e(payload.models || "Not listed") + '</p>' +
      '<section class="maker-card"><h2>1. Online switch</h2>' +
        '<p id="mkOnlineText">' + (presence.online ? "You are online for nearby job alerts." : "You are offline. Switch on when you are free to print.") + '</p>' +
        '<button type="button" id="mkOnlineBtn" class="btn-primary">' + (presence.online ? "Go offline" : "I\'m online (8 hours)") + '</button>' +
        '<p class="field-help">Online turns off automatically after 8 hours so you are not pinged while asleep. While offline, you only get fallback emails if nobody online takes a job.</p>' +
      '</section>' +
      '<section class="maker-card"><h2>2. Instant phone pop-ups</h2>' +
        '<p id="mkPushText">Turn on notifications so nearby jobs pop up on your phone with sound. Tap the pop-up to accept.</p>' +
        '<button type="button" id="mkPushBtn" class="btn-primary">Turn on phone pop-ups</button>' +
        '<p id="mkMsg" class="field-help" role="status" aria-live="polite"></p>' +
      '</section>' +
      '<section class="maker-card"><h2>Add to your phone Home Screen</h2>' +
        '<p><strong>iPhone (iOS 16.4+):</strong> open this page in Safari, tap the <strong>Share</strong> button, tap <strong>Add to Home Screen</strong>, then open EmitRun from your Home Screen and tap <strong>Turn on phone pop-ups</strong>.</p>' +
        '<p><strong>Android (Chrome):</strong> tap <strong>Turn on phone pop-ups</strong> above. You can also tap Chrome&rsquo;s menu and choose <strong>Add to Home screen</strong> or <strong>Install app</strong>.</p>' +
      '</section>' +
    '</div>' +
    '<link rel="stylesheet" href="/job-status.css?v=2" /><script src="/maker.js?v=1" defer></script>';
  return page("Maker alerts", body);
}
