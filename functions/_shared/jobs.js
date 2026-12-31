// Maker job-alert emails ("New job near you"), one-time claims and job-email opt-out.
// Best effort: never affects a saved request. No payments. Buyer contact is shared only after a claim.
import { isEmail, sendMail } from "./notify.js";
import { checkSafety } from "./safety.js";
import { PARTS, partUrl } from "./parts-catalog.js";
import { makerCanMake, requestNeeds } from "./printers.js";

export const JOB_LIMITS = Object.freeze({ makersPerRequest: 5, perMakerDaily: 5, globalDaily: 20, claimDays: 14 });
const SITE = "https://emitrun.com";

// ISO 3166-1 alpha-2 codes, used only to tell countries apart when both sides write one.
const ISO2 = new Set(("AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NO NP NR NZ OM PA PE PG PH PK PL PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW UK").split(" "));

const line = (v) => String(Array.isArray(v) ? v.join(", ") : v == null ? "" : v).replace(/[\r\n\t]+/g, " ").trim();
export const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Matching rule (documented in docs/JOB-ALERTS.md):
// 1. Both areas must contain a postal code. No postal code on either side = no match.
// 2. If both areas name a country (a 2-letter code such as "DE" or "US"), the countries must be the same.
// 3. The postal-code prefixes must be the same: the first 2 digits of a numeric code,
//    or the letter area of a UK-style code (for example "SW" in "SW1A 1AA").
// 4. Only makers who signed up with the maker form and gave an email address, and who did not stop job emails.
export function parseArea(region) {
  const text = String(region || "").toUpperCase().normalize("NFKC");
  let country = null;
  for (const m of text.matchAll(/(?:^|[^A-Z])([A-Z]{2})(?=$|[^A-Z])/g)) {
    if (ISO2.has(m[1])) { country = m[1] === "UK" ? "GB" : m[1]; break; }
  }
  const uk = /(?:^|[^A-Z0-9])([A-Z]{1,2})\d[A-Z\d]?\s*\d[A-Z]{2}(?![A-Z0-9])/.exec(text);
  if (uk) return { country: country || "GB", prefix: "UK:" + uk[1] };
  const num = /(?:^|[^A-Z0-9])(\d{4,6})(?:-\d{4})?(?![0-9])/.exec(text);
  if (num) return { country, prefix: num[1].slice(0, 2) };
  const ukShort = /(?:^|[^A-Z0-9])([A-Z]{1,2})\d[A-Z\d]?(?![A-Z0-9])/.exec(text);
  if (ukShort && country === "GB") return { country, prefix: "UK:" + ukShort[1] };
  return { country, prefix: null };
}

export function areasMatch(buyerRegion, makerRegion) {
  const a = parseArea(buyerRegion);
  const b = parseArea(makerRegion);
  if (!a.prefix || !b.prefix || a.prefix !== b.prefix) return false;
  if (a.country && b.country && a.country !== b.country) return false;
  return true;
}

// Rough area shown to makers: postal-code prefix only, never the full area text.
export function roughArea(region) {
  const a = parseArea(region);
  if (!a.prefix) return "";
  const p = a.prefix.startsWith("UK:") ? a.prefix.slice(3) : a.prefix;
  return "postal area " + p + (a.country ? " (" + a.country + ")" : "");
}

// ---- signed links ----
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

// purpose: "claim" (expires after 14 days) or "stop" (no expiry).
export async function signToken(secret, purpose, requestId, makerId, now = Date.now()) {
  const exp = purpose === "claim" ? Math.floor(now / 1000) + JOB_LIMITS.claimDays * 86400 : 0;
  const body = [purpose, requestId, makerId, exp].join("|");
  return b64u(enc.encode(body)) + "." + b64u(await hmac(secret, body));
}

export async function verifyToken(secret, token, purpose, now = Date.now()) {
  if (!secret || typeof token !== "string" || token.length > 400) return null;
  const [p, sig] = token.split(".");
  if (!p || !sig) return null;
  let body;
  try { body = new TextDecoder().decode(unb64u(p)); } catch (e) { return null; }
  let given;
  try { given = unb64u(sig); } catch (e) { return null; }
  if (!safeEqual(given, await hmac(secret, body))) return null;
  const [pp, requestId, makerId, exp] = body.split("|");
  if (pp !== purpose) return null;
  if (!/^ER-(BUY|AGT)-[A-Z0-9]{8}$/.test(requestId || "")) return null;
  if (!/^ER-MKR-[A-Z0-9]{8}$/.test(makerId || "")) return null;
  if (purpose === "claim" && !(Number(exp) * 1000 > now)) return null;
  return { requestId, makerId };
}

