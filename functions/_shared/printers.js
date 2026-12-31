// Printer picker list for the maker form, and printer-fit matching for job alerts.
// Specs come from the makers' official spec pages / spec sheets (checked 31 Dec 2026).
// verified: false marks a value we could not confirm on an official page.
// Icons are generic drawings; no company logos are used.

const FDM_OPEN = ["PLA", "PETG", "TPU"];
const FDM_ENCLOSED = ["PLA", "PETG", "TPU", "ASA", "ABS"];

export const PRINTERS = Object.freeze([
  { id: "bambu-a1-mini", brand: "Bambu Lab", model: "A1 mini", kind: "fdm", build: [180, 180, 180], materials: FDM_OPEN, verified: true },
  { id: "bambu-a1", brand: "Bambu Lab", model: "A1", kind: "fdm", build: [256, 256, 256], materials: FDM_OPEN, verified: true },
  { id: "bambu-p1s", brand: "Bambu Lab", model: "P1S", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: true },
  { id: "bambu-p2s", brand: "Bambu Lab", model: "P2S", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: false },
  { id: "bambu-x1c", brand: "Bambu Lab", model: "X1C", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: true },
  { id: "bambu-h2d", brand: "Bambu Lab", model: "H2D", kind: "fdm", build: [325, 320, 325], materials: FDM_ENCLOSED, verified: true },
  { id: "prusa-mk4s", brand: "Prusa", model: "MK4S", kind: "fdm", build: [250, 210, 220], materials: FDM_OPEN, verified: true },
  { id: "prusa-core-one", brand: "Prusa", model: "Core One", kind: "fdm", build: [250, 220, 270], materials: FDM_ENCLOSED, verified: true },
  { id: "prusa-mini", brand: "Prusa", model: "Mini+", kind: "fdm", build: [180, 180, 180], materials: FDM_OPEN, verified: true },
  { id: "creality-ender3-v3", brand: "Creality", model: "Ender-3 V3", kind: "fdm", build: [220, 220, 250], materials: FDM_OPEN, verified: true },
  { id: "creality-k1", brand: "Creality", model: "K1 / K1C", kind: "fdm", build: [220, 220, 250], materials: FDM_ENCLOSED, verified: true },
  { id: "creality-k2-plus", brand: "Creality", model: "K2 Plus", kind: "fdm", build: [350, 350, 350], materials: FDM_ENCLOSED, verified: true },
  { id: "elegoo-neptune-4-pro", brand: "Elegoo", model: "Neptune 4 Pro", kind: "fdm", build: [225, 225, 265], materials: FDM_OPEN, verified: true },
  { id: "elegoo-centauri-carbon", brand: "Elegoo", model: "Centauri Carbon", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: true },
  { id: "elegoo-mars-5-ultra", brand: "Elegoo", model: "Mars 5 Ultra (resin)", kind: "resin", build: [153, 78, 165], materials: ["Resin"], verified: true },
  { id: "anycubic-kobra-3", brand: "Anycubic", model: "Kobra 3", kind: "fdm", build: [250, 250, 260], materials: FDM_OPEN, verified: true },
  { id: "anycubic-photon-mono-4", brand: "Anycubic", model: "Photon Mono 4 (resin)", kind: "resin", build: [153, 87, 165], materials: ["Resin"], verified: false },
  { id: "resin-other", brand: "Other", model: "resin printer", kind: "resin", build: null, materials: ["Resin"], verified: true }
].map(Object.freeze));

export const PRINTER_IDS = new Set(PRINTERS.map((p) => p.id));
export const printerById = (id) => PRINTERS.find((p) => p.id === id) || null;
export const printerLabel = (p) => (p.brand === "Other" ? "Other " + p.model : p.brand + " " + p.model);

// Reads the maker's chosen printers from form data. Returns ids (known only, unique, max 18).
export function cleanPrinterIds(raw) {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" && raw ? [raw] : [];
  return Array.from(new Set(list.filter((x) => typeof x === "string" && PRINTER_IDS.has(x)))).slice(0, 18);
}

// Part size from free text like "40 x 25 x 10 mm" or "40x25x10". Returns sorted [a, b, c] or null.
export function parseSize(text) {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i.exec(String(text || ""));
  if (!m) return null;
  const v = [m[1], m[2], m[3]].map((x) => Number(x.replace(",", ".")));
  return v.every((n) => n > 0 && n < 2000) ? v.sort((a, b) => a - b) : null;
}

const MATERIAL_WORDS = [
  ["Resin", /\bresin\b/], ["PETG", /\bpetg\b/], ["TPU", /\btpu\b/], ["ASA", /\basa\b/], ["ABS", /\babs\b/],
  ["PLA", /\bpla\b/], ["Nylon", /\b(nylon|pa)\b/], ["PC", /\b(pc|polycarbonate)\b/]
];

export function parseMaterial(...texts) {
  const t = texts.filter((x) => typeof x === "string").join(" ").toLowerCase();
  for (const [name, re] of MATERIAL_WORDS) if (re.test(t)) return name;
  return null;
}

function fits(printer, size) {
  if (!size || !printer.build) return true;
  const b = printer.build.slice().sort((a, b) => a - b);
  return size.every((s, i) => s <= b[i]);
}

// True if the maker can take the job, or if we cannot tell. Makers without a stored printer list
// (signed up before the picker, or "Other" only) are never filtered out by printer fit.
export function makerCanMake(makerPayload, request) {
  const p = makerPayload || {};
  const ids = Array.isArray(p.printers) ? p.printers : [];
  const printers = ids.map(printerById).filter(Boolean);
  if (!printers.length) return true;
  const size = request && request.size;
  const material = request && request.material;
  if (!size && !material) return true;
  const extra = String(p.materials || "").toLowerCase();
  return printers.some((pr) => {
    if (!fits(pr, size)) return false;
    if (!material) return true;
    if (pr.materials.includes(material)) return true;
    return extra.includes(material.toLowerCase());
  });
}

export function requestNeeds(payload) {
  const p = payload || {};
  return {
    size: parseSize(p.measurements_mm) || parseSize(p.file_details) || parseSize(p.project),
    material: parseMaterial(p.material, p.file_details, p.project, p.part_description, p.photo_description)
  };
}
