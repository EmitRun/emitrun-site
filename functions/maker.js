// Maker dashboard: magic-link session, or the existing signed personal link.
import { verifyMakerToken, getMakerPresence, escapeHtml, page } from "./_shared/jobs.js";
import { makerFromSession } from "./_shared/maker-auth.js";
import { PRINTERS, printerLabel } from "./_shared/printers.js";
import { isPreviewHost, loadFleet } from "./_shared/printer-fleet.js";
import { needsCalibration } from "./_shared/fit-model.js";
import { requestNeeds } from "./_shared/printers.js";

const e = escapeHtml;

function fleetSection(token, demo) {
  const tokenAttr = token ? ' data-token="' + escapeHtml(token) + '"' : "";
  return '<section class="maker-card fleet-wrap" id="fleetApp"' + tokenAttr + (demo ? ' data-demo="1"' : "") + ">" +
    '<div class="fleet-head"><h2>Your printers</h2><p class="fleet-count" id="fleetCount">0 printers, 0 printing</p></div>' +
    '<p class="fleet-soon" id="fleetSoon"' + (demo ? " hidden" : "") + ">Printers coming soon in early access.</p>" +
    '<p class="fleet-note">Early access pilot. Status is set by you, not a live printer connection. Filament grams stay on this dashboard.</p>' +
    '<div class="fleet-coupon" id="fleetCoupon" hidden>' +
    "<h3>Unlock precision orders</h3>" +
    "<p>Unlock precision orders: print this small test card (about 15 min) and snap a photo. Precision orders usually pay more.</p>" +
    '<p><a class="btn-primary" href="/fit-coupon/emitrun-fit-coupon-v1.stl" download>Download test card</a> <a class="btn-ghost" href="/fit-coupon/emitrun-fit-coupon-v1.3mf" download>Download for Bambu</a></p>' +
    "</div>" +
    '<p><button type="button" class="btn-primary fleet-add" id="fleetAdd">Add printer</button></p>' +
    '<div class="fleet-grid" id="fleetGrid"></div>' +
    '<div class="fleet-match" id="fleetMatch" hidden></div>' +
    '<p id="fleetMsg" class="field-help" role="status"></p>' +
    '<div class="fleet-sheet" id="fleetSheet" hidden><form class="fleet-sheet-card" id="fleetForm">' +
    "<h3>Add or edit printer</h3>" +
    '<input type="hidden" id="fpId" /><input type="hidden" id="fpSlotIndex" value="0" />' +
    '<label for="fpCatalog">Brand and model</label><select id="fpCatalog"></select>' +
    '<label for="fpName">Printer name</label><input id="fpName" maxlength="60" />' +
    '<label for="fpBuild">Build volume</label><input id="fpBuild" readonly />' +
    '<label for="fpNozzle">Nozzle size mm</label><input id="fpNozzle" inputmode="decimal" value="0.4" />' +
    '<label for="fpNozzleType">Nozzle type</label><select id="fpNozzleType"><option value="brass">Brass</option><option value="hardened">Hardened</option></select>' +
    '<label><input id="fpEnclosed" type="checkbox" /> Enclosure</label>' +
    '<label for="fpFeeder">Filament slots</label><select id="fpFeeder"><option value="AMS">AMS</option><option value="CFS">CFS</option><option value="MMU">MMU</option><option value="single">Single spool</option></select>' +
    '<label for="fpStatus">Status</label><select id="fpStatus"><option value="idle">Idle</option><option value="printing">Printing EmitRun job</option><option value="paused">Paused</option><option value="offline">Offline</option></select>' +
    '<label for="fpJob">Current EmitRun job</label><input id="fpJob" maxlength="80" />' +
    '<label for="fpProgress">% done</label><input id="fpProgress" inputmode="decimal" />' +
    '<label for="fpMinutes">Minutes left</label><input id="fpMinutes" inputmode="numeric" />' +
    '<label for="fpLayer">Layer</label><input id="fpLayer" inputmode="numeric" />' +
    '<label for="fpLayers">Total layers</label><input id="fpLayers" inputmode="numeric" />' +
    "<p>Tap a filament slot on the card, change it, then save. Two taps on a phone.</p>" +
    '<label for="fpMaterial">Slot material</label><select id="fpMaterial"><option>PLA</option><option>PETG</option><option>TPU</option><option>ASA</option><option>ABS</option><option>Nylon</option><option>PC</option><option>PA-CF</option><option>Resin</option><option value="">Empty</option></select>' +
    '<label for="fpColour">Colour</label><input id="fpColour" maxlength="40" />' +
    '<label for="fpHex">Colour swatch</label><input id="fpHex" type="color" value="#888888" />' +
    '<label for="fpGrams">Grams left</label><input id="fpGrams" inputmode="decimal" />' +
    '<label for="fpHumidity">Humidity % (optional)</label><input id="fpHumidity" inputmode="decimal" />' +
    '<label><input id="fpCanLoad" type="checkbox" /> Can load this slot</label>' +
    '<p class="fleet-sheet-actions"><button type="submit" class="btn-primary">Save printer</button> <button type="button" class="btn-ghost" id="fpCancel">Cancel</button></p>' +
    '</form></div>' +
    '<div class="fleet-sheet" id="fitSheet" hidden><form class="fleet-sheet-card" id="fitForm">' +
    "<h3>Unlock precision orders</h3>" +
    "<p>Print this small test card (about 15 min) and snap a photo. Precision orders usually pay more.</p>" +
    '<p><a href="/fit-coupon/emitrun-fit-coupon-v1.stl" download>Download test card</a> · <a href="/fit-coupon/emitrun-fit-coupon-v1.3mf" download>Download for Bambu</a></p>' +
    '<input type="hidden" id="fitPrinterId" />' +
    '<input type="hidden" id="fitSlide" value="3" />' +
    '<input type="hidden" id="fitPress" value="2" />' +
    '<label for="fitPhoto">Snap a photo of the test card</label><input id="fitPhoto" type="file" accept="image/*" capture="environment" />' +
    '<p class="field-help" id="fitPhotoNote">We read the photo for you. Tap Looks right if it matches.</p>' +
    '<div id="fitRead" hidden><p id="fitReadText"></p></div>' +
    '<div id="fitPegs" hidden>' +
    "<p>Tightest peg that goes in easily</p>" +
    '<div class="fleet-pegs" id="fitEasyPegs"></div>' +
    "<p>Tightest peg that needs a firm push</p>" +
    '<div class="fleet-pegs" id="fitPushPegs"></div>' +
    "</div>" +
    '<input type="hidden" id="fitMaterial" value="PLA" />' +
    '<p class="fleet-sheet-actions"><button type="submit" class="btn-primary" id="fitLooksRight">Looks right</button> <button type="button" class="btn-ghost" id="fitCancel">Cancel</button></p>' +
    "</form></div></section>" +
    '<link rel="stylesheet" href="/maker-printers.css?v=3" /><script src="/maker-printers.js?v=3" defer></script>';
}

