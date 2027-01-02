// EmitRun early-access intake endpoint (Cloudflare Pages Function + D1).
// Stores no raw IP address and writes no personal data to logs.
import { R2_LIMITS, UPLOADS_PAUSED, reserveUpload, rollbackUpload } from "../_shared/r2-quota.js";
import { verifyUploadTurnstile } from "../_shared/turnstile.js";
import { checkSafety, safetyResponse } from "../_shared/safety.js";
import { homePrintOnlyPayload, homePrintOnlyResponse } from "../_shared/parts-catalog.js";
import { notifyLater } from "../_shared/notify.js";
import { captureLocation, dispatchJobsLater, finalizeDraft, makerPageUrl, verifyDraftToken } from "../_shared/jobs.js";
import { cleanPrinterIds, printerById, printerLabel, requestNeeds, cleanMesh } from "../_shared/printers.js";
import { priceEstimate } from "../_shared/estimate.js";
import { statusToken } from "../_shared/status-link.js";
import { validateLearnedVector, knownPart, plausibleForPart, saveLearnedVector } from "../_shared/learned.js";
import { sanitizeKitParts } from "../_shared/identify-parts.js";
import { buildCapabilities, saveMakerProfile } from "../_shared/capabilities.js";
import { recordRequestedJob } from "../_shared/fulfilment.js";
import { looksLikeStreetAddress } from "../_shared/agent.js";
import { hmacHex } from "../_shared/hash.js";

const MAX_BYTES = 16 * 1024; // includes room for the carried photo fingerprint and a parts kit
const PILOT_TERMS_VERSION = "pilot-v0.4";
const UPLOAD_UNVERIFIED = "We couldn't verify this upload (security check). Your request is saved without the file. Please try again from your browser, or describe the part.";

const MAKER_CATEGORIES = [
  "Home 3D Printer (FDM/SLA/SLS)",
  "Small CNC Mill (3-Axis/5-Axis)",
  "Laser / Sheet Metal"
];
const BUYER_PROCESSES = ["3D Print", "CNC Machining", "Hybrid 3D + CNC Swarm"];
const BUYER_FULFILLMENT = ["Local pickup", "Local shipping"];
const MAKER_TURNAROUND = ["same-day", "24h", "48h"];
const NEEDED_WITHIN = ["4h", "24h", "48h", "no_rush", "asap", "this_week"];
const SUPPLIER_WAIT = ["same_day", "1-3_days", "1-2_weeks", "3+_weeks", "discontinued"];
const BUYER_TYPES = ["business", "homeowner", "hobby"];
const CURRENCIES = ["USD", "EUR", "GBP"];
const PHOTO_META_KEYS = ["name", "type", "size_bytes", "width", "height", "stored"];
const ALLOWED_DESIGN_LICENSES = ["own", "cc0", "cc-by", "cc-by-sa", "cc-by-nc", "permission", "unsure"];
const PERMISSION_NEEDED_LICENSES = ["cc-by-nc", "unsure"];

function downloadedDesign(data, upload) {
  if (upload && !upload.photo) return true;
  const details = clean(data && data.file_details, 1000);
  if (!details) return false;
  return /https?:\/\//i.test(details) || /\.(stl|3mf|step|stp)\b/i.test(details);
}

function checkDesignLicense(raw) {
  const value = clean(raw, 40).toLowerCase();
  if (!value) return { ok: false, error: "Say whether this is your own design, or choose the licence of the downloaded design." };
  if (!ALLOWED_DESIGN_LICENSES.includes(value)) {
    return { ok: false, error: "Choose Own design, CC0, CC BY, CC BY-SA, CC BY-NC (or other non-commercial), explicit permission from designer, or Not sure." };
  }
  return { ok: true, value };
}

function applyDesignLicense(data, payload) {
  const license = checkDesignLicense(data.design_license);
  if (!license.ok) return license;
  payload.design_license = license.value;
  if (!PERMISSION_NEEDED_LICENSES.includes(license.value)) return { ok: true };
  if (asBool(data.permission_claimed)) {
    const note = clean(data.permission_note, 300);
    if (note.length < 3) return { ok: false, error: "Say where or how you have the designer's permission (a link or a short note)." };
    payload.permission_claimed = true;
    payload.permission_note = note;
    return { ok: true };
  }
  payload.needs_designer_permission = true;
  const askUrl = clean(data.designer_ask_url, 300);
  if (askUrl) payload.designer_ask_url = askUrl;
  return { ok: true };
}

// Optional 3D file upload (STL / 3MF / STEP, max 25 MB), stored privately in R2 through the FILES binding.
// If FILES is not bound, the submission is still saved and only the file metadata is recorded.
const MAX_FILE_BYTES = R2_LIMITS.fileBytes;
const MAX_MULTIPART_BYTES = MAX_FILE_BYTES + 64 * 1024;
const FILE_FORMATS = { stl: "STL", "3mf": "3MF", step: "STEP", stp: "STEP" };
const MACHINE_FILE_EXT = ["gcode", "gco", "bgcode", "g", "nc", "tap"];

