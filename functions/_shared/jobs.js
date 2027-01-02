// Maker job-alert push & emails ("New job near you"), online presence, widening search,
// early-start drafts, one-time claims and job-email opt-out.
// Best effort: never affects a saved request. No payments. Buyer contact is shared only after BOTH submit and claim.
import { isEmail, sendMail } from "./notify.js";
import { checkSafety } from "./safety.js";
import { PARTS, partUrl, homePrintOnlyPayload } from "./parts-catalog.js";
import { makerCanMake, requestNeeds } from "./printers.js";
import { fleetCanMake, loadAllFleets } from "./printer-fleet.js";
import { priceEstimate } from "./estimate.js";
import { materialSummary } from "./materials.js";
import { sendWebPush } from "./webpush.js";
import { loadPayment, paymentLines } from "./payments.js";
import { fileEmailLines, humanPartName, jobFacts, jobFile } from "./job-file.js";

export const JOB_LIMITS = Object.freeze({
  makersPerRequest: 5,
  perMakerDaily: 25,
  globalDaily: 20,
  pushPerMakerDaily: 50,
  pushGlobalDaily: 200,
  claimDays: 14,
  onlineHours: 8,
  step2Minutes: 2,
  step3Minutes: 5,
  draftMinutes: 10
});
const SITE = "https://emitrun.com";

// ISO 3166-1 alpha-2 codes, used only to tell countries apart when both sides write one.
const ISO2 = new Set(("AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NO NP NR NZ OM PA PE PG PH PK PL PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW UK").split(" "));

const line = (v) => String(Array.isArray(v) ? v.join(", ") : v == null ? "" : v).replace(/[\r\n\t]+/g, " ").trim();
export const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Area parsing & widening matching rules (documented in docs/JOB-ALERTS.md):
// Step 1: same postal prefix (first 2 digits of numeric code, or UK letter area) + same country if both specify one.
// Step 2: wider area (first 1 digit of numeric code, or first letter of UK area) + same country if both specify one.
// Step 3: whole country (both must have a postal code; if buyer has a country, maker must have the same country).
export function parseArea(region) {
  const text = String(region || "").toUpperCase().normalize("NFKC");
  let country = null;
  for (const m of text.matchAll(/(?:^|[^A-Z])([A-Z]{2})(?=$|[^A-Z])/g)) {
    if (ISO2.has(m[1])) { country = m[1] === "UK" ? "GB" : m[1]; break; }
  }
  const uk = /(?:^|[^A-Z0-9])([A-Z]{1,2})\d[A-Z\d]?\s*\d[A-Z]{2}(?![A-Z0-9])/.exec(text);
  if (uk) return { country: country || "GB", prefix: "UK:" + uk[1], wide: "UK:" + uk[1][0] };
  const num = /(?:^|[^A-Z0-9])(\d{4,6})(?:-\d{4})?(?![0-9])/.exec(text);
  if (num) return { country, prefix: num[1].slice(0, 2), wide: num[1].slice(0, 1) };
  const ukShort = /(?:^|[^A-Z0-9])([A-Z]{1,2})\d[A-Z\d]?(?![A-Z0-9])/.exec(text);
  if (ukShort && country === "GB") return { country, prefix: "UK:" + ukShort[1], wide: "UK:" + ukShort[1][0] };
  return { country, prefix: null, wide: null };
}

const US_STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const COUNTRY_NAMES = {
  "UNITED STATES": "US", "UNITED STATES OF AMERICA": "US", "USA": "US", "U.S.": "US", "U.S.A.": "US",
  "UNITED KINGDOM": "GB", "UK": "GB", "GERMANY": "DE", "FRANCE": "FR", "INDIA": "IN",
  "INDONESIA": "ID", "CANADA": "CA", "AUSTRALIA": "AU", "JAPAN": "JP", "ITALY": "IT",
  "SPAIN": "ES", "MEXICO": "MX", "BRAZIL": "BR"
};
function normalizeCountry(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().toUpperCase();
  if (COUNTRY_NAMES[s]) return COUNTRY_NAMES[s];
  return ISO2.has(s) ? s : null;
}

// Capture only the country, never the IP address, when a request is created.
export function captureLocation(payload, request, country, previous = {}) {
  const cf = normalizeCountry(request && request.cf && request.cf.country) ||
    normalizeCountry(request && request.headers && request.headers.get("CF-IPCountry"));
  const saved = normalizeCountry(previous && previous.cf_country);
  if (saved || cf) payload.cf_country = saved || cf;
  const form = normalizeCountry(country);
  if (form) payload.country = form;
  return payload;
}

function routingInfo(area, payload = {}) {
  const p = payload || {};
  const text = String(area || "").toUpperCase().normalize("NFKC").trim();
  const parsed = parseArea(text);
  const zip = /(?:^|[^A-Z0-9])(\d{5})(?:-\d{4})?(?![A-Z0-9])/.exec(text);
  const usMarked = /(?:^|[^A-Z])(?:US|USA|UNITED STATES(?: OF AMERICA)?)(?=$|[^A-Z])/.test(text) ||
    /(?:^|\s)U\.S\.(?:A\.)?(?=$|[\s,])/.test(text);
  const cf = normalizeCountry(p.cf_country);
  let country = normalizeCountry(p.country);
  if (!country) {
    if (usMarked) country = "US";
    else {
      const names = Object.keys(COUNTRY_NAMES).filter((n) => n.length > 3);
      const named = names.find((n) => new RegExp("(?:^|[^A-Z])" + n.replace(/\./g, "\\.") + "(?=$|[^A-Z])").test(text));
      country = named ? COUNTRY_NAMES[named] : parsed.country;
      if (!named && cf === "US" && (US_STATES.has(text) || (zip && country && US_STATES.has(country)))) country = "US";
    }
  }
  if (!country && zip && !(parsed.prefix && parsed.prefix.startsWith("UK:"))) country = "US";
  if (!country && cf) country = cf;
  const num = /(?:^|[^A-Z0-9])(\d{4,6})(?:-\d{4})?(?![0-9])/.exec(text);
  if (parsed.prefix && parsed.prefix.startsWith("UK:")) {
    if (country && country !== "GB") return { country, prefix: null, wide: null, postal: "" };
    return { country: "GB", prefix: parsed.prefix, wide: parsed.wide, postal: text.match(/[A-Z]{1,2}\d[A-Z\d]?(?:\s*\d[A-Z]{2})?/)?.[0] || "" };
  }
  return { country, prefix: parsed.prefix, wide: parsed.wide, postal: num ? num[1] : "" };
}

