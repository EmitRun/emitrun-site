import { inferFitClass, fitSpec } from "./fit-model.js";

// Printer picker list for the maker form, and printer-fit matching for job alerts.
// Specs come from the makers' official spec pages / spec sheets (checked 31 Dec 2026).
// verified: false marks a value we could not confirm on an official page.
// Icons are generic drawings; no company logos are used.

const FDM_OPEN = ["PLA", "PETG", "TPU"];
const FDM_ENCLOSED = ["PLA", "PETG", "TPU", "ASA", "ABS"];

const BASE_PRINTERS = Object.freeze([
  { id: "bambu-a1-mini", brand: "Bambu Lab", model: "A1 mini", kind: "fdm", build: [180, 180, 180], materials: FDM_OPEN, verified: true },
  { id: "bambu-a1", brand: "Bambu Lab", model: "A1", kind: "fdm", build: [256, 256, 256], materials: FDM_OPEN, verified: true },
  { id: "bambu-p1s", brand: "Bambu Lab", model: "P1S", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: true },
  { id: "bambu-p2s", brand: "Bambu Lab", model: "P2S", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: false },
  { id: "bambu-x1c", brand: "Bambu Lab", model: "X1C", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: true },
  { id: "bambu-h2d", brand: "Bambu Lab", model: "H2D", kind: "fdm", build: [325, 320, 325], materials: FDM_ENCLOSED, verified: true },
  { id: "prusa-mk4s", brand: "Prusa", model: "MK4S", kind: "fdm", build: [250, 210, 220], materials: FDM_OPEN, verified: true },
  { id: "prusa-core-one", brand: "Prusa", model: "Core One", kind: "fdm", build: [250, 220, 270], materials: FDM_ENCLOSED, verified: true },
  { id: "prusa-mini", brand: "Prusa", model: "Mini+", kind: "fdm", build: [180, 180, 180], materials: FDM_OPEN, verified: true },
  { id: "creality-ender3", brand: "Creality", model: "Ender-3", kind: "fdm", build: [220, 220, 250], materials: FDM_OPEN, enclosed: false, aliases: ["ender3", "ender 3 original"], verified: true },
  { id: "creality-ender3-v3", brand: "Creality", model: "Ender-3 V3", kind: "fdm", build: [220, 220, 250], materials: FDM_OPEN, verified: true },
  { id: "creality-k1", brand: "Creality", model: "K1", kind: "fdm", build: [220, 220, 250], materials: FDM_ENCLOSED, verified: true },
  { id: "creality-k2-plus", brand: "Creality", model: "K2 Plus", kind: "fdm", build: [350, 350, 350], materials: FDM_ENCLOSED, verified: true },
  { id: "elegoo-neptune-4-pro", brand: "Elegoo", model: "Neptune 4 Pro", kind: "fdm", build: [225, 225, 265], materials: FDM_OPEN, verified: true },
  { id: "elegoo-centauri-carbon", brand: "Elegoo", model: "Centauri Carbon", kind: "fdm", build: [256, 256, 256], materials: FDM_ENCLOSED, verified: true },
  { id: "elegoo-mars-5-ultra", brand: "Elegoo", model: "Mars 5 Ultra (resin)", kind: "resin", build: [153, 78, 165], materials: ["Resin"], verified: true },
  { id: "anycubic-kobra-3", brand: "Anycubic", model: "Kobra 3", kind: "fdm", build: [250, 250, 260], materials: FDM_OPEN, verified: true },
  { id: "anycubic-photon-mono-4", brand: "Anycubic", model: "Photon Mono 4 (resin)", kind: "resin", build: [153, 87, 165], materials: ["Resin"], verified: false },
  { id: "resin-other", brand: "Other", model: "resin printer", kind: "resin", build: null, materials: ["Resin"], verified: true }
].map(Object.freeze));
// Additional popular printers. Specs are marked unverified until checked against the manufacturer's spec page.
const MORE_PRINTERS = [
  {
    "id": "bambu-p1p",
    "brand": "Bambu Lab",
    "model": "P1P",
    "kind": "fdm",
    "build": [
      256,
      256,
      256
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "p1p"
    ],
    "verified": false
  },
  {
    "id": "bambu-x1e",
    "brand": "Bambu Lab",
    "model": "X1E",
    "kind": "fdm",
    "build": [
      256,
      256,
      256
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": "AMS",
    "aliases": [
      "x1e"
    ],
    "verified": false
  },
  {
    "id": "bambu-h2s",
    "brand": "Bambu Lab",
    "model": "H2S",
    "kind": "fdm",
    "build": [
      340,
      320,
      340
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": "AMS",
    "aliases": [
      "h2s"
    ],
    "verified": false
  },
  {
    "id": "bambu-x1",
    "brand": "Bambu Lab",
    "model": "X1",
    "kind": "fdm",
    "build": [
      256,
      256,
      256
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": "AMS",
    "aliases": [
      "x1 carbon"
    ],
    "verified": false
  },
  {
    "id": "prusa-mk4",
    "brand": "Prusa",
    "model": "MK4",
    "kind": "fdm",
    "build": [
      250,
      210,
      220
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": "MMU",
    "aliases": [
      "mk4"
    ],
    "verified": false
  },
  {
    "id": "prusa-mk3s",
    "brand": "Prusa",
    "model": "MK3S+",
    "kind": "fdm",
    "build": [
      250,
      210,
      210
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": "MMU",
    "aliases": [
      "mk3s",
      "mk3"
    ],
    "verified": false
  },
  {
    "id": "prusa-xl",
    "brand": "Prusa",
    "model": "XL",
    "kind": "fdm",
    "build": [
      360,
      360,
      360
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "xl"
    ],
    "verified": false
  },
  {
    "id": "creality-ender3-v3-se",
    "brand": "Creality",
    "model": "Ender-3 V3 SE",
    "kind": "fdm",
    "build": [
      220,
      220,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ender 3 v3 se",
      "v3 se"
    ],
    "verified": false
  },
  {
    "id": "creality-ender3-v3-ke",
    "brand": "Creality",
    "model": "Ender-3 V3 KE",
    "kind": "fdm",
    "build": [
      220,
      220,
      240
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ender 3 v3 ke",
      "v3 ke"
    ],
    "verified": false
  },
  {
    "id": "creality-ender3-s1",
    "brand": "Creality",
    "model": "Ender-3 S1",
    "kind": "fdm",
    "build": [
      220,
      220,
      270
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ender 3 s1",
      "s1"
    ],
    "verified": false
  },
  {
    "id": "creality-ender3-v2",
    "brand": "Creality",
    "model": "Ender-3 V2",
    "kind": "fdm",
    "build": [
      220,
      220,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ender 3 v2",
      "v2"
    ],
    "verified": false
  },
  {
    "id": "creality-k1-max",
    "brand": "Creality",
    "model": "K1 Max",
    "kind": "fdm",
    "build": [
      300,
      300,
      300
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "k1 max"
    ],
    "verified": false
  },
  {
    "id": "creality-k1c",
    "brand": "Creality",
    "model": "K1C",
    "kind": "fdm",
    "build": [
      220,
      220,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "k1c"
    ],
    "verified": false
  },
  {
    "id": "creality-hi",
    "brand": "Creality",
    "model": "Hi",
    "kind": "fdm",
    "build": [
      260,
      260,
      300
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": "CFS",
    "aliases": [
      "creality hi"
    ],
    "verified": false
  },
  {
    "id": "creality-ender5-s1",
    "brand": "Creality",
    "model": "Ender-5 S1",
    "kind": "fdm",
    "build": [
      220,
      220,
      280
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ender 5 s1"
    ],
    "verified": false
  },
  {
    "id": "creality-cr10-se",
    "brand": "Creality",
    "model": "CR-10 SE",
    "kind": "fdm",
    "build": [
      220,
      220,
      265
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "cr-10 se",
      "cr10 se"
    ],
    "verified": false
  },
  {
    "id": "elegoo-neptune-4",
    "brand": "Elegoo",
    "model": "Neptune 4",
    "kind": "fdm",
    "build": [
      225,
      225,
      265
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "neptune 4"
    ],
    "verified": false
  },
  {
    "id": "elegoo-neptune-4-max",
    "brand": "Elegoo",
    "model": "Neptune 4 Max",
    "kind": "fdm",
    "build": [
      420,
      420,
      480
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "neptune 4 max"
    ],
    "verified": false
  },
  {
    "id": "elegoo-neptune-3-pro",
    "brand": "Elegoo",
    "model": "Neptune 3 Pro",
    "kind": "fdm",
    "build": [
      225,
      225,
      280
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "neptune 3 pro"
    ],
    "verified": false
  },
  {
    "id": "elegoo-saturn-4-ultra",
    "brand": "Elegoo",
    "model": "Saturn 4 Ultra",
    "kind": "resin",
    "build": [
      218,
      122,
      220
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "saturn 4 ultra",
      "saturn 4"
    ],
    "verified": false
  },
  {
    "id": "elegoo-mars-4",
    "brand": "Elegoo",
    "model": "Mars 4",
    "kind": "resin",
    "build": [
      153,
      77,
      175
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "mars 4"
    ],
    "verified": false
  },
  {
    "id": "anycubic-kobra-2",
    "brand": "Anycubic",
    "model": "Kobra 2",
    "kind": "fdm",
    "build": [
      220,
      220,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "kobra 2"
    ],
    "verified": false
  },
  {
    "id": "anycubic-kobra-s1",
    "brand": "Anycubic",
    "model": "Kobra S1",
    "kind": "fdm",
    "build": [
      250,
      250,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": "ACE",
    "aliases": [
      "kobra s1"
    ],
    "verified": false
  },
  {
    "id": "anycubic-kobra-3-max",
    "brand": "Anycubic",
    "model": "Kobra 3 Max",
    "kind": "fdm",
    "build": [
      420,
      420,
      500
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "kobra 3 max"
    ],
    "verified": false
  },
  {
    "id": "anycubic-photon-mono-m5s",
    "brand": "Anycubic",
    "model": "Photon Mono M5s",
    "kind": "resin",
    "build": [
      218,
      123,
      200
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "m5s",
      "photon m5s"
    ],
    "verified": false
  },
  {
    "id": "anycubic-photon-mono-2",
    "brand": "Anycubic",
    "model": "Photon Mono 2",
    "kind": "resin",
    "build": [
      143,
      89,
      165
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "photon mono 2"
    ],
    "verified": false
  },
  {
    "id": "sovol-sv06",
    "brand": "Sovol",
    "model": "SV06",
    "kind": "fdm",
    "build": [
      220,
      220,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "sv06"
    ],
    "verified": false
  },
  {
    "id": "sovol-sv06-plus",
    "brand": "Sovol",
    "model": "SV06 Plus",
    "kind": "fdm",
    "build": [
      300,
      300,
      340
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "sv06 plus"
    ],
    "verified": false
  },
  {
    "id": "sovol-sv07",
    "brand": "Sovol",
    "model": "SV07",
    "kind": "fdm",
    "build": [
      220,
      220,
      250
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "sv07"
    ],
    "verified": false
  },
  {
    "id": "sovol-sv08",
    "brand": "Sovol",
    "model": "SV08",
    "kind": "fdm",
    "build": [
      350,
      350,
      345
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "sv08"
    ],
    "verified": false
  },
  {
    "id": "qidi-q1-pro",
    "brand": "QIDI",
    "model": "Q1 Pro",
    "kind": "fdm",
    "build": [
      245,
      245,
      240
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "q1 pro"
    ],
    "verified": false
  },
  {
    "id": "qidi-plus-4",
    "brand": "QIDI",
    "model": "Plus 4",
    "kind": "fdm",
    "build": [
      305,
      305,
      280
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "plus 4"
    ],
    "verified": false
  },
  {
    "id": "qidi-x-plus-3",
    "brand": "QIDI",
    "model": "X-Plus 3",
    "kind": "fdm",
    "build": [
      280,
      280,
      270
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "x-plus 3",
      "x plus 3"
    ],
    "verified": false
  },
  {
    "id": "qidi-x-max-3",
    "brand": "QIDI",
    "model": "X-Max 3",
    "kind": "fdm",
    "build": [
      325,
      325,
      315
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "x-max 3",
      "x max 3"
    ],
    "verified": false
  },
  {
    "id": "flashforge-adventurer-5m",
    "brand": "Flashforge",
    "model": "Adventurer 5M",
    "kind": "fdm",
    "build": [
      220,
      220,
      220
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "adventurer 5m",
      "ad5m"
    ],
    "verified": false
  },
  {
    "id": "flashforge-adventurer-5m-pro",
    "brand": "Flashforge",
    "model": "Adventurer 5M Pro",
    "kind": "fdm",
    "build": [
      220,
      220,
      220
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "adventurer 5m pro",
      "5m pro"
    ],
    "verified": false
  },
  {
    "id": "flashforge-ad5x",
    "brand": "Flashforge",
    "model": "AD5X",
    "kind": "fdm",
    "build": [
      220,
      220,
      220
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "ad5x"
    ],
    "verified": false
  },
  {
    "id": "formlabs-form-4",
    "brand": "Formlabs",
    "model": "Form 4",
    "kind": "resin",
    "build": [
      200,
      125,
      210
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "form 4"
    ],
    "verified": false
  },
  {
    "id": "formlabs-form-3",
    "brand": "Formlabs",
    "model": "Form 3",
    "kind": "resin",
    "build": [
      145,
      145,
      185
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "form 3"
    ],
    "verified": false
  },
  {
    "id": "formlabs-form-4l",
    "brand": "Formlabs",
    "model": "Form 4L",
    "kind": "resin",
    "build": [
      353,
      196,
      350
    ],
    "materials": [
      "Resin"
    ],
    "enclosed": true,
    "multicolor": null,
    "aliases": [
      "form 4l"
    ],
    "verified": false
  },
  {
    "id": "ultimaker-s5",
    "brand": "UltiMaker",
    "model": "S5",
    "kind": "fdm",
    "build": [
      330,
      240,
      300
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU",
      "ASA",
      "ABS"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ultimaker s5",
      "s5"
    ],
    "verified": false
  },
  {
    "id": "ultimaker-s3",
    "brand": "UltiMaker",
    "model": "S3",
    "kind": "fdm",
    "build": [
      230,
      190,
      200
    ],
    "materials": [
      "PLA",
      "PETG",
      "TPU"
    ],
    "enclosed": false,
    "multicolor": null,
    "aliases": [
      "ultimaker s3"
    ],
    "verified": false
  }
];


// Visual form used by the homepage printer preview. Checked against each maker's
// public product or spec page. resin-other has no fixed machine, so it uses the resin shape.
export const FORM_FACTORS = Object.freeze([
  "enclosed_corexy", "open_corexy", "bedslinger", "delta", "resin_msla", "cnc_router"
]);
const FORM_FACTOR_BY_ID = Object.freeze({
  "bambu-a1-mini": "bedslinger",
  "bambu-a1": "bedslinger",
  "bambu-p1s": "enclosed_corexy",
  "bambu-p2s": "enclosed_corexy",
  "bambu-x1c": "enclosed_corexy",
  "bambu-h2d": "enclosed_corexy",
  "prusa-mk4s": "bedslinger",
  "prusa-core-one": "enclosed_corexy",
  "prusa-mini": "bedslinger",
  "creality-ender3": "bedslinger",
  "creality-ender3-v3": "bedslinger",
  "creality-k1": "enclosed_corexy",
  "creality-k2-plus": "enclosed_corexy",
  "elegoo-neptune-4-pro": "bedslinger",
  "elegoo-centauri-carbon": "enclosed_corexy",
  "elegoo-mars-5-ultra": "resin_msla",
  "anycubic-kobra-3": "bedslinger",
  "anycubic-photon-mono-4": "resin_msla",
  "resin-other": "resin_msla",
  "bambu-p1p": "open_corexy",
  "bambu-x1e": "enclosed_corexy",
  "bambu-h2s": "enclosed_corexy",
  "bambu-x1": "enclosed_corexy",
  "prusa-mk4": "bedslinger",
  "prusa-mk3s": "bedslinger",
  "prusa-xl": "open_corexy",
  "creality-ender3-v3-se": "bedslinger",
  "creality-ender3-v3-ke": "bedslinger",
  "creality-ender3-s1": "bedslinger",
  "creality-ender3-v2": "bedslinger",
  "creality-k1-max": "enclosed_corexy",
  "creality-k1c": "enclosed_corexy",
  "creality-hi": "bedslinger",
  "creality-ender5-s1": "open_corexy",
  "creality-cr10-se": "bedslinger",
  "elegoo-neptune-4": "bedslinger",
  "elegoo-neptune-4-max": "bedslinger",
  "elegoo-neptune-3-pro": "bedslinger",
  "elegoo-saturn-4-ultra": "resin_msla",
  "elegoo-mars-4": "resin_msla",
  "anycubic-kobra-2": "bedslinger",
  "anycubic-kobra-s1": "enclosed_corexy",
  "anycubic-kobra-3-max": "bedslinger",
  "anycubic-photon-mono-m5s": "resin_msla",
  "anycubic-photon-mono-2": "resin_msla",
  "sovol-sv06": "bedslinger",
  "sovol-sv06-plus": "bedslinger",
  "sovol-sv07": "bedslinger",
  "sovol-sv08": "open_corexy",
  "qidi-q1-pro": "enclosed_corexy",
  "qidi-plus-4": "enclosed_corexy",
  "qidi-x-plus-3": "enclosed_corexy",
  "qidi-x-max-3": "enclosed_corexy",
  "flashforge-adventurer-5m": "open_corexy",
  "flashforge-adventurer-5m-pro": "enclosed_corexy",
  "flashforge-ad5x": "open_corexy",
  "formlabs-form-4": "resin_msla",
  "formlabs-form-3": "resin_msla",
  "formlabs-form-4l": "resin_msla",
  "ultimaker-s5": "open_corexy",
  "ultimaker-s3": "open_corexy"
});
// AMS-style spool box on top. A1 and A1 mini use a side AMS lite, so they are omitted.
const AMS_TOP = new Set(["bambu-p1s", "bambu-p2s", "bambu-x1c", "bambu-h2d", "bambu-p1p", "bambu-x1e", "bambu-h2s", "bambu-x1"]);

export const PRINTERS = Object.freeze(BASE_PRINTERS.concat(MORE_PRINTERS.map((p) => Object.freeze(p))).map((p) => {
  const form_factor = FORM_FACTOR_BY_ID[p.id];
  if (!FORM_FACTORS.includes(form_factor)) throw new Error("Missing form_factor for " + p.id);
  return Object.freeze({ ...p, form_factor, ams_top: AMS_TOP.has(p.id) });
}));

export const PRINTER_IDS = new Set(PRINTERS.map((p) => p.id));
export const printerById = (id) => PRINTERS.find((p) => p.id === id) || null;
export const printerLabel = (p) => (p.brand === "Other" ? "Other " + p.model : p.brand + " " + p.model);
export const printerSlug = (p) => String((p && p.id) || "").replace(/-/g, "_");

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
  ["PLA", /\bpla\b/], ["PA-CF", /\bpa-?cf|nylon.?cf|carbon fiber nylon\b/], ["Nylon", /\b(nylon|pa)\b/], ["PC", /\b(pc|polycarbonate)\b/]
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
  const size = request && request.size;
  const material = request && request.material;
  const needEnclosure = !!(request && (request.enclosure || request.enclosed));
  const needHardened = !!(request && request.hardened_nozzle);
  // TODO: PR #21 stores printers[].enclosed. Add hardened_nozzle to that capability profile when it lands on main.
  if (!printers.length) {
    if (needHardened && p.hardened_nozzle !== true && p.hardened_nozzle !== "true") return false;
    if (needEnclosure && p.enclosed !== true && p.enclosed !== "true") return false;
    return true;
  }
  if (!size && !material && !needEnclosure && !needHardened) return true;
  const extra = String(p.materials || "").toLowerCase();
  return printers.some((pr) => {
    if (!fits(pr, size)) return false;
    const enclosed = pr.enclosed === true || /\b(p1s|p2s|x1c|h2d|core one|k1|centauri)/i.test(pr.model);
    if (needEnclosure && !enclosed && p.enclosed !== true && p.enclosed !== "true") return false;
    if (needHardened && p.hardened_nozzle !== true && p.hardened_nozzle !== "true") return false;
    if (!material) return true;
    if (pr.materials.includes(material)) return true;
    if (material === "PA-CF" && extra.includes("pa-cf")) return true;
    if ((material === "PA/Nylon" || material === "Nylon") && /\b(nylon|pa)\b/.test(extra)) return true;
    if ((material === "standard resin" || material === "tough resin") && pr.materials.includes("Resin")) return true;
    return extra.includes(String(material).toLowerCase());
  });
}

// Browser-measured mesh data supplied with a buyer's request. Client data is validated, not trusted as exact.
export function cleanMesh(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const num = (v, max) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
  if (!["STL", "3MF", "OBJ"].includes(m.format)) return null;
  if (!Array.isArray(m.size_mm) || m.size_mm.length !== 3 || !m.size_mm.every((v) => num(v, 1000000))) return null;
  if (!m.size_mm.some((v) => v > 0) || !num(m.volume_cm3, 1e12) || !num(m.grams, 1e12) || typeof m.watertight !== "boolean") return null;
  return { format: m.format, size_mm: m.size_mm.slice(), volume_cm3: m.volume_cm3, grams: m.grams, watertight: m.watertight, source: "browser" };
}

export function requestNeeds(payload) {
  const p = payload || {};
  const mesh = cleanMesh(p.mesh);
  const kitMaterial = Array.isArray(p.parts) && p.parts[0] && p.parts[0].material;
  const reqs = p.maker_requirements && typeof p.maker_requirements === "object" ? p.maker_requirements : {};
  const kitEnclosure = Array.isArray(p.parts) && p.parts.some((part) => part && part.maker_requirements && part.maker_requirements.enclosure);
  const kitHardened = Array.isArray(p.parts) && p.parts.some((part) => part && part.maker_requirements && part.maker_requirements.hardened_nozzle);
  return {
    size: mesh ? mesh.size_mm.slice().sort((a, b) => a - b) : parseSize(p.measurements_mm) || parseSize(p.file_details) || parseSize(p.project),
    material: parseMaterial(p.material, kitMaterial, p.file_details, p.project, p.part_description, p.photo_description) || kitMaterial || null,
    enclosure: reqs.enclosure === true || p.enclosed === true || kitEnclosure,
    enclosed: reqs.enclosure === true || p.enclosed === true || kitEnclosure,
    hardened_nozzle: reqs.hardened_nozzle === true || p.hardened_nozzle === true || kitHardened,
    ...(mesh ? { meshGrams: mesh.grams, grams: mesh.grams } : {}),
    fit_class: p.fit_class || inferFitClass(p.chosen_part, p.part_description, p.project, p.photo_description, p.file_details),
    required_clearance_mm: p.required_clearance_mm != null ? p.required_clearance_mm : fitSpec(p.fit_class || inferFitClass(p.chosen_part, p.part_description, p.project, p.photo_description)).required_clearance_mm,
    required_tolerance_mm: p.required_tolerance_mm != null ? p.required_tolerance_mm : fitSpec(p.fit_class || inferFitClass(p.chosen_part, p.part_description, p.project, p.photo_description)).required_tolerance_mm,
    calibration_live: p.calibration_live === true
  };
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9+]+/g, " ").replace(/\s+/g, " ").trim();

export function printerCard(p) {
  return {
    id: p.id,
    slug: printerSlug(p),
    brand: p.brand,
    model: p.model,
    label: printerLabel(p),
    kind: p.kind,
    build: p.build,
    materials: p.materials,
    enclosed: p.enclosed === true || /\b(p1s|p2s|x1c|h2d|core one|k1|centauri)/i.test(p.model),
    multicolor: p.multicolor || null,
    verified: p.verified !== false,
    form_factor: p.form_factor,
    ams_top: p.ams_top === true
  };
}

// Match a vision description against the machine database.
// Returns { status: "match" | "unsure" | "not_printer", match?, choices, seen }.
export function identifyPrinter(text) {
  const raw = String(text || "");
  const t = norm(raw).replace(/\bbambulab\b/g, "bambu lab").replace(/\bcreality3d\b/g, "creality");
  if (!t || /\b(not a printer|no printer|not printer)\b/.test(t) || /^not\b/.test(t)) {
    return { status: "not_printer", choices: [], seen: raw.slice(0, 160) };
  }
  const modelText = " " + t.replace(/\b(?:high confidence|confidence(?: (?:high|low|medium))?|low)\b/g, " ").replace(/\s+/g, " ").trim() + " ";
  const scored = [];
  for (const p of PRINTERS) {
    if (p.id === "resin-other") continue;
    const names = [p.model, printerLabel(p), ...(p.aliases || [])].map(norm).filter(Boolean);
    let score = 0;
    for (const n of names) {
      if (!n) continue;
      if (modelText.includes(" " + n + " ")) score = Math.max(score, n.length + (modelText.includes(" " + norm(p.brand) + " ") ? 4 : 0));
    }
    if (score) scored.push({ p, score });
  }
  // A named brand takes precedence over a model name shared by another brand.
  const brandNames = [...new Set(PRINTERS.map((p) => norm(p.brand).replace(/ lab$/, "")))].filter((b) => b && b !== "other");
  const foundBrands = brandNames.map((b) => ({ b, at: (" " + t + " ").indexOf(" " + b + " ") })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  const primaryBrand = foundBrands.length ? foundBrands[0].b : "";
  if (primaryBrand) {
    for (let i = scored.length - 1; i >= 0; i--) {
      if (norm(scored[i].p.brand).replace(/ lab$/, "") !== primaryBrand) scored.splice(i, 1);
    }
  }
  scored.sort((a, b) => b.score - a.score || b.p.model.length - a.p.model.length);
  const confident = /\bconfidence\s*[:=]?\s*(high|0\.[89]|1)\b/.test(t) || /\bhigh confidence\b/.test(t);
  const low = /\b(low|unsure|uncertain|maybe)\b/.test(t);
  if (!scored.length) {
    const brandHits = PRINTERS.filter((p) => p.id !== "resin-other" && primaryBrand && norm(p.brand).replace(/ lab$/, "") === primaryBrand);
    if (brandHits.length) {
      return { status: "unsure", choices: brandHits.slice(0, 3).map(printerCard), seen: raw.slice(0, 160) };
    }
    const printerish = /\b(printer|3d|fdm|resin)\b/.test(t) || /\bconfidence (high|low|medium)\b/.test(t);
    return { status: printerish ? "unsure" : "not_printer", choices: PRINTERS.filter((p) => p.id !== "resin-other").slice(0, 3).map(printerCard), seen: raw.slice(0, 160) };
  }
  const best = scored[0];
  const second = scored[1];
  const close = second && best.score - second.score < 3;
  if (!low && !close && (confident || best.score >= 6)) {
    return { status: "match", match: printerCard(best.p), choices: scored.slice(0, 3).map((x) => printerCard(x.p)), seen: raw.slice(0, 160) };
  }
  return { status: "unsure", choices: scored.slice(0, 3).map((x) => printerCard(x.p)), seen: raw.slice(0, 160) };
}