function fileExtension(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

function safeFileName(name) {
  const base = clean(String(name || "").split(/[\\/]/).pop(), 120).replace(/[^A-Za-z0-9._ -]/g, "_");
  return base || "model";
}

function startsWithBytes(bytes, sig) {
  if (bytes.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (bytes[i] !== sig[i]) return false;
  return true;
}

function looksLikeGcode(bytes) {
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 4096));
  if (/^\s*solid\b/i.test(head) && /facet\s+normal/i.test(head)) return false;
  let hits = 0;
  for (const line of head.split(/\r?\n/).slice(0, 60)) {
    if (/^\s*(;|\(|$)/.test(line)) continue;
    if (/^\s*(G\d+|M\d+|T\d+)\b/i.test(line)) hits++;
  }
  return hits >= 3;
}

// Checks extension and content. Returns { ok, format, ext } or { ok: false, error }.
function checkGeometryFile(name, bytes) {
  const ext = fileExtension(name);
  if (MACHINE_FILE_EXT.includes(ext) || looksLikeGcode(bytes)) {
    return { ok: false, error: "Machine files (G-code) are not accepted. Upload an STL, 3MF or STEP file." };
  }
  const format = FILE_FORMATS[ext];
  if (!format) return { ok: false, error: "Only STL, 3MF or STEP files can be uploaded." };
  if (!bytes.length) return { ok: false, error: "The uploaded file is empty." };
  const isZip = startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]);
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 2048));
  const isStep = /ISO-10303-21/i.test(head);
  if (format === "3MF" && !isZip) return { ok: false, error: "This .3mf file does not look like a 3MF file." };
  if (format === "STEP" && !isStep) return { ok: false, error: "This file does not look like a STEP file." };
  if (format === "STL" && (isZip || isStep)) return { ok: false, error: "This file is not an STL file." };
  return { ok: true, format, ext: format === "STEP" ? "step" : ext };
}

// Removes APP1-APP15 segments (EXIF, XMP, ICC...) and comments from a JPEG, keeping APP0/JFIF and the image data.
// Phones and browsers can add such segments even after a canvas re-draw, so the server strips them instead of rejecting.
// Returns the cleaned bytes, or null if the JPEG structure is not valid.
export function stripJpegMetadata(bytes) {
  if (!(bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8)) return null;
  const keep = [0xff, 0xd8];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    while (i < bytes.length && bytes[i] === 0xff) i++; // fill bytes
    if (i >= bytes.length) return null;
    const marker = bytes[i++];
    if (marker === 0xd9) { keep.push(0xff, 0xd9); return new Uint8Array(keep); }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { keep.push(0xff, marker); continue; }
    if (marker === 0x00 || i + 2 > bytes.length) return null;
    const len = (bytes[i] << 8) | bytes[i + 1];
    if (len < 2 || i + len > bytes.length) return null;
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) {
      keep.push(0xff, marker);
      for (let k = 0; k < len; k++) keep.push(bytes[i + k]);
    }
    i += len;
    if (marker === 0xda) {
      // Entropy-coded scan data: copy until the next real marker (FF 00 and restart markers belong to the scan).
      const start = i;
      while (i < bytes.length) {
        if (bytes[i] !== 0xff) { i++; continue; }
        let j = i + 1;
        while (j < bytes.length && bytes[j] === 0xff) j++;
        if (j >= bytes.length) { i = bytes.length; break; }
        const m = bytes[j];
        if (m === 0x00 || (m >= 0xd0 && m <= 0xd7)) { i = j + 1; continue; }
        break;
      }
      for (let k = start; k < i; k++) keep.push(bytes[k]);
    }
  }
  return new Uint8Array(keep);
}

// Removes metadata chunks from a PNG (eXIf, text, iCCP, tIME). Returns null if the structure is not valid.
export function stripPngMetadata(bytes) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 8 || !sig.every((b, k) => bytes[k] === b)) return null;
  const out = [...sig];
  let i = 8;
  const drop = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "iCCP", "tIME"]);
  while (i + 12 <= bytes.length) {
    const len = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const end = i + 12 + len;
    if (end > bytes.length) return null;
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    if (!drop.has(type)) for (let k = i; k < end; k++) out.push(bytes[k]);
    i = end;
    if (type === "IEND") return new Uint8Array(out);
  }
  return null;
}

// Removes EXIF, XMP and ICC chunks from a WebP and clears their VP8X flags. Returns null if not valid.
export function stripWebpMetadata(bytes) {
  const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WEBP") return null;
  const chunks = [];
  let i = 12;
  while (i + 8 <= bytes.length) {
    const type = tag(i);
    const len = (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
    const end = i + 8 + len + (len & 1);
    if (i + 8 + len > bytes.length) return null;
    if (type !== "EXIF" && type !== "XMP " && type !== "ICCP") chunks.push(bytes.slice(i, Math.min(end, bytes.length)));
    i = end;
  }
  if (!chunks.length) return null;
  const body = [];
  for (const c of chunks) {
    const t = String.fromCharCode(c[0], c[1], c[2], c[3]);
    if (t === "VP8X" && c.length > 8) c[8] &= ~0x2c; // clear ICC, EXIF, XMP flags
    for (const b of c) body.push(b);
  }
  const size = 4 + body.length;
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >>> 24) & 0xff, 0x57, 0x45, 0x42, 0x50, ...body]);
}

// Cleans a homepage photo. Returns { bytes, format, ext } or null if it is not a valid JPEG, PNG or WebP.
export function cleanPhoto(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const b = stripJpegMetadata(bytes);
    return b ? { bytes: b, format: "JPEG", ext: "jpg" } : null;
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const b = stripPngMetadata(bytes);
    return b ? { bytes: b, format: "PNG", ext: "png" } : null;
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) {
    const b = stripWebpMetadata(bytes);
    return b ? { bytes: b, format: "WebP", ext: "webp" } : null;
  }
  return null;
}

async function sha256Hex(buf) {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": "default-src 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
    }, extra || {})
  });
}

