// Non-binding price estimate in US dollars. Rates live in pricing.config.json.
import pricing from "./pricing-data.js";

export const ESTIMATE = Object.freeze({
  ratePerHour: 27,
  machinePerHour: pricing.machine_usd_per_hour.desktop_fdm,
  fixedFee: 2,
  setupHours: 0.25,
  extraPartHours: 5 / 60,
  gramsPerHour: pricing.grams_per_hour,
  defaultGrams: 20,
  categoryGrams: {
    "appliance-knob": 15, "dishwasher-rack-wheel": 8, "drawer-shelf-clip": 6, "battery-cover": 12,
    "cable-hose-clip": 5, "small-gear-bracket": 25, "usb-lightning-cable-protector": 5, "charger-cord-strain-relief": 5
  }
});

export function estimateGrams({ slug, size, meshGrams } = {}) {
  if (typeof meshGrams === "number" && Number.isFinite(meshGrams) && meshGrams >= 0) return meshGrams;
  if (Array.isArray(size) && size.length === 3) {
    const volCm3 = (size[0] * size[1] * size[2]) / 1000;
    return Math.max(2, Math.round(volCm3 * 0.25 * 1.24));
  }
  if (slug && Object.hasOwn(ESTIMATE.categoryGrams, slug)) return ESTIMATE.categoryGrams[slug];
  return ESTIMATE.defaultGrams;
}

function money(n) {
  return Math.round(n * 100) / 100;
}

function materialKey(material) {
  return material && pricing.material_usd_per_kg[material] != null ? material : "default";
}

export function priceBreakdown(input = {}) {
  const q = Number(input.quantity);
  const quantity = Number.isInteger(q) && q >= 1 ? q : 1;
  const grams = estimateGrams(input) * quantity;
  const material = materialKey(input.material);
  const usdPerKg = pricing.material_usd_per_kg[material] ?? pricing.material_usd_per_kg.default;
  const printerClass = input.printerClass && pricing.machine_usd_per_hour[input.printerClass] != null
    ? input.printerClass
    : pricing.default_printer_class;
  const machineRate = pricing.machine_usd_per_hour[printerClass];
  const supports = !!input.supportsLikely;
  const supportGrams = supports ? grams * (pricing.support_material_pct / 100) : 0;
  const billedGrams = grams + supportGrams;
  const hours = typeof input.machineHours === "number" && Number.isFinite(input.machineHours) && input.machineHours >= 0
    ? input.machineHours
    : grams / pricing.grams_per_hour;
  const materialUsd = billedGrams * (usdPerKg / 1000);
  const machineUsd = hours * machineRate;
  const setupUsd = pricing.setup_flat_usd + Math.max(0, quantity - 1) * pricing.extra_part_setup_usd;
  const supportUsd = supports ? pricing.support_part_adder_usd * quantity : 0;
  const sandingUsd = input.sanding ? pricing.sanding_adder_usd : 0;
  const resinWashUsd = input.resinWashCure ? pricing.resin_wash_cure_adder_usd : 0;
  const handlingUsd = setupUsd + supportUsd + sandingUsd + resinWashUsd + pricing.post_processing_adder_usd;
  const subtotal = materialUsd + machineUsd + handlingUsd;
  const failurePct = pricing.failure_allowance_pct[material] ?? pricing.failure_allowance_pct.default;
  const failureUsd = subtotal * (failurePct / 100);
  const raw = subtotal + failureUsd;
  // Regional multipliers are stored for later. They are not applied to the pilot estimate.
  const minimumApplied = raw < pricing.minimum_usd;
  const mid = Math.max(pricing.minimum_usd, raw);
  const low = Math.max(pricing.minimum_usd, Math.round(raw * pricing.range_low));
  const high = Math.max(low, Math.ceil(raw * pricing.range_high - 1e-9));
  return {
    grams,
    low,
    high,
    mid: money(mid),
    raw: money(raw),
    minimumApplied,
    breakdown: {
      material: {
        grams: Math.round(grams * 100) / 100,
        support_grams: Math.round(supportGrams * 100) / 100,
        usd_per_kg: usdPerKg,
        usd: money(materialUsd)
      },
      machine_time: {
        hours: Math.round(hours * 1000) / 1000,
        printer_class: printerClass,
        usd_per_hour: machineRate,
        usd: money(machineUsd)
      },
      setup_handling: {
        flat_usd: money(setupUsd),
        support_adder_usd: money(supportUsd),
        sanding_adder_usd: money(sandingUsd),
        resin_wash_cure_adder_usd: money(resinWashUsd),
        post_processing_adder_usd: pricing.post_processing_adder_usd,
        usd: money(handlingUsd)
      },
      failure_allowance: { pct: failurePct, usd: money(failureUsd) },
      regional_multiplier: {
        value: pricing.regional_multipliers.default,
        applied: pricing.regional_multipliers_applied
      },
      platform_fee: { usd: null, status: pricing.platform_fee_status, pct: pricing.platform_fee_pct },
      shipping: { usd: null, status: pricing.shipping_status },
      mid_usd: money(mid),
      minimum_applied: minimumApplied,
      range_usd: [low, high]
    }
  };
}

export function priceEstimate(input = {}) {
  const priced = priceBreakdown(input);
  return {
    grams: priced.grams,
    low: priced.low,
    high: priced.high,
    mid: priced.mid,
    minimumApplied: priced.minimumApplied,
    text: priced.minimumApplied && priced.low === priced.high
      ? "$" + priced.low + " (minimum job price)"
      : "about $" + priced.low + "–" + priced.high,
    label: "Estimate, not a quote",
    breakdown: priced.breakdown
  };
}
