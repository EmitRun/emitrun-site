/* Price estimate shown to buyers. Rates come from pricing-config.js, which matches pricing.config.json. */
(function () {
  "use strict";
  var CATEGORY = { "appliance-knob": 15, "dishwasher-rack-wheel": 8, "drawer-shelf-clip": 6, "battery-cover": 12, "cable-hose-clip": 5, "small-gear-bracket": 25, "usb-lightning-cable-protector": 5, "charger-cord-strain-relief": 5 };
  var LABEL = "Estimate, not a quote";
  function pricing() { return window.EmitRunPricing; }
  function grams(slug) { return (slug && CATEGORY[slug]) || 20; }
  function money(n) { return Math.round(n * 100) / 100; }
  function breakdown(g, material, printerClass, supportsLikely, machineHours) {
    var p = pricing();
    var key = material && p.material_usd_per_kg[material] != null ? material : "default";
    var usdPerKg = p.material_usd_per_kg[key];
    var cls = printerClass && p.machine_usd_per_hour[printerClass] != null ? printerClass : p.default_printer_class;
    var supports = !!supportsLikely;
    var supportGrams = supports ? g * (p.support_material_pct / 100) : 0;
    var hours = typeof machineHours === "number" && isFinite(machineHours) && machineHours >= 0 ? machineHours : g / p.grams_per_hour;
    var materialUsd = (g + supportGrams) * (usdPerKg / 1000);
    var machineUsd = hours * p.machine_usd_per_hour[cls];
    var supportUsd = supports ? p.support_part_adder_usd : 0;
    var setupUsd = p.setup_flat_usd + supportUsd + p.post_processing_adder_usd;
    var subtotal = materialUsd + machineUsd + setupUsd;
    var failurePct = p.failure_allowance_pct[key] != null ? p.failure_allowance_pct[key] : p.failure_allowance_pct.default;
    var failureUsd = subtotal * (failurePct / 100);
    var raw = subtotal + failureUsd;
    var minimumApplied = raw < p.minimum_usd;
    var mid = Math.max(p.minimum_usd, raw);
    var low = Math.max(p.minimum_usd, Math.round(raw * p.range_low));
    var high = Math.max(low, Math.ceil(raw * p.range_high - 1e-9));
    return {
      low: low, high: high, mid: money(mid), raw: money(raw), minimumApplied: minimumApplied,
      material: { grams: Math.round(g * 100) / 100, support_grams: Math.round(supportGrams * 100) / 100, usd_per_kg: usdPerKg, usd: money(materialUsd) },
      machine_time: { hours: Math.round(hours * 1000) / 1000, printer_class: cls, usd_per_hour: p.machine_usd_per_hour[cls], usd: money(machineUsd) },
      setup_handling: { flat_usd: p.setup_flat_usd, support_adder_usd: supportUsd, post_processing_adder_usd: p.post_processing_adder_usd, usd: money(setupUsd) },
      failure_allowance: { pct: failurePct, usd: money(failureUsd) },
      regional_multiplier: { value: p.regional_multipliers.default, applied: p.regional_multipliers_applied },
      platform_fee: { usd: null, status: p.platform_fee_status },
      shipping: { usd: null, status: p.shipping_status },
      minimum_applied: minimumApplied,
      range_usd: [low, high]
    };
  }
  function gramsFromSize(size) {
    if (!size || size.length !== 3) return 0;
    return Math.max(2, Math.round((size[0] * size[1] * size[2]) / 1000 * 0.25 * 1.24));
  }
  function estimate(input) {
    var slug = typeof input === "string" ? input : input && input.slug;
    var size = input && typeof input === "object" ? input.size_mm : null;
    var g = input && typeof input === "object" && typeof input.grams === "number" ? input.grams : (size ? gramsFromSize(size) : grams(slug));
    var b = breakdown(g);
    var hours = b.machine_time && b.machine_time.hours;
    var text = b.minimumApplied ? "$" + b.low + " minimum job price" : "about $" + b.low + "\u2013" + b.high;
    return { text: text, label: LABEL, breakdown: b, grams: g, hours: hours, minimumApplied: !!b.minimumApplied };
  }
  function html(slug) {
    var e = estimate(slug);
    return '<p class="pm-estimate"><strong>' + e.text + "</strong><small>" + LABEL + "</small></p>";
  }
  window.EmitRunEstimate = { estimate: estimate, html: html, breakdown: breakdown };
})();
