// Material recommender and risk badges for snap-parts.
// Figures come from manufacturer datasheets listed in docs/MATERIALS.md.
// Use is inferred from the identified product and part. The buyer is not asked questions.
// Guidance, not a guarantee. Early access pilot.

export const GUIDANCE_NOTE = "Guidance, not a guarantee";
export const PILOT_ESTIMATE_NOTE = "Early access pilot / Estimate, not a quote";
export const LOW_CONFIDENCE = 0.6;

// TODO: Part Passport outcome feedback, for example { held_up_months, environment, notes }
// ("held up after N months in X"), so recommendations can later learn from real results.

export const MATERIALS = Object.freeze({
  PLA: {
    id: "PLA", name: "PLA", hdt_c: 55, hdt_note: "ISO 75, 0.45 MPa",
    uv: "poor", water: "low uptake", flexibility: "rigid", strength: "high tensile, lower heat",
    print_difficulty: "easy", needs_enclosure: false, needs_hardened_nozzle: false,
    source: "Prusament PLA TDS v1.1"
  },
  PETG: {
    id: "PETG", name: "PETG", hdt_c: 68, hdt_note: "ISO 75, 0.45 MPa",
    uv: "moderate", water: "low uptake", flexibility: "tough", strength: "good",
    print_difficulty: "easy-medium", needs_enclosure: false, needs_hardened_nozzle: false,
    source: "Prusament PETG TDS v1.1"
  },
  ABS: {
    id: "ABS", name: "ABS", hdt_c: 87, hdt_note: "ISO 75, 0.45 MPa",
    uv: "limited", water: "moderate uptake", flexibility: "tough", strength: "good impact",
    print_difficulty: "hard", needs_enclosure: true, needs_hardened_nozzle: false,
    source: "Bambu Lab ABS TDS V3.0"
  },
  ASA: {
    id: "ASA", name: "ASA", hdt_c: 93, hdt_note: "ISO 75, 0.45 MPa",
    uv: "high", water: "low uptake", flexibility: "medium", strength: "good",
    print_difficulty: "medium-hard", needs_enclosure: true, needs_hardened_nozzle: false,
    source: "Prusament ASA TDS"
  },
  TPU: {
    id: "TPU", name: "TPU", hdt_c: 78.6, hdt_note: "ISO 75, 1.80 MPa",
    uv: "moderate", water: "very low uptake", flexibility: "high", strength: "flexible",
    print_difficulty: "medium", needs_enclosure: false, needs_hardened_nozzle: false,
    source: "Prusament TPU 95A TDS v1.0"
  },
  "PA/Nylon": {
    id: "PA/Nylon", name: "PA/Nylon", hdt_c: 58.7, hdt_note: "ISO 75, 0.45 MPa, as printed; 122.5 °C after annealing",
    uv: "high", water: "hygroscopic", flexibility: "medium", strength: "high wear",
    print_difficulty: "hard", needs_enclosure: true, needs_hardened_nozzle: false,
    source: "Prusament PA11 product page and Prusa PA11 announcement"
  },
  "PA-CF": {
    id: "PA-CF", name: "PA-CF", hdt_c: 192, hdt_note: "ISO 75, 0.45 MPa",
    uv: "high", water: "dry before printing", flexibility: "stiff", strength: "very high",
    print_difficulty: "hard", needs_enclosure: true, needs_hardened_nozzle: true,
    source: "Prusament PA11 Carbon Fiber TDS"
  },
  "standard resin": {
    id: "standard resin", name: "standard resin", hdt_c: 73.1, hdt_note: "ASTM D648, 0.45 MPa, post-cured",
    uv: "indoor", water: "wash and cure", flexibility: "rigid", strength: "high tensile, lower impact",
    print_difficulty: "medium", needs_enclosure: false, needs_hardened_nozzle: false,
    source: "Formlabs Standard Resin MDS"
  },
  "tough resin": {
    id: "tough resin", name: "tough resin", hdt_c: 66, hdt_note: "ASTM D648, 0.45 MPa, post-cured",
    uv: "indoor", water: "wash and cure", flexibility: "high", strength: "tough",
    print_difficulty: "medium", needs_enclosure: false, needs_hardened_nozzle: false,
    source: "Formlabs Tough 1500 Resin V2"
  }
});