function clean(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

function asBool(v) {
  return v === true || v === "true" || v === "yes" || v === 1 || v === "1";
}

function looksLikeEmbeddedBytes(v) {
  if (typeof v !== "string") return false;
  if (v.length > 240) return true;
  return /^(data:|blob:)/i.test(v) || /base64,/i.test(v);
}

function photoMeta(raw) {
  if (raw == null || raw === "") return { ok: true, value: null };
  if (typeof raw === "string") {
    return { ok: false, error: "Photo uploads must send metadata only. The image itself stays in the browser." };
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Photo details must be a small metadata object." };
  }
  for (const key of Object.keys(raw)) {
    if (!PHOTO_META_KEYS.includes(key)) {
      return { ok: false, error: "Photo details must be metadata only (name, type, size, dimensions)." };
    }
    if (looksLikeEmbeddedBytes(raw[key])) {
      return { ok: false, error: "Photo uploads must send metadata only. The image itself stays in the browser." };
    }
  }
  const name = clean(raw.name, 120);
  const type = clean(raw.type, 80).toLowerCase();
  if (type && type !== "image/*" && !/^image\/[a-z0-9.+-]+$/.test(type)) {
    return { ok: false, error: "Photo type must be an image." };
  }
  const size = Number(raw.size_bytes);
  if (raw.size_bytes != null && raw.size_bytes !== "" && (!Number.isFinite(size) || size < 0 || size > 20 * 1024 * 1024)) {
    return { ok: false, error: "Photo size metadata is invalid." };
  }
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (raw.width != null && raw.width !== "" && (!Number.isInteger(width) || width < 0 || width > 20000)) {
    return { ok: false, error: "Photo dimensions are invalid." };
  }
  if (raw.height != null && raw.height !== "" && (!Number.isInteger(height) || height < 0 || height > 20000)) {
    return { ok: false, error: "Photo dimensions are invalid." };
  }
  if (!name && !type && !(size > 0)) return { ok: true, value: null };
  return {
    ok: true,
    value: {
      name: name || "photo",
      type: type || "image/*",
      size_bytes: Number.isFinite(size) ? Math.round(size) : 0,
      width: Number.isInteger(width) ? width : 0,
      height: Number.isInteger(height) ? height : 0,
      stored: "metadata_only"
    }
  };
}

function moneyAmount(v) {
  if (v == null || v === "") return { ok: true, value: null };
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10000000) return { ok: false, error: "Enter a valid amount." };
  return { ok: true, value: Math.round(n * 100) / 100 };
}

function currencyCode(v, fallback) {
  const code = clean(v, 3).toUpperCase();
  if (!code) return { ok: true, value: fallback || "USD" };
  if (!CURRENCIES.includes(code)) return { ok: false, error: "Choose USD, EUR, or GBP." };
  return { ok: true, value: code };
}

function refId(role) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return (role === "maker" ? "ER-MKR-" : "ER-BUY-") + s;
}

const MAKER_FORM_FIELDS = ["models", "materials", "region", "hourly_rate", "local_pickup", "turnaround", "webhook_api_opt_in", "business_name", "business_type", "opening_hours", "walk_in_pickup", "country", "nozzle_mm", "enclosed", "tolerance_mm", "lead_time_days", "accepting_jobs", "material_colours", "delivery"];
const BUYER_FORM_FIELDS = [
  "project", "quantity", "process", "region", "timeline", "needed_within", "file_details",
  "part_number", "fulfillment", "supplier_quote_amount", "supplier_quote_currency",
  "supplier_wait", "max_pay_amount", "max_pay_currency", "buyer_type", "design_license",
  "permission_claimed", "permission_note", "designer_ask_url"
];

function hasUploadedContent(value) {
  return Boolean(value && typeof value === "object" && typeof value.arrayBuffer === "function" && (value.size > 0 || value.name));
}

// Maps native browser form fields to the same shape as the JSON payload.
function plainFormBody(form) {
  const invalid = { error: "Invalid request." };
  const scalar = (key) => {
    const values = form.getAll(key);
    if (values.length > 1) throw new Error("Duplicate field");
    if (!values.length) return undefined;
    if (typeof values[0] !== "string") throw new Error("Unexpected file");
    return values[0];
  };
  try {
    const role = scalar("role");
    if (role !== "maker" && role !== "buyer") return { error: "role must be \"maker\" or \"buyer\"." };
    const data = {};
    for (const key of role === "maker" ? MAKER_FORM_FIELDS : BUYER_FORM_FIELDS) {
      const value = scalar(key);
      if (value !== undefined) data[key] = value;
    }
    if (role === "maker") {
      const printers = form.getAll("printers");
      if (printers.some((c) => typeof c !== "string")) return invalid;
      data.printers = printers;
      const categories = form.getAll("categories");
      if (categories.some((c) => typeof c !== "string")) return invalid;
      data.categories = categories;
      data.local_pickup = data.local_pickup === undefined || data.local_pickup === "" ? "" : asBool(data.local_pickup);
      data.webhook_api_opt_in = asBool(data.webhook_api_opt_in);
    } else {
      if (!data.timeline && data.needed_within) data.timeline = data.needed_within;
      if (data.permission_claimed != null && data.permission_claimed !== "") data.permission_claimed = asBool(data.permission_claimed);
      const file = form.get("file");
      if (typeof file === "string" && file !== "") return invalid;
      if (hasUploadedContent(file) && !(data.file_details || "").trim()) {
        data.file_details = safeFileName(file.name) + " (3D file selected)";
      }
      for (const prefix of ["supplier_quote", "max_pay"]) {
        if (prefix === "supplier_quote" && !(data.supplier_quote_amount || "").trim()) delete data.supplier_quote_currency;
        if (prefix === "max_pay" && !(data.max_pay_amount || "").trim()) delete data.max_pay_currency;
      }
    }
    const files = form.getAll("file");
    if (files.length > 1) return { error: "Please upload only one 3D file per request." };
    for (const [key, value] of form.entries()) {
      if (key !== "file" && typeof value !== "string" && hasUploadedContent(value)) {
        if (key === "photo" || key === "broken_part_photo") {
          return { error: "Photos stay in your browser. Enter a part name or part number instead." };
        }
        return { error: "Please upload only one 3D file per request." };
      }
    }
    const consent = scalar("pilot_terms_accepted");
    const body = {
      role,
      contact: scalar("contact") || "",
      website_url: scalar("website_url") || "",
      pilot_terms_accepted: consent === "true",
      data
    };
    if (!body.website_url.trim()) {
      if (role === "maker") {
        if (data.local_pickup === "") return { error: "Say whether you offer pickup." };
        if (!data.turnaround) return { error: "Choose a valid turnaround window." };
      } else if (!data.fulfillment) {
        return { error: "Choose Pickup or Delivery." };
      }
    }
    const text = JSON.stringify(body);
    if (text.length > MAX_BYTES) return { error: "Payload too large." };
    return { text };
  } catch (e) {
    return invalid;
  }
}

