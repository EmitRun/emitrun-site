// Builds the Repair Index seed from verified Printables checks and cited OEM pages.
// INDEX, DON'T WAREHOUSE: links, licence, short metadata and sha256 only. No model files.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const CHECKED = "2027-01-01";
const checks = JSON.parse(readFileSync(root + "data/repair-index-file-checks.json", "utf8"));
const byId = new Map(checks.filter((c) => c.ok).map((c) => [c.id, c]));
const enrichment = JSON.parse(readFileSync(root + "data/repair-index-enrichment.json", "utf8")).parts;

const LEGAL = {
  dw_rack: { years: 10, basis: "Commission Regulation (EU) 2019/2022 Annex II point 5(1)(b): interior racks and plastic peripherals such as baskets and lids, for 10 years after the last unit of the model is placed on the market." },
  dw_seal: { years: 10, basis: "Commission Regulation (EU) 2019/2022 Annex II point 5(1)(b): door hinge and seals, and other seals, for 10 years after the last unit of the model is placed on the market." },
  dw_spray: { years: 10, basis: "Commission Regulation (EU) 2019/2022 Annex II point 5(1)(b): spray arms and drain filters, for 10 years after the last unit of the model is placed on the market." },
  wm: { years: 10, basis: "Commission Regulation (EU) 2019/2023 Annex II point 8(1)(b): door, door hinge and seals, other seals, door locking assembly and plastic peripherals such as detergent dispensers, for 10 years after the last unit of the model is placed on the market." },
  fr_tray: { years: 7, basis: "Commission Regulation (EU) 2019/2019 Annex II point 3(a)(2): door handles, door hinges, trays and baskets, for 7 years after the last unit of the model is placed on the market." },
  fr_gasket: { years: 10, basis: "Commission Regulation (EU) 2019/2019 Annex II point 3(a)(2): door gaskets, for 10 years after the last unit of the model is placed on the market." },
  phone: { years: 7, basis: "Commission Regulation (EU) 2023/1670: SIM tray and memory card tray available to professional repairers and end-users until at least 7 years after the date of end of placement on the market." },
  dryer: { years: 10, basis: "Commission Regulation (EU) 2023/2533 Annex II point 5(1)(c) and (d): doors, door seals, door handles, lint filters and plastic peripherals, for 10 years after the last unit of the model is placed on the market." },
  vac: { years: null, basis: null },
  display: { years: null, basis: null }
};

function commercialOk(abbr) {
  const a = String(abbr || "").toUpperCase();
  if (!a) return false;
  if (a.includes("NC") || a.includes("ND")) return false;
  return a === "CC0" || a === "CC-BY" || a === "CC-BY-SA" || a.startsWith("GPL");
}

function fileFromCheck(id) {
  const c = byId.get(id);
  if (!c) throw new Error("Printables model " + id + " was not verified");
  return {
    url: c.url,
    host: "Printables",
    title: c.name,
    designer: c.designer,
    licence: c.license,
    licence_id: c.abbreviation,
    commercial_ok: commercialOk(c.abbreviation),
    sha256: null,
    file_material_hint: null,
    checked_at: CHECKED
  };
}

function oem(partial) {
  return {
    oem_sells: partial.oem_sells ?? null,
    oem_price: partial.oem_price ?? null,
    oem_currency: partial.oem_currency ?? null,
    oem_url: partial.oem_url ?? null,
    availability_obligation_years: partial.years ?? null,
    availability_legal_basis: partial.basis ?? null,
    checked_at: CHECKED
  };
}

function src(title, url) {
  return { title, url, checked_at: CHECKED };
}

const CAT = {
  dishwasher: "household_dishwasher",
  washer: "household_washing_machine",
  fridge: "refrigerating_appliance",
  vacuum: "vacuum_cleaner",
  phone: "mobile_phone_or_tablet",
  dryer: "household_tumble_dryer",
  display: "electronic_display"
};

function part(p) {
  const files = (p.files || []).map(fileFromCheck);
  const legal = LEGAL[p.legal] || { years: null, basis: null };
  return {
    id: p.id,
    product_id: p.product_id,
    compatible_products: p.compatible_products || [p.product_id],
    name: p.name,
    part_type: p.part_type,
    part_numbers: null,
    material_hint: p.material_hint || null,
    safety_class: p.safety_class,
    safety_reason: p.safety_reason,
    sources: p.sources,
    availability: oem({
      oem_sells: p.oem_sells,
      oem_price: p.oem_price,
      oem_currency: p.oem_currency,
      oem_url: p.oem_url,
      years: p.years === undefined ? legal.years : p.years,
      basis: p.basis === undefined ? legal.basis : p.basis
    }),
    printable_files: files,
    proofs: { part_passport_ids: [], fit_confirmed_count: 0 }
  };
}

