// Non-binding price estimate in US dollars. See docs/PRICE-ESTIMATE.md.
export const ESTIMATE = Object.freeze({
  ratePerHour: 27,        // USD per hands-on hour (floor)
  machinePerHour: 3,      // USD per unattended printing hour
  fixedFee: 2,            // USD
  gramsPerHour: 30,       // typical PLA/PETG rate on modern printers
  setupHours: 0.25,       // setup + removal + packing
  extraPartHours: 5 / 60,
  costPerGram: {
    default: 0.03, PLA: 0.03, PETG: 0.03, ABS: 0.03, ASA: 0.03,
    TPU: 0.04, "PA/Nylon": 0.03, Nylon: 0.03, "PA-CF": 0.03,
    Resin: 0.06, "standard resin": 0.06, "tough resin": 0.06
  },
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
    return Math.max(2, Math.round(volCm3 * 0.25 * 1.24)); // bounding box, ~25% effective fill, PLA density
  }
  if (slug && Object.hasOwn(ESTIMATE.categoryGrams, slug)) return ESTIMATE.categoryGrams[slug];
  return ESTIMATE.defaultGrams;
}

// grams in the result is the total for all requested parts.
export function priceEstimate(input = {}) {
  const q = Number(input.quantity);
  const quantity = Number.isInteger(q) && q >= 1 ? q : 1;
  const grams = estimateGrams(input) * quantity;
  const handsOn = ESTIMATE.setupHours + (quantity - 1) * ESTIMATE.extraPartHours;
  const printHours = grams / ESTIMATE.gramsPerHour;
  const perGram = ESTIMATE.costPerGram[input.material] || ESTIMATE.costPerGram.default;
  const mid = grams * perGram + handsOn * ESTIMATE.ratePerHour + printHours * ESTIMATE.machinePerHour + ESTIMATE.fixedFee;
  const low = Math.max(5, Math.floor(mid * 0.85 + 1e-9));
  const high = Math.max(low, Math.ceil(mid * 1.25 - 1e-9));
  return { grams, low, high, text: "about $" + low + "–" + high, label: "Estimate. You pay nothing now; the early-access pilot takes no payments." };
}