function escapeHtml(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

async function htmlFormResponse(response, state) {
  const body = await response.json();
  const saved = (response.status === 201 || response.status === 200) && body.ok === true;
  const savedWithoutFile = body.saved === true && body.id;
  let heading, paragraphs = [];
  if (saved || savedWithoutFile) {
    heading = "Thank you — your request is in";
    if (savedWithoutFile) {
      heading = "Your request has been saved without the file";
      paragraphs.push(body.code === "upload_verification_failed" ? UPLOAD_UNVERIFIED : "Uploads are paused right now. Your request has been saved without the file. You do not need to send it again.");
    } else if (body.id) {
      paragraphs.push(state.role === "maker"
        ? "Thanks for joining as a founding maker. We will reach out to the contact you shared before the first routed jobs."
        : "Thanks. We will review your part and reply to the contact you shared with a pilot quote.");
      if (body.file) paragraphs.push(body.file.stored ? "Your 3D file was stored privately." : "Your 3D file was not stored. Only its details were saved with your request.");
    } else {
      paragraphs.push("Thanks.");
    }
    if (body.id) paragraphs.push("Your reference: " + body.id);
    paragraphs.push("This is an unpaid expression of interest. No payment was taken.");
  } else {
    heading = "We could not send your request";
    paragraphs.push(body.error || "Something went wrong. Please check your details and try again.");
  }
  const ok = saved || savedWithoutFile;
  const anchor = state.role === "maker" ? "/#intake" : state.role === "buyer" ? "/#formBuyer" : "/#intake";
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1" />' +
    '<meta name="robots" content="noindex" />' +
    '<meta name="color-scheme" content="dark light" />' +
    '<meta name="theme-color" content="#06060E" />' +
    '<script src="/theme.js?v=20261230-23"></script>' +
    '<title>EmitRun — Local Manufacturing ' + (ok ? 'Request Received' : 'Request Error') + '</title>' +
    '<link rel="stylesheet" href="/styles.css" />' +
    '<style>body{background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;margin:0;display:block;min-height:0}' +
    '.intake-result{box-sizing:border-box;max-width:40rem;margin:0 auto;padding:32px 20px;font-size:16px;line-height:1.6;overflow-wrap:anywhere}' +
    '.intake-result h1{font-size:28px;line-height:1.25}.intake-result a{color:var(--blue);text-decoration:underline;display:inline-flex;align-items:center;min-height:44px;margin-right:20px}</style>' +
    '</head><body><main class="intake-result"><header class="header intake-result-header"><strong>EmitRun</strong><button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button></header><h1>' + escapeHtml(heading) + '</h1>' +
    paragraphs.map((x, i) => '<p' + (!ok && i === 0 ? ' role="alert"' : '') + '>' + escapeHtml(x) + '</p>').join('') +
    '<nav aria-label="Continue"><a href="' + anchor + '">Back to the forms</a><a href="/">EmitRun homepage</a></nav></main></body></html>';
  return new Response(html, {
    status: savedWithoutFile ? 201 : response.status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": "default-src 'none'; script-src " + state.origin + "/theme.js; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    }
  });
}

export async function onRequest(context) {
  const { request } = context;
  const type = request.headers.get("content-type") || "";
  const accept = request.headers.get("accept") || "";
  const isForm = /^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type);
  const state = {
    html: request.method === "POST" && isForm && /text\/html/i.test(accept) && !/application\/json/i.test(accept),
    role: null,
    origin: new URL(request.url).origin
  };
  const response = await handleIntake(context, state);
  return state.html ? htmlFormResponse(response, state) : response;
}