const products = [
  { id: "bosch-dishwasher", brand: "Bosch", model: "household dishwasher (check E-Nr)", category: CAT.dishwasher, annex_ii: true, sources: [src("Bosch dishwasher spare parts", "https://www.bosch-home.com/us/owner-support/spare-parts/dishwasher")] },
  { id: "bosch-siemens-neff-dishwasher", brand: "Bosch / Siemens / Neff", model: "BSH household dishwasher", category: CAT.dishwasher, annex_ii: true, sources: [src("Siemens spare part 00611475", "https://www.siemens-home.bsh-group.com/uk/en/product/spare-parts/00611475")] },
  { id: "bosch-smv46kx01e", brand: "Bosch", model: "SMV46KX01E/28", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables rack wheel for SMV46KX01E/28", "https://www.printables.com/model/1593332-rack-wheel-replacement-suitable-for-bosch-dishwash")] },
  { id: "miele-dishwasher", brand: "Miele", model: "household dishwasher", category: CAT.dishwasher, annex_ii: true, sources: [src("Miele support roller 02372353", "https://www.miele.co.uk/product/2372353/castor-support-roller")] },
  { id: "miele-g2432-60-sci", brand: "Miele", model: "G2432-60 SCi", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables Miele G2432-60 SCi wheel clip", "https://www.printables.com/model/1818372-dishwasher-wheele-clip-for-miele-g2432-60-sci-and")] },
  { id: "miele-g6100-sc", brand: "Miele", model: "G6100 SC", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables Miele G6100 SC roller clip", "https://www.printables.com/model/740679-miele-dishwasher-tray-roller-c-clip")] },
  { id: "siemens-dishwasher", brand: "Siemens", model: "household dishwasher", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables Siemens cutlery drawer clip", "https://www.printables.com/model/1355850-griffe-tiroir-couverts-lave-vaisselle-siemens")] },
  { id: "beko-dishwasher", brand: "Beko", model: "household dishwasher", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables Beko dishwasher cart wheel", "https://www.printables.com/model/1480375-beko-dishwasher-cart-wheel")] },
  { id: "beko-6634-fx", brand: "Beko", model: "6634 FX", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables Beko 6634 FX rail stopper", "https://www.printables.com/model/25399-beko-3152303-0-rail-mounting-stopper-dishwasher")] },
  { id: "generic-dishwasher", brand: "Various", model: "household dishwasher", category: CAT.dishwasher, annex_ii: true, sources: [src("Printables parametric cutlery basket clip", "https://www.printables.com/model/592352-cutlery-basket-floor-repair-clip-parametric")] },
  { id: "beko-washing-machine", brand: "Beko", model: "WMB series washing machine", category: CAT.washer, annex_ii: true, sources: [src("Printables Beko door handle 282878", "https://www.printables.com/model/1031401-beko-washing-machine-door-handle-replacement-28287")] },
  { id: "bosch-washing-machine", brand: "Bosch", model: "household washing machine", category: CAT.washer, annex_ii: true, sources: [src("Bosch door handle 00649193", "https://www.bosch-home.co.uk/en/product/00649193")] },
  { id: "bosch-logixx-8", brand: "Bosch", model: "Logixx 8", category: CAT.washer, annex_ii: true, sources: [src("Printables Bosch Logixx 8 door handle fix", "https://www.printables.com/model/776414-bosch-logixx-8-door-handle-fix")] },
  { id: "samsung-wf337aag", brand: "Samsung", model: "WF337AAG/XAA", category: CAT.washer, annex_ii: true, sources: [src("Printables Samsung washer soap drawer door", "https://www.printables.com/model/642806-samsung-washer-door")] },
  { id: "samsung-wa50f9a6dsw", brand: "Samsung", model: "WA50F9A6DSW/A2", category: CAT.washer, annex_ii: true, sources: [src("Printables Samsung washer knob", "https://www.printables.com/model/593002-samsung-washer-knob")] },
  { id: "samsung-washer-dryer", brand: "Samsung", model: "washer or dryer using DC64-02768A", category: CAT.washer, annex_ii: true, sources: [src("Printables Samsung knob DC64-02768A", "https://www.printables.com/model/394930-knob-for-samsung-washer-or-dryer")] },
  { id: "samsung-washer", brand: "Samsung", model: "household washing machine", category: CAT.washer, annex_ii: true, sources: [src("Printables Samsung selector knob", "https://www.printables.com/model/1389351-samsung-washer-or-dryer-replacement-selector-knob")] },
  { id: "whirlpool-ultimate-care-ii", brand: "Whirlpool", model: "Ultimate Care II", category: CAT.washer, annex_ii: true, sources: [src("Printables Whirlpool Ultimate Care II knob", "https://www.printables.com/model/447079-knob-for-whirlpool-ultimate-care-ii-washing-machin")] },
  { id: "kenmore-whirlpool-washer", brand: "Kenmore / Whirlpool", model: "washer using PN 8540400", category: CAT.washer, annex_ii: true, sources: [src("Printables detergent clasp 8540400", "https://www.printables.com/model/858475-kenmore-wirlpool-washing-machine-detergent-clasp-r")] },
  { id: "whirlpool-washer-dryer", brand: "Whirlpool", model: "washer or dryer", category: CAT.washer, annex_ii: true, sources: [src("Printables Whirlpool washer/dryer knob", "https://www.printables.com/model/60103-whirlpool-washerdryer-knob")] },
  { id: "maytag-whirlpool-laundry", brand: "Maytag / Whirlpool", model: "washer or dryer", category: CAT.washer, annex_ii: true, sources: [src("Printables Maytag/Whirlpool knobs", "https://www.printables.com/model/1347673-maytag-whirlpool-washer-dryer-knobs")] },
  { id: "lg-washing-machine", brand: "LG", model: "household washing machine", category: CAT.washer, annex_ii: true, sources: [src("LG detergent drawer AAZ72925601", "https://www.lg.com/ca_en/care-accessories/washing-machines/others/aaz72925601/")] },
  { id: "samsung-fridge", brand: "Samsung", model: "household refrigerator", category: CAT.fridge, annex_ii: true, sources: [src("Samsung spare parts list", "https://www.samsung.com/uk/support/spare-parts-list/")] },
  { id: "samsung-rt18m6215", brand: "Samsung", model: "RT18M6215 series", category: CAT.fridge, annex_ii: true, sources: [src("Printables Samsung DA63-08645A door shelf", "https://www.printables.com/model/1282760-samsung-refrigerator-door-shelf-da63-08645a")] },
  { id: "samsung-rt21m621", brand: "Samsung", model: "RT21M621 series", category: CAT.fridge, annex_ii: true, sources: [src("Printables Samsung DA63-08646A door bin", "https://www.printables.com/model/586436-refrigerator-door-bin-replacement-for-samsung-da63")] },
  { id: "lg-fridge", brand: "LG", model: "household refrigerator", category: CAT.fridge, annex_ii: true, sources: [src("Printables LG AAP73792201 door bin", "https://www.printables.com/model/1577846-lg-refrigerator-aap73792201-door-bin")] },
  { id: "lg-lsc27925", brand: "LG", model: "LSC27925 / LSC27937ST", category: CAT.fridge, annex_ii: true, sources: [src("Printables LG MAN61844401 door bin", "https://www.printables.com/model/532176-refrigerator-door-bin-241h-lg-man61844401-for-lg-l")] },
  { id: "electrolux-lxb1se11w0", brand: "Electrolux", model: "LXB1SE11W0", category: CAT.fridge, annex_ii: true, sources: [src("Printables Electrolux door shelf peg", "https://www.printables.com/model/913256-electrolux-fridge-door-shelf-support-pegclip")] },
  { id: "frigidaire-electrolux-fridge", brand: "Frigidaire / Electrolux", model: "refrigerator using 241993701", category: CAT.fridge, annex_ii: true, sources: [src("Printables refrigerator shelf clip", "https://www.printables.com/model/1161041-refrigerator-shelf-clip")] },
  { id: "bosch-fridge", brand: "Bosch", model: "household refrigerator", category: CAT.fridge, annex_ii: true, sources: [src("Bosch fridge door seal 00215217", "https://www.bosch-home.co.uk/en/product/00215217")] },
  { id: "siemens-kg49edi40", brand: "Siemens", model: "KG49EDI40", category: CAT.fridge, annex_ii: true, sources: [src("Printables Siemens/Bosch door shelf divider", "https://www.printables.com/model/1272370-fridge-door-shelf-divider-siemensbosch-style")] },
  { id: "whirlpool-maytag-dryer", brand: "Whirlpool / Maytag", model: "dryer using W10861225", category: CAT.dryer, annex_ii: true, sources: [src("Printables Whirlpool/Maytag dryer door handle", "https://www.printables.com/model/78813-replacement-dryer-door-handle-for-most-whirlpool-a")] },
  { id: "bosch-avantixx-dryer", brand: "Bosch", model: "Avantixx tumble dryer", category: CAT.dryer, annex_ii: true, sources: [src("Printables Bosch Avantixx dryer handle", "https://www.printables.com/model/127655-tumble-dryer-handle")] },
  { id: "siemens-bosch-dryer", brand: "Siemens / Bosch", model: "household tumble dryer", category: CAT.dryer, annex_ii: true, sources: [src("Printables Siemens/Bosch dryer handle", "https://www.printables.com/model/63898-siemens-bosh-tumble-dryer-handle")] },
  { id: "aeg-7000-dryer", brand: "AEG", model: "7000-series tumble dryer", category: CAT.dryer, annex_ii: true, sources: [src("Printables AEG dryer door tap", "https://www.printables.com/model/1602230-aeg-tumble-dryer-door-tap")] },
  { id: "generic-dryer", brand: "Various", model: "household tumble dryer", category: CAT.dryer, annex_ii: true, sources: [src("Printables dryer lint trap handle", "https://www.printables.com/model/1164646-dryer-lint-trap-handle")] },
  { id: "bosch-dryer", brand: "Bosch", model: "household tumble dryer", category: CAT.dryer, annex_ii: true, sources: [src("Bosch fluff filter 00752387", "https://www.bosch-home.co.uk/en/product/00752387")] },
  { id: "samsung-galaxy-s8", brand: "Samsung", model: "Galaxy S8 SM-G950FD", category: CAT.phone, annex_ii: true, sources: [src("Printables Galaxy S8 SIM tray", "https://www.printables.com/model/1158015-samsung-galaxy-s8-sm-g950fd-duos-sim-card-tray-hol")] },
  { id: "samsung-galaxy-a56", brand: "Samsung", model: "Galaxy A56", category: CAT.phone, annex_ii: true, sources: [src("Printables Galaxy A56 SIM tray", "https://www.printables.com/model/1957780-samsung-galaxy-a56-single-nano-sim-tray-replacemen")] },
  { id: "samsung-galaxy-a22", brand: "Samsung", model: "Galaxy A22 4G SM-A225M", category: CAT.phone, annex_ii: true, sources: [src("Printables Galaxy A22 SIM tray", "https://www.printables.com/model/1476602-samsung-a22-4g-sim-tray-sm-a225m")] },
  { id: "samsung-galaxy-tab-s8", brand: "Samsung", model: "Galaxy Tab S8", category: CAT.phone, annex_ii: true, sources: [src("Printables Tab S8 stand clip", "https://www.printables.com/model/1475108-tablet-stand-replacement-piece-galaxytabs8")] },
  { id: "apple-iphone", brand: "Apple", model: "iPhone (Self Service Repair models)", category: CAT.phone, annex_ii: true, sources: [src("Apple Self Service Repair", "https://support.apple.com/self-service-repair")] },
  { id: "dyson-cordless", brand: "Dyson", model: "V7 / V8 / V10 / V11 / V15 cordless vacuum", category: CAT.vacuum, annex_ii: true, sources: [src("Dyson wand clip 969291-01", "https://www.dyson.co.uk/support/journey/spare-details.969291-01")] },
  { id: "dyson-v10", brand: "Dyson", model: "Cyclone V10", category: CAT.vacuum, annex_ii: true, sources: [src("Printables Dyson V10 dust bin clip", "https://www.printables.com/model/906389-dyson-v10-dust-bin-clip-robust")] },
  { id: "dyson-v8", brand: "Dyson", model: "V8", category: CAT.vacuum, annex_ii: true, sources: [src("Printables Dyson V8 clip repair", "https://www.printables.com/model/1406073-dyson-v8-clip-repair")] },
  { id: "dyson-v6", brand: "Dyson", model: "V6", category: CAT.vacuum, annex_ii: true, sources: [src("Printables Dyson V6 dust bin clip", "https://www.printables.com/model/717691-dyson-v6-dust-bin-clip-fix")] },
  { id: "dyson-v7", brand: "Dyson", model: "V7", category: CAT.vacuum, annex_ii: true, sources: [src("Printables Dyson V7 battery clip", "https://www.printables.com/model/598516-dyson-v7-battery-clip")] },
  { id: "numatic-henry", brand: "Numatic", model: "Henry / Hetty 32 mm hose machines", category: CAT.vacuum, annex_ii: true, sources: [src("Henry FloMax hose", "https://www.myhenry.com/henry-flomax-hose")] },
  { id: "tcl-roku-tv", brand: "TCL", model: "Roku TV remote RC-AL5", category: CAT.display, annex_ii: true, sources: [src("Printables TCL Roku remote battery cover", "https://www.printables.com/model/448948-tcl-roku-tv-rc-al5-remote-battery-cover-flat-botto")] },
  { id: "samsung-tv", brand: "Samsung", model: "TV remote", category: CAT.display, annex_ii: true, sources: [src("Printables Samsung TV remote battery cover", "https://www.printables.com/model/1223471-samsung-tv-remote-battery-cover")] },
  { id: "samsung-tv-aa59", brand: "Samsung", model: "TV remote AA59-00484A", category: CAT.display, annex_ii: true, sources: [src("Printables Samsung AA59-00484A remote cover", "https://www.printables.com/model/830463-samsung-tv-remote-battery-cover")] },
  { id: "philips-50pus6704", brand: "Philips", model: "50PUS6704/12 TV remote", category: CAT.display, annex_ii: true, sources: [src("Printables Philips TV remote battery cover", "https://www.printables.com/model/731100-philips-tv-remote-battery-cover-backplate")] }
];

const HEAT = "Dishwasher heat, water and detergent can deform ordinary PLA. Use a heat- and chemical-resistant material and check fit.";
const COLD = "Fridge door bins and shelf clips carry bottles or shelves. Printed plastic can crack in the cold; check load and fit.";
const DOOR = "This is part of a door or latch assembly. A poor fit can stop the door closing or opening safely.";
const WHEEL = "This wheel or roller carries the rack, floor head or appliance. Check load, axle fit and wear.";
const FOOD = "This part sits next to washed dishes or stored food. Use a suitable material and keep it clean.";
const BATT = "This clip sits next to a battery or battery door. Do not print a substitute that can short, swell or trap a cell.";
const SEAL = "Door seals keep water in. A printed substitute is not a reliable watertight seal.";
const SPRAY = "Spray arms carry hot water under pressure. A printed copy can leak, warp or come loose.";
const SIM = "SIM trays are small non-structural covers. A printed tray may not seal against water or dust.";
const KNOB = "Control knobs are small plastic parts away from mains contacts if the original shaft is intact. Check the shaft fit.";
const CLIP = "Small plastic clip or cover, away from mains, heat and pressure, if the original mounting is intact.";

const parts = [
  part({ id: "bosch-top-rack-wheel-clip", product_id: "bosch-dishwasher", name: "Bosch dishwasher top rack wheel and clip", part_type: "rack_wheel", material_hint: "PETG, ABS or ASA; not PLA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [174190], sources: [src("Printables CC0 top rack wheel and clip", "https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher"), src("Bosch spare parts search", "https://www.bosch-home.com/us/owner-support/spare-parts/dishwasher")] }),
  part({ id: "bosch-dishwasher-wheel-scootermac", product_id: "bosch-dishwasher", name: "Bosch dishwasher rack wheel (ScooterMAC design)", part_type: "rack_wheel", material_hint: "PETG, ABS or ASA; not PLA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [509143], sources: [src("Printables Bosch Dishwasher Wheel", "https://www.printables.com/model/509143-bosch-dishwasher-wheel")] }),
  part({ id: "bosch-improved-rack-wheel", product_id: "bosch-dishwasher", name: "Improved Bosch dishwasher rack wheel", part_type: "rack_wheel", material_hint: "PETG, ABS or ASA; not PLA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [1408363], sources: [src("Printables improved Bosch dishwasher wheel", "https://www.printables.com/model/1408363-improved-bosch-dishwasher-wheel")] }),
  part({ id: "bosch-smv46-rack-wheel", product_id: "bosch-smv46kx01e", name: "Bosch SMV46KX01E dishwasher rack wheel", part_type: "rack_wheel", material_hint: "PETG or tougher", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [1593332], sources: [src("Printables rack wheel for Bosch SMV46KX01E/28", "https://www.printables.com/model/1593332-rack-wheel-replacement-suitable-for-bosch-dishwash")] }),
  part({ id: "bsh-dishwasher-rack-wheel", product_id: "bosch-siemens-neff-dishwasher", compatible_products: ["bosch-siemens-neff-dishwasher", "bosch-dishwasher"], name: "Bosch, Siemens or Neff dishwasher rack wheel", part_type: "rack_wheel", material_hint: "PETG, ABS, ASA, PC or nylon", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [584126], oem_sells: true, oem_price: 9.68, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/dishwashers/dishwasher-accessories/other-accessories/00611475", sources: [src("Bosch GB rack wheel 00611475, £9.68", "https://www.bosch-home.co.uk/en/product/dishwashers/dishwasher-accessories/other-accessories/00611475"), src("Printables BSH dishwasher wheel", "https://www.printables.com/model/584126-dishwasher-wheel-replacement-bosch-siemens-neff")] }),
  part({ id: "bsh-spare-wheel-00611475", product_id: "bosch-siemens-neff-dishwasher", name: "BSH dishwasher spare wheel matching 00611475", part_type: "rack_wheel", material_hint: "PC or PETG; not PLA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [426737], oem_sells: true, oem_price: 9.68, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/dishwashers/dishwasher-accessories/other-accessories/00611475", sources: [src("Printables spare wheel 00611475", "https://www.printables.com/model/426737-dishwasher-spare-wheel"), src("Bosch GB rack wheel 00611475, £9.68", "https://www.bosch-home.co.uk/en/product/dishwashers/dishwasher-accessories/other-accessories/00611475")] }),
  part({ id: "bosch-lower-rack-wheel", product_id: "bosch-dishwasher", name: "Bosch or Siemens lower dishwasher rack wheel and clip", part_type: "rack_wheel", material_hint: "heat-resistant filament", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [945872], sources: [src("Printables Bosch lower rack wheel", "https://www.printables.com/model/945872-bosch-lower-dishwasher-rack-wheel")] }),
  part({ id: "bosch-siemens-cart-wheel-clip", product_id: "bosch-dishwasher", name: "Bosch or Siemens dishwasher cart wheel and clip", part_type: "rack_wheel", material_hint: "ABS or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [608394], sources: [src("Printables dishwasher cart wheel and clip", "https://www.printables.com/model/608394-replacement-wheel-and-clip-for-dishwasher-cart")] }),
  part({ id: "bsh-upper-basket-clip", product_id: "bosch-siemens-neff-dishwasher", name: "BSH dishwasher upper basket separator clip", part_type: "rack_clip", material_hint: "PETG or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [1548443], sources: [src("Printables BSH dishwasher clip", "https://www.printables.com/model/1548443-bsh-bosch-siemens-neff-constructa-dishwasher-clip")] }),
  part({ id: "miele-rack-wheel-holder-10mm", product_id: "miele-dishwasher", name: "Miele dishwasher 10 mm rack wheel holder", part_type: "rack_clip", material_hint: "ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [533911], sources: [src("Printables Miele 10 mm wheel holder", "https://www.printables.com/model/533911-dishwasher-rack-wheel-holder-miele-10-mm-spulmasch")] }),
  part({ id: "miele-g2432-wheel-clip", product_id: "miele-g2432-60-sci", name: "Miele G2432-60 SCi dishwasher wheel clip", part_type: "rack_clip", material_hint: "ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [1818372], sources: [src("Printables Miele G2432 wheel clip", "https://www.printables.com/model/1818372-dishwasher-wheele-clip-for-miele-g2432-60-sci-and")] }),
  part({ id: "miele-top-rack-stop-clip", product_id: "miele-dishwasher", name: "Miele dishwasher top rack wheel stop clip", part_type: "rack_clip", material_hint: "PETG", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [358910], sources: [src("Printables Miele top rack stop clip", "https://www.printables.com/model/358910-miele-dishwasher-top-rack-wheel-stop-clip")] }),
  part({ id: "miele-g6100-roller-c-clip", product_id: "miele-g6100-sc", name: "Miele G6100 SC dishwasher tray roller C-clip", part_type: "rack_clip", material_hint: "PETG", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [740679], sources: [src("Printables Miele roller C-clip", "https://www.printables.com/model/740679-miele-dishwasher-tray-roller-c-clip")] }),
  part({ id: "miele-support-roller", product_id: "miele-dishwasher", name: "Miele dishwasher lower basket support roller", part_type: "rack_wheel", material_hint: "OEM plastic roller", safety_class: "caution", safety_reason: WHEEL, legal: "dw_rack", files: [], oem_sells: true, oem_price: 14.62, oem_currency: "GBP", oem_url: "https://www.miele.co.uk/product/2372353/castor-support-roller", sources: [src("Miele UK support roller 02372353, £14.62", "https://www.miele.co.uk/product/2372353/castor-support-roller")] }),
  part({ id: "cutlery-basket-floor-clip", product_id: "generic-dishwasher", name: "Dishwasher cutlery basket floor repair clip", part_type: "cutlery_basket", material_hint: "PP or other dishwasher-safe filament", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [592352], sources: [src("Printables parametric cutlery basket clip", "https://www.printables.com/model/592352-cutlery-basket-floor-repair-clip-parametric")] }),
  part({ id: "miele-cutlery-tine-clip", product_id: "miele-dishwasher", name: "Miele dishwasher cutlery drawer tine clip", part_type: "cutlery_basket", material_hint: "heat-resistant filament", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [1141068], sources: [src("Printables Miele cutlery tine clip", "https://www.printables.com/model/1141068-miele-geschirrspuler-bestecklade-dishwasher-cutler")] }),
  part({ id: "miele-cutlery-end-clip", product_id: "miele-dishwasher", name: "Miele dishwasher cutlery compartment end clip", part_type: "cutlery_basket", material_hint: "PLA-plus or TPU; not standard PLA", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [364906], sources: [src("Printables Miele cutlery end clip", "https://www.printables.com/model/364906-miele-besteck-spulmaschinen-klip")] }),
  part({ id: "bosch-siemens-basket-holder", product_id: "bosch-dishwasher", name: "Bosch or Siemens dishwasher basket holder", part_type: "rack_clip", material_hint: "PETG or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [133603], sources: [src("Printables Bosch/Siemens basket holder", "https://www.printables.com/model/133603-halterung-fur-boschsiemens-geschirrkorbbodenkorbko")] }),
  part({ id: "siemens-cutlery-drawer-clip", product_id: "siemens-dishwasher", name: "Siemens dishwasher cutlery drawer clip", part_type: "cutlery_basket", material_hint: "PC-ABS", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [1355850], sources: [src("Printables Siemens cutlery drawer clip", "https://www.printables.com/model/1355850-griffe-tiroir-couverts-lave-vaisselle-siemens")] }),
  part({ id: "bosch-silverware-grid", product_id: "bosch-dishwasher", name: "Bosch dishwasher snap-in silverware grid", part_type: "cutlery_basket", material_hint: "dishwasher-safe filament", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [1237457], sources: [src("Printables Bosch silverware grid", "https://www.printables.com/model/1237457-snap-in-silverware-grid-for-bosch-dishwasher-baske")] }),
  part({ id: "bosch-basket-joint", product_id: "bosch-dishwasher", name: "Bosch dishwasher basket joint", part_type: "rack_clip", material_hint: "ABS or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [584829], sources: [src("Printables dishwasher basket joint", "https://www.printables.com/model/584829-dishwasher-basket-joint-for-bosch-and-others")] }),
  part({ id: "bosch-dishwasher-clip", product_id: "bosch-dishwasher", name: "Bosch dishwasher rack clip", part_type: "rack_clip", material_hint: "PETG or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [1254218], sources: [src("Printables Bosch dishwasher clip", "https://www.printables.com/model/1254218-bosch-dishwasher-clip")] }),
  part({ id: "bosch-cutlery-basket", product_id: "bosch-dishwasher", name: "Bosch dishwasher cutlery basket 11057829", part_type: "cutlery_basket", material_hint: "OEM plastic basket", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [], oem_sells: true, oem_price: 30.05, oem_currency: "AUD", oem_url: "https://www.bosch-home.com.au/en/product/dishwashers/dishwashersaccessories/baskets-and-holders/cutlery-baskets/11057829", sources: [src("Bosch AU cutlery basket 11057829, $30.05", "https://www.bosch-home.com.au/en/product/dishwashers/dishwashersaccessories/baskets-and-holders/cutlery-baskets/11057829")] }),
  part({ id: "miele-cutlery-tray-slider", product_id: "miele-dishwasher", name: "Miele dishwasher cutlery tray slider", part_type: "cutlery_basket", material_hint: "OEM plastic slider", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [], oem_sells: true, oem_price: 21.34, oem_currency: "GBP", oem_url: "https://www.miele.co.uk/product/7686430/cutlery-tray-slider-slide-cutlery-tray", sources: [src("Miele UK cutlery tray slider 7686430, £21.34", "https://www.miele.co.uk/product/7686430/cutlery-tray-slider-slide-cutlery-tray")] }),
  part({ id: "bosch-door-seal", product_id: "bosch-dishwasher", name: "Bosch dishwasher door seal 00263096", part_type: "door_seal", material_hint: "OEM elastomer seal", safety_class: "not_printable", safety_reason: SEAL, legal: "dw_seal", files: [], oem_sells: true, oem_price: 41.41, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/00263096", sources: [src("Bosch GB dishwasher door seal 00263096, £41.41", "https://www.bosch-home.co.uk/en/product/00263096")] }),
  part({ id: "bosch-spray-arm-bottom", product_id: "bosch-dishwasher", name: "Bosch dishwasher lower spray arm 00668148", part_type: "spray_arm", material_hint: "OEM plastic spray arm", safety_class: "caution", safety_reason: SPRAY, legal: "dw_spray", files: [], oem_sells: true, oem_price: 17.03, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/00668148", sources: [src("Bosch GB spray arm 00668148, £17.03", "https://www.bosch-home.co.uk/en/product/00668148")] }),
  part({ id: "beko-plate-rack-clip", product_id: "beko-dishwasher", name: "Beko dishwasher plate rack clip", part_type: "rack_clip", material_hint: "PETG", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [131438], sources: [src("Printables Beko plate rack clip", "https://www.printables.com/model/131438-beko-dishwasher-plate-rack-clip")] }),
  part({ id: "beko-cart-wheel", product_id: "beko-dishwasher", name: "Beko dishwasher cart wheel", part_type: "rack_wheel", material_hint: "heat-resistant filament", safety_class: "caution", safety_reason: WHEEL, legal: "dw_rack", files: [1480375], sources: [src("Printables Beko cart wheel", "https://www.printables.com/model/1480375-beko-dishwasher-cart-wheel")] }),
  part({ id: "beko-rail-cap", product_id: "beko-dishwasher", name: "Beko dishwasher rail cap", part_type: "rail_cap", material_hint: "PETG or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [869344], sources: [src("Printables Beko rail cap", "https://www.printables.com/model/869344-beko-dishwasher-rail-cap")] }),
  part({ id: "beko-6634-rail-stopper", product_id: "beko-6634-fx", name: "Beko 6634 FX dishwasher rail mounting stopper", part_type: "rail_stopper", material_hint: "PETG or ASA", safety_class: "caution", safety_reason: HEAT, legal: "dw_rack", files: [25399], sources: [src("Printables Beko rail stopper", "https://www.printables.com/model/25399-beko-3152303-0-rail-mounting-stopper-dishwasher")] }),
  part({ id: "beko-door-roller", product_id: "beko-dishwasher", name: "Beko dishwasher door opening roller", part_type: "door_roller", material_hint: "tough filament", safety_class: "caution", safety_reason: DOOR, legal: "dw_seal", files: [668491], sources: [src("Printables Beko dishwasher roller", "https://www.printables.com/model/668491-beko-dishwasher-roller")] }),
  part({ id: "beko-washer-door-handle", product_id: "beko-washing-machine", name: "Beko washing machine door handle 282878", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "wm", files: [1031401], sources: [src("Printables Beko door handle 282878", "https://www.printables.com/model/1031401-beko-washing-machine-door-handle-replacement-28287")] }),
  part({ id: "bosch-washer-door-handle", product_id: "bosch-washing-machine", name: "Bosch washing machine door handle 00649193", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "wm", files: [180749], oem_sells: true, oem_price: 29.50, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/00649193", sources: [src("Bosch GB handle 00649193, £29.50", "https://www.bosch-home.co.uk/en/product/00649193"), src("Printables Bosch/Siemens door handle lever fix", "https://www.printables.com/model/180749-door-handle-lever-fix-for-boschsiemens-washing-mac")] }),
  part({ id: "bosch-logixx8-handle-fix", product_id: "bosch-logixx-8", name: "Bosch Logixx 8 washing machine door handle reinforcement", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "wm", files: [776414], sources: [src("Printables Logixx 8 handle fix", "https://www.printables.com/model/776414-bosch-logixx-8-door-handle-fix")] }),
  part({ id: "samsung-wf337-soap-drawer-door", product_id: "samsung-wf337aag", name: "Samsung WF337AAG washer soap drawer door", part_type: "detergent_drawer", material_hint: "PETG", safety_class: "printable", safety_reason: "Detergent drawer door is a plastic peripheral away from the drum and mains.", legal: "wm", files: [642806], sources: [src("Printables Samsung soap drawer door", "https://www.printables.com/model/642806-samsung-washer-door")] }),
  part({ id: "samsung-wa50-knob", product_id: "samsung-wa50f9a6dsw", name: "Samsung WA50F9A6DSW washing machine knob", part_type: "knob", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: KNOB, legal: "wm", files: [593002], sources: [src("Printables Samsung washer knob", "https://www.printables.com/model/593002-samsung-washer-knob")] }),
  part({ id: "samsung-dc64-knob", product_id: "samsung-washer-dryer", name: "Samsung washer or dryer knob DC64-02768A", part_type: "knob", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: KNOB, legal: "wm", files: [394930], sources: [src("Printables Samsung knob DC64-02768A", "https://www.printables.com/model/394930-knob-for-samsung-washer-or-dryer")] }),
  part({ id: "samsung-selector-knob", product_id: "samsung-washer", name: "Samsung washer or dryer selector knob", part_type: "knob", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: KNOB, legal: "wm", files: [1389351], sources: [src("Printables Samsung selector knob", "https://www.printables.com/model/1389351-samsung-washer-or-dryer-replacement-selector-knob")] }),
  part({ id: "whirlpool-ultimate-care-knob", product_id: "whirlpool-ultimate-care-ii", name: "Whirlpool Ultimate Care II washing machine knob", part_type: "knob", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: KNOB, legal: "wm", files: [447079], sources: [src("Printables Whirlpool Ultimate Care II knob", "https://www.printables.com/model/447079-knob-for-whirlpool-ultimate-care-ii-washing-machin")] }),
  part({ id: "whirlpool-detergent-clasp", product_id: "kenmore-whirlpool-washer", name: "Kenmore or Whirlpool washer detergent clasp 8540400", part_type: "detergent_drawer", material_hint: "PETG", safety_class: "printable", safety_reason: "Detergent clasp is a small plastic catch on the drawer.", legal: "wm", files: [858475], sources: [src("Printables detergent clasp 8540400", "https://www.printables.com/model/858475-kenmore-wirlpool-washing-machine-detergent-clasp-r")] }),
  part({ id: "whirlpool-washer-dryer-knob", product_id: "whirlpool-washer-dryer", name: "Whirlpool washer or dryer knob", part_type: "knob", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: KNOB, legal: "wm", files: [60103], sources: [src("Printables Whirlpool washer/dryer knob", "https://www.printables.com/model/60103-whirlpool-washerdryer-knob")] }),
  part({ id: "maytag-whirlpool-knobs", product_id: "maytag-whirlpool-laundry", name: "Maytag or Whirlpool washer and dryer knobs", part_type: "knob", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: KNOB, legal: "wm", files: [1347673], sources: [src("Printables Maytag/Whirlpool knobs", "https://www.printables.com/model/1347673-maytag-whirlpool-washer-dryer-knobs")] }),
  part({ id: "lg-washer-handle", product_id: "lg-washing-machine", name: "LG washing machine door handle", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "wm", files: [1809263], sources: [src("Printables LG washer handle", "https://www.printables.com/model/1809263-lg-washing-mahine-handle-tough")] }),
  part({ id: "lg-door-plunger", product_id: "lg-washing-machine", name: "LG washing machine magnetic door plunger AGM73610701", part_type: "door_plunger", material_hint: "reuse original magnet", safety_class: "caution", safety_reason: DOOR, legal: "wm", files: [364718], sources: [src("Printables LG door plunger AGM73610701", "https://www.printables.com/model/364718-lg-agm73610701-washing-machine-magnetic-door-plung")] }),
  part({ id: "lg-detergent-drawer", product_id: "lg-washing-machine", name: "LG washer detergent dispenser drawer AAZ72925601", part_type: "detergent_drawer", material_hint: "OEM plastic drawer", safety_class: "printable", safety_reason: "Detergent drawer is a plastic peripheral listed for end-users.", legal: "wm", files: [], oem_sells: true, oem_url: "https://www.lg.com/ca_en/care-accessories/washing-machines/others/aaz72925601/", sources: [src("LG Canada detergent drawer AAZ72925601", "https://www.lg.com/ca_en/care-accessories/washing-machines/others/aaz72925601/")] }),
  part({ id: "bosch-washer-boot-gasket", product_id: "bosch-washing-machine", name: "Bosch washing machine boot gasket 00443455", part_type: "door_seal", material_hint: "OEM elastomer gasket", safety_class: "not_printable", safety_reason: SEAL, legal: "wm", files: [], oem_sells: true, oem_price: 40.15, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/00443455", sources: [src("Bosch GB boot gasket 00443455, £40.15", "https://www.bosch-home.co.uk/en/product/00443455")] }),
  part({ id: "samsung-shelf-bracket", product_id: "samsung-fridge", name: "Samsung fridge shelf bracket", part_type: "shelf_bracket", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [632980], sources: [src("Printables Samsung shelf bracket", "https://www.printables.com/model/632980-samsung-shelf-fridge-bracket")] }),
  part({ id: "samsung-door-shelf-da63-08645a", product_id: "samsung-rt18m6215", name: "Samsung refrigerator door shelf DA63-08645A", part_type: "door_bin", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [1282760], sources: [src("Printables Samsung DA63-08645A door shelf", "https://www.printables.com/model/1282760-samsung-refrigerator-door-shelf-da63-08645a")] }),
  part({ id: "samsung-door-rail-clip", product_id: "samsung-fridge", name: "Samsung fridge cupboard door rail clip", part_type: "door_clip", material_hint: "PLA or PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [392989], sources: [src("Printables Samsung fridge door rail clip", "https://www.printables.com/model/392989-samsung-fridge-cupboard-door-rail-clip")] }),
  part({ id: "samsung-extra-door-shelf", product_id: "samsung-fridge", name: "Samsung fridge replacement door shelf", part_type: "door_bin", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [6290], sources: [src("Printables Samsung door shelf", "https://www.printables.com/model/6290-extrareplacement-door-shelf-for-samsung-fridge")] }),
  part({ id: "samsung-door-bin-da63-08646a", product_id: "samsung-rt21m621", name: "Samsung refrigerator door bin DA63-08646A", part_type: "door_bin", material_hint: "PLA or PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [586436], sources: [src("Printables Samsung DA63-08646A door bin", "https://www.printables.com/model/586436-refrigerator-door-bin-replacement-for-samsung-da63")] }),
  part({ id: "samsung-drawer-divider-da61", product_id: "samsung-fridge", name: "Samsung fridge drawer divider bracket DA61-09409A", part_type: "drawer_bracket", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [157430], sources: [src("Printables Samsung DA61-09409A divider", "https://www.printables.com/model/157430-samsung-da61-09409a-drawer-divider-bracket")] }),
  part({ id: "samsung-crisper-reinforcement", product_id: "samsung-fridge", name: "Samsung fridge crisper drawer reinforcement bracket", part_type: "crisper", material_hint: "PLA or PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [1332495], sources: [src("Printables Samsung crisper reinforcement", "https://www.printables.com/model/1332495-samsung-refrigerator-crisper-drawer-reinforcement")] }),
  part({ id: "lg-door-bin-aap73792201", product_id: "lg-fridge", name: "LG refrigerator door bin AAP73792201", part_type: "door_bin", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [1577846], sources: [src("Printables LG AAP73792201 door bin", "https://www.printables.com/model/1577846-lg-refrigerator-aap73792201-door-bin")] }),
  part({ id: "lg-door-bin-man61844401", product_id: "lg-lsc27925", name: "LG LSC27925 refrigerator door bin MAN61844401", part_type: "door_bin", material_hint: "PLA+ or PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [532176], sources: [src("Printables LG MAN61844401 door bin", "https://www.printables.com/model/532176-refrigerator-door-bin-241h-lg-man61844401-for-lg-l")] }),
  part({ id: "lg-crisper-part", product_id: "lg-fridge", name: "LG fridge crisper drawer part", part_type: "crisper", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [725879], sources: [src("Printables LG crisper part", "https://www.printables.com/model/725879-lg-model-fridge-crisper-drawer-part-replacement")] }),
  part({ id: "lg-door-hinge-cam", product_id: "lg-fridge", name: "LG refrigerator door hinge cam 4430JJ2004A/B", part_type: "door_hinge", material_hint: "tough filament", safety_class: "caution", safety_reason: "Door hinge cams carry the door. A weak print can let the door drop.", legal: "fr_tray", files: [1283650], sources: [src("Printables LG door hinge cam", "https://www.printables.com/model/1283650-lg-refrigerator-door-hinge-camclip")] }),
  part({ id: "electrolux-door-shelf-peg", product_id: "electrolux-lxb1se11w0", name: "Electrolux LXB1SE11W0 fridge door shelf support peg", part_type: "shelf_bracket", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [913256], sources: [src("Printables Electrolux shelf peg", "https://www.printables.com/model/913256-electrolux-fridge-door-shelf-support-pegclip")] }),
  part({ id: "frigidaire-shelf-clip", product_id: "frigidaire-electrolux-fridge", name: "Frigidaire or Electrolux fridge shelf clip 241993701", part_type: "shelf_bracket", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [1161041], sources: [src("Printables refrigerator shelf clip", "https://www.printables.com/model/1161041-refrigerator-shelf-clip")] }),
  part({ id: "bosch-tray-hook", product_id: "bosch-fridge", name: "Bosch fridge door tray hook", part_type: "door_bin", material_hint: "PLA or PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [107256], sources: [src("Printables Bosch tray hook", "https://www.printables.com/model/107256-bosch-tray-hook-replacement")] }),
  part({ id: "bosch-door-tray-00705901-fix", product_id: "bosch-fridge", name: "Bosch fridge door tray 00705901 mounting fix", part_type: "door_bin", material_hint: "PLA or PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [736921], sources: [src("Printables Bosch door tray 00705901 fix", "https://www.printables.com/model/736921-replacement-fix-for-bosch-fridge-door-tray-0070590")] }),
  part({ id: "bosch-door-tray-00705901-top-fix", product_id: "bosch-fridge", name: "Bosch fridge door tray 00705901 top support", part_type: "door_bin", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [1212152], sources: [src("Printables Bosch door tray top fix", "https://www.printables.com/model/1212152-bosch-fridge-door-tray-00705901-top-fix")] }),
  part({ id: "bosch-door-shelf-00709635", product_id: "bosch-fridge", name: "Bosch fridge door shelf 00709635", part_type: "door_bin", material_hint: "PETG", safety_class: "caution", safety_reason: COLD, legal: "fr_tray", files: [1471944], sources: [src("Printables Bosch door shelf 00709635", "https://www.printables.com/model/1471944-bosch-fridge-door-shelf-replacement")] }),
  part({ id: "siemens-door-shelf-divider", product_id: "siemens-kg49edi40", name: "Siemens or Bosch fridge door shelf divider", part_type: "door_bin", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: "Divider clip organises a door shelf and does not carry the shelf load.", legal: "fr_tray", files: [1272370], sources: [src("Printables Siemens/Bosch shelf divider", "https://www.printables.com/model/1272370-fridge-door-shelf-divider-siemensbosch-style")] }),
  part({ id: "bosch-fridge-door-seal", product_id: "bosch-fridge", name: "Bosch refrigerator door seal 00215217", part_type: "door_seal", material_hint: "OEM elastomer gasket", safety_class: "not_printable", safety_reason: SEAL, legal: "fr_gasket", files: [], oem_sells: true, oem_price: 50.06, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/00215217", sources: [src("Bosch GB fridge door seal 00215217, £50.06", "https://www.bosch-home.co.uk/en/product/00215217")] }),
  part({ id: "whirlpool-dryer-door-handle", product_id: "whirlpool-maytag-dryer", name: "Whirlpool or Maytag dryer door handle W10861225", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "dryer", files: [78813], sources: [src("Printables Whirlpool/Maytag dryer handle W10861225", "https://www.printables.com/model/78813-replacement-dryer-door-handle-for-most-whirlpool-a")] }),
  part({ id: "bosch-avantixx-dryer-handle", product_id: "bosch-avantixx-dryer", name: "Bosch Avantixx tumble dryer door handle", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "dryer", files: [127655], sources: [src("Printables Bosch Avantixx dryer handle", "https://www.printables.com/model/127655-tumble-dryer-handle")] }),
  part({ id: "siemens-bosch-dryer-handle", product_id: "siemens-bosch-dryer", name: "Siemens or Bosch tumble dryer door handle", part_type: "door_handle", material_hint: "PETG", safety_class: "caution", safety_reason: DOOR, legal: "dryer", files: [63898], sources: [src("Printables Siemens/Bosch dryer handle", "https://www.printables.com/model/63898-siemens-bosh-tumble-dryer-handle")] }),
  part({ id: "aeg-dryer-door-tap", product_id: "aeg-7000-dryer", name: "AEG 7000-series tumble dryer door tap", part_type: "door_handle", material_hint: "tough filament", safety_class: "caution", safety_reason: DOOR, legal: "dryer", files: [1602230], sources: [src("Printables AEG dryer door tap", "https://www.printables.com/model/1602230-aeg-tumble-dryer-door-tap")] }),
  part({ id: "dryer-lint-trap-handle", product_id: "generic-dryer", name: "Tumble dryer lint trap handle", part_type: "lint_filter", material_hint: "PETG", safety_class: "printable", safety_reason: "Lint trap handle is a small plastic grip, not a heater or motor part.", legal: "dryer", files: [1164646], sources: [src("Printables dryer lint trap handle", "https://www.printables.com/model/1164646-dryer-lint-trap-handle")] }),
  part({ id: "bosch-dryer-fluff-filter", product_id: "bosch-dryer", name: "Bosch tumble dryer fluff filter 00752387", part_type: "lint_filter", material_hint: "OEM filter", safety_class: "caution", safety_reason: "Lint filters sit in the airflow path. A poor copy can restrict airflow.", legal: "dryer", files: [], oem_sells: true, oem_price: 17.90, oem_currency: "GBP", oem_url: "https://www.bosch-home.co.uk/en/product/00752387", sources: [src("Bosch GB fluff filter 00752387, £17.90", "https://www.bosch-home.co.uk/en/product/00752387")] }),
  part({ id: "samsung-s8-sim-tray", product_id: "samsung-galaxy-s8", name: "Samsung Galaxy S8 SIM card tray", part_type: "sim_tray", material_hint: "PLA, fine layers", safety_class: "caution", safety_reason: SIM, legal: "phone", files: [1158015], oem_sells: true, oem_url: "https://www.samsung.com/uk/support/spare-parts-list/", sources: [src("Printables Galaxy S8 SIM tray", "https://www.printables.com/model/1158015-samsung-galaxy-s8-sm-g950fd-duos-sim-card-tray-hol"), src("Samsung UK spare parts list includes SIM trays", "https://www.samsung.com/uk/support/spare-parts-list/")] }),
  part({ id: "samsung-a56-sim-tray", product_id: "samsung-galaxy-a56", name: "Samsung Galaxy A56 nano-SIM tray", part_type: "sim_tray", material_hint: "PLA, fine layers", safety_class: "caution", safety_reason: SIM, legal: "phone", files: [1957780], sources: [src("Printables Galaxy A56 SIM tray", "https://www.printables.com/model/1957780-samsung-galaxy-a56-single-nano-sim-tray-replacemen")] }),
  part({ id: "samsung-a22-sim-tray", product_id: "samsung-galaxy-a22", name: "Samsung Galaxy A22 4G SIM tray", part_type: "sim_tray", material_hint: "PLA, fine layers", safety_class: "caution", safety_reason: SIM, legal: "phone", files: [1476602], sources: [src("Printables Galaxy A22 SIM tray", "https://www.printables.com/model/1476602-samsung-a22-4g-sim-tray-sm-a225m")] }),
  part({ id: "samsung-tab-s8-stand-clip", product_id: "samsung-galaxy-tab-s8", name: "Samsung Galaxy Tab S8 case stand clip", part_type: "case_clip", material_hint: "PLA", safety_class: "printable", safety_reason: CLIP, legal: "phone", files: [1475108], years: null, basis: null, sources: [src("Printables Tab S8 stand clip", "https://www.printables.com/model/1475108-tablet-stand-replacement-piece-galaxytabs8")] }),
  part({ id: "iphone-sim-tray", product_id: "apple-iphone", name: "Apple iPhone SIM tray", part_type: "sim_tray", material_hint: "OEM tray preferred", safety_class: "caution", safety_reason: SIM, legal: "phone", files: [], oem_sells: true, oem_url: "https://support.apple.com/self-service-repair", sources: [src("Apple Self Service Repair lists SIM tray as a repairable part", "https://support.apple.com/self-service-repair")] }),
  part({ id: "dyson-wand-latch-tab", product_id: "dyson-cordless", name: "Dyson wand or cleaner head clip latch tab", part_type: "wand_clip", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [1176183], sources: [src("Printables Dyson wand latch tab", "https://www.printables.com/model/1176183-wand-tubecleaner-head-clip-latch-tab-button-compat")] }),
  part({ id: "dyson-wand-tube-latch", product_id: "dyson-cordless", name: "Dyson wand tube latch", part_type: "wand_clip", material_hint: "PLA", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [684679], sources: [src("Printables Dyson wand tube latch", "https://www.printables.com/model/684679-0118-repair-dyson-wand-tube-latch-v7-v8-v10-v11-v1")] }),
  part({ id: "dyson-v10-bin-clip", product_id: "dyson-v10", name: "Dyson V10 dust bin clip", part_type: "bin_clip", material_hint: "PLA", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [906389], sources: [src("Printables Dyson V10 bin clip", "https://www.printables.com/model/906389-dyson-v10-dust-bin-clip-robust")] }),
  part({ id: "dyson-v8-bin-clip", product_id: "dyson-v8", name: "Dyson V8 dust bin clip", part_type: "bin_clip", material_hint: "PLA", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [1406073], sources: [src("Printables Dyson V8 clip repair", "https://www.printables.com/model/1406073-dyson-v8-clip-repair")] }),
  part({ id: "dyson-vball-wheel", product_id: "dyson-cordless", name: "Dyson V-ball floor tool wheel", part_type: "wheel", material_hint: "PETG, ABS or nylon", safety_class: "caution", safety_reason: WHEEL, legal: "vac", files: [1173335], sources: [src("Printables Dyson V-ball wheel", "https://www.printables.com/model/1173335-dyson-v-ball-wheel-for-v6-v7-v8-v10-v12")] }),
  part({ id: "dyson-v6-bin-clip", product_id: "dyson-v6", name: "Dyson V6 dust bin clip", part_type: "bin_clip", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [717691], sources: [src("Printables Dyson V6 bin clip", "https://www.printables.com/model/717691-dyson-v6-dust-bin-clip-fix")] }),
  part({ id: "dyson-v7-battery-clip", product_id: "dyson-v7", name: "Dyson V7 battery clip", part_type: "battery_clip", material_hint: "PETG", safety_class: "caution", safety_reason: BATT, legal: "vac", files: [598516], sources: [src("Printables Dyson V7 battery clip", "https://www.printables.com/model/598516-dyson-v7-battery-clip")] }),
  part({ id: "dyson-attachment-holder", product_id: "dyson-cordless", name: "Dyson clip-on dual attachment holder", part_type: "tool_holder", material_hint: "PLA or PETG", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [185128], sources: [src("Printables Dyson attachment holder", "https://www.printables.com/model/185128-dyson-clip-on-dual-attachment-holder")] }),
  part({ id: "dyson-v10-wand-clip", product_id: "dyson-v10", name: "Dyson Cyclone V10 wand clip 969291-01", part_type: "wand_clip", material_hint: "OEM clip", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [], oem_sells: true, oem_price: 3.50, oem_currency: "GBP", oem_url: "https://www.dyson.co.uk/support/journey/spare-details.969291-01", sources: [src("Dyson UK wand clip 969291-01, £3.50", "https://www.dyson.co.uk/support/journey/spare-details.969291-01")] }),
  part({ id: "henry-hose-clip", product_id: "numatic-henry", name: "Numatic Henry vacuum hose clip", part_type: "hose_clip", material_hint: "PETG", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [740123], sources: [src("Printables Henry hose clip", "https://www.printables.com/model/740123-numatic-henry-vacuum-hose-clip")] }),
  part({ id: "henry-floor-head-clip", product_id: "numatic-henry", name: "Henry vacuum floor head clip", part_type: "floor_head_clip", material_hint: "PETG", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [1490153], sources: [src("Printables Henry floor head clip", "https://www.printables.com/model/1490153-henry-hoover-floor-head-clip")] }),
  part({ id: "henry-hose-nozzle", product_id: "numatic-henry", name: "Numatic Henry 32 mm hose nozzle and retaining clip", part_type: "nozzle", material_hint: "PETG", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [1206188], sources: [src("Printables Henry hose nozzle", "https://www.printables.com/model/1206188-numatic-henry-hoover-vacuum-hose-nozzle")] }),
  part({ id: "henry-front-wheel", product_id: "numatic-henry", name: "Numatic Henry vacuum front wheel", part_type: "wheel", material_hint: "ABS", safety_class: "caution", safety_reason: WHEEL, legal: "vac", files: [727454], sources: [src("Printables Henry front wheel", "https://www.printables.com/model/727454-henry-vacuum-cleaner-front-wheel")] }),
  part({ id: "henry-ario-wheel", product_id: "numatic-henry", name: "Henry vacuum Airo floor head wheel", part_type: "wheel", material_hint: "PLA or tougher", safety_class: "caution", safety_reason: WHEEL, legal: "vac", files: [577607], sources: [src("Printables Henry Ario wheel", "https://www.printables.com/model/577607-henry-vacuum-ario-wheel-replacement")] }),
  part({ id: "henry-flomax-hose", product_id: "numatic-henry", name: "Numatic Henry FloMax hose", part_type: "hose", material_hint: "OEM hose", safety_class: "not_printable", safety_reason: "A vacuum hose is a flexible air path. Printed plastic is not a substitute for the hose.", legal: "vac", files: [], oem_sells: true, oem_price: 29.99, oem_currency: "GBP", oem_url: "https://www.myhenry.com/henry-flomax-hose", sources: [src("Henry FloMax hose, £29.99", "https://www.myhenry.com/henry-flomax-hose")] }),
  part({ id: "tcl-roku-remote-cover", product_id: "tcl-roku-tv", name: "TCL Roku TV RC-AL5 remote battery cover", part_type: "battery_cover", material_hint: "PLA", safety_class: "caution", safety_reason: BATT, legal: "display", files: [448948], sources: [src("Printables TCL Roku remote cover", "https://www.printables.com/model/448948-tcl-roku-tv-rc-al5-remote-battery-cover-flat-botto")] }),
  part({ id: "samsung-tv-remote-cover", product_id: "samsung-tv", name: "Samsung TV remote battery cover", part_type: "battery_cover", material_hint: "PLA", safety_class: "caution", safety_reason: BATT, legal: "display", files: [1223471], sources: [src("Printables Samsung TV remote cover", "https://www.printables.com/model/1223471-samsung-tv-remote-battery-cover")] }),
  part({ id: "samsung-aa59-remote-cover", product_id: "samsung-tv-aa59", name: "Samsung TV remote AA59-00484A battery cover", part_type: "battery_cover", material_hint: "PLA", safety_class: "caution", safety_reason: BATT, legal: "display", files: [830463], sources: [src("Printables Samsung AA59-00484A cover", "https://www.printables.com/model/830463-samsung-tv-remote-battery-cover")] }),
  part({ id: "philips-tv-remote-cover", product_id: "philips-50pus6704", name: "Philips TV remote battery cover", part_type: "battery_cover", material_hint: "PLA", safety_class: "caution", safety_reason: BATT, legal: "display", files: [731100], sources: [src("Printables Philips TV remote cover", "https://www.printables.com/model/731100-philips-tv-remote-battery-cover-backplate")] }),
  part({ id: "bosch-filter-00645038", product_id: "bosch-dishwasher", name: "Bosch dishwasher coarse and micro filter 00645038", part_type: "drain_filter", material_hint: "OEM filter", safety_class: "caution", safety_reason: FOOD, legal: "dw_spray", files: [], oem_sells: true, oem_price: 35.99, oem_currency: "USD", oem_url: "https://www.bosch-home.com/us/en/product/dishwashers/accessories/filters/00645038", sources: [src("Bosch US filter 00645038, $35.99", "https://www.bosch-home.com/us/en/product/dishwashers/accessories/filters/00645038")] }),
  part({ id: "bosch-filter-00615079", product_id: "bosch-dishwasher", name: "Bosch dishwasher coarse and micro filter 00615079", part_type: "drain_filter", material_hint: "OEM filter", safety_class: "caution", safety_reason: FOOD, legal: "dw_spray", files: [], oem_sells: true, oem_price: 50.99, oem_currency: "USD", oem_url: "https://www.bosch-home.com/us/en/product/dishwashers/accessories/filters/00615079", sources: [src("Bosch US filter 00615079, $50.99", "https://www.bosch-home.com/us/en/product/dishwashers/accessories/filters/00615079")] }),
  part({ id: "bosch-drain-mesh-00751458", product_id: "bosch-dishwasher", name: "Bosch dishwasher drain mesh filter 00751458", part_type: "drain_filter", material_hint: "OEM mesh filter", safety_class: "caution", safety_reason: FOOD, legal: "dw_spray", files: [], oem_sells: true, oem_price: 24.50, oem_currency: "USD", oem_url: "https://www.bosch-home.com/us/en/product/dishwashers/accessories/filters/00751458", sources: [src("Bosch US drain mesh 00751458, $24.50", "https://www.bosch-home.com/us/en/product/dishwashers/accessories/filters/00751458")] }),
  part({ id: "dyson-wand-storage-clip", product_id: "dyson-cordless", name: "Dyson wand storage clip 970129-01", part_type: "tool_holder", material_hint: "OEM clip", safety_class: "printable", safety_reason: CLIP, legal: "vac", files: [], oem_sells: true, oem_price: 19.90, oem_currency: "GBP", oem_url: "https://www.dyson.co.uk/support/journey/spare-details.970129-01", sources: [src("Dyson UK wand storage clip 970129-01, £19.90", "https://www.dyson.co.uk/support/journey/spare-details.970129-01")] }),
  part({ id: "miele-cutlery-basket-06024710", product_id: "miele-dishwasher", name: "Miele dishwasher cutlery basket 06024710", part_type: "cutlery_basket", material_hint: "OEM plastic basket", safety_class: "caution", safety_reason: FOOD, legal: "dw_rack", files: [], oem_sells: true, oem_price: 111.69, oem_currency: "AUD", oem_url: "https://shop.miele.com.au/en/spare-parts/kitchen-spare-parts/dishwasher-spare-parts/miele-dishwasher-cutlery-basket-spare-part-06024710-zid06024710/", sources: [src("Miele AU cutlery basket 06024710, $111.69", "https://shop.miele.com.au/en/spare-parts/kitchen-spare-parts/dishwasher-spare-parts/miele-dishwasher-cutlery-basket-spare-part-06024710-zid06024710/")] })
];

if (parts.length !== 100) throw new Error("Expected 100 parts, got " + parts.length);
if (new Set(parts.map((p) => p.id)).size !== 100) throw new Error("Duplicate part ids");
if (new Set(products.map((p) => p.id)).size !== products.length) throw new Error("Duplicate product ids");

function assignRoute(p) {
  if (p.safety_class === "not_printable") return "not_printable";
  if (p.printable_files.length) return "printable_file_found";
  if (p.availability.oem_sells === true) return "buy_off_the_shelf";
  return "needs_designer";
}

for (const p of parts) {
  if (!p.sources.length) throw new Error(p.id + " missing source");
  const extra = enrichment[p.id] || {};
  p.part_numbers = extra.part_numbers && extra.part_numbers.length ? extra.part_numbers : null;
  for (const f of p.printable_files) {
    if (!f.licence) throw new Error(p.id + " file missing licence");
    f.file_material_hint = extra.file_material_hint || null;
  }
  p.route = assignRoute(p);
}
for (const id of Object.keys(enrichment)) {
  if (!parts.some((p) => p.id === id)) throw new Error("Enrichment for unknown part " + id);
}

const productById = Object.fromEntries(products.map((p) => [p.id, p]));
for (const p of parts) {
  if (!productById[p.product_id]) throw new Error("Unknown product " + p.product_id);
}

const index = {
  name: "EmitRun Repair Index",
  version: "1.0.0",
  checked_at: CHECKED,
  licence: "CC BY 4.0",
  licence_note: "EmitRun metadata in this index is licensed CC BY 4.0. Linked third-party model files keep their own licences. EmitRun stores links, licence, short metadata and file sha256 only, never copies of third-party model files.",
  directive: {
    name: "Directive (EU) 2024/1799",
    applies_from: "2026-07-31",
    article_5_6: "Manufacturers shall not impede the use of original, second-hand, compatible or 3D-printed spare parts by independent repairers when those parts conform to Union or national law, including product safety and intellectual property.",
    annex_ii: [
      "household washing machines and household washer-dryers",
      "household dishwashers",
      "refrigerating appliances",
      "electronic displays",
      "welding equipment",
      "vacuum cleaners",
      "servers and data storage products",
      "mobile phones, cordless phones and slate tablets",
      "household tumble dryers",
      "goods incorporating light means of transport batteries",
      "domestic local space heaters"
    ],
    sources: [
      "https://commission.europa.eu/law/law-topic/consumer-protection-law/directive-repair-goods_en",
      "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32024L1799"
    ]
  },
  size_budget: {
    note: "Index only. No R2 objects and no copies of third-party model files.",
    estimated_d1_bytes_per_part: 1400,
    estimated_d1_bytes_total: 140000
  },
  products,
  parts
};

function sqlEscape(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return "'" + String(v).replace(/'/g, "''") + "'";
}

const sql = [];
sql.push("-- Seed for Repair Index v1. Apply after migrations/0017_repair_index.sql and 0018_repair_index_part_numbers.sql.");
sql.push("-- Do not apply to production until the owner asks.");
sql.push("DELETE FROM repair_proofs;");
sql.push("DELETE FROM repair_printable_files;");
sql.push("DELETE FROM repair_availability;");
sql.push("DELETE FROM repair_parts;");
sql.push("DELETE FROM repair_products;");
for (const p of products) {
  sql.push(`INSERT INTO repair_products (id, brand, model, category, annex_ii, sources_json) VALUES (${sqlEscape(p.id)}, ${sqlEscape(p.brand)}, ${sqlEscape(p.model)}, ${sqlEscape(p.category)}, ${p.annex_ii ? 1 : 0}, ${sqlEscape(JSON.stringify(p.sources))});`);
}
for (const p of parts) {
  sql.push(`INSERT INTO repair_parts (id, product_id, compatible_products_json, name, part_type, part_numbers_json, material_hint, safety_class, safety_reason, sources_json, route) VALUES (${sqlEscape(p.id)}, ${sqlEscape(p.product_id)}, ${sqlEscape(JSON.stringify(p.compatible_products))}, ${sqlEscape(p.name)}, ${sqlEscape(p.part_type)}, ${sqlEscape(p.part_numbers ? JSON.stringify(p.part_numbers) : null)}, ${sqlEscape(p.material_hint)}, ${sqlEscape(p.safety_class)}, ${sqlEscape(p.safety_reason)}, ${sqlEscape(JSON.stringify(p.sources))}, ${sqlEscape(p.route)});`);
  const a = p.availability;
  sql.push(`INSERT INTO repair_availability (part_id, oem_sells, oem_price, oem_currency, oem_url, availability_obligation_years, availability_legal_basis, checked_at) VALUES (${sqlEscape(p.id)}, ${a.oem_sells === null ? "NULL" : a.oem_sells ? 1 : 0}, ${sqlEscape(a.oem_price)}, ${sqlEscape(a.oem_currency)}, ${sqlEscape(a.oem_url)}, ${sqlEscape(a.availability_obligation_years)}, ${sqlEscape(a.availability_legal_basis)}, ${sqlEscape(a.checked_at)});`);
  p.printable_files.forEach((f, i) => {
    sql.push(`INSERT INTO repair_printable_files (part_id, url, host, title, designer, licence, commercial_ok, sha256, file_material_hint, checked_at) VALUES (${sqlEscape(p.id)}, ${sqlEscape(f.url)}, ${sqlEscape(f.host)}, ${sqlEscape(f.title)}, ${sqlEscape(f.designer)}, ${sqlEscape(f.licence)}, ${f.commercial_ok ? 1 : 0}, ${sqlEscape(f.sha256)}, ${sqlEscape(f.file_material_hint)}, ${sqlEscape(f.checked_at)});`);
  });
  sql.push(`INSERT INTO repair_proofs (part_id, part_passport_ids_json, fit_confirmed_count) VALUES (${sqlEscape(p.id)}, '[]', 0);`);
}

function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const csvRows = [["id", "brand", "model", "category", "name", "part_type", "part_numbers", "safety_class", "route", "oem_sells", "oem_price", "oem_currency", "oem_url", "printable_url", "licence", "commercial_ok", "material_hint", "file_material_hint", "source_url"]];
for (const p of parts) {
  const prod = productById[p.product_id];
  const f = p.printable_files[0] || {};
  csvRows.push([p.id, prod.brand, prod.model, prod.category, p.name, p.part_type, (p.part_numbers || []).join(" "), p.safety_class, p.route, p.availability.oem_sells, p.availability.oem_price, p.availability.oem_currency, p.availability.oem_url, f.url || "", f.licence || "", f.commercial_ok == null ? "" : f.commercial_ok, p.material_hint || "", f.file_material_hint || "", p.sources[0].url]);
}

mkdirSync(root + "data", { recursive: true });
writeFileSync(root + "data/repair-index.json", JSON.stringify(index, null, 2) + "\n");
writeFileSync(root + "data/repair-index.csv", csvRows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n");
writeFileSync(root + "scripts/seed-repair-index.sql", sql.join("\n") + "\n");
writeFileSync(root + "functions/_shared/repair-index-data.js", "export const REPAIR_INDEX = " + JSON.stringify(index) + ";\n");

const counts = { category: {}, route: {}, safety: {}, with_file: 0, with_part_numbers: 0, with_file_material_hint: 0 };
for (const p of parts) {
  const cat = productById[p.product_id].category;
  counts.category[cat] = (counts.category[cat] || 0) + 1;
  counts.route[p.route] = (counts.route[p.route] || 0) + 1;
  counts.safety[p.safety_class] = (counts.safety[p.safety_class] || 0) + 1;
  if (p.printable_files.length) counts.with_file++;
  if (p.part_numbers && p.part_numbers.length) counts.with_part_numbers++;
  if (p.printable_files.some((f) => f.file_material_hint)) counts.with_file_material_hint++;
}
console.log(JSON.stringify({ parts: parts.length, products: products.length, counts }, null, 2));
