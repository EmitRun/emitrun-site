// Server copy of pricing.config.json. Wrangler 3 cannot import JSON modules.
// tests/pricing-config.test.mjs checks that this object matches the JSON file.
export default {
  material_usd_per_kg: {
    default: 22,
    PLA: 22,
    PETG: 22,
    ABS: 23,
    ASA: 28,
    TPU: 35,
    Resin: 30
  },
  grams_per_hour: 21.470955652717056,
  machine_usd_per_hour: {
    desktop_fdm_compact: 1,
    desktop_fdm: 1.25,
    desktop_fdm_large: 2,
    desktop_resin_compact: 1.5,
    desktop_resin: 1.5
  },
  default_printer_class: "desktop_fdm",
  setup_flat_usd: 5,
  extra_part_setup_usd: 0,
  support_part_adder_usd: 1.5,
  support_material_pct: 10,
  sanding_adder_usd: 5,
  resin_wash_cure_adder_usd: 4,
  post_processing_adder_usd: 0,
  failure_allowance_pct: {
    default: 10,
    PLA: 10,
    PETG: 10,
    ABS: 15,
    ASA: 15,
    TPU: 15,
    Resin: 15
  },
  range_low: 0.8,
  range_high: 1.25,
  minimum_usd: 8,
  regional_multipliers: {
    default: 1,
    US: 1,
    EU: 1,
    UK: 1
  },
  regional_multipliers_applied: false,
  platform_fee_pct: null,
  platform_fee_status: "not_set",
  shipping_estimate_usd: null,
  shipping_status: "not_quoted",
  note: "Calibrated early-access pilot rates. Shipping and the platform fee are excluded. Regional multipliers are stored at 1.0 and are not applied yet. Basic cleanup is included; sanding and resin wash and cure are optional adders."
};