// Context map: product or part words -> service conditions. More specific rows win.
export const CONTEXT_MAP = Object.freeze([
  { id: "dishwasher", match: /\bdishwasher\b/, conditions: ["hot water 65-75 C", "detergent"], heat: true, water: true, confidence: 0.86 },
  { id: "washing-machine", match: /\b(washing machine|washer|laundry)\b/, conditions: ["water", "vibration"], water: true, load: true, confidence: 0.82 },
  { id: "fridge", match: /\b(fridge|freezer|refrigerator)\b/, conditions: ["cold 0-8 C", "humidity", "brittleness risk"], cold: true, confidence: 0.84 },
  { id: "car-interior", match: /\b(car|dashboard|vehicle|cabin|automotive interior)\b/, conditions: ["cabin heat up to ~80 C", "UV"], heat: true, uv: true, confidence: 0.84 },
  { id: "outdoor", match: /\b(outdoor|garden|patio|hose|fence|shed)\b/, conditions: ["UV", "rain"], uv: true, water: true, confidence: 0.8 },
  { id: "vacuum", match: /\b(vacuum|hoover)\b/, conditions: ["impact", "clips"], load: true, confidence: 0.8 },
  { id: "kitchen-utensil", match: /\b(kitchen utensil|utensil|cutlery|cup|plate|bowl|mug|spoon|fork|knife)\b/, conditions: ["food contact"], food: true, confidence: 0.88 },
  { id: "toy", match: /\b(toy|lego|playset)\b/, conditions: ["child safety caution"], child: true, confidence: 0.78 },
  { id: "flex", match: /\b(gasket|seal|flexible|rubber|bellows|o-ring)\b/, conditions: ["flexing"], flex: true, confidence: 0.86 },
  { id: "decorative", match: /\b(figurine|statue|ornament|decoration|decorative|badge)\b/, conditions: ["indoor decorative"], decorative: true, confidence: 0.8 }
]);

function textOf(part, product) {
  return [part && part.label, part && part.material_hint, part && part.spec, product && product.name, product && product.model, product && product.brand]
    .filter(Boolean).join(" ").toLowerCase();
}

function sourceLabel(part, product) {
  const bits = [product && product.name, product && product.model, part && part.label].filter(Boolean);
  const label = bits.join(" ").replace(/\s+/g, " ").trim() || "this photo";
  return "inferred from: " + label.slice(0, 80);
}

export function inferContext(part, product) {
  const text = textOf(part, product);
  const source = sourceLabel(part, product);
  const hits = CONTEXT_MAP.filter((row) => row.match.test(text));
  const conditions = [];
  const flags = { heat: false, water: false, uv: false, cold: false, load: false, flex: false, food: false, child: false, decorative: false };
  let confidence = 0.42;
  for (const hit of hits) {
    for (const c of hit.conditions) conditions.push({ condition: c, source });
    for (const key of Object.keys(flags)) if (hit[key]) flags[key] = true;
    confidence = Math.max(confidence, hit.confidence);
  }
  if (/\b(clip|snap|wheel|gear|bracket|hinge|latch|buckle)\b/.test(text)) {
    flags.load = true;
    if (!conditions.some((c) => c.condition === "clip or load")) conditions.push({ condition: "clip or load", source });
    confidence = Math.max(confidence, hits.length ? confidence : 0.58);
  }
  if (/\b(gasket|seal|flexible)\b/.test(text)) flags.flex = true;
  if (!hits.length && !flags.load && !flags.flex) {
    conditions.push({ condition: "indoor functional use, details uncertain", source });
    confidence = Math.min(confidence, 0.48);
  }
  const vision = Number(product && product.confidence);
  if (!hits.length && Number.isFinite(vision) && vision > 0 && vision < 0.55) confidence = Math.min(confidence, 0.52);
  return {
    inferred_conditions: conditions,
    inference_source: source,
    confidence: Math.round(confidence * 100) / 100,
    flags,
    low_confidence: confidence < LOW_CONFIDENCE
  };
}