// ---- request details for makers ----
function findPrintables(text) {
  const m = /https:\/\/(?:www\.)?printables\.com\/model\/\d+[a-z0-9-]*/i.exec(String(text || ""));
  return m ? m[0].replace(/^https:\/\/(?:www\.)?/, "https://www.") : null;
}

export function modelLinks(payload) {
  const p = payload || {};
  const part = typeof p.chosen_part === "string" ? PARTS.find((x) => x.slug === p.chosen_part) : null;
  let model = findPrintables(p.model_url) || findPrintables(p.file_details);
  if (!model && part) {
    const m = (part.models || []).find((x) => /printables\.com\/model\//.test(x.url));
    if (m) model = m.url;
  }
  const other = !model && typeof p.model_url === "string" && /^https:\/\//.test(p.model_url) ? p.model_url : null;
  return { partPage: part ? partUrl(part) : null, partName: part ? part.name : null, printables: model, otherModel: other };
}

export function requestUnsafe(payload) {
  const p = payload || {};
  return Boolean(checkSafety(p.project, p.part_description, p.file_details, p.part_number, p.model_number,
    p.photo_description, p.measurements_mm, p.model_url, p.file && p.file.name, p.photo && p.photo.name));
}

function urgency(p) {
  const map = { "4h": "within 4 hours", "24h": "within 24 hours", "48h": "within 48 hours", no_rush: "no rush", asap: "as soon as possible", this_week: "this week" };
  if (p.needed_within && map[p.needed_within]) return map[p.needed_within];
  return line(p.needed_by || p.timeline || "") || "not stated";
}

function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  return btoa(s);
}

