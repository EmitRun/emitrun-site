// Declared maker printers, filament slots, matching, and buyer-safe summaries.
// Coarse capability only on public surfaces. Never grams, exact status, or location.
import { PRINTERS, printerById, printerLabel, printerCard } from "./printers.js";
import { makerMatchReason, pegToClearance, printerFitOk } from "./fit-model.js";

export const FLEET_STATUSES = ["idle", "printing", "paused", "offline"];
export const FEEDERS = ["AMS", "CFS", "MMU", "single"];
export const NOZZLE_TYPES = ["brass", "hardened"];
export const MATERIALS = ["PLA", "PETG", "TPU", "ASA", "ABS", "Nylon", "PC", "PA-CF", "Resin"];
export const GRAMS_FACTOR = 1.15;

const clean = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max) : "";
const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export function isPreviewHost(request) {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    if (!host.endsWith(".pages.dev")) return false;
    if (host === "emitrun.pages.dev") return false;
    // Deployment hash hosts are production snapshots, including 09a1e82d.emitrun.pages.dev.
    if (/^[0-9a-f]{8}\.emitrun\.pages\.dev$/.test(host)) return false;
    return true;
  } catch (e) {
    return false;
  }
}

export function slotCount(feeder) {
  if (feeder === "AMS" || feeder === "CFS") return 4;
  if (feeder === "MMU") return 5;
  return 1;
}

export function catalogChoice(id) {
  const p = printerById(id);
  if (!p || !p.build) return null;
  const card = printerCard(p);
  return {
    id: p.id,
    label: printerLabel(p),
    brand: p.brand,
    model: p.model,
    build: p.build.slice(),
    enclosed: card.enclosed === true,
    feeder: p.multicolor === "AMS" || p.multicolor === "CFS" || p.multicolor === "MMU" ? p.multicolor : "single",
    materials: p.materials.slice()
  };
}

export function catalogList() {
  return PRINTERS.filter((p) => p.id !== "resin-other" && p.build).map((p) => catalogChoice(p.id)).filter(Boolean);
}

export function defaultSlots(feeder, nowIso) {
  const n = slotCount(feeder);
  const slots = [];
  for (let i = 0; i < n; i++) {
    slots.push({
      slot_index: i,
      material: i === 0 ? "PLA" : "",
      colour: i === 0 ? "black" : "",
      colour_hex: i === 0 ? "#1a1a1a" : "#888888",
      grams_left: i === 0 ? 800 : 0,
      humidity_pct: null,
      can_load: i !== 0,
      updated_at: nowIso
    });
  }
  return slots;
}

function cleanHex(v) {
  const s = clean(v, 7);
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : "#888888";
}