function pack(recommended, reason, alternatives, avoid, inference) {
  const mat = MATERIALS[recommended];
  return {
    recommended,
    reason,
    alternatives,
    avoid,
    inferred_conditions: inference.inferred_conditions,
    inference_source: inference.inference_source,
    confidence: inference.confidence,
    guidance: GUIDANCE_NOTE,
    maker_requirements: {
      enclosure: !!(mat && mat.needs_enclosure),
      hardened_nozzle: !!(mat && mat.needs_hardened_nozzle)
    }
  };
}

export function recommendMaterial(part, product) {
  const inference = inferContext(part, product);
  const f = inference.flags;
  if (f.flex) {
    return pack("TPU", "This part needs to flex. TPU is the flexible filament in our table.", ["tough resin", "PA/Nylon"], ["PLA", "PETG", "standard resin"], inference);
  }
  if (f.food) {
    return pack("PETG", "This looks like food contact. Printed parts are not treated as food-safe.", ["ASA"], ["PLA", "standard resin"], inference);
  }
  if (f.heat || f.uv) {
    const why = f.heat && inference.inferred_conditions.some((c) => /dishwasher|65-75/.test(c.condition))
      ? "Dishwashers reach ~65-75 C; PLA softens around 55-60 C, so PETG or ASA."
      : "Heat or UV needs a tougher pick than PLA. ASA holds cabin heat and sun better than PLA.";
    return pack("ASA", why, ["PETG", "ABS"], ["PLA", "standard resin"], inference);
  }
  if (f.cold || f.water || f.load) {
    return pack("PETG", "Functional parts default to PETG rather than PLA, which is more brittle and less tough.", ["ASA", "PA/Nylon"], ["PLA", "standard resin"], inference);
  }
  if (f.decorative && !f.load) {
    return pack("PLA", "A decorative indoor part can use PLA.", ["PETG", "standard resin"], ["TPU"], inference);
  }
  return pack("PETG", "When the use is uncertain, functional parts default to PETG rather than PLA.", ["ASA"], ["PLA"], inference);
}

const FIT_CRITICAL = /\b(clip|wheel|gear|bracket|cover|hinge|latch|pin|spacer|adapter|mount)\b/i;

export function assessRisk(part, product, routeInfo) {
  const inference = inferContext(part, product);
  const route = routeInfo && routeInfo.route;
  const reasons = [];

  if (route === "not_printable") {
    reasons.push(routeInfo.route_reason || "This part is not printable.");
    return { level: "red", label: "Not printable", reasons };
  }
  if (route === "buy_off_the_shelf") {
    reasons.push("This looks like standard hardware or electronics. Buy the matching spec rather than printing it.");
    return { level: "amber", label: "Buy off the shelf", reasons };
  }
  if (inference.flags.food) {
    reasons.push("Kitchen utensils and other food-contact parts are not printed unless a food-safe route exists. EmitRun has no food-safe print route.");
    return { level: "red", label: "Not printable", reasons };
  }
  if (inference.flags.child) {
    reasons.push("This looks like a toy. Child-safety parts need extra caution and are not treated as ordinary household prints.");
  }

  const rec = recommendMaterial(part, product);
  const mat = MATERIALS[rec.recommended];
  if (mat && (mat.needs_enclosure || mat.needs_hardened_nozzle || rec.recommended === "TPU" || rec.recommended === "ASA")) {
    reasons.push("This works with the right material and a maker who can print " + rec.recommended + ".");
  }
  if (FIT_CRITICAL.test((part && part.label) || "") || inference.flags.load) {
    reasons.push("Fit-critical: a test print or a photo with calipers helps before the final part.");
  }
  if (inference.flags.heat || inference.flags.uv || inference.flags.water || inference.flags.cold) {
    reasons.push("The inferred use is harder than a decorative indoor part, so material choice matters.");
  }

  if (reasons.length) return { level: "amber", label: "Needs the right material or maker", reasons };
  reasons.push("Fine to print for this indoor use, with the recommended material.");
  return { level: "green", label: "Fine to print", reasons };
}