async function handleIntake(context, state) {
  const { request, env } = context;
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed. Use POST." }, 405, { Allow: "POST" });
  }

  const isMultipart = /^multipart\/form-data\b/i.test(request.headers.get("content-type") || "");
  const bodyLimit = isMultipart ? MAX_MULTIPART_BYTES : MAX_BYTES;
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > bodyLimit) return json({ ok: false, error: isMultipart ? "The file is too large. Maximum size is 25 MB." : "Payload too large." }, 400);

  let text;
  let upload = null; // optional 3D file from a multipart submission
  let turnstileToken = null;
  if (isMultipart) {
    let form;
    let tooLarge = false;
    try {
      // Enforce the limit even when Content-Length is absent or incorrect.
      const chunks = [];
      let total = 0;
      if (request.body) {
        const reader = request.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > bodyLimit) {
            tooLarge = true;
            try { await reader.cancel(); } catch (ignored) { /* already closed */ }
            throw new Error("Request too large");
          }
          chunks.push(value);
        }
      }
      form = await new Response(new Blob(chunks), {
        headers: { "Content-Type": request.headers.get("content-type") || "" }
      }).formData();
    } catch (e) {
      return json({ ok: false, error: tooLarge ? "The file is too large. Maximum size is 25 MB." : "Invalid request body." }, 400);
    }
    turnstileToken = form.get("cf-turnstile-response");
    if (!form.has("payload") && form.has("role")) {
      state.html = true;
      if (typeof form.get("role") === "string") state.role = form.get("role");
    } else {
      state.html = false;
    }
    if (form.getAll("file").length > 1) return json({ ok: false, error: "Please upload only one 3D file per request." }, 400);
    if (!form.has("payload") && form.has("role")) {
      state.html = true;
      const mapped = plainFormBody(form);
      if (typeof form.get("role") === "string") state.role = form.get("role");
      if (mapped.error) return json({ ok: false, error: mapped.error }, 400);
      text = mapped.text;
    } else {
      const payloadField = form.get("payload");
      if (typeof payloadField !== "string" || payloadField.length > MAX_BYTES) {
        return json({ ok: false, error: "Invalid request." }, 400);
      }
      text = payloadField;
    }
    const fileField = form.get("file");
    if (fileField && typeof fileField === "object" && typeof fileField.arrayBuffer === "function" && (fileField.size > 0 || fileField.name)) {
      if (fileField.size > MAX_FILE_BYTES) return json({ ok: false, error: "The file is too large. Maximum size is 25 MB." }, 400);
      upload = { name: fileField.name || "model", type: fileField.type || "", bytes: new Uint8Array(await fileField.arrayBuffer()) };
    }
    // Homepage photo flow: the re-drawn JPEG is sent as "photo" together with a JSON "payload", only when the request is submitted.
    const photoField = form.get("photo");
    if (!upload && form.has("payload") && photoField && typeof photoField === "object" && typeof photoField.arrayBuffer === "function" && photoField.size > 0) {
      if (photoField.size > 3 * 1024 * 1024) return json({ ok: false, error: "The photo is too large." }, 400);
      const bytes = new Uint8Array(await photoField.arrayBuffer());
      const cleaned = cleanPhoto(bytes);
      if (!cleaned) return json({ ok: false, error: "Please send a photo (JPEG, PNG or WebP)." }, 400);
      upload = { name: "photo." + cleaned.ext, type: "image/" + cleaned.ext.replace("jpg", "jpeg"), bytes: cleaned.bytes, photo: cleaned };
    }
  } else try {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return json({ ok: false, error: "Payload too large." }, 400);
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch (e) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  if (/^application\/x-www-form-urlencoded\b/i.test(request.headers.get("content-type") || "")) {
    const form = new URLSearchParams(text);
    if (form.has("payload")) {
      if (form.getAll("payload").length !== 1) return json({ ok: false, error: "Invalid request." }, 400);
      text = form.get("payload");
    } else {
      state.html = true;
      state.role = form.get("role");
      const mapped = plainFormBody(form);
      if (mapped.error) return json({ ok: false, error: mapped.error }, 400);
      text = mapped.text;
    }
  }

  let body;
  try { body = JSON.parse(text); } catch (e) {
    return json({ ok: false, error: "Invalid JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  // Honeypot: bots that fill the hidden field get a silent success and nothing is stored.
  if (typeof body.website_url === "string" && body.website_url.trim() !== "") {
    return json({ ok: true }, 200);
  }

  const role = body.role;
  if (role !== "maker" && role !== "buyer") {
    return json({ ok: false, error: "role must be \"maker\" or \"buyer\"." }, 400);
  }

  const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : {};
  if (role === "buyer") {
    const unsafe = checkSafety(
      data.project, data.file_details, data.part_number, data.part_description, data.description, data.photo_description,
      data.photo && typeof data.photo === "object" ? data.photo.name : "",
      upload && !upload.photo ? upload.name : ""
    );
    if (unsafe) return json(safetyResponse(unsafe), 422);
    const restricted = homePrintOnlyPayload({ ...data, file: upload ? { name: upload.name } : data.file, photo: upload && upload.photo ? { name: upload.name } : data.photo })
      || homePrintOnlyPayload({ photo: data.photo });
    if (restricted) return json(homePrintOnlyResponse(restricted), 422);
    if (env && env.DB && env.JOB_LINK_SECRET && typeof data.draft_id === "string" && typeof data.draft_token === "string" &&
        await verifyDraftToken(env.JOB_LINK_SECRET, data.draft_token, data.draft_id)) {
      const draft = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role = 'buyer'").bind(data.draft_id).first().catch(() => null);
      let previous = {};
      try { previous = JSON.parse((draft && draft.payload_json) || "{}"); } catch (e) {}
      const draftRestricted = homePrintOnlyPayload(previous);
      if (draftRestricted) return json(homePrintOnlyResponse(draftRestricted), 422);
    }
  }
  const contact = clean(body.contact, 160);
  if (contact.length < 3) return json({ ok: false, error: "A contact (email, X handle, or GitHub handle) is required." }, 400);

  const termsAccepted = body.pilot_terms_accepted === true || data.pilot_terms_accepted === true;
  if (!termsAccepted) {
    return json({ ok: false, error: "The early-access pilot acceptance box must be ticked." }, 400);
  }

  const region = clean(data.region, 120);
  if (!region) return json({ ok: false, error: "City / postal area is required." }, 400);
  if (looksLikeStreetAddress(region)) return json({ ok: false, error: "Please share only a city or postal area, no street address." }, 400);

  let fileInfo = null;
  if (upload) {
    if (role !== "buyer") return json({ ok: false, error: "File uploads are only accepted with a buyer request." }, 400);
    const check = upload.photo ? { ok: true, format: upload.photo.format, ext: upload.photo.ext } : checkGeometryFile(upload.name, upload.bytes);
    if (!check.ok) return json({ ok: false, error: check.error }, 400);
    fileInfo = {
      name: safeFileName(upload.name),
      format: check.format,
      ext: check.ext,
      size_bytes: upload.bytes.length,
      sha256: await sha256Hex(upload.bytes),
      stored: "not_stored"
    };
  }

  const payload = { pilot_terms_accepted: true, pilot_terms_version: PILOT_TERMS_VERSION };

  if (role === "maker") {
    const cats = Array.isArray(data.categories) ? data.categories.filter((c) => MAKER_CATEGORIES.includes(c)) : [];
    const unique = Array.from(new Set(cats));
    if (!unique.length) return json({ ok: false, error: "Pick at least one machine category." }, 400);
    const printers = cleanPrinterIds(data.printers);
    let models = clean(data.models, 200);
    if (!models && printers.length) models = printers.map((id) => printerLabel(printerById(id))).join(", ").slice(0, 200);
    if (!models) return json({ ok: false, error: "Pick your printer(s), or type the model under Other." }, 400);
    payload.categories = unique;
    payload.models = models;
    if (printers.length) payload.printers = printers;
    payload.materials = clean(data.materials, 200);
    payload.region = region;
    payload.hourly_rate = clean(data.hourly_rate, 40);
    const business = clean(data.business_name, 80);
    const types = ["hardware store", "repair cafe", "phone repair", "print shop", "library or makerspace", "other"];
    if (business) {
      payload.business_name = business;
      const kind = clean(data.business_type, 40);
      if (types.includes(kind)) payload.business_type = kind;
      const hours = clean(data.opening_hours, 120);
      if (hours) payload.opening_hours = hours;
      if (data.walk_in_pickup === "yes" || data.walk_in_pickup === true) payload.walk_in_pickup = true;
      if (data.walk_in_pickup === "no" || data.walk_in_pickup === false) payload.walk_in_pickup = false;
    }
    if (data.local_pickup != null && data.local_pickup !== "") payload.local_pickup = asBool(data.local_pickup);
    const turnaround = clean(data.turnaround, 20);
    if (turnaround) {
      if (!MAKER_TURNAROUND.includes(turnaround)) return json({ ok: false, error: "Choose a valid turnaround window." }, 400);
      payload.turnaround = turnaround;
    }
    if (data.webhook_api_opt_in != null && data.webhook_api_opt_in !== "") {
      payload.webhook_api_opt_in = asBool(data.webhook_api_opt_in);
    }
    if (data.country) payload.country = clean(data.country, 2).toUpperCase();
    if (data.nozzle_mm != null && data.nozzle_mm !== "") payload.nozzle_mm = Number(data.nozzle_mm);
    if (data.enclosed != null && data.enclosed !== "") payload.enclosed = asBool(data.enclosed);
    if (data.tolerance_mm != null && data.tolerance_mm !== "") payload.tolerance_mm = Number(data.tolerance_mm);
    if (data.lead_time_days != null && data.lead_time_days !== "") payload.lead_time_days = Number(data.lead_time_days);
    if (data.material_colours) payload.material_colours = clean(data.material_colours, 120);
    if (data.delivery != null && data.delivery !== "") payload.delivery = asBool(data.delivery);
    if (data.accepting_jobs != null && data.accepting_jobs !== "") payload.accepting_jobs = asBool(data.accepting_jobs);
  } else {
    const photo = photoMeta(data.photo);
    if (!photo.ok) return json({ ok: false, error: photo.error }, 400);
    const fileDetails = clean(data.file_details, 1000);
    const partNumber = clean(data.part_number, 120);
    let project = clean(data.project, 160);
    const neededWithin = clean(data.needed_within, 20);
    const legacy = !!(project && data.quantity != null && data.quantity !== "" && data.process);
    if (legacy) {
      const qty = Number(data.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return json({ ok: false, error: "Quantity must be a whole number of at least 1." }, 400);
      if (!BUYER_PROCESSES.includes(data.process)) return json({ ok: false, error: "Choose a valid process." }, 400);
      payload.project = project;
      payload.quantity = qty;
      payload.process = data.process;
    } else {
      if (!project && !partNumber && !fileDetails && !photo.value) {
        return json({ ok: false, error: "Add a 3D file or link, a photo, or a part name / part number." }, 400);
      }
      if (!neededWithin) return json({ ok: false, error: "Say when you need the part." }, 400);
      if (!NEEDED_WITHIN.includes(neededWithin)) return json({ ok: false, error: "Choose a valid needed-within window." }, 400);
      project = project || partNumber || (photo.value ? "Photo request" : "File request");
      const qty = data.quantity == null || data.quantity === "" ? 1 : Number(data.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return json({ ok: false, error: "Quantity must be a whole number of at least 1." }, 400);
      const process = data.process && BUYER_PROCESSES.includes(data.process) ? data.process : "3D Print";
      payload.project = project;
      payload.quantity = qty;
      payload.process = process;
      payload.needed_within = neededWithin;
    }
    if (partNumber) payload.part_number = partNumber;
    payload.region = region;
    payload.timeline = clean(data.timeline, 80) || neededWithin;
    payload.file_details = fileDetails;
    const fulfillment = clean(data.fulfillment, 40);
    if (fulfillment) {
      if (!BUYER_FULFILLMENT.includes(fulfillment)) return json({ ok: false, error: "Choose Pickup or Delivery." }, 400);
      payload.fulfillment = fulfillment;
    }
    if (neededWithin && !payload.needed_within) {
      if (!NEEDED_WITHIN.includes(neededWithin)) return json({ ok: false, error: "Choose a valid needed-within window." }, 400);
      payload.needed_within = neededWithin;
    }
    const supplierWait = clean(data.supplier_wait, 20);
    if (supplierWait) {
      if (!SUPPLIER_WAIT.includes(supplierWait)) return json({ ok: false, error: "Choose a valid supplier wait." }, 400);
      payload.supplier_wait = supplierWait;
    }
    const buyerType = clean(data.buyer_type, 20);
    if (buyerType) {
      if (!BUYER_TYPES.includes(buyerType)) return json({ ok: false, error: "Choose who the part is for." }, 400);
      payload.buyer_type = buyerType;
    }
    const quoteAmt = moneyAmount(data.supplier_quote_amount);
    if (!quoteAmt.ok) return json({ ok: false, error: quoteAmt.error }, 400);
    if (quoteAmt.value != null) {
      const quoteCur = currencyCode(data.supplier_quote_currency, "USD");
      if (!quoteCur.ok) return json({ ok: false, error: quoteCur.error }, 400);
      payload.supplier_quote_amount = quoteAmt.value;
      payload.supplier_quote_currency = quoteCur.value;
    }
    const maxPay = moneyAmount(data.max_pay_amount);
    if (!maxPay.ok) return json({ ok: false, error: maxPay.error }, 400);
    if (maxPay.value != null) {
      const maxCur = currencyCode(data.max_pay_currency, "USD");
      if (!maxCur.ok) return json({ ok: false, error: maxCur.error }, 400);
      payload.max_pay_amount = maxPay.value;
      payload.max_pay_currency = maxCur.value;
    }
    if (photo.value) payload.photo = photo.value;
    if (downloadedDesign(data, upload) || data.design_license) {
      const license = applyDesignLicense(data, payload);
      if (!license.ok) return json({ ok: false, error: license.error }, 400);
    }
    if (data.mesh != null) {
      const mesh = cleanMesh(data.mesh);
      if (!mesh) return json({ ok: false, error: "The 3D file measurements are not valid. Choose the file again and retry." }, 400);
      payload.mesh = mesh;
    }
    const claimedSha = typeof data.sha256 === "string" ? data.sha256.trim().toLowerCase()
      : (data.source && typeof data.source.sha256 === "string" ? data.source.sha256.trim().toLowerCase() : "");
    if (/^[a-f0-9]{64}$/.test(claimedSha)) payload.sha256 = claimedSha;
  }

  if (!env.DB) return json({ ok: false, error: "Intake storage unavailable." }, 503);

  const filesEnabled = Boolean(env.FILES);
  let uploadPaused = false;
  let uploadUnverified = false;
  let turnstileChecked = false;
  // Carried photo fingerprint from the homepage photo check, only for a confirmed "Make this part" choice.
  let learnCandidate = null;
  if (role === "buyer" && typeof data.chosen_part === "string" && knownPart(data.chosen_part)) payload.chosen_part = data.chosen_part;
  if (role === "buyer" && typeof data.model_url === "string" && /^https:\/\/(www\.)?(printables\.com\/model\/|thingiverse\.com\/thing:)/i.test(data.model_url.trim())) {
    payload.model_url = data.model_url.trim().slice(0, 300);
  }
  if (role === "buyer" && typeof data.draft_kind === "string" && /^(tube|adapter|sleeve|knob|clip|block)$/.test(data.draft_kind)) payload.draft_kind = data.draft_kind;
  if (role === "buyer" && data.made_for_you === true) payload.made_for_you = true;
  if (role === "buyer" && typeof data.ai_design_id === "string" && /^AI[A-Z0-9]{10}$/.test(data.ai_design_id)) {
    payload.ai_design = { id: data.ai_design_id, status: "ready" };
  }
  if (role === "buyer" && Array.isArray(data.parts) && data.parts.length) {
    payload.parts = sanitizeKitParts(data.parts);
    payload.split_allowed = data.split_allowed !== false;
    const firstMat = payload.parts.find((part) => part.material);
    if (firstMat) payload.material = firstMat.material;
    payload.maker_requirements = {
      enclosure: payload.parts.some((part) => part.maker_requirements && part.maker_requirements.enclosure),
      hardened_nozzle: payload.parts.some((part) => part.maker_requirements && part.maker_requirements.hardened_nozzle)
    };
    payload.enclosed = payload.maker_requirements.enclosure;
    payload.hardened_nozzle = payload.maker_requirements.hardened_nozzle;
  }
  if (role === "buyer" && typeof data.chosen_part === "string" && knownPart(data.chosen_part)) {
    const vec = validateLearnedVector(data.learn_vec);
    if (vec && plausibleForPart(vec, data.chosen_part)) learnCandidate = { slug: data.chosen_part, vec };
  }
  if (fileInfo && filesEnabled) {
    if (upload.bytes.length > R2_LIMITS.fileBytes) {
      return json({ ok: false, error: "The file is too large. Maximum size is 25 MB." }, 400);
    }
    try {
      if (!env.FILES || typeof env.FILES.put !== "function" || typeof env.FILES.delete !== "function") {
        uploadPaused = true;
      } else if (!(turnstileChecked = true, await verifyUploadTurnstile(env, request, turnstileToken))) {
        uploadPaused = true;
        uploadUnverified = true;
      }
    } catch (e) {
      uploadPaused = true;
    }
  }

  let draftId = null;
  let previousLocation = {};
  if (role === "buyer" && typeof data.draft_id === "string" && typeof data.draft_token === "string") {
    if (await verifyDraftToken(env.JOB_LINK_SECRET, data.draft_token, data.draft_id)) {
      const existing = await env.DB.prepare("SELECT id, payload_json FROM submissions WHERE id = ?1 AND role = 'buyer' AND contact = ''").bind(data.draft_id).first().catch(() => null);
      if (existing) {
        draftId = data.draft_id;
        try { previousLocation = JSON.parse(existing.payload_json || "{}"); } catch (e) {}
      }
    }
  }
  captureLocation(payload, request, data.country || body.country, previousLocation);

  const createdAt = new Date().toISOString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = draftId || refId(role);
    let fileKey = null;
    if (fileInfo) {
      fileInfo.stored = "not_stored";
      delete fileInfo.storage_ref;
      if (filesEnabled && !uploadPaused) {
        const candidateKey = "intake/" + id + "/" + fileInfo.sha256 + "." + fileInfo.ext;
        try {
          const reservation = await reserveUpload(env, request, candidateKey, upload.bytes.length);
          if (reservation && reservation.ok === true) {
            fileKey = candidateKey;
          } else {
            uploadPaused = true;
          }
        } catch (e) {
          if (/UNIQUE constraint failed: intake_r2_objects\.object_key|PRIMARY KEY constraint failed: intake_r2_objects/i.test(String(e && e.message))) {
            continue;
          }
          // Fail closed: never write to R2 if the quota cannot be checked.
          uploadPaused = true;
        }
        if (fileKey) {
          try {
            const written = await env.FILES.put(fileKey, upload.bytes, {
              storageClass: "Standard",
              httpMetadata: { contentType: "application/octet-stream", cacheControl: "private, no-store" },
              customMetadata: { submission_id: id, sha256: fileInfo.sha256, format: fileInfo.format },
              sha256: hexBytes(fileInfo.sha256)
            });
            if (written === null) throw new Error("File was not stored");
            fileInfo.stored = "r2";
            fileInfo.storage_ref = fileKey;
          } catch (e) {
            await rollbackUpload(env, fileKey);
            fileKey = null; // storage failed: keep the request, record metadata only
            uploadPaused = true;
          }
        }
      }
      payload.file = {
        name: fileInfo.name,
        format: fileInfo.format,
        size_bytes: fileInfo.size_bytes,
        sha256: fileInfo.sha256,
        stored: fileInfo.stored
      };
      if (fileInfo.storage_ref) payload.file.storage_ref = fileInfo.storage_ref;
    }
    try {
      if (draftId) {
        await updateDraftSubmission(env.DB, { id, payload, contact, region, file: fileInfo });
      } else {
        await insertSubmission(env.DB, { id, role, payload, contact, region, createdAt, file: fileInfo });
      }
      // Confirmed photo match ("Make this part"): remember the photo's fingerprint for that part, never the photo.
      if (learnCandidate && role === "buyer" && upload && upload.photo && !uploadUnverified) {
        const verified = turnstileChecked || await verifyUploadTurnstile(env, request, turnstileToken);
        if (verified) {
          const save = saveLearnedVector(env.DB, learnCandidate.slug, learnCandidate.vec, null);
          if (typeof context.waitUntil === "function") context.waitUntil(save); else await save;
        }
      }
      notifyLater(context, { id, role, createdAt, payload, area: region, contact });
      if (role === "maker") {
        const built = buildCapabilities(id, { ...payload, printers: payload.printers, materials: payload.materials }, region, { cfCountry: payload.cf_country || payload.country });
        if (built.ok) {
          const emailHash = contact.includes("@") ? await hmacHex(env.JOB_LINK_SECRET || "emitrun-email-hash", "email|" + contact.trim().toLowerCase()) : null;
          await saveMakerProfile(env.DB, id, built.value, emailHash).catch(() => {});
        }
      }
      if (role === "buyer") {
        await recordRequestedJob(env, { requestId: id, payload, contact, region, createdAt, fileSha: (fileInfo && fileInfo.sha256) || payload.sha256 }).catch(() => {});
      }
      if (role === "buyer" && !payload.needs_designer_permission) {
        const photoArg = upload && upload.photo ? { bytes: upload.photo.bytes, ext: upload.photo.ext } : null;
        if (draftId) {
          const fin = finalizeDraft(env, { id, payload, area: region, contact, photo: photoArg }).catch(() => {});
          if (typeof context.waitUntil === "function") context.waitUntil(fin); else await fin;
        } else {
          dispatchJobsLater(context, { id, payload, area: region, contact, photo: photoArg });
        }
      }
      if (uploadPaused) {
        const extra = {};
        if (role === "buyer") {
          const tok = await statusToken(env, id);
          if (tok) extra.status_url = "/status?r=" + encodeURIComponent(id) + "&t=" + tok;
          const needs = requestNeeds(payload);
          extra.estimate = priceEstimate({ slug: payload.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: payload.quantity });
        }
        return json({
          ok: false,
          saved: true,
          id,
          ...extra,
          error: uploadUnverified ? UPLOAD_UNVERIFIED : UPLOADS_PAUSED,
          ...(uploadUnverified ? { code: "upload_verification_failed" } : {}),
          file: { stored: false, sha256: fileInfo.sha256 }
        }, 503);
      }
      const res = { ok: true, id };
      if (role === "maker") {
        const mUrl = await makerPageUrl(env, id);
        if (mUrl) res.maker_url = mUrl;
      }
      if (role === "buyer") {
        const tok = await statusToken(env, id);
        if (tok) res.status_url = "/status?r=" + encodeURIComponent(id) + "&t=" + tok;
        const needs = requestNeeds(payload);
        res.estimate = priceEstimate({ slug: payload.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: payload.quantity });
      }
      if (fileInfo) res.file = { stored: fileInfo.stored === "r2", sha256: fileInfo.sha256 };
      return json(res, 201);
    } catch (e) {
      if (fileKey) await rollbackUpload(env, fileKey);
      if (!/UNIQUE|PRIMARY KEY/i.test(String(e && e.message))) break;
      // A new reference ID is tried only for the saved request; do not repeat the R2 write.
      if (fileInfo && filesEnabled) uploadPaused = true;
    }
  }
  return json({ ok: false, error: "Could not save your submission. Please try again." }, 500);
}

// Inserts the submission. When a file is attached, also records its SHA-256 and storage key
// in the file_* columns (migration 0002). If that migration has not been applied yet,
// falls back to the original insert; the same details are kept in payload_json.file.
async function updateDraftSubmission(db, row) {
  if (row.file) {
    try {
      await db.prepare(
        "UPDATE submissions SET payload_json = ?1, contact = ?2, region = ?3, file_sha256 = ?4, file_key = ?5, file_name = ?6, file_size_bytes = ?7, file_format = ?8, file_stored = ?9 WHERE id = ?10"
      ).bind(
        JSON.stringify(row.payload), row.contact, row.region,
        row.file.sha256, row.file.storage_ref || null, row.file.name, row.file.size_bytes, row.file.format, row.file.stored, row.id
      ).run();
      return;
    } catch (e) {
      if (!/no such column|has no column/i.test(String(e && e.message))) throw e;
    }
  }
  await db.prepare(
    "UPDATE submissions SET payload_json = ?1, contact = ?2, region = ?3 WHERE id = ?4"
  ).bind(JSON.stringify(row.payload), row.contact, row.region, row.id).run();
}

async function insertSubmission(db, row) {
  if (row.file) {
    try {
      await db.prepare(
        "INSERT INTO submissions (id, role, payload_json, contact, region, created_at, file_sha256, file_key, file_name, file_size_bytes, file_format, file_stored) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)"
      ).bind(
        row.id, row.role, JSON.stringify(row.payload), row.contact, row.region, row.createdAt,
        row.file.sha256, row.file.storage_ref || null, row.file.name, row.file.size_bytes, row.file.format, row.file.stored
      ).run();
      return;
    } catch (e) {
      if (!/no such column|has no column/i.test(String(e && e.message))) throw e;
    }
  }
  await db.prepare(
    "INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
  ).bind(row.id, row.role, JSON.stringify(row.payload), row.contact, row.region, row.createdAt).run();
}