// Normalized area used for matching and the rough area shown to makers.
export function routingArea(area, payload = {}) {
  const a = routingInfo(area, payload);
  if (!a.country) return String(area || "");
  return (a.postal ? a.postal + " " : "") + a.country;
}

function hasRoutingArea(area) {
  const a = parseArea(area);
  return Boolean(a.prefix || a.country);
}

function routingMatch(buyer, maker, step) {
  const a = routingInfo(buyer);
  const b = routingInfo(maker);
  if (a.country && b.country && a.country !== b.country) return false;
  if (step === 3) {
    if (a.country) return a.country === b.country;
    return Boolean(a.prefix && b.prefix);
  }
  if (!a.prefix || !b.prefix) return false;
  return step === 1 ? a.prefix === b.prefix : a.wide === b.wide;
}

export function areasMatch(buyerRegion, makerRegion) {
  return areasMatchAtStep(buyerRegion, makerRegion, 1);
}

export function areasMatchAtStep(buyerRegion, makerRegion, step = 1) {
  const a = parseArea(buyerRegion);
  const b = parseArea(makerRegion);
  if (!a.prefix || !b.prefix) return false;
  if (a.country && b.country && a.country !== b.country) return false;
  if (step === 1) return a.prefix === b.prefix;
  if (step === 2) return a.wide === b.wide;
  // Step 3: whole country. If buyer named a country, require maker to match that country.
  if (a.country && !b.country) return false;
  return true;
}

