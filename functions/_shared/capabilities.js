// Maker capabilities matching emitrun.maker-capabilities.v0-draft.
// Coarse region only. Never a street address.
import { PRINTERS, printerById, printerLabel, cleanPrinterIds } from "./printers.js";
import { fleetCanMake, loadFleet, makerFleetPublic } from "./printer-fleet.js";
import { looksLikeStreetAddress } from "./agent.js";
import { parseArea } from "./jobs.js";

export const CAP_SCHEMA = "emitrun.maker-capabilities.v0-draft";
const ISO2 = /^[A-Z]{2}$/;
const MATERIALS = ["PLA", "PETG", "TPU", "ASA", "ABS", "Nylon", "PC", "Resin"];

const clean = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max) : "";

export function nodeIdFromMaker(makerId) {
  const raw = String(makerId || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 32);
  return raw ? "node_" + raw : null;
}

export function handleFromMaker(makerId) {
  const tail = String(makerId || "").replace(/[^A-Z0-9]/gi, "").slice(-6).toLowerCase();
  return "maker-" + (tail || "local");
}

function countryOf(data, region, cfCountry) {
  const given = clean(data && data.country, 2).toUpperCase();
  if (ISO2.test(given)) return given === "UK" ? "GB" : given;
  const parsed = parseArea(region);
  if (parsed.country) return parsed.country;
  const cf = clean(cfCountry, 2).toUpperCase();
  if (ISO2.test(cf)) return cf === "UK" ? "GB" : cf;
  return "";
}

function processOf(printer) {
  if (!printer) return "fdm";
  if (printer.kind === "resin") return "msla";
  return "fdm";
}

export function printerCapability(id, extras = {}) {
  const p = printerById(id);
  if (!p || !p.build) return null;
  const enclosed = extras.enclosed != null ? Boolean(extras.enclosed) : (p.enclosed === true || p.form_factor === "enclosed_corexy" || p.form_factor === "resin_msla");
  const out = {
    model: printerLabel(p),
    form_factor: p.form_factor,
    process: processOf(p),
    build_volume_mm: { x: p.build[0], y: p.build[1], z: p.build[2] },
    enclosed
  };
  if (out.process === "fdm") {
    const nozzle = Number(extras.nozzle_mm);
    out.nozzle_mm = Number.isFinite(nozzle) && nozzle > 0 && nozzle <= 2 ? nozzle : 0.4;
  }
  return out;
}

function parseMaterials(data) {
  if (Array.isArray(data.materials_stock) && data.materials_stock.length) {
    const out = [];
    for (const row of data.materials_stock.slice(0, 12)) {
      if (!row || typeof row !== "object") continue;
      const type = clean(row.type, 40);
      if (!type) continue;
      const colours = Array.isArray(row.colours) ? row.colours.map((c) => clean(c, 40)).filter(Boolean).slice(0, 12) : [];
      out.push({ type, colours, in_stock: row.in_stock !== false && row.in_stock !== "false" && row.in_stock !== 0 });
    }
    if (out.length) return out;
  }
  const text = clean(data.materials, 200);
  const types = [];
  for (const name of MATERIALS) {
    if (new RegExp("\\b" + name + "\\b", "i").test(text)) types.push(name);
  }
  if (!types.length && text) types.push(text.split(/[,;/]/)[0].trim().slice(0, 40) || "PLA");
  if (!types.length) types.push("PLA");
  const colours = clean(data.material_colours, 120).split(/[,;/]/).map((c) => c.trim()).filter(Boolean).slice(0, 12);
  return types.map((type) => ({ type, colours, in_stock: data.materials_in_stock !== false && data.materials_in_stock !== "no" }));
}

function leadDays(data) {
  const n = Number(data.lead_time_days);
  if (Number.isInteger(n) && n >= 0 && n <= 60) return n;
  if (data.turnaround === "same-day") return 0;
  if (data.turnaround === "24h") return 1;
  if (data.turnaround === "48h") return 2;
  return 2;
}