export function makerRequirementsFor(materialName) {
  const mat = MATERIALS[materialName] || MATERIALS.PETG;
  return { enclosure: !!mat.needs_enclosure, hardened_nozzle: !!mat.needs_hardened_nozzle };
}

export function applyMaterialAdvice(part, product) {
  const recommendation = recommendMaterial(part, product);
  let risk = assessRisk(part, product, part);
  let routePatch = null;
  if (risk.level === "red" && part.route !== "not_printable" && part.route !== "buy_off_the_shelf" && inferenceFood(part, product)) {
    routePatch = {
      route: "not_printable",
      route_label: "Not printable",
      route_link: "https://emitrun.com/agents#what-we-cant-make",
      route_reason: risk.reasons[0],
      printable: false
    };
    risk = { level: "red", label: "Not printable", reasons: risk.reasons };
  }
  const printable = routePatch ? false : part.printable !== false && part.route !== "not_printable" && part.route !== "buy_off_the_shelf";
  const material = printable ? recommendation.recommended : (part.material || null);
  const low = recommendation.confidence < LOW_CONFIDENCE;
  return {
    ...(routePatch || {}),
    material,
    material_recommendation: {
      recommended: recommendation.recommended,
      reason: recommendation.reason,
      alternatives: recommendation.alternatives,
      avoid: recommendation.avoid,
      inferred_conditions: recommendation.inferred_conditions,
      inference_source: recommendation.inference_source,
      confidence: recommendation.confidence
    },
    risk,
    maker_requirements: recommendation.maker_requirements,
    enclosed: recommendation.maker_requirements.enclosure,
    hardened_nozzle: recommendation.maker_requirements.hardened_nozzle,
    guidance: GUIDANCE_NOTE,
    change_prompt: low && printable
      ? "We picked " + recommendation.recommended + " for this part. Change?"
      : ""
  };
}

function inferenceFood(part, product) {
  return inferContext(part, product).flags.food;
}

export function kitMakerRequirements(parts) {
  const list = Array.isArray(parts) ? parts : [];
  return {
    enclosure: list.some((p) => p && p.maker_requirements && p.maker_requirements.enclosure),
    hardened_nozzle: list.some((p) => p && p.maker_requirements && p.maker_requirements.hardened_nozzle)
  };
}

const FEEDBACK_TABLE = "CREATE TABLE IF NOT EXISTS material_feedback (" +
  "id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT, part_label TEXT, inferred_material TEXT, " +
  "chosen_material TEXT, inference_source TEXT, actor TEXT, created_at TEXT)";

export async function logMaterialChange(db, row) {
  if (!db || !row) return false;
  try {
    await db.prepare(FEEDBACK_TABLE).bind().run();
    await db.prepare(
      "INSERT INTO material_feedback (request_id, part_label, inferred_material, chosen_material, inference_source, actor, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
    ).bind(
      String(row.request_id || "").slice(0, 40),
      String(row.part_label || "").slice(0, 80),
      String(row.inferred_material || "").slice(0, 20),
      String(row.chosen_material || "").slice(0, 20),
      String(row.inference_source || "").slice(0, 120),
      String(row.actor || "maker").slice(0, 20),
      new Date().toISOString()
    ).run();
    return true;
  } catch (e) {
    return false;
  }
}

export function materialSummary(payload) {
  const p = payload || {};
  const parts = Array.isArray(p.parts) ? p.parts : [];
  const lines = [];
  for (const part of parts.slice(0, 8)) {
    if (!part || !part.material) continue;
    const rec = part.material_recommendation || {};
    const cond = Array.isArray(rec.inferred_conditions) ? rec.inferred_conditions.map((c) => c.condition || c).join(", ") : "";
    lines.push(
      (part.label || "Part") + ": " + part.material +
      (rec.reason ? " — " + rec.reason : "") +
      (cond ? " (" + cond + ")" : "") +
      (rec.inference_source ? " [" + rec.inference_source + "]" : "")
    );
  }
  if (!lines.length && p.material) lines.push("Material: " + p.material);
  return lines;
}