export function normalizePrinter(input, makerId, nowIso) {
  const catalogId = clean(input && input.catalog_id, 80);
  const spec = catalogChoice(catalogId);
  if (!spec) return { ok: false, error: "Pick a printer from the catalog." };
  const name = clean(input.name, 60) || spec.label;
  const nozzle = num(input.nozzle_mm, 0.1, 2) || 0.4;
  const nozzleType = NOZZLE_TYPES.includes(input.nozzle_type) ? input.nozzle_type : "brass";
  const enclosed = input.enclosed === true || input.enclosed === 1 || input.enclosed === "1" || input.enclosed === "true"
    ? true
    : input.enclosed === false || input.enclosed === 0 || input.enclosed === "0" || input.enclosed === "false"
      ? false
      : spec.enclosed;
  const feeder = FEEDERS.includes(input.feeder) ? input.feeder : spec.feeder;
  const canLoad = Array.isArray(input.can_load)
    ? input.can_load.map((m) => clean(m, 20)).filter((m) => MATERIALS.includes(m)).slice(0, 8)
    : spec.materials.slice();
  const status = FLEET_STATUSES.includes(input.status) ? input.status : "idle";
  const printerId = clean(input.printer_id, 40) || ("prn_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4));
  const slotsIn = Array.isArray(input.slots) ? input.slots : defaultSlots(feeder, nowIso);
  const slots = [];
  const maxSlots = slotCount(feeder);
  for (let i = 0; i < maxSlots; i++) {
    const row = slotsIn[i] || {};
    const material = MATERIALS.includes(row.material) ? row.material : "";
    slots.push({
      slot_id: clean(row.slot_id, 40) || (printerId + "_s" + i),
      printer_id: printerId,
      maker_id: makerId,
      slot_index: i,
      material,
      colour: clean(row.colour, 40),
      colour_hex: cleanHex(row.colour_hex),
      grams_left: num(row.grams_left, 0, 5000),
      humidity_pct: num(row.humidity_pct, 0, 100),
      can_load: row.can_load === true || row.can_load === 1 || row.can_load === "1" || (!material && row.can_load !== false),
      updated_at: nowIso
    });
  }
  return {
    ok: true,
    value: {
      printer_id: printerId,
      maker_id: makerId,
      catalog_id: catalogId,
      name,
      model: spec.label,
      nozzle_mm: Math.round(nozzle * 100) / 100,
      nozzle_type: nozzleType,
      enclosed,
      build_x: spec.build[0],
      build_y: spec.build[1],
      build_z: spec.build[2],
      feeder,
      can_load: canLoad,
      status,
      job_name: clean(input.job_name, 80) || null,
      progress_pct: num(input.progress_pct, 0, 100),
      minutes_left: input.minutes_left == null || input.minutes_left === "" ? null : Math.round(num(input.minutes_left, 0, 20000) || 0),
      ready_at: clean(input.ready_at, 40) || null,
      layer_current: input.layer_current == null || input.layer_current === "" ? null : Math.round(num(input.layer_current, 0, 100000) || 0),
      layer_total: input.layer_total == null || input.layer_total === "" ? null : Math.round(num(input.layer_total, 0, 100000) || 0),
      updated_at: nowIso,
      slots
    }
  };
}

function volumeFits(printer, size) {
  if (!size) return true;
  const need = size.slice().sort((a, b) => a - b);
  const bed = [printer.build_x, printer.build_y, printer.build_z].sort((a, b) => a - b);
  return need.every((s, i) => s <= bed[i]);
}

function materialEq(a, b) {
  return String(a || "").toLowerCase() === String(b || "").toLowerCase();
}

export function printerCanMake(printer, needs) {
  const req = needs || {};
  if (!volumeFits(printer, req.size)) return { ok: false, reason: "build volume" };
  if ((req.enclosure || req.enclosed) && !printer.enclosed) return { ok: false, reason: "enclosure" };
  if (req.hardened_nozzle && printer.nozzle_type !== "hardened") return { ok: false, reason: "hardened nozzle" };
  const material = req.material;
  const fit = printerFitOk(printer, req);
  if (!fit.ok) return fit;
  if (!material) return { ok: true, reason: "fits" };
  const needGrams = typeof req.grams === "number" && Number.isFinite(req.grams) ? req.grams * GRAMS_FACTOR : null;
  const slots = printer.slots || [];
  for (const slot of slots) {
    if (slot.material && materialEq(slot.material, material)) {
      if (needGrams == null || (slot.grams_left != null && slot.grams_left >= needGrams)) {
        return { ok: true, reason: "loaded", slot: slot.slot_index };
      }
    }
  }
  const canLoad = (printer.can_load || []).some((m) => materialEq(m, material))
    || slots.some((s) => s.can_load && s.material && materialEq(s.material, material));
  let materialHit = null;
  if (canLoad) {
    const loadedSame = slots.filter((s) => materialEq(s.material, material));
    if (!loadedSame.length) materialHit = { ok: true, reason: "can load" };
    else if (needGrams == null || loadedSame.some((s) => s.grams_left == null || s.grams_left >= needGrams)) {
      materialHit = { ok: true, reason: "can load" };
    }
  }
  if (!material && !materialHit) materialHit = { ok: true, reason: "fits" };
  if (!materialHit) return { ok: false, reason: "material or grams" };
  return materialHit;
}

export function fleetCanMake(printers, needs) {
  return (printers || []).some((p) => printerCanMake(p, needs).ok);
}

export function matchReport(printers, needs) {
  return (printers || []).map((p) => {
    const hit = printerCanMake(p, needs);
    return { printer_id: p.printer_id, name: p.name, model: p.model, match: hit.ok, reason: hit.reason };
  });
}

export function makerMatchReport(printers, needs) {
  return matchReport(printers, needs).map((row) => ({
    ...row,
    reason: makerMatchReason(row.reason)
  }));
}

export function makerPrinterView(printer) {
  const p = printer || {};
  return {
    printer_id: p.printer_id,
    catalog_id: p.catalog_id,
    name: p.name,
    model: p.model,
    nozzle_mm: p.nozzle_mm,
    nozzle_type: p.nozzle_type,
    enclosed: p.enclosed,
    build_x: p.build_x,
    build_y: p.build_y,
    build_z: p.build_z,
    feeder: p.feeder,
    can_load: p.can_load,
    status: p.status,
    job_name: p.job_name,
    progress_pct: p.progress_pct,
    minutes_left: p.minutes_left,
    ready_at: p.ready_at,
    layer_current: p.layer_current,
    layer_total: p.layer_total,
    updated_at: p.updated_at,
    slots: p.slots || [],
    ready_for_orders: true,
    precision_ready: Boolean(p.calibrated_at)
  };
}

export function publicCapability(printers) {
  const list = printers || [];
  const enclosed = list.filter((p) => p.enclosed).length;
  const loaded = Array.from(new Set(list.flatMap((p) => (p.slots || []).map((s) => s.material).filter(Boolean))));
  const noun = enclosed === 1 ? "enclosed printer" : "enclosed printers";
  const mat = loaded.length ? loaded.join(" and ") + " loaded" : "no filament declared";
  const fitCalibrated = list.some((p) => p.calibrated_at);
  const base = list.length ? enclosed + " " + noun + ", " + mat : "No printers declared yet.";
  return {
    printer_count: list.length,
    enclosed_printer_count: enclosed,
    loaded_materials: loaded,
    fit_calibrated: fitCalibrated,
    summary: fitCalibrated ? base + ". Precision ready" : base
  };
}

export function makerFleetPublic(printers) {
  const cap = publicCapability(printers);
  return {
    capability_summary: cap.summary,
    printer_count: cap.printer_count,
    enclosed_printer_count: cap.enclosed_printer_count,
    loaded_materials: cap.loaded_materials
  };
}

function rowPrinter(row, slots) {
  let canLoad = [];
  try { canLoad = JSON.parse(row.can_load_json || "[]"); } catch (e) { canLoad = []; }
  return {
    printer_id: row.printer_id,
    maker_id: row.maker_id,
    catalog_id: row.catalog_id,
    name: row.name,
    model: (catalogChoice(row.catalog_id) || {}).label || row.catalog_id,
    nozzle_mm: row.nozzle_mm,
    nozzle_type: row.nozzle_type,
    enclosed: row.enclosed === 1,
    build_x: row.build_x,
    build_y: row.build_y,
    build_z: row.build_z,
    feeder: row.feeder,
    can_load: canLoad,
    status: row.status,
    job_name: row.job_name,
    progress_pct: row.progress_pct,
    minutes_left: row.minutes_left,
    ready_at: row.ready_at,
    layer_current: row.layer_current,
    layer_total: row.layer_total,
    updated_at: row.updated_at,
    slide_clearance_mm: row.slide_clearance_mm == null ? null : Number(row.slide_clearance_mm),
    press_clearance_mm: row.press_clearance_mm == null ? null : Number(row.press_clearance_mm),
    calibrated_at: row.calibrated_at || null,
    coupon_version: row.coupon_version || null,
    calibration_material: row.calibration_material || null,
    slots: (slots || []).filter((s) => s.printer_id === row.printer_id).map((s) => ({
      slot_id: s.slot_id,
      slot_index: s.slot_index,
      material: s.material || "",
      colour: s.colour || "",
      colour_hex: s.colour_hex || "#888888",
      grams_left: s.grams_left,
      humidity_pct: s.humidity_pct,
      can_load: s.can_load === 1,
      updated_at: s.updated_at
    }))
  };
}

export async function fleetTablesReady(db) {
  if (!db) return false;
  try {
    const row = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'maker_printers'").bind().first();
    return Boolean(row);
  } catch (e) {
    return false;
  }
}

export async function fitColumnsReady(db) {
  if (!(await fleetTablesReady(db))) return false;
  try {
    const row = await db.prepare("SELECT calibrated_at FROM maker_printers LIMIT 1").bind().first();
    return row !== undefined;
  } catch (e) {
    return false;
  }
}

export async function loadFleet(db, makerId) {
  if (!db || !makerId) return { ready: false, printers: [] };
  if (!(await fleetTablesReady(db))) return { ready: false, printers: [] };
  try {
    const printers = (await db.prepare("SELECT * FROM maker_printers WHERE maker_id = ?1 ORDER BY name ASC").bind(makerId).all()).results || [];
    const slots = (await db.prepare("SELECT * FROM printer_slots WHERE maker_id = ?1 ORDER BY slot_index ASC").bind(makerId).all()).results || [];
    return { ready: true, printers: printers.map((p) => rowPrinter(p, slots)) };
  } catch (e) {
    return { ready: false, printers: [] };
  }
}

export async function loadAllFleets(db) {
  if (!(await fleetTablesReady(db))) return null;
  try {
    const printers = (await db.prepare("SELECT * FROM maker_printers").bind().all()).results || [];
    const slots = (await db.prepare("SELECT * FROM printer_slots").bind().all()).results || [];
    const map = new Map();
    for (const row of printers) {
      const list = map.get(row.maker_id) || [];
      list.push(rowPrinter(row, slots));
      map.set(row.maker_id, list);
    }
    map.calibrationReady = await fitColumnsReady(db);
    return map;
  } catch (e) {
    return null;
  }
}

export async function savePrinter(db, makerId, input, now = Date.now()) {
  if (!(await fleetTablesReady(db))) return { ok: false, error: "Printer cards are not available until the printer migration is applied.", status: 503 };
  const nowIso = new Date(now).toISOString();
  const built = normalizePrinter(input || {}, makerId, nowIso);
  if (!built.ok) return { ok: false, error: built.error, status: 400 };
  const p = built.value;
  const existing = await db.prepare("SELECT maker_id FROM maker_printers WHERE printer_id = ?1").bind(p.printer_id).first();
  if (existing && existing.maker_id !== makerId) return { ok: false, error: "Printer not found.", status: 404 };
  await db.prepare(
    "INSERT INTO maker_printers (printer_id, maker_id, catalog_id, name, nozzle_mm, nozzle_type, enclosed, build_x, build_y, build_z, feeder, can_load_json, status, job_name, progress_pct, minutes_left, ready_at, layer_current, layer_total, updated_at) " +
    "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20) " +
    "ON CONFLICT(printer_id) DO UPDATE SET catalog_id = ?3, name = ?4, nozzle_mm = ?5, nozzle_type = ?6, enclosed = ?7, build_x = ?8, build_y = ?9, build_z = ?10, feeder = ?11, can_load_json = ?12, status = ?13, job_name = ?14, progress_pct = ?15, minutes_left = ?16, ready_at = ?17, layer_current = ?18, layer_total = ?19, updated_at = ?20"
  ).bind(
    p.printer_id, makerId, p.catalog_id, p.name, p.nozzle_mm, p.nozzle_type, p.enclosed ? 1 : 0,
    p.build_x, p.build_y, p.build_z, p.feeder, JSON.stringify(p.can_load), p.status, p.job_name,
    p.progress_pct, p.minutes_left, p.ready_at, p.layer_current, p.layer_total, nowIso
  ).run();
  await db.prepare("DELETE FROM printer_slots WHERE printer_id = ?1 AND maker_id = ?2").bind(p.printer_id, makerId).run();
  for (const slot of p.slots) {
    await db.prepare(
      "INSERT INTO printer_slots (slot_id, printer_id, maker_id, slot_index, material, colour, colour_hex, grams_left, humidity_pct, can_load, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)"
    ).bind(slot.slot_id, p.printer_id, makerId, slot.slot_index, slot.material, slot.colour, slot.colour_hex, slot.grams_left, slot.humidity_pct, slot.can_load ? 1 : 0, nowIso).run();
  }
  return { ok: true, printer: p };
}

export async function saveCalibration(db, makerId, input, now = Date.now()) {
  if (!(await fitColumnsReady(db))) return { ok: false, error: "Precision orders are not open on this printer yet.", status: 503 };
  const printerId = clean(input && input.printer_id, 40);
  const slide = pegToClearance(input && input.slide_peg) ?? num(input && input.slide_clearance_mm, 0, 0.8);
  const press = pegToClearance(input && input.press_peg) ?? num(input && input.press_clearance_mm, 0, 0.8);
  const material = MATERIALS.includes(input && input.material) ? input.material : "PLA";
  if (!printerId || slide == null || press == null) return { ok: false, error: "Pick the numbered pegs from the test card.", status: 400 };
  const owned = await db.prepare("SELECT printer_id FROM maker_printers WHERE printer_id = ?1 AND maker_id = ?2").bind(printerId, makerId).first();
  if (!owned) return { ok: false, error: "Printer not found.", status: 404 };
  const at = new Date(now).toISOString();
  await db.prepare(
    "UPDATE maker_printers SET slide_clearance_mm = ?3, press_clearance_mm = ?4, calibrated_at = ?5, coupon_version = ?6, calibration_material = ?7, updated_at = ?5 WHERE printer_id = ?1 AND maker_id = ?2"
  ).bind(printerId, makerId, slide, press, at, "emitrun-fit-coupon-v1", material).run();
  return { ok: true };
}

export async function deletePrinter(db, makerId, printerId) {
  if (!(await fleetTablesReady(db))) return { ok: false, error: "Printer cards are not available until the printer migration is applied.", status: 503 };
  await db.prepare("DELETE FROM printer_slots WHERE printer_id = ?1 AND maker_id = ?2").bind(printerId, makerId).run();
  await db.prepare("DELETE FROM maker_printers WHERE printer_id = ?1 AND maker_id = ?2").bind(printerId, makerId).run();
  return { ok: true };
}

export function demoFleet(now = Date.now()) {
  const ago = new Date(now - 5 * 60000).toISOString();
  const ready = new Date(now + 95 * 60000).toISOString();
  return [
    {
      printer_id: "demo_p1s",
      catalog_id: "bambu-p1s",
      name: "Shop P1S",
      model: "Bambu Lab P1S",
      nozzle_mm: 0.4,
      nozzle_type: "hardened",
      enclosed: true,
      build_x: 256, build_y: 256, build_z: 256,
      feeder: "AMS",
      can_load: ["PLA", "PETG", "ASA", "ABS"],
      status: "printing",
      job_name: "Dishwasher rack wheel",
      progress_pct: 62,
      minutes_left: 95,
      ready_at: ready,
      layer_current: 148,
      layer_total: 240,
      updated_at: ago,
      slide_clearance_mm: 0.25,
      press_clearance_mm: 0.05,
      calibrated_at: new Date(now - 3 * 86400000).toISOString(),
      coupon_version: "emitrun-fit-coupon-v1",
      calibration_material: "PLA",
      slots: [
        { slot_index: 0, material: "PETG", colour: "black", colour_hex: "#1c1c1c", grams_left: 640, humidity_pct: 18, can_load: false },
        { slot_index: 1, material: "ASA", colour: "grey", colour_hex: "#8a8f98", grams_left: 410, humidity_pct: 16, can_load: false },
        { slot_index: 2, material: "PLA", colour: "white", colour_hex: "#f2f2f2", grams_left: 220, humidity_pct: 22, can_load: false },
        { slot_index: 3, material: "", colour: "", colour_hex: "#888888", grams_left: 0, humidity_pct: null, can_load: true }
      ]
    },
    {
      printer_id: "demo_a1",
      catalog_id: "bambu-a1",
      name: "Desk A1",
      model: "Bambu Lab A1",
      nozzle_mm: 0.4,
      nozzle_type: "brass",
      enclosed: false,
      build_x: 256, build_y: 256, build_z: 256,
      feeder: "single",
      can_load: ["PLA", "PETG", "TPU"],
      status: "idle",
      job_name: null,
      progress_pct: null,
      minutes_left: null,
      ready_at: null,
      layer_current: null,
      layer_total: null,
      updated_at: ago,
      slide_clearance_mm: null,
      press_clearance_mm: null,
      calibrated_at: null,
      slots: [
        { slot_index: 0, material: "PLA", colour: "orange", colour_hex: "#ff7a1a", grams_left: 180, humidity_pct: null, can_load: true }
      ]
    },
    {
      printer_id: "demo_k1",
      catalog_id: "creality-k1",
      name: "K1 spare",
      model: "Creality K1",
      nozzle_mm: 0.4,
      nozzle_type: "brass",
      enclosed: true,
      build_x: 220, build_y: 220, build_z: 250,
      feeder: "single",
      can_load: ["PLA", "PETG", "ASA"],
      status: "paused",
      job_name: "Cable clip batch",
      progress_pct: 28,
      minutes_left: 40,
      ready_at: new Date(now + 40 * 60000).toISOString(),
      layer_current: 36,
      layer_total: 130,
      updated_at: ago,
      slots: [
        { slot_index: 0, material: "PETG", colour: "blue", colour_hex: "#2f6fed", grams_left: 90, humidity_pct: 30, can_load: false }
      ]
    }
  ];
}

export const DEMO_MATCH_JOB = Object.freeze({
  name: "ASA outdoor bracket",
  size: [40, 25, 10],
  material: "ASA",
  grams: 40,
  enclosure: true,
  hardened_nozzle: false
});

export const DEMO_FIT_JOB = Object.freeze({
  name: "32.00 mm vacuum tube sleeve",
  size: [40, 32, 32],
  material: "PLA",
  grams: 12,
  enclosure: false,
  hardened_nozzle: false,
  fit_class: "tube_sleeve",
  required_clearance_mm: 0.25,
  required_tolerance_mm: 0.1,
  calibration_live: true
});

export const DEMO_HOOK_JOB = Object.freeze({
  name: "Wall hook",
  size: [40, 20, 10],
  material: "PLA",
  grams: 12,
  fit_class: "free",
  calibration_live: true
});