export function jobEmail({ id, payload, area, claimUrl, stopUrl, photo }) {
  const p = payload || {};
  const part = line(p.project || p.part_description || "Requested part").slice(0, 160);
  const links = modelLinks(p);
  const rough = roughArea(area);
  const text = [
    "New job near you on EmitRun",
    "",
    "Part: " + part,
    "Needed: " + urgency(p),
    "Rough area: " + rough,
    "Reference: " + id
  ];
  const html = ["<h2>New job near you on EmitRun</h2>",
    "<p><strong>Part:</strong> " + escapeHtml(part) + "<br><strong>Needed:</strong> " + escapeHtml(urgency(p)) +
    "<br><strong>Rough area:</strong> " + escapeHtml(rough) + "<br><strong>Reference:</strong> " + escapeHtml(id) + "</p>"];
  if (photo) {
    text.push("The buyer's photo is attached.");
    html.push("<p>The buyer's photo is attached.</p>");
  }
  if (links.partPage) {
    text.push("Part page: " + links.partPage);
    html.push('<p>Part page: <a href="' + escapeHtml(links.partPage) + '">' + escapeHtml(links.partPage) + "</a></p>");
  }
  if (links.printables) {
    text.push("Matched model on Printables: " + links.printables,
      "Open in Bambu Studio: open the Printables model page above, pick the file and choose \"Open in Bambu Studio\" (Printables may ask you to log in). Or download the file and open it in Bambu Studio.");
    html.push('<p><a href="' + escapeHtml(links.printables) + '" style="display:inline-block;padding:10px 16px;background:#1f6feb;color:#fff;text-decoration:none;border-radius:6px">Open model on Printables</a></p>' +
      "<p><strong>Open in Bambu Studio:</strong> on the Printables model page, pick the file and choose &ldquo;Open in Bambu Studio&rdquo; (Printables may ask you to log in). Or download the file and open it in Bambu Studio.</p>");
  } else if (links.otherModel) {
    text.push("Model link: " + links.otherModel);
    html.push('<p>Model link: <a href="' + escapeHtml(links.otherModel) + '">' + escapeHtml(links.otherModel) + "</a></p>");
  }
  text.push("", "Want to make it? First maker to accept gets the job:", claimUrl, "",
    "This is an unpaid early-access request, not an order. Nothing is charged.",
    "You get the buyer's contact email only after you accept.", "",
    "Stop job emails: " + stopUrl, "", "EmitRun");
  html.push('<p><a href="' + escapeHtml(claimUrl) + '" style="display:inline-block;padding:12px 18px;background:#238636;color:#fff;text-decoration:none;border-radius:6px">I\'ll take it</a></p>',
    "<p>The first maker to accept gets the job. This is an unpaid early-access request, not an order. Nothing is charged. You get the buyer's contact email only after you accept.</p>",
    '<p style="font-size:12px"><a href="' + escapeHtml(stopUrl) + '">Stop job emails</a></p><p>EmitRun</p>');
  const msg = { subject: "New job near you: " + part.slice(0, 80), text: text.join("\n"), html: html.join(""),
    headers: { "List-Unsubscribe": "<" + stopUrl + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
  if (photo) msg.attachments = [{ filename: "part-photo." + (photo.ext || "jpg"), content: b64(photo.bytes) }];
  return msg;
}

// ---- dispatch ----
async function reserveJobSlot(db, day) {
  try {
    const row = await db.prepare(
      "INSERT INTO job_mail_daily (day, attempts) SELECT ?1, 1 WHERE ?2 > 0 " +
      "ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?2 RETURNING attempts"
    ).bind(day, JOB_LIMITS.globalDaily).first();
    return Boolean(row);
  } catch (e) { return false; }
}

export async function dispatchJobs(env, { id, payload, area, contact, photo }) {
  const sent = [];
  try {
    if (!env || !env.DB || !env.RESEND_API_KEY || !env.JOB_LINK_SECRET) return sent;
    if (!/^ER-(BUY|AGT)-[A-Z0-9]{8}$/.test(id || "")) return sent;
    if (requestUnsafe(payload)) return sent;
    if (!parseArea(area).prefix) return sent;
    const db = env.DB;
    const makers = (await db.prepare(
      "SELECT s.id, s.contact, s.region, s.payload_json FROM submissions s WHERE s.role = 'maker' " +
      "AND NOT EXISTS (SELECT 1 FROM job_optout o WHERE o.maker_id = s.id) ORDER BY s.created_at ASC LIMIT 500"
    ).bind().all()).results || [];
    const day = new Date().toISOString().slice(0, 10);
    const buyerEmail = isEmail(contact) ? contact.trim().toLowerCase() : "";
    const seen = new Set();
    const needs = requestNeeds(payload);
    for (const m of makers) {
      if (sent.length >= JOB_LIMITS.makersPerRequest) break;
      if (!isEmail(m.contact) || !areasMatch(area, m.region)) continue;
      let mp = {};
      try { mp = JSON.parse(m.payload_json || "{}"); } catch (e) {}
      if (!makerCanMake(mp, needs)) continue;
      const email = m.contact.trim().toLowerCase();
      if (email === buyerEmail || seen.has(email)) continue;
      seen.add(email);
      const n = await db.prepare("SELECT COUNT(*) AS n FROM job_offers WHERE maker_id = ?1 AND day = ?2").bind(m.id, day).first();
      if (n && Number(n.n) >= JOB_LIMITS.perMakerDaily) continue;
      if (!(await reserveJobSlot(db, day))) break;
      try {
        await db.prepare("INSERT INTO job_offers (request_id, maker_id, day, sent_at) VALUES (?1, ?2, ?3, ?4)")
          .bind(id, m.id, day, new Date().toISOString()).run();
      } catch (e) { continue; }
      const claimUrl = SITE + "/jobs/claim?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "claim", id, m.id));
      const stopUrl = SITE + "/jobs/stop?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "stop", id, m.id));
      const msg = jobEmail({ id, payload, area, claimUrl, stopUrl, photo });
      await sendMail(env, true, { to: [m.contact.trim()], reply_to: "hello@emitrun.com", ...msg });
      sent.push(m.id);
    }
  } catch (e) {
    // Missing migration or D1 error: send nothing extra.
  }
  return sent;
}

export function dispatchJobsLater(context, entry) {
  try {
    const env = context && context.env;
    if (!env || !env.RESEND_API_KEY || !env.JOB_LINK_SECRET) return;
    const task = dispatchJobs(env, entry).catch(() => {});
    if (typeof context.waitUntil === "function") context.waitUntil(task);
  } catch (e) {}
}

// ---- claim ----
async function loadRequest(db, id) {
  const row = await db.prepare("SELECT id, payload_json, contact, region FROM submissions WHERE id = ?1 AND role IN ('buyer', 'agent')").bind(id).first();
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload_json); } catch (e) {}
  return { ...row, payload };
}