export function buildCapabilities(makerId, data, region, opts = {}) {
  const coarse = clean(region || data.region || data.coarse_region, 120);
  if (!coarse) return { ok: false, error: "City / postal area is required." };
  if (looksLikeStreetAddress(coarse)) return { ok: false, error: "Please share only a city or postal area, no street address." };
  const country = countryOf(data, coarse, opts.cfCountry);
  if (!country) return { ok: false, error: "Add a country, or a city or postal area that includes one." };

  const modes = [];
  if (Array.isArray(data.delivery_modes)) {
    for (const m of data.delivery_modes) if (m === "pickup" || m === "delivery") modes.push(m);
  }
  if (!modes.length) {
    if (data.local_pickup === true || data.local_pickup === "yes" || data.local_pickup === "true") modes.push("pickup");
    if (data.delivery === true || data.delivery === "yes" || data.offers_delivery === true) modes.push("delivery");
    if (!modes.length) modes.push("pickup");
  }
  const uniqueModes = Array.from(new Set(modes));

  const ids = cleanPrinterIds(data.printers);
  const extras = { nozzle_mm: data.nozzle_mm, enclosed: data.enclosed };
  let printers = ids.map((id) => printerCapability(id, extras)).filter(Boolean);
  if (!printers.length && clean(data.models, 200)) {
    printers = [{
      model: clean(data.models, 80),
      form_factor: "desktop",
      process: /resin/i.test(data.models) ? "msla" : "fdm",
      build_volume_mm: { x: 180, y: 180, z: 180 },
      enclosed: Boolean(data.enclosed),
      ...( /resin/i.test(data.models) ? {} : { nozzle_mm: Number(data.nozzle_mm) > 0 ? Number(data.nozzle_mm) : 0.4 })
    }];
  }
  if (!printers.length) return { ok: false, error: "Pick your printer(s), or type the model under Other." };

  const tol = Number(data.tolerance_mm);
  const tolerance = Number.isFinite(tol) && tol > 0 && tol <= 5 ? Math.round(tol * 1000) / 1000 : 0.3;
  const accepting = data.accepting_jobs === false || data.accepting_jobs === "false" || data.accepting_jobs === "no" ? false : true;
  const node_id = nodeIdFromMaker(makerId);
  const cap = {
    schema_version: CAP_SCHEMA,
    node_id,
    country,
    coarse_region: coarse,
    delivery_modes: uniqueModes,
    printers,
    materials: parseMaterials(data),
    tolerance_mm: { value: tolerance, verified: false },
    lead_time_days: leadDays(data),
    accepting_jobs: accepting,
    updated_at: new Date(opts.now || Date.now()).toISOString().replace(/\.\d{3}Z$/, "Z")
  };
  return { ok: true, value: cap };
}

export function capabilitiesPublic(row) {
  if (!row) return null;
  let cap = {};
  try { cap = JSON.parse(row.capabilities_json || "{}"); } catch (e) { cap = {}; }
  return {
    node_id: row.node_id,
    handle: row.handle,
    country: row.country,
    coarse_region: row.coarse_region,
    delivery_modes: cap.delivery_modes || [],
    printers: (cap.printers || []).map((p) => ({
      model: p.model,
      form_factor: p.form_factor,
      process: p.process,
      build_volume_mm: p.build_volume_mm,
      enclosed: p.enclosed === true
    })),
    materials: (cap.materials || []).map((m) => ({ type: m.type, colours: m.colours || [], in_stock: m.in_stock === true })),
    tolerance_mm: cap.tolerance_mm || { value: row.tolerance_mm, verified: false },
    lead_time_days: row.lead_time_days,
    accepting_jobs: row.accepting_jobs === 1
  };
}

function bedFits(printers, size) {
  if (!size) return true;
  const need = size.slice().sort((a, b) => a - b);
  return (printers || []).some((p) => {
    const b = p.build_volume_mm;
    if (!b) return false;
    const bed = [b.x, b.y, b.z].sort((a, c) => a - c);
    return need.every((s, i) => s <= bed[i]);
  });
}

function hasMaterial(materials, material) {
  if (!material) return true;
  const want = String(material).toLowerCase();
  return (materials || []).some((m) => m.in_stock && String(m.type).toLowerCase() === want);
}

