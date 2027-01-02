// Labelled preview screens for the maker and buyer job flow. Preview hosts only.
import { isPreviewHost } from "../_shared/printer-fleet.js";
import { jobEmail, page, escapeHtml } from "../_shared/jobs.js";

const e = escapeHtml;

function steps(now) {
  const labels = ["Accept", "Print", "Photo", "Handoff", "Done"];
  return '<ol class="job-steps">' + labels.map((label, i) => '<li class="' + (i < now ? "is-done" : i === now ? "is-now" : "") + '">' + label + "</li>").join("") + "</ol>";
}

function card(title, body, step) {
  return '<link rel="stylesheet" href="/job-flow.css?v=1" /><div class="job-card">' + steps(step) + "<h2>" + e(title) + "</h2>" + body + "</div>";
}

const SCREENS = {
  accept: () => card("Orange plastic figurine", '<div class="job-photo" style="height:160px"></div><p class="job-earn"><strong>about $8–10</strong></p><p class="job-meta">Area 90 · plastic · about 20 g · about 40 min print</p><p>Photo-only job: see the buyer photo and draft.</p><p><a class="btn-primary job-primary" href="#">Accept</a></p><p class="job-note">First maker to accept gets the job. Early access pilot. Nothing is charged.</p>', 0),
  job: () => card("Your job", "<p>Download the draft, then open it in Bambu Studio.</p><p>Printer: Bambu Lab P1S. Filament: orange PLA.</p><p><a class=\"btn-primary job-primary\" href=\"#\">Download file for Bambu Studio</a></p><p><button class=\"btn-ghost\">Let AI design it</button></p>", 1),
  printing: () => card("Printing", "<p>About 40 min. Your buyer can see progress.</p><p><button class=\"btn-primary job-primary\">Print finished</button></p>", 1),
  proof: () => card("Photo of the finished part", "<p>Snap one photo of the finished part.</p><p><button class=\"btn-primary job-primary\">Send photo</button></p>", 2),
  handoff: () => card("Handoff", "<p>Buyer area 90. Arrange pickup or delivery.</p><p><button class=\"btn-primary job-primary\">Mark handed off</button></p>", 3),
  earnings: () => card("Job done", "<p class=\"job-earn\"><strong>about $8–10</strong></p><p>Estimate, not a quote. Early access pilot. Nothing is charged yet.</p>", 4),
  "buyer-received": () => card("Request received", "<p>We are asking nearby makers. You do not need to do anything else.</p>", 0),
  "buyer-found": () => card("Maker found", "<p>A nearby maker took your part. They will email you about pickup or delivery.</p>", 1),
  "buyer-printing": () => card("Printing", "<p>Your part is printing.</p>", 2),
  "buyer-shipped": () => card("On the way", "<p>Your part is ready for pickup or delivery.</p>", 4),
  carousel: () => card("AI design (draft)", "<p>Designing from your photo…</p><p class=\"job-note\">No exact file. The draft starts on its own.</p><p><button class=\"btn-ghost\">Let AI design it</button></p>", 0)
};

export async function onRequestGet(context) {
  if (!isPreviewHost(context.request)) return page("Not found", "<p>This preview is only on the test site.</p>", 404);
  const url = new URL(context.request.url);
  const screen = url.searchParams.get("screen") || "accept";
  if (screen === "email" || screen === "email-photo") {
    const payload = screen === "email"
      ? { project: "Broken Dryer or Oven Knob", chosen_part: "appliance-knob", model_url: "https://www.printables.com/model/907886-universal-knob", quantity: 1 }
      : { project: "orange, plastic, figurine, toy", quantity: 1, file: { format: "JPEG", stored: "r2" }, draft: true };
    const msg = jobEmail({
      id: screen === "email" ? "ER-BUY-LTEMTU6S" : "ER-BUY-GLX5B7Z3",
      payload,
      area: screen === "email" ? "3011 NL" : "90706 US",
      claimUrl: "https://emitrun.com/jobs/claim?t=preview",
      stopUrl: "https://emitrun.com/jobs/stop?t=preview",
      makerUrl: "https://emitrun.com/maker?t=preview",
      photo: null
    });
    const photo = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="280" height="180"><rect width="280" height="180" fill="#f5ecdc"/><circle cx="140" cy="58" r="32" fill="#e67828"/><rect x="108" y="88" width="64" height="72" rx="16" fill="#e67828"/></svg>');
    const html = screen === "email-photo" ? msg.html.replace(/src="[^"]*\/jobs\/photo[^"]*"/, 'src="' + photo + '"') : msg.html;
    return new Response("<!doctype html><html><head><meta charset=\"utf-8\" /><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /><title>" + e(msg.subject) + "</title></head><body style=\"margin:16px;background:#fff\">" + html + "</body></html>", {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
    });
  }
  const titles = { accept: "Accept this job", job: "Your job", printing: "Printing", proof: "Photo proof", handoff: "Handoff", earnings: "Job done", "buyer-received": "Request received", "buyer-found": "Maker found", "buyer-printing": "Printing", "buyer-shipped": "On the way", carousel: "AI design draft" };
  const render = SCREENS[screen] || SCREENS.accept;
  return page(titles[screen] || "Accept this job", render());
}