export async function claimState(env, requestId, makerId) {
  const db = env.DB;
  const req = await loadRequest(db, requestId);
  if (!req) return { state: "missing" };
  const maker = await db.prepare("SELECT id, contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(makerId).first();
  if (!maker) return { state: "missing" };
  const claim = await db.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?1").bind(requestId).first();
  if (claim) return { state: claim.maker_id === makerId ? "mine" : "taken", req, maker };
  let st = null;
  try { st = await db.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(requestId).first(); } catch (e) {}
  if (st && st.status === "closed") return { state: "closed", req, maker };
  return { state: "open", req, maker };
}

// Returns "won", "mine", "taken", "closed" or "missing".
export async function claimJob(env, requestId, makerId) {
  const db = env.DB;
  const before = await claimState(env, requestId, makerId);
  if (before.state !== "open") return before;
  const now = new Date().toISOString();
  let won = false;
  try {
    const r = await db.prepare("INSERT OR IGNORE INTO job_claims (request_id, maker_id, claimed_at) VALUES (?1, ?2, ?3)").bind(requestId, makerId, now).run();
    won = Number(r.meta && r.meta.changes) === 1;
  } catch (e) { return { state: "missing" }; }
  const after = await claimState(env, requestId, makerId);
  if (!won) return after;
  try {
    await db.prepare(
      "INSERT INTO request_status (reference, status, updated_at) VALUES (?1, 'claimed', ?2) " +
      "ON CONFLICT(reference) DO UPDATE SET status = 'claimed', updated_at = ?2 WHERE request_status.status <> 'closed'"
    ).bind(requestId, now).run();
  } catch (e) {}
  // Tell the maker the buyer's contact, and the buyer that a nearby maker took it. Best effort.
  const buyerContact = line(after.req.contact);
  const part = line(after.req.payload.project || after.req.payload.part_description || "Requested part").slice(0, 160);
  if (isEmail(after.maker.contact)) {
    await sendMail(env, false, {
      to: [after.maker.contact.trim()],
      subject: "You took job " + requestId,
      text: ["You accepted this EmitRun job. Thank you!", "", "Reference: " + requestId, "Part: " + part,
        "Buyer area: " + line(after.req.region),
        "Buyer contact: " + (buyerContact || "none provided; email hello@emitrun.com with the reference"),
        "", "Please contact the buyer to arrange pickup or delivery. This is an unpaid early-access request: agree any price directly with the buyer. EmitRun charges nothing.", "", "EmitRun"].join("\n")
    });
  }
  if (isEmail(buyerContact)) {
    await sendMail(env, true, {
      to: [buyerContact],
      subject: "A nearby maker took your EmitRun request " + requestId,
      text: ["Good news: a nearby maker has accepted your request " + requestId + " (" + part + ").",
        "The maker will contact you from or through the email you gave, to arrange pickup or delivery.",
        "This is an unpaid early-access pilot. Nothing is charged by EmitRun.",
        "Questions: reply to this email or write to hello@emitrun.com with your reference.", "", "EmitRun"].join("\n\n")
    });
  }
  return { state: "won", req: after.req, maker: after.maker };
}

export async function stopJobEmails(env, makerId) {
  try {
    await env.DB.prepare("INSERT OR IGNORE INTO job_optout (maker_id, opted_out_at) VALUES (?1, ?2)").bind(makerId, new Date().toISOString()).run();
    return true;
  } catch (e) { return false; }
}

// ---- small pages (dark default + light mode via /theme.js) ----
export function page(title, bodyHtml, status = 200) {
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />' +
    "<title>" + escapeHtml(title) + " — EmitRun</title><meta name=\"robots\" content=\"noindex\" />" +
    '<meta name="color-scheme" content="dark light" /><meta name="theme-color" content="#06060E" />' +
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" /><link rel="stylesheet" href="/styles.css" />' +
    '<script src="/theme.js"></script></head><body><header class="header"><a class="brand" href="/" aria-label="EmitRun home">' +
    '<img src="/logo-mark.png" alt="" width="32" height="32" class="brand-mark" /><span>EmitRun</span></a><div class="header-actions">' +
    '<button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button>' +
    '</div></header><main class="legal" id="legal"><h1>' + escapeHtml(title) + "</h1>" + bodyHtml +
    '<p class="legal-actions"><a class="btn-ghost" href="/">Back to EmitRun</a></p></main></body></html>';
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
}
