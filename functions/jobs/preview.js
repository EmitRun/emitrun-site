// Labelled preview screens for the maker and buyer job flow. Preview hosts only.
import { isPreviewHost } from "../_shared/printer-fleet.js";
import { jobEmail, page, escapeHtml } from "../_shared/jobs.js";
import { jobFacts } from "../_shared/job-file.js";
import { readJobFile } from "../_shared/job-file-store.js";

const e = escapeHtml;
const PHOTO_PAYLOAD = { project: "orange, plastic, figurine, toy", quantity: 1, file: { format: "JPEG", stored: "r2" }, draft: true, await_photo: true };
const KNOB_PAYLOAD = { project: "Broken Dryer or Oven Knob", chosen_part: "appliance-knob", model_url: "https://www.printables.com/model/907886-universal-knob", quantity: 1 };

function makerSteps(now) {
  const labels = ["Accept", "Print", "Photo", "Handoff", "Done"];
  return '<ol class="job-steps">' + labels.map((label, i) => '<li class="' + (i < now ? "is-done" : i === now ? "is-now" : "") + '">' + label + "</li>").join("") + "</ol>";
}

function buyerSteps(now) {
  const labels = ["Received", "Maker found", "Printing", "On the way"];
  return '<ol class="buyer-steps">' + labels.map((label, i) => '<li class="' + (i < now ? "is-done" : i === now ? "is-now" : "") + '">' + label + "</li>").join("") + "</ol>";
}

function photoTag() {
  return '<img class="job-photo" src="/jobs/preview?photo=1" alt="Buyer photo" />';
}

function card(title, body, step, buyer) {
  return '<link rel="stylesheet" href="/job-flow.css?v=3" /><div class="job-card">' + (buyer ? buyerSteps(step) : makerSteps(step)) + body + "</div>";
}

function offerBody() {
  const facts = jobFacts(PHOTO_PAYLOAD);
  return photoTag() +
    '<p class="job-earn"><strong>' + e(facts.pay) + "</strong></p>" +
    '<p class="job-meta">Area 90 · ' + e(facts.meta) + "</p>" +
    "<p>" + e(facts.name) + "</p>" +
    '<p><a class="btn-primary job-primary" href="#">Accept</a></p>' +
    '<p class="job-note">First maker to accept gets the job. Early access pilot. Nothing is charged.</p>';
}

const SCREENS = {
  accept: () => card("Accept this job", offerBody(), 0, false),
  job: () => card("Your job", photoTag() + '<div class="job-file-preview" hidden><div class="job-photo job-photo-fallback">Print file coming</div></div><p class="job-toggle"><button type="button" class="btn-ghost" data-show="photo">Buyer photo</button> <button type="button" class="btn-ghost" data-show="file">Print file</button></p><p>Printer: Bambu Lab P1S. Filament: orange PLA.</p><p>Print file coming: we\'re preparing it. We\'ll email you when it is ready.</p><p><button class="btn-ghost job-primary">Let AI design it</button></p><script src="/job-preview.js?v=1" defer></script>', 1, false),
  printing: () => {
    const facts = jobFacts(PHOTO_PAYLOAD);
    return card("Printing", "<p>About " + facts.minutes + " min. Your buyer can see progress.</p><p><button class=\"btn-primary job-primary\">Print finished</button></p>", 1, false);
  },
  proof: () => card("Photo of the finished part", "<p>Snap one photo of the finished part.</p><p><button class=\"btn-primary job-primary\">Send photo</button></p>", 2, false),
  handoff: () => card("Handoff", "<p>Buyer area 90. Arrange pickup or delivery.</p><p><button class=\"btn-primary job-primary\">Mark handed off</button></p>", 3, false),
  earnings: () => {
    const facts = jobFacts(PHOTO_PAYLOAD);
    return card("Job done", '<p class="job-earn"><strong>' + e(facts.pay) + "</strong></p><p>Estimate, not a quote. Early access pilot. Nothing is charged yet.</p>", 4, false);
  },
  "buyer-received": () => card("Request received", "<p>We are asking nearby makers. You do not need to do anything else.</p>", 0, true),
  "buyer-found": () => {
    const facts = jobFacts(PHOTO_PAYLOAD);
    return card("Maker found", photoTag() + "<p>A nearby maker took your part. They will email you about pickup or delivery.</p><p>Expected ready: about " + facts.minutes + " min of printing after the maker starts.</p>", 1, true);
  },
  "buyer-printing": () => card("Printing", "<p>Your part is printing.</p>", 2, true),
  "buyer-shipped": () => card("On the way", "<p>Your part is ready for pickup or delivery.</p>", 3, true)
};

async function previewPhoto(env) {
  const key = "intake/ER-BUY-GLX5B7Z3/5c4ecc39df921cacf4ecd4c934741b6098f9b182673c71f7299bc96d943ce995.jpg";
  const obj = await readJobFile(env, key, "preview-photo");
  if (!obj) return new Response("Photo not stored.", { status: 404 });
  return new Response(obj.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
}

export async function onRequestGet(context) {
  if (!isPreviewHost(context.request)) return page("Not found", "<p>This preview is only on the test site.</p>", 404);
  const url = new URL(context.request.url);
  if (url.searchParams.get("photo") === "1") return previewPhoto(context.env || {});
  const screen = url.searchParams.get("screen") || "accept";
  if (screen === "email" || screen === "email-photo") {
    const payload = screen === "email" ? KNOB_PAYLOAD : PHOTO_PAYLOAD;
    const msg = jobEmail({
      id: screen === "email" ? "ER-BUY-LTEMTU6S" : "ER-BUY-GLX5B7Z3",
      payload,
      area: screen === "email" ? "3011 NL" : "90706 US",
      claimUrl: url.origin + "/jobs/claim?t=preview",
      stopUrl: url.origin + "/jobs/stop?t=preview",
      makerUrl: url.origin + "/maker?t=preview",
      photo: null
    });
    const html = screen === "email-photo"
      ? msg.html.replace(/src="[^"]*\/jobs\/photo[^"]*"/, 'src="' + url.origin + '/jobs/preview?photo=1"')
      : msg.html;
    return new Response("<!doctype html><html><head><meta charset=\"utf-8\" /><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /><title>" + e(msg.subject) + "</title></head><body style=\"margin:16px;background:#fff\">" + html + "</body></html>", {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
    });
  }
  if (screen === "carousel") {
    return Response.redirect(url.origin + "/#photoMatch", 302);
  }
  const render = SCREENS[screen] || SCREENS.accept;
  const titles = { accept: "Accept this job", job: "Your job", printing: "Printing", proof: "Photo proof", handoff: "Handoff", earnings: "Job done", "buyer-received": "Request received", "buyer-found": "Maker found", "buyer-printing": "Printing", "buyer-shipped": "On the way" };
  return page(titles[screen] || "Accept this job", render());
}