function demoDashboard() {
  return '<div class="maker-panel" id="makerDash">' +
    "<p><strong>DEMO DATA — preview only, not production.</strong> Early access pilot.</p>" +
    fleetSection("", true) +
    "</div>";
}

function loginPage(error) {
  return page("Maker dashboard",
    (error ? '<p class="field-err">' + e(error) + "</p>" : "") +
    '<div class="maker-panel" id="makerDash">' +
    "<p>Sign in with the email you used when you registered as a maker. We send a single-use link that expires in 15 minutes.</p>" +
    '<form id="mdLogin"><p><label for="mdEmail">Email</label><br><input id="mdEmail" name="email" type="email" required maxlength="160" autocomplete="email" /></p>' +
    '<button type="submit" class="btn-primary">Email me a sign-in link</button></form>' +
    '<p id="mdMsg" class="field-help" role="status" aria-live="polite"></p>' +
    "<p>If you still have your personal Maker link from a job email, you can open that link instead.</p>" +
    "</div><script src=\"/maker-dash.js?v=1\" defer></script>");
}

async function dashboardHtml(env, makerId, token) {
  const maker = await env.DB.prepare("SELECT id, region, payload_json, contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(makerId).first().catch(() => null);
  if (!maker) return null;
  let payload = {};
  try { payload = JSON.parse(maker.payload_json || "{}"); } catch (err) {}
  let profile = null;
  try { profile = await env.DB.prepare("SELECT * FROM maker_profiles WHERE maker_id = ?1").bind(makerId).first(); } catch (e) {}
  const presence = await getMakerPresence(env.DB, maker.id);
  const pushCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM maker_push_subs WHERE maker_id = ?1").bind(maker.id).first().catch(() => ({ n: 0 }));
  let offers = [];
  let jobs = [];
  try {
    offers = (await env.DB.prepare("SELECT request_id, decision, maker_estimate_usd FROM job_offers_dash WHERE maker_id = ?1 ORDER BY offered_at DESC LIMIT 30").bind(makerId).all()).results || [];
  } catch (err) {}
  try {
    jobs = (await env.DB.prepare("SELECT * FROM fulfilment_jobs WHERE maker_id = ?1 ORDER BY updated_at DESC LIMIT 30").bind(makerId).all()).results || [];
  } catch (err) {}

  const printerBoxes = PRINTERS.filter((p) => p.id !== "resin-other").slice(0, 24).map((p) =>
    '<label class="pill-check"><input type="checkbox" name="printers" value="' + e(p.id) + '" /><span>' + e(printerLabel(p)) + "</span></label>"
  ).join("");

  let precisionReady = false;
  try {
    const fleet = await loadFleet(env.DB, makerId);
    precisionReady = (fleet.printers || []).some((p) => p.calibrated_at);
  } catch (err) {}
  const offerBits = [];
  for (const o of offers) {
    let precisionBlocked = false;
    if (!o.decision && !precisionReady) {
      try {
        const req = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role = 'buyer'").bind(o.request_id).first();
        const payload = JSON.parse((req && req.payload_json) || "{}");
        precisionBlocked = needsCalibration(requestNeeds(payload).fit_class);
      } catch (err) {}
    }
    offerBits.push(
      "<article class=\"maker-card job-card\"><p><strong>" + e(o.request_id) + "</strong> · " + e(o.decision || "open") + "</p>" +
      (precisionBlocked ? "<p>Unlock precision orders to take jobs like this.</p>" : "") +
      (o.decision || precisionBlocked ? "" : '<p><label>Your price estimate (USD, optional) <input id="est-' + e(o.request_id) + '" inputmode="decimal" /></label></p>' +
        '<button type="button" class="btn-primary job-primary" data-action="accept" data-id="' + e(o.request_id) + '">Accept</button> ' +
        '<button type="button" class="btn-ghost" data-action="decline" data-id="' + e(o.request_id) + '">Decline</button>') +
      "</article>"
    );
  }
  const offerHtml = offerBits.length ? offerBits.join("") : "<p>No job requests are routed to you yet.</p>";

  const jobHtml = jobs.length ? jobs.map((j) => {
    const next = j.state === "accepted" ? "printing" : j.state === "printing" ? "finished" : j.state === "finished" ? "shipped" : "";
    const action = j.state === "accepted" ? "Start printing" : j.state === "printing" ? "Print finished" : j.state === "finished" ? "Mark handed off" : "";
    return "<article class=\"maker-card job-card\"><p><strong>" + e(j.request_id) + "</strong> · " + e(j.state === "accepted" ? "Your job" : j.state) +
      (j.passport_id ? ' · <a href="/p/' + e(j.passport_id) + '">Passport</a>' : "") + "</p>" +
      (next ? '<p><label>Final price USD <input id="price-' + e(j.job_id) + '" inputmode="decimal" value="' + e(j.final_price_usd || "") + '" /></label></p>' +
        '<button type="button" class="btn-primary job-primary" data-action="stage" data-job="' + e(j.job_id) + '" data-next="' + next + '">' + e(action) + "</button>" +
        (j.state === "finished" ? ' <button type="button" class="btn-ghost" data-action="stage" data-job="' + e(j.job_id) + '" data-next="picked_up">Mark picked up</button>' : "") : "") +
      (j.fit_critical ? "<p>This part must fit tightly. Add a close-up photo before finishing.</p>" : "") +
      "</article>";
  }).join("") : "<p>You have no assigned jobs yet.</p>";

  const tokenAttr = token ? ' data-token="' + e(token) + '"' : "";
  return '<div class="maker-panel" id="makerDash">' +
    "<p><strong>Reference:</strong> " + e(maker.id) +
    "<br><strong>Area:</strong> " + e((profile && profile.coarse_region) || maker.region || "") +
    "<br><strong>Status:</strong> " + e((profile && profile.status) || "pending approval") +
    "<br><strong>Printers:</strong> " + e(payload.models || "Not listed") + "</p>" +
    '<p><button type="button" class="btn-primary" data-action="accepting" data-on="' + (profile && profile.accepting_jobs === 0 ? "0" : "1") + '">' +
    (profile && profile.accepting_jobs === 0 ? "Start accepting jobs" : "Pause new jobs") + "</button></p>" +
    fleetSection(token, false) +
    '<section class="maker-card"><h2>Capabilities</h2>' +
    '<form id="mdCap">' +
    '<p><label>Country <input id="mdCountry" maxlength="2" value="' + e((profile && profile.country) || "") + '" /></label></p>' +
    '<p><label>City / area only <input id="mdRegion" maxlength="120" value="' + e((profile && profile.coarse_region) || maker.region || "") + '" /></label></p>' +
    '<p><label>Materials <input id="mdMaterials" maxlength="200" /></label></p>' +
    '<p><label>Colours <input id="mdColours" maxlength="120" /></label></p>' +
    '<p><label>Nozzle mm <input id="mdNozzle" inputmode="decimal" value="0.4" /></label></p>' +
    '<p><label><input id="mdEnclosed" type="checkbox" /> Enclosed printer</label></p>' +
    '<input type="hidden" id="mdTol" value="' + e((profile && profile.tolerance_mm) || "0.3") + '" />' +
    '<p><label>Lead time days <input id="mdLead" inputmode="numeric" value="' + e((profile && profile.lead_time_days) || "2") + '" /></label></p>' +
    '<p><label><input id="mdPickup" type="checkbox" checked /> Pickup</label> <label><input id="mdDelivery" type="checkbox" /> Delivery</label></p>' +
    '<div class="pill-checks">' + printerBoxes + "</div>" +
    '<button type="submit" class="btn-primary">Save capabilities</button></form></section>' +
    '<section class="maker-card"><h2>Job requests routed to you</h2>' + offerHtml + "</section>" +
    '<section class="maker-card"><h2>Your jobs</h2>' + jobHtml +
    '<form id="mdPhoto" enctype="multipart/form-data"><p>Upload a finished-part photo (and a caliper photo for fit-critical parts). Location data is removed.</p>' +
    '<p><label>Job id <input name="job_id" required /></label></p>' +
    '<p><label>Kind <select name="kind"><option value="finished">Finished part</option><option value="caliper">Caliper</option></select></label></p>' +
    '<p><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required /></p>' +
    '<button type="submit" class="btn-primary">Upload photo</button></form></section>' +
    '<div id="makerApp"' + tokenAttr + ' data-online="' + (presence.online ? "1" : "0") +
    '" data-until="' + e(presence.onlineUntil || "") + '" data-push="' + (Number(pushCount && pushCount.n) > 0 ? "1" : "0") +
    '" data-vapid="' + e(env.VAPID_PUBLIC_KEY || "") + '">' +
    '<section class="maker-card"><h2>Online switch</h2>' +
    '<p id="mkOnlineText">' + (presence.online ? "You are online for nearby job alerts." : "You are offline. Switch on when you are free to print.") + "</p>" +
    '<button type="button" id="mkOnlineBtn" class="btn-primary">' + (presence.online ? "Go offline" : "I'm online (8 hours)") + "</button></section>" +
    '<section class="maker-card"><h2>Instant phone pop-ups</h2>' +
    '<p id="mkPushText">Turn on notifications so nearby jobs pop up on your phone.</p>' +
    '<button type="button" id="mkPushBtn" class="btn-primary">Turn on phone pop-ups</button>' +
    '<p id="mkMsg" class="field-help" role="status"></p></section></div>' +
    '<p id="mdMsg" class="field-help" role="status" aria-live="polite"></p></div>' +
    '<link rel="stylesheet" href="/job-status.css?v=2" /><script src="/maker.js?v=2" defer></script><script src="/maker-dash.js?v=1" defer></script>';
}

export async function onRequestGet(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  const t = url.searchParams.get("t") || "";

  if (url.searchParams.get("demo") === "1" && isPreviewHost(context.request)) {
    return page("Maker dashboard", demoDashboard());
  }

  if (t) {
    const v = env.DB ? await verifyMakerToken(env.JOB_LINK_SECRET, t) : null;
    if (!v) return page("Link not valid", "<p>This Maker link is not valid. Use the link from your sign-up confirmation or any EmitRun job email.</p>", 400);
    const html = await dashboardHtml(env, v.makerId, t);
    if (!html) return page("Link not valid", "<p>This Maker link is not valid.</p>", 404);
    return page("Maker dashboard", html);
  }

  const session = env.DB ? await makerFromSession(env, context.request) : null;
  if (session) {
    const html = await dashboardHtml(env, session.makerId, "");
    if (html) return page("Maker dashboard", html);
  }
  return loginPage();
}
