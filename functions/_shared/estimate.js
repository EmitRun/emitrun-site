// Non-binding price estimate. See docs/PRICE-ESTIMATE.md.
export const ESTIMATE = Object.freeze({
  ratePerHour: 25,        // maker hourly rate floor, EUR
  fixedFee: 2,            // EUR, handling and packing
  gramsPerHour: 15,       // typical print speed incl. setup
  setupHours: 0.25,
  costPerGram: { default: 0.03, Resin: 0.06, TPU: 0.04 },
  defaultGrams: 20,
  categoryGrams: {
    "appliance-knob": 15, "dishwasher-rack-wheel": 8, "drawer-shelf-clip": 6, "battery-cover": 12,
    "cable-hose-clip": 5, "small-gear-bracket": 25
  }
});

export function estimateGrams({ slug, size } = {}) {
  if (Array.isArray(size) && size.length === 3) {
    const volCm3 = (size[0] * size[1] * size[2]) / 1000;
    return Math.max(2, Math.round(volCm3 * 0.25 * 1.24)); // bounding box, ~25% effective fill, PLA density
  }
  if (slug && ESTIMATE.categoryGrams[slug]) return ESTIMATE.categoryGrams[slug];
  return ESTIMATE.defaultGrams;
}

export function priceEstimate(input = {}) {
  const grams = estimateGrams(input);
  const hours = ESTIMATE.setupHours + grams / ESTIMATE.gramsPerHour;
  const perGram = ESTIMATE.costPerGram[input.material] || ESTIMATE.costPerGram.default;
  const mid = grams * perGram + hours * ESTIMATE.ratePerHour + ESTIMATE.fixedFee;
  const low = Math.max(5, Math.floor((mid * 0.85) / 1));
  const high = Math.max(low + 2, Math.ceil(mid * 1.25));
  return { grams, low, high, text: "about €" + low + "–" + high, label: "Estimate. You pay nothing now; the early-access pilot takes no payments." };
}
