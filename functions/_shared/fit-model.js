// Fit classes and starting clearances for FDM 0.4 mm nozzles.
// These numbers are starting defaults only. They are not measured values.
// A printer calibration overrides them. Buyers never type a tolerance.
import { termFitClass } from "./part-terms.js";

export const FIT_CLASSES = Object.freeze(["slide", "press", "snap", "thread", "tube_sleeve", "free"]);
export const FIT_TOLERANCE_MM = 0.1;
export const COUPON_VERSION = "emitrun-fit-coupon-v1";

// Starting defaults: nominal clearance per side, FDM, 0.4 mm nozzle.
// Override with the printer's calibrated slide/press clearance.
export const FIT_DEFAULTS = Object.freeze({
  slide: { clearance_mm: 0.20, measured: false, note: "Starting default for a sliding joint. Not a measured value." },
  press: { clearance_mm: 0.05, measured: false, note: "Starting default for a press fit. Not a measured value." },
  snap: { clearance_mm: 0.15, measured: false, note: "Starting default for a snap fit. Not a measured value." },
  thread: { clearance_mm: 0.20, measured: false, note: "Starting default for a printed thread. Not a measured value." },
  tube_sleeve: { clearance_mm: 0.25, measured: false, note: "Starting default for a tube, sleeve or hose joint. Not a measured value." },
  free: { clearance_mm: 0, measured: false, note: "No fit. Any printer can take this part." }
});

const RULES = [
  ["tube_sleeve", /\b(vacuum|extension tube|tube|sleeve|hose|wand|adapter|adaptor)\b/i],
  ["thread", /\b(thread|screw|bolt|nut|cap thread)\b/i],
  ["snap", /\b(snap|clip|latch|buckle)\b/i],
  ["press", /\b(press fit|press-fit|interference)\b/i],
  ["slide", /\b(slide|sliding|drawer|rail|shaft)\b/i],
  ["free", /\b(hook|hanger|knob|handle|cover|cap)\b/i]
];

export function inferFitClass(...texts) {
  const text = texts.filter((x) => typeof x === "string").join(" ");
  for (const [fit, re] of RULES) {
    if (re.test(text)) return fit;
  }
  const fromTerm = termFitClass(text);
  if (fromTerm && FIT_CLASSES.includes(fromTerm)) return fromTerm;
  return "free";
}

export function fitSpec(fitClass, calibration) {
  const fit = FIT_CLASSES.includes(fitClass) ? fitClass : "free";
  const base = FIT_DEFAULTS[fit];
  const measured = calibration && fit !== "free"
    ? (fit === "press" ? calibration.press_clearance_mm : calibration.slide_clearance_mm)
    : null;
  const clearance = Number.isFinite(measured) ? measured : base.clearance_mm;
  return {
    fit_class: fit,
    required_clearance_mm: base.clearance_mm,
    required_tolerance_mm: fit === "free" ? null : FIT_TOLERANCE_MM,
    clearance_mm: clearance,
    clearance_source: Number.isFinite(measured) ? "printer calibration" : "starting default",
    defaults_are_measured: false
  };
}

export function needsCalibration(fitClass) {
  return fitClass && fitClass !== "free";
}

// Coupon pegs are numbered 1 to 6. The millimetre step stays internal.
export const COUPON_PEGS = Object.freeze([1, 2, 3, 4, 5, 6]);

export function pegToClearance(peg) {
  const n = Number(peg);
  if (!Number.isInteger(n) || n < 1 || n > 6) return null;
  return Math.round((n - 1) * 10) / 100;
}

export function makerMatchReason(reason) {
  if (reason === "not calibrated" || reason === "fit outside tolerance") {
    return "Unlock precision orders to take jobs like this";
  }
  if (reason === "calibrated fit") return "Precision ready";
  if (reason === "free fit" || reason === "fits" || reason === "loaded" || reason === "can load") return "Ready for orders";
  return reason || "";
}

export function printerFitOk(printer, needs) {
  const fit = (needs && needs.fit_class) || "free";
  if (!needsCalibration(fit)) return { ok: true, reason: "free fit" };
  if (!needs || needs.calibration_live !== true) return { ok: true, reason: "calibration not live" };
  const measured = fit === "press" ? printer.press_clearance_mm : printer.slide_clearance_mm;
  if (!Number.isFinite(measured) || !printer.calibrated_at) return { ok: false, reason: "not calibrated" };
  const nominal = (needs.required_clearance_mm != null ? needs.required_clearance_mm : FIT_DEFAULTS[fit].clearance_mm);
  const tol = needs.required_tolerance_mm != null ? needs.required_tolerance_mm : FIT_TOLERANCE_MM;
  if (Math.abs(measured - nominal) > tol) return { ok: false, reason: "fit outside tolerance" };
  return { ok: true, reason: "calibrated fit" };
}

export function compensationFor(printer, needs, printerName) {
  const fit = (needs && needs.fit_class) || "free";
  if (!needsCalibration(fit) || !printer || !printer.calibrated_at) return null;
  const measured = fit === "press" ? printer.press_clearance_mm : printer.slide_clearance_mm;
  if (!Number.isFinite(measured)) return null;
  const nominal = needs.required_clearance_mm != null ? needs.required_clearance_mm : FIT_DEFAULTS[fit].clearance_mm;
  const deviation = Math.round((nominal - measured) * 100) / 100;
  const name = printerName || printer.name || printer.model || "printer";
  return {
    fit_class: fit,
    compensation_mm: deviation,
    note: "compensated for " + name + " by " + deviation.toFixed(2) + " mm",
    interfaces_only: true
  };
}

export function madeForYouDraft({ label, objectType, diameter_mm, fit_class } = {}) {
  const text = [label, objectType].filter(Boolean).join(" ");
  const fit = FIT_CLASSES.includes(fit_class) ? fit_class : inferFitClass(text);
  const spec = fitSpec(fit);
  const diameter = Number(diameter_mm);
  const exact = Number.isFinite(diameter) && diameter > 0 ? Math.round(diameter * 100) / 100 : null;
  const kind = /tube|sleeve|hose|wand|adapter/i.test(text) ? "tube"
    : /knob/i.test(text) ? "knob"
    : /clip|snap/i.test(text) ? "clip"
    : /sleeve/i.test(text) ? "sleeve"
    : "adapter";
  return {
    kind,
    label: label || kind,
    dimensions_mm: exact != null ? { diameter_mm: exact, source: "exact code dimension" } : null,
    fit_class: fit,
    required_clearance_mm: spec.required_clearance_mm,
    required_tolerance_mm: spec.required_tolerance_mm,
    interface: exact != null ? { name: kind + " bore", nominal_mm: exact, fit_class: fit } : { name: kind, fit_class: fit },
    note: "Made-for-you draft. Early access pilot. Estimate, not a quote. Fit class is inferred; buyers do not type a tolerance."
  };
}