export function regionMatches(buyerRegion, maker) {
  const a = parseArea(buyerRegion);
  const makerText = (maker.coarse_region || "") + " " + (maker.country || "");
  const b = parseArea(makerText);
  if (maker.country && a.country && maker.country !== a.country) return false;
  const buyer = String(buyerRegion || "").toLowerCase();
  const makerRegion = String(maker.coarse_region || "").toLowerCase();
  if (buyer && makerRegion && (buyer.includes(makerRegion) || makerRegion.includes(buyer.split(",")[0].trim()))) return true;
  if (a.prefix && b.prefix && a.prefix === b.prefix) return true;
  if (a.country && maker.country && a.country === maker.country && !a.prefix) return true;
  const city = buyer.replace(/\b\d{4,6}\b/g, "").replace(/\b[a-z]{2}\b/g, "").trim();
  if (city.length >= 3 && makerRegion.includes(city)) return true;
  return false;
}

export async function saveMakerProfile(db, makerId, cap, emailHash) {
  const handle = handleFromMaker(makerId);
  await db.prepare(
    "INSERT INTO maker_profiles (maker_id, node_id, handle, status, country, coarse_region, delivery_modes_json, printers_json, materials_json, tolerance_mm, tolerance_verified, lead_time_days, accepting_jobs, email_hash, capabilities_json, updated_at) " +
    "VALUES (?1, ?2, ?3, 'pending', ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10, ?11, ?12, ?13, ?14) " +
    "ON CONFLICT(maker_id) DO UPDATE SET country = ?4, coarse_region = ?5, delivery_modes_json = ?6, printers_json = ?7, materials_json = ?8, tolerance_mm = ?9, lead_time_days = ?10, accepting_jobs = ?11, email_hash = COALESCE(?12, email_hash), capabilities_json = ?13, updated_at = ?14"
  ).bind(
    makerId, cap.node_id, handle, cap.country, cap.coarse_region,
    JSON.stringify(cap.delivery_modes), JSON.stringify(cap.printers), JSON.stringify(cap.materials),
    cap.tolerance_mm.value, cap.lead_time_days, cap.accepting_jobs ? 1 : 0, emailHash || null,
    JSON.stringify(cap), cap.updated_at
  ).run();
}

export async function discoverMakers(db, { area, size, material, country, grams, enclosure, hardened_nozzle } = {}) {
  const empty = {
    ok: true,
    count: 0,
    area: area || "",
    summary: "No makers here yet. We'll alert makers nearby and tell you when one claims it.",
    makers: []
  };
  if (!db || !area) return empty;
  let rows = [];
  try {
    rows = (await db.prepare(
      "SELECT maker_id, node_id, handle, status, country, coarse_region, printers_json, materials_json, capabilities_json, accepting_jobs, lead_time_days, tolerance_mm FROM maker_profiles WHERE status = 'approved' AND accepting_jobs = 1"
    ).bind().all()).results || [];
  } catch (e) {
    return empty;
  }
  const matched = [];
  for (const row of rows) {
    if (country && row.country && country !== row.country) continue;
    if (!regionMatches(area, row)) continue;
    let printers = [];
    let materials = [];
    try { printers = JSON.parse(row.printers_json || "[]"); } catch (e) {}
    try { materials = JSON.parse(row.materials_json || "[]"); } catch (e) {}
    const fleet = await loadFleet(db, row.maker_id);
    if (fleet.ready && fleet.printers.length) {
      if (!fleetCanMake(fleet.printers, { size, material, grams, enclosure, enclosed: enclosure, hardened_nozzle })) continue;
    } else {
      if (!bedFits(printers, size)) continue;
      if (!hasMaterial(materials, material)) continue;
    }
    matched.push({ row, printers, materials, fleet });
  }
  if (!matched.length) return empty;
  const place = matched[0].row.coarse_region;
  const mats = Array.from(new Set(matched.flatMap((m) => m.materials.filter((x) => x.in_stock).map((x) => x.type))));
  const matBit = material ? material : (mats[0] || "listed materials");
  const summary = matched.length + " maker" + (matched.length === 1 ? "" : "s") + " near " + place + " with " + matBit + " and a bed that fits";
  return {
    ok: true,
    count: matched.length,
    area: area,
    summary,
    makers: matched.map((m) => {
      const pub = capabilitiesPublic(m.row);
      if (m.fleet && m.fleet.ready && m.fleet.printers.length) Object.assign(pub, makerFleetPublic(m.fleet.printers));
      return pub;
    })
  };
}

export { PRINTERS };