// Rough area shown to makers: postal-code prefix only, never the full area text.
export function roughArea(region) {
  const a = parseArea(region);
  if (!a.prefix) return a.country || "";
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

export async function signMakerToken(secret, makerId) {
  if (!secret || !/^ER-MKR-[A-Z0-9]{8}$/.test(makerId || "")) return null;
  const body = "maker|" + makerId;
  return b64u(enc.encode(body)) + "." + b64u(await hmac(secret, body));
}

export async function verifyMakerToken(secret, token) {
  if (!secret || typeof token !== "string" || token.length > 240) return null;
  const [p, sig] = token.split(".");
  if (!p || !sig) return null;
  let body;
  try { body = new TextDecoder().decode(unb64u(p)); } catch (e) { return null; }
  let given;
  try { given = unb64u(sig); } catch (e) { return null; }
  if (!safeEqual(given, await hmac(secret, body))) return null;
  const [pp, makerId] = body.split("|");
  if (pp !== "maker" || !/^ER-MKR-[A-Z0-9]{8}$/.test(makerId || "")) return null;
  return { makerId };
}

export async function signDraftToken(secret, requestId) {
  if (!secret || !/^ER-BUY-[A-Z0-9]{8}$/.test(requestId || "")) return null;
  const body = "draft|" + requestId;
  return b64u(enc.encode(body)) + "." + b64u(await hmac(secret, body));
}

export async function verifyDraftToken(secret, token, requestId) {
  if (!secret || typeof token !== "string" || !/^ER-BUY-[A-Z0-9]{8}$/.test(requestId || "")) return false;
  const want = await signDraftToken(secret, requestId);
  if (!want || want.length !== token.length) return false;
  return safeEqual(enc.encode(want), enc.encode(token));
}

export async function makerPageUrl(env, makerId) {
  if (!env || !env.JOB_LINK_SECRET) return null;
  const tok = await signMakerToken(env.JOB_LINK_SECRET, makerId);
  return tok ? SITE + "/maker?t=" + encodeURIComponent(tok) : null;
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

function claimTokenFrom(claimUrl) {
  try { return new URL(claimUrl).searchParams.get("t") || ""; } catch (e) { return ""; }
}

export function jobEmail({ id, payload, area, claimUrl, stopUrl, makerUrl, photo }) {
  const p = payload || {};
  const facts = jobFacts(p);
  const part = facts.name.slice(0, 160);
  const file = jobFile(p, { claimToken: claimTokenFrom(claimUrl) });
  const rough = roughArea(area);
  const est = facts.estimate;
  const material = facts.material;
  const grams = facts.grams;
  const mins = "about " + facts.minutes + " min print";
  const text = [
    "New job near you on EmitRun",
    "",
    "Part: " + part,
    facts.pay + " (estimate, not a quote)",
    "Material: " + material,
    grams ? "About " + grams + " g" : "",
    mins,
    "Needed: " + urgency(p),
    "Rough area: " + rough,
    "Reference: " + id,
    "Accept: " + claimUrl,
    ...fileEmailLines(file)
  ].filter(Boolean);
  const image = file.photoUrl || file.thumbUrl;
  const visual = image
    ? '<p><img src="' + escapeHtml(image) + '" alt="' + escapeHtml(file.photoUrl ? "Buyer photo" : part) + '" width="320" style="max-width:100%;border-radius:12px" /></p>'
    : '<p style="margin:0 0 12px;padding:48px 16px;background:#f4efe6;border-radius:12px;text-align:center;font-weight:700">' + escapeHtml(part) + "</p>";
  const html = ['<div class="job-email">',
    "<h2>New job near you</h2>",
    visual,
    "<p><strong>" + escapeHtml(part) + "</strong></p>",
    "<p style=\"font-size:22px;margin:8px 0\"><strong>" + escapeHtml(facts.pay) + "</strong><br><span>Estimate, not a quote. Early access pilot.</span></p>",
    "<p>" + escapeHtml(rough) + " · " + escapeHtml(facts.meta) + "</p>",
    '<p><a href="' + escapeHtml(claimUrl) + '" style="display:inline-block;padding:16px 22px;background:#f6821f;color:#06060e;text-decoration:none;border-radius:999px;font-weight:700;font-size:18px">Accept</a></p>',
    "<p>First maker to accept gets the job.</p>",
    "<p>" + escapeHtml(file.summary) + "</p>"];
  if (photo) {
    text.push("The buyer's photo is attached.");
    html.push("<p>The buyer's photo is attached.</p>");
  }
  if (file.partPage) html.push('<p><a href="' + escapeHtml(file.partPage) + '">Part page</a></p>');
  if (file.printables) {
    html.push('<p><a href="' + escapeHtml(file.printables) + '">Open model on Printables</a></p>');
  }
  if (file.download) {
    html.push('<p><a href="' + escapeHtml(file.download) + '">' + escapeHtml(file.downloadLabel || "Download print file") + "</a></p>");
    html.push("<p>Open in Bambu Studio: download the file, then open it in Bambu Studio.</p>");
  }
  text.push("", "This is an unpaid early-access request, not an order. Nothing is charged.",
    "You get the buyer's contact email only after you accept and the buyer finishes the request.");
  if (makerUrl) text.push("", "Turn on instant phone pop-ups or switch online/offline: " + makerUrl);
  text.push("", "Stop job emails: " + stopUrl, "", "EmitRun");
  html.push(
    "<p>This is an unpaid early-access request, not an order. Nothing is charged. You get the buyer's contact only after you accept and the buyer finishes the request.</p>");
  if (makerUrl) html.push('<p><a href="' + escapeHtml(makerUrl) + '">Open your Maker page</a></p>');
  html.push('<p style="font-size:12px"><a href="' + escapeHtml(stopUrl) + '">Stop job emails</a></p><p>EmitRun</p></div>');
  const msg = { subject: "New job near you: " + part.slice(0, 80), text: text.join("\n"), html: html.join(""),
    headers: { "List-Unsubscribe": "<" + stopUrl + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
  if (photo) msg.attachments = [{ filename: "part-photo." + (photo.ext || "jpg"), content: b64(photo.bytes) }];
  return msg;
}

// ---- presence & push helpers ----
export async function setMakerOnline(db, makerId, online, now = Date.now()) {
  if (!online) {
    await db.prepare("DELETE FROM maker_presence WHERE maker_id = ?1").bind(makerId).run();
    return null;
  }
  const until = new Date(now + JOB_LIMITS.onlineHours * 3600000).toISOString();
  const updated = new Date(now).toISOString();
  await db.prepare(
    "INSERT INTO maker_presence (maker_id, online_until, updated_at) VALUES (?1, ?2, ?3) " +
    "ON CONFLICT(maker_id) DO UPDATE SET online_until = ?2, updated_at = ?3"
  ).bind(makerId, until, updated).run();
  return until;
}

export async function getMakerPresence(db, makerId, now = Date.now()) {
  try {
    const row = await db.prepare("SELECT online_until FROM maker_presence WHERE maker_id = ?1").bind(makerId).first();
    if (!row || !row.online_until) return { online: false, onlineUntil: null };
    const active = Date.parse(row.online_until) > now;
    return { online: active, onlineUntil: active ? row.online_until : null };
  } catch (e) {
    return { online: false, onlineUntil: null };
  }
}

async function reserveJobSlot(db, day) {
  try {
    const row = await db.prepare(
      "INSERT INTO job_mail_daily (day, attempts) SELECT ?1, 1 WHERE ?2 > 0 " +
      "ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?2 RETURNING attempts"
    ).bind(day, JOB_LIMITS.globalDaily).first();
    return Boolean(row);
  } catch (e) { return false; }
}

async function reservePushSlot(db, makerId, day) {
  try {
    const g = await db.prepare(
      "INSERT INTO push_global_daily (day, attempts) SELECT ?1, 1 WHERE ?2 > 0 " +
      "ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?2 RETURNING attempts"
    ).bind(day, JOB_LIMITS.pushGlobalDaily).first();
    if (!g) return false;
    const m = await db.prepare(
      "INSERT INTO push_maker_daily (day, maker_id, attempts) SELECT ?1, ?2, 1 WHERE ?3 > 0 " +
      "ON CONFLICT(day, maker_id) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?3 RETURNING attempts"
    ).bind(day, makerId, JOB_LIMITS.pushPerMakerDaily).first();
    return Boolean(m);
  } catch (e) { return false; }
}

async function sendMakerPush(env, makerId, { id, payload, claimUrl, day }) {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return false;
  let subs = [];
  try {
    subs = (await env.DB.prepare("SELECT id, endpoint, p256dh, auth FROM maker_push_subs WHERE maker_id = ?1").bind(makerId).all()).results || [];
  } catch (e) { return false; }
  if (!subs.length) return false;
  if (!(await reservePushSlot(env.DB, makerId, day))) return false;
  const p = payload || {};
  const part = humanPartName(p).slice(0, 70);
  const needs = requestNeeds(p);
  const est = priceEstimate({ slug: p.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: p.quantity });
  const pushData = {
    title: "New job near you: " + part,
    body: est.text + ". Tap to accept.",
    url: claimUrl,
    tag: "job-" + id
  };
  let delivered = false;
  for (const s of subs) {
    try {
      const res = await sendWebPush(s, pushData, env.VAPID_PRIVATE_KEY, env.VAPID_PUBLIC_KEY);
      if (res.ok) delivered = true;
      else if (res.gone) {
        await env.DB.prepare("DELETE FROM maker_push_subs WHERE id = ?1").bind(s.id).run().catch(() => {});
      }
    } catch (e) {}
  }
  return delivered;
}

async function hasFasterTables(db) {
  try {
    const r = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'job_searches'").bind().first();
    return Boolean(r);
  } catch (e) { return false; }
}

// ---- widening step dispatch ----
export async function dispatchStep(env, { id, payload, area, contact, photo, stage = 1, now = Date.now(), onlyMakers = null }) {
  const sent = [];
  try {
    if (!env || !env.DB || !env.JOB_LINK_SECRET) return sent;
    if (!/^ER-(BUY|AGT)-[A-Z0-9]{8}$/.test(id || "")) return sent;
    if (requestUnsafe(payload) || homePrintOnlyPayload(payload)) return sent;
    area = routingArea(area, payload);
    if (!hasRoutingArea(area)) return sent;
    const db = env.DB;

    // Never ping if already claimed or closed/cancelled.
    const claimed = await db.prepare("SELECT 1 FROM job_claims WHERE request_id = ?1").bind(id).first();
    if (claimed) return sent;
    try {
      const st = await db.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(id).first();
      if (st && st.status === "closed") return sent;
    } catch (e) {}

    const faster = await hasFasterTables(db);
    const nowIso = new Date(now).toISOString();
    const day = nowIso.slice(0, 10);

    // Load online makers (if 0012 tables exist).
    const onlineSet = new Set();
    if (faster) {
      const rows = (await db.prepare("SELECT maker_id FROM maker_presence WHERE online_until > ?1").bind(nowIso).all()).results || [];
      for (const r of rows) onlineSet.add(r.maker_id);
    }

    // Load makers not opted out and NOT already offered this request (prevents double-pinging).
    const makers = (await db.prepare(
      "SELECT s.id, s.contact, s.region, s.payload_json FROM submissions s WHERE s.role = 'maker' " +
      "AND NOT EXISTS (SELECT 1 FROM job_optout o WHERE o.maker_id = s.id) " +
      "AND NOT EXISTS (SELECT 1 FROM job_offers f WHERE f.request_id = ?1 AND f.maker_id = s.id) " +
      "ORDER BY s.created_at ASC LIMIT 500"
    ).bind(id).all()).results || [];

    for (const m of makers) {
      let mp = {};
      try { mp = JSON.parse(m.payload_json || "{}"); } catch (e) {}
      m.region = routingArea(m.region, mp);
    }
    // Online makers are always pinged first.
    if (onlyMakers) {
      const allowed = new Set(onlyMakers);
      for (let i = makers.length - 1; i >= 0; i--) if (!allowed.has(makers[i].id)) makers.splice(i, 1);
    }
    makers.sort((a, b) => (onlineSet.has(b.id) ? 1 : 0) - (onlineSet.has(a.id) ? 1 : 0));

    let separateChannels = false;
    if (faster) {
      try {
        separateChannels = Boolean(await db.prepare("SELECT 1 FROM pragma_table_info('job_offers') WHERE name = 'channel'").bind().first());
      } catch (e) {}
    }
    const buyerEmail = isEmail(contact) ? contact.trim().toLowerCase() : "";
    const seen = new Set();
    const needs = requestNeeds(payload);
    const fleets = await loadAllFleets(db);
    needs.calibration_live = Boolean(fleets && fleets.calibrationReady);
    const makerFits = (makerId, mp) => {
      const fleet = fleets && fleets.get(makerId);
      if (fleet && fleet.length) return fleetCanMake(fleet, needs);
      return makerCanMake(mp, needs);
    };

    // No eligible online makers at this step: immediately contact the nearest remaining makers.
    let fallbackTier = 0;
    if (faster && stage < 3) {
      const eligible = (m) => {
        let mp = {};
        try { mp = JSON.parse(m.payload_json || "{}"); } catch (e) {}
        if (!makerFits(m.id, mp)) return false;
        const email = isEmail(m.contact) ? m.contact.trim().toLowerCase() : "";
        return !email || email !== buyerEmail;
      };
      if (!makers.some((m) => onlineSet.has(m.id) && routingMatch(area, m.region, stage) && eligible(m))) {
        for (const tier of [1, 2, 3]) {
          if (makers.some((m) => routingMatch(area, m.region, tier) && eligible(m) &&
              ((onlineSet.has(m.id) && env.VAPID_PRIVATE_KEY) || (env.RESEND_API_KEY && isEmail(m.contact))))) {
            fallbackTier = tier;
            break;
          }
        }
      }
    }

    // No eligible maker in the postal prefix or wider region: start country-wide immediately.
    let matchStage = fallbackTier || stage;
    if (stage < 3 && routingInfo(area).country) {
      const reachable = (m) => {
        let mp = {};
        try { mp = JSON.parse(m.payload_json || "{}"); } catch (e) {}
        if (!makerFits(m.id, mp)) return false;
        const email = isEmail(m.contact) ? m.contact.trim().toLowerCase() : "";
        if (email && email === buyerEmail) return false;
        return (onlineSet.has(m.id) && Boolean(env.VAPID_PRIVATE_KEY)) || Boolean(env.RESEND_API_KEY && isEmail(m.contact));
      };
      if (!makers.some((m) => routingMatch(area, m.region, 2) && reachable(m))) {
        matchStage = 3;
        fallbackTier = 0;
      }
    }
    const nationwideEarly = faster && stage < 3 && matchStage === 3;
    const nationwideOnline = nationwideEarly && makers.some((x) => {
      if (!onlineSet.has(x.id) || !routingMatch(area, x.region, 3)) return false;
      let xp = {};
      try { xp = JSON.parse(x.payload_json || "{}"); } catch (e) {}
      const xe = isEmail(x.contact) ? x.contact.trim().toLowerCase() : "";
      return makerFits(x.id, xp) && (!xe || xe !== buyerEmail) &&
        (Boolean(env.VAPID_PRIVATE_KEY) || Boolean(env.RESEND_API_KEY && isEmail(x.contact)));
    });

    for (const m of makers) {
      if (sent.length >= JOB_LIMITS.makersPerRequest) break;
      const isOnline = onlineSet.has(m.id);
      if (faster && matchStage < 3 && !isOnline && !fallbackTier) continue;
      if (nationwideOnline && !isOnline) continue;
      if (!routingMatch(area, m.region, matchStage)) continue;
      let mp = {};
      try { mp = JSON.parse(m.payload_json || "{}"); } catch (e) {}
      if (!makerFits(m.id, mp)) continue;
      const hasMail = isEmail(m.contact);
      const email = hasMail ? m.contact.trim().toLowerCase() : "";
      if (email && (email === buyerEmail || seen.has(email))) continue;

      const claimUrl = SITE + "/jobs/claim?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "claim", id, m.id, now));
      const stopUrl = SITE + "/jobs/stop?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "stop", id, m.id, now));
      const makerUrl = await makerPageUrl(env, m.id);

      // Push goes ONLY to online makers.
      let pushed = false;
      if (faster && isOnline) {
        pushed = await sendMakerPush(env, m.id, { id, payload, claimUrl, day });
      }

      if (pushed) {
        try {
          const insert = separateChannels
            ? "INSERT INTO job_offers (request_id, maker_id, day, sent_at, channel) VALUES (?1, ?2, ?3, ?4, 'push')"
            : "INSERT INTO job_offers (request_id, maker_id, day, sent_at) VALUES (?1, ?2, ?3, ?4)";
          await db.prepare(insert).bind(id, m.id, day, nowIso).run();
        } catch (e) { continue; }
        if (email) seen.add(email);
        sent.push(m.id);
        continue;
      }

      // Email fallback (requires RESEND_API_KEY and a valid maker email).
      if (!env.RESEND_API_KEY || !hasMail) continue;
      const n = await db.prepare("SELECT COUNT(*) AS n FROM job_offers WHERE maker_id = ?1 AND day = ?2" +
        (separateChannels ? " AND channel = 'email'" : "")).bind(m.id, day).first();
      if (n && Number(n.n) >= JOB_LIMITS.perMakerDaily) continue;
      if (!(await reserveJobSlot(db, day))) break;
      try {
        await db.prepare("INSERT INTO job_offers (request_id, maker_id, day, sent_at) VALUES (?1, ?2, ?3, ?4)")
          .bind(id, m.id, day, nowIso).run();
      } catch (e) { continue; }
      seen.add(email);
      const msg = jobEmail({ id, payload, area, claimUrl, stopUrl, makerUrl, photo });
      await sendMail(env, true, { to: [m.contact.trim()], reply_to: "hello@emitrun.com", ...msg });
      sent.push(m.id);
      try {
        await db.prepare("INSERT OR IGNORE INTO job_offers_dash (request_id, maker_id, offered_at) VALUES (?1, ?2, ?3)").bind(id, m.id, nowIso).run();
      } catch (err) {}
    }
  } catch (e) {
    // Missing migration or D1 error: send nothing extra.
  }
  return sent;
}

export async function dispatchJobs(env, { id, payload, area, contact, photo, draft = false, now = Date.now() }) {
  try {
    if (!env || !env.DB || !env.JOB_LINK_SECRET) return [];
    if (!/^ER-(BUY|AGT)-[A-Z0-9]{8}$/.test(id || "")) return [];
    if (requestUnsafe(payload) || homePrintOnlyPayload(payload)) return [];
    if (payload && payload.needs_designer_permission) return [];
    area = routingArea(area, payload);
    if (!hasRoutingArea(area)) return [];
    const faster = await hasFasterTables(env.DB);
    if (faster) {
      const nowIso = new Date(now).toISOString();
      const hold = Boolean(payload && payload.await_photo && !photo);
      const nextAt = hold ? null : new Date(now + JOB_LIMITS.step2Minutes * 60000).toISOString();
      await env.DB.prepare(
        "INSERT OR IGNORE INTO job_searches (request_id, area, payload_json, stage, started_at, next_step_at, finalized_at) " +
        "VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6)"
      ).bind(id, area, JSON.stringify(payload || {}), nowIso, nextAt, draft ? null : nowIso).run();
    }
    if (payload && payload.await_photo && !photo) return [];
    return await dispatchStep(env, { id, payload, area, contact, photo, stage: 1, now });
  } catch (e) {
    return [];
  }
}

export function dispatchJobsLater(context, entry) {
  try {
    const env = context && context.env;
    if (!env || !env.JOB_LINK_SECRET) return;
    if (!env.RESEND_API_KEY && !env.VAPID_PRIVATE_KEY) return;
    const task = dispatchJobs(env, entry).catch(() => {});
    if (typeof context.waitUntil === "function") context.waitUntil(task);
  } catch (e) {}
}

// Cron worker entry point: cancels abandoned drafts (>10 min) and widens unclaimed searches (step 1 -> 2 -> 3).
export async function advanceSearches(env, now = Date.now(), onlyId = null) {
  const out = { cancelled: 0, stepped: 0 };
  if (!env || !env.DB) return out;
  const db = env.DB;
  if (!(await hasFasterTables(db))) return out;
  const nowIso = new Date(now).toISOString();
  const cutoffIso = new Date(now - JOB_LIMITS.draftMinutes * 60000).toISOString();

  // 1. Auto-cancel abandoned drafts (started > 10 min ago without submit).
  const stale = (await db.prepare(
    "SELECT request_id FROM job_searches WHERE finalized_at IS NULL AND cancelled_at IS NULL AND started_at <= ?1" +
    (onlyId ? " AND request_id = ?2" : "") + " LIMIT 50"
  ).bind(...(onlyId ? [cutoffIso, onlyId] : [cutoffIso])).all()).results || [];
  for (const row of stale) {
    const r = await db.prepare(
      "UPDATE job_searches SET cancelled_at = ?2, stage = 4, next_step_at = NULL WHERE request_id = ?1 AND finalized_at IS NULL AND cancelled_at IS NULL"
    ).bind(row.request_id, nowIso).run();
    if (Number(r.meta && r.meta.changes) === 1) {
      out.cancelled++;
      await db.prepare(
        "INSERT INTO request_status (reference, status, updated_at) VALUES (?1, 'closed', ?2) " +
        "ON CONFLICT(reference) DO UPDATE SET status = 'closed', updated_at = ?2"
      ).bind(row.request_id, nowIso).run().catch(() => {});
    }
  }

  // 2. Widen due searches (stage 1 -> 2 after 2 min; stage 2 -> 3 after 5 more min).
  const due = (await db.prepare(
    "SELECT s.request_id, s.area, s.payload_json, s.stage, sub.contact " +
    "FROM job_searches s LEFT JOIN submissions sub ON sub.id = s.request_id " +
    "WHERE s.cancelled_at IS NULL AND s.stage IN (1, 2) AND s.next_step_at IS NOT NULL AND s.next_step_at <= ?1 " +
    (onlyId ? " AND s.request_id = ?2" : "") +
    " ORDER BY s.next_step_at ASC LIMIT 20"
  ).bind(...(onlyId ? [nowIso, onlyId] : [nowIso])).all()).results || [];

  for (const row of due) {
    const claimed = await db.prepare("SELECT 1 FROM job_claims WHERE request_id = ?1").bind(row.request_id).first();
    const st = await db.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(row.request_id).first().catch(() => null);
    if (claimed || (st && st.status === "closed")) {
      await db.prepare("UPDATE job_searches SET stage = 4, next_step_at = NULL WHERE request_id = ?1").bind(row.request_id).run();
      continue;
    }
    const nextStage = Number(row.stage) + 1; // 2 or 3
    const nextAt = nextStage === 2 ? new Date(now + JOB_LIMITS.step3Minutes * 60000).toISOString() : null;
    const upd = await db.prepare(
      "UPDATE job_searches SET stage = ?2, next_step_at = ?3 WHERE request_id = ?1 AND stage = ?4 AND cancelled_at IS NULL"
    ).bind(row.request_id, nextStage, nextAt, row.stage).run();
    if (Number(upd.meta && upd.meta.changes) !== 1) continue;
    let payload = {};
    try { payload = JSON.parse(row.payload_json || "{}"); } catch (e) {}
    await dispatchStep(env, { id: row.request_id, payload, area: row.area, contact: row.contact || "", photo: null, stage: nextStage, now });
    if (nextStage === 3) {
      await db.prepare("UPDATE job_searches SET stage = 4, next_step_at = NULL WHERE request_id = ?1").bind(row.request_id).run();
    }
    out.stepped++;
  }
  return out;
}

// One-time authenticated retry for a submitted request that reached no makers.
// Restricted to an explicit maker list; finishes the search so nobody else is contacted.
export async function retryUnsentSearch(env, id, makerIds, now = Date.now()) {
  const db = env.DB;
  const row = await db.prepare(
    "SELECT s.request_id, s.area, s.payload_json, s.finalized_at, s.cancelled_at, sub.contact " +
    "FROM job_searches s JOIN submissions sub ON sub.id = s.request_id WHERE s.request_id = ?1"
  ).bind(id).first();
  if (!row || !row.finalized_at || row.cancelled_at) return { ok: false, sent: [] };
  const upd = await db.prepare(
    "UPDATE job_searches SET stage = 4, next_step_at = NULL WHERE request_id = ?1 AND stage IN (1, 2, 3) " +
    "AND finalized_at IS NOT NULL AND cancelled_at IS NULL " +
    "AND NOT EXISTS (SELECT 1 FROM job_offers WHERE request_id = ?1) " +
    "AND NOT EXISTS (SELECT 1 FROM job_claims WHERE request_id = ?1)"
  ).bind(id).run();
  if (Number(upd.meta && upd.meta.changes) !== 1) return { ok: false, sent: [] };
  let payload = {};
  try { payload = JSON.parse(row.payload_json || "{}"); } catch (e) {}
  const sent = await dispatchStep(env, { id, payload, area: row.area, contact: row.contact || "", photo: null, stage: 1, now, onlyMakers: makerIds });
  return { ok: true, sent };
}

// ---- claim & draft finalization ----
async function loadRequest(db, id) {
  const row = await db.prepare("SELECT id, payload_json, contact, region FROM submissions WHERE id = ?1 AND role IN ('buyer', 'agent')").bind(id).first();
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload_json); } catch (e) {}
  return { ...row, payload };
}

async function loadSearchRow(db, id) {
  try {
    return await db.prepare("SELECT request_id, area, stage, started_at, finalized_at, cancelled_at FROM job_searches WHERE request_id = ?1").bind(id).first();
  } catch (e) { return null; }
}

function isDraftExpired(searchRow, now) {
  if (!searchRow || searchRow.finalized_at) return false;
  if (searchRow.cancelled_at) return true;
  const t = Date.parse(searchRow.started_at || "");
  return Number.isFinite(t) && now - t >= JOB_LIMITS.draftMinutes * 60000;
}

export async function notifyPrintFileReady(env, { id, payload, area, now = Date.now() }) {
  if (!env || !env.DB || !env.JOB_LINK_SECRET) return;
  let makers = [];
  try {
    makers = (await env.DB.prepare("SELECT maker_id FROM job_offers WHERE request_id = ?1").bind(id).all()).results || [];
  } catch (e) { return; }
  const seen = new Set();
  for (const row of makers) {
    if (seen.has(row.maker_id)) continue;
    seen.add(row.maker_id);
    const maker = await env.DB.prepare("SELECT contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(row.maker_id).first().catch(() => null);
    if (!maker || !isEmail(maker.contact)) continue;
    const claimUrl = SITE + "/jobs/claim?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "claim", id, row.maker_id, now));
    const stopUrl = SITE + "/jobs/stop?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "stop", id, row.maker_id, now));
    const msg = jobEmail({ id, payload, area, claimUrl, stopUrl, makerUrl: await makerPageUrl(env, row.maker_id), photo: null });
    msg.subject = "Print file ready: " + humanPartName(payload).slice(0, 70);
    await sendMail(env, true, { to: [maker.contact.trim()], reply_to: "hello@emitrun.com", ...msg });
  }
}

async function sendPhotoFollowup(env, { id, payload, area, photo, onlyMaker = null, now = Date.now() }) {
  if (!env || !env.DB || !env.JOB_LINK_SECRET || !photo) return;
  let makers = [];
  try {
    makers = (await env.DB.prepare("SELECT maker_id FROM job_offers WHERE request_id = ?1").bind(id).all()).results || [];
  } catch (e) { return; }
  const seen = new Set();
  for (const row of makers) {
    if (onlyMaker && row.maker_id !== onlyMaker) continue;
    if (seen.has(row.maker_id)) continue;
    seen.add(row.maker_id);
    const maker = await env.DB.prepare("SELECT contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(row.maker_id).first().catch(() => null);
    if (!maker || !isEmail(maker.contact)) continue;
    const claimUrl = SITE + "/jobs/claim?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "claim", id, row.maker_id, now));
    const stopUrl = SITE + "/jobs/stop?t=" + encodeURIComponent(await signToken(env.JOB_LINK_SECRET, "stop", id, row.maker_id, now));
    const msg = jobEmail({ id, payload, area, claimUrl, stopUrl, makerUrl: await makerPageUrl(env, row.maker_id), photo });
    msg.subject = "Buyer photo ready: " + humanPartName(payload).slice(0, 70);
    await sendMail(env, true, { to: [maker.contact.trim()], reply_to: "hello@emitrun.com", ...msg });
  }
}

async function sendClaimEmails(env, requestId, req, maker) {
  const buyerContact = line(req.contact);
  const part = humanPartName(req.payload).slice(0, 160);
  if (maker && isEmail(maker.contact)) {
    await sendMail(env, false, {
      to: [maker.contact.trim()],
      subject: "You took job " + requestId,
      text: ["You accepted this EmitRun job. Thank you!", "", "Reference: " + requestId, "Part: " + part,
        "Buyer area: " + line(req.region),
        "Buyer contact: " + (buyerContact || "none provided; email hello@emitrun.com with the reference"),
        "", "Please contact the buyer to arrange Pickup or Delivery. You see the full price upfront. EmitRun takes a platform fee and the rest goes to you. Early access pilot. Nothing is charged yet.", "", "EmitRun"].join("\n")
    });
  }
  const pay = env.DB ? await loadPayment(env.DB, requestId) : null;
  const payText = paymentLines(pay, { includeHandle: true });
  if (isEmail(buyerContact)) {
    await sendMail(env, true, {
      to: [buyerContact],
      subject: "A nearby maker took your EmitRun request " + requestId,
      html: "<h2>Maker found</h2><p>A nearby maker accepted your request " + escapeHtml(requestId) + " (" + escapeHtml(part) + "). They will email you about pickup or delivery. You do not need to do anything else.</p><p>Expected ready: about " + jobFacts(req.payload).minutes + " min of printing after the maker starts.</p><p>Early access pilot. Nothing is charged yet.</p>",
      text: ["Good news: a nearby maker has accepted your request " + requestId + " (" + part + ").",
        "The maker will contact you from or through the email you gave, to arrange Pickup or Delivery.",
        ...(payText.length ? payText : ["The maker will confirm the final price. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the maker. Early access pilot. Nothing is charged yet."]),
        "Questions: reply to this email or write to hello@emitrun.com with your reference.", "", "EmitRun"].join("\n\n")
    });
  }
}

export async function claimState(env, requestId, makerId, now = Date.now()) {
  const db = env.DB;
  const req = await loadRequest(db, requestId);
  if (!req) return { state: "missing" };
  const maker = await db.prepare("SELECT id, contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(makerId).first();
  if (!maker) return { state: "missing" };
  const search = await loadSearchRow(db, requestId);
  if (search && (search.cancelled_at || isDraftExpired(search, now))) {
    if (!search.cancelled_at) {
      const nowIso = new Date(now).toISOString();
      await db.prepare("UPDATE job_searches SET cancelled_at = ?2, stage = 4, next_step_at = NULL WHERE request_id = ?1 AND finalized_at IS NULL").bind(requestId, nowIso).run().catch(() => {});
      await db.prepare("INSERT INTO request_status (reference, status, updated_at) VALUES (?1, 'closed', ?2) ON CONFLICT(reference) DO UPDATE SET status = 'closed', updated_at = ?2").bind(requestId, nowIso).run().catch(() => {});
    }
    return { state: "cancelled", req: { ...req, contact: "" }, maker };
  }
  const isDraft = Boolean((search && !search.finalized_at) || (req.payload && req.payload.draft === true));
  const safeReq = isDraft ? { ...req, contact: "" } : req;
  const claim = await db.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?1").bind(requestId).first();
  if (claim) {
    if (claim.maker_id === makerId) return { state: isDraft ? "reserved" : "mine", req: safeReq, maker };
    return { state: "taken", req: safeReq, maker };
  }
  let st = null;
  try { st = await db.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(requestId).first(); } catch (e) {}
  if (st && st.status === "closed") return { state: "closed", req: safeReq, maker };
  return { state: "open", req: safeReq, maker, isDraft };
}

// Returns "won", "reserved", "mine", "taken", "cancelled", "closed" or "missing".
// Buyer contact is NEVER exposed unless the buyer has submitted (finalized) AND this maker claimed.
export async function claimJob(env, requestId, makerId, now = Date.now()) {
  const db = env.DB;
  const before = await claimState(env, requestId, makerId, now);
  if (before.state !== "open") return before;
  if (homePrintOnlyPayload(before.req && before.req.payload)) return { state: "closed", req: { ...before.req, contact: "" }, maker: before.maker };
  const nowIso = new Date(now).toISOString();
  let won = false;
  try {
    const r = await db.prepare("INSERT OR IGNORE INTO job_claims (request_id, maker_id, claimed_at) VALUES (?1, ?2, ?3)").bind(requestId, makerId, nowIso).run();
    won = Number(r.meta && r.meta.changes) === 1;
  } catch (e) { return { state: "missing" }; }
  const after = await claimState(env, requestId, makerId, now);
  if (!won) return after;
  try {
    await db.prepare(
      "INSERT INTO request_status (reference, status, updated_at) VALUES (?1, 'claimed', ?2) " +
      "ON CONFLICT(reference) DO UPDATE SET status = 'claimed', updated_at = ?2 WHERE request_status.status <> 'closed'"
    ).bind(requestId, nowIso).run();
  } catch (e) {}
  // Stop widening search immediately on claim.
  await db.prepare("UPDATE job_searches SET stage = 4, next_step_at = NULL WHERE request_id = ?1").bind(requestId).run().catch(() => {});

  // If the buyer hasn't finished submitting yet, reserve the job WITHOUT exposing buyer contact.
  if (after.state === "reserved") return after;

  await sendClaimEmails(env, requestId, after.req, after.maker);
  try {
    const { markAccepted } = await import("./fulfilment.js");
    await markAccepted(env, requestId, makerId, null);
  } catch (e) {}
  return { state: "won", req: after.req, maker: after.maker };
}

// Called when a buyer submits the final step for an early-start draft.
export async function finalizeDraft(env, { id, payload, area, contact, photo, now = Date.now() }) {
  if (!env || !env.DB) return;
  const db = env.DB;
  const nowIso = new Date(now).toISOString();
  const prev = await loadSearchRow(db, id);
  area = routingArea(area, payload);
  await db.prepare(
    "UPDATE job_searches SET finalized_at = ?2, area = ?3, payload_json = ?4 WHERE request_id = ?1 AND cancelled_at IS NULL"
  ).bind(id, nowIso, area, JSON.stringify(payload || {})).run().catch(() => {});

  const claim = await db.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?1").bind(id).first().catch(() => null);
  if (claim) {
    // A maker already reserved this draft — now that buyer has submitted, share contact with the winning maker & email buyer.
    const maker = await db.prepare("SELECT id, contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(claim.maker_id).first().catch(() => null);
    await sendClaimEmails(env, id, { id, payload, region: area, contact }, maker);
    if (photo) await sendPhotoFollowup(env, { id, payload, area, photo, onlyMaker: claim.maker_id, now });
    return;
  }
  const offered = await db.prepare("SELECT 1 FROM job_offers WHERE request_id = ?1").bind(id).first().catch(() => null);
  if (!offered) {
    const nextAt = new Date(now + JOB_LIMITS.step2Minutes * 60000).toISOString();
    await db.prepare("UPDATE job_searches SET next_step_at = ?2, payload_json = ?3 WHERE request_id = ?1 AND cancelled_at IS NULL").bind(id, nextAt, JSON.stringify(payload || {})).run().catch(() => {});
    await dispatchStep(env, { id, payload, area, contact, photo, stage: 1, now });
    return;
  }
  if (photo) await sendPhotoFollowup(env, { id, payload, area, photo, now });
  // If buyer changed their postal area before submitting, ping stage 1 for the new area.
  if (prev && !prev.cancelled_at && hasRoutingArea(area) &&
      (parseArea(prev.area).prefix !== parseArea(area).prefix || parseArea(prev.area).country !== parseArea(area).country)) {
    await dispatchStep(env, { id, payload, area, contact, photo, stage: 1, now });
  }
}

export async function stopJobEmails(env, makerId) {
  try {
    await env.DB.prepare("INSERT OR IGNORE INTO job_optout (maker_id, opted_out_at) VALUES (?1, ?2)").bind(makerId, new Date().toISOString()).run();
    return true;
  } catch (e) { return false; }
}

// ---- small pages (dark default + light mode via /theme.js, PWA-enabled) ----
export function page(title, bodyHtml, status = 200) {
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />' +
    "<title>" + escapeHtml(title) + " — EmitRun</title><meta name=\"robots\" content=\"noindex\" />" +
    '<meta name="color-scheme" content="dark light" /><meta name="theme-color" content="#06060E" />' +
    '<meta name="apple-mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />' +
    '<meta name="apple-mobile-web-app-title" content="EmitRun" />' +
    '<link rel="manifest" href="/manifest.webmanifest" />' +
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />' +
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" /><link rel="stylesheet" href="/styles.css" />' +
    '<script src="/theme.js"></script></head><body><header class="header"><a class="brand" href="/" aria-label="EmitRun home">' +
    '<img src="/logo-mark.png" alt="" width="32" height="32" class="brand-mark" /><span>EmitRun</span></a><div class="header-actions">' +
    '<button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button>' +
    '</div></header><main class="legal" id="legal"><h1>' + escapeHtml(title) + "</h1>" + bodyHtml +
    '<p class="legal-actions"><a class="btn-ghost" href="/">Back to EmitRun</a></p></main></body></html>';
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
}
