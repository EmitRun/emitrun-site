/* Instant-estimate dispatch JSON. v0.1 writer; v0 payloads can still be read. */
(function (root) {
  "use strict";

  var PROFILE = {
    walls: 2,
    wall_thickness_mm: 0.8,
    infill_pct: 15,
    nozzle_mm: 0.4,
    density_g_cm3: 1.24,
    layer_height_mm: 0.2,
    layer_height_reason: "Quoted layer height. The gram heuristic uses wall thickness and infill, not layer height.",
    infill_pattern: "gyroid",
    infill_pattern_reason: "Quoted infill pattern. The gram heuristic uses the 15% infill share, not the pattern shape.",
    grams_per_hour: 21.470955652717056
  };

  function slugOf(p) {
    if (p && p.slug) return String(p.slug);
    return String((p && p.id) || "").replace(/-/g, "_");
  }

  function axes(dims) {
    if (!Array.isArray(dims) || dims.length !== 3) return null;
    return { x: Number(dims[0]), y: Number(dims[1]), z: Number(dims[2]) };
  }

  function fitsBuild(dims, build) {
    if (!Array.isArray(dims) || !Array.isArray(build) || build.length !== 3) return false;
    var s = dims.slice().sort(function (a, b) { return a - b; });
    var b = build.slice().sort(function (a, b) { return a - b; });
    return s.every(function (v, i) { return v <= b[i] + 1e-6; });
  }

  function processKind(process) {
    return /resin|sla|msla/i.test(String(process || "")) ? "resin" : "fdm";
  }

  function smallestClass(printer) {
    if (!printer || !Array.isArray(printer.build)) return null;
    var m = Math.max(printer.build[0], printer.build[1], printer.build[2]);
    if (printer.kind === "resin" || printer.process === "Resin") return m <= 160 ? "desktop_resin_compact" : "desktop_resin";
    if (m <= 180) return "desktop_fdm_compact";
    if (m <= 256) return "desktop_fdm";
    return "desktop_fdm_large";
  }

  function fitGroup(dims, printers, kind) {
    var checked = [];
    var seen = {};
    (printers || []).forEach(function (p) {
      var slug = slugOf(p);
      if (!slug || seen[slug]) return;
      var pKind = p.kind || (p.process === "Resin" ? "resin" : "fdm");
      if (pKind !== kind) return;
      seen[slug] = true;
      checked.push(p);
    });
    var compatible = [];
    var notFitting = [];
    var smallest = null;
    checked.forEach(function (p) {
      var slug = slugOf(p);
      if (!Array.isArray(p.build) || p.build.length !== 3) {
        notFitting.push({ id: slug, reason: "Build volume is not listed." });
        return;
      }
      if (!dims || !fitsBuild(dims, p.build)) {
        notFitting.push({ id: slug, reason: dims ? "Part is larger than the build volume, including rotation." : "Part size is unknown." });
        return;
      }
      compatible.push(slug);
      if (!smallest || Math.max.apply(null, p.build) < Math.max.apply(null, smallest.build)) smallest = p;
    });
    return {
      process: kind,
      required_envelope_mm: axes(dims),
      fits_count: compatible.length,
      total_checked: checked.length,
      smallest_class: smallestClass(smallest),
      compatible_ids: compatible,
      not_fitting: notFitting,
      names_url: "https://emitrun.com/printers",
      verbose: false
    };
  }

  function formatPrintTime(hours) {
    if (typeof hours !== "number" || !isFinite(hours) || hours < 0) return null;
    var totalMin = Math.max(1, Math.round(hours * 60));
    var h = Math.floor(totalMin / 60);
    var m = totalMin % 60;
    if (h <= 0) return "~" + m + " m";
    if (m === 0) return "~" + h + " h";
    return "~" + h + " h " + m + " m";
  }

  function printerName(p) {
    if (!p) return "";
    if (p.id === "bambu-p1s" || p.slug === "bambu_p1s") return "Bambu P1S";
    return p.label || ((p.brand || "") + " " + (p.model || "")).trim() || slugOf(p);
  }

  function printerFitText(dims, printers, kind) {
    if (!dims || !printers || !printers.length) return "Checking printer fit";
    var fit = [];
    var seen = {};
    printers.forEach(function (p) {
      var slug = slugOf(p);
      if (!slug || seen[slug]) return;
      var pKind = p.kind || (p.process === "Resin" ? "resin" : "fdm");
      if (pKind !== kind) return;
      seen[slug] = true;
      if (Array.isArray(p.build) && p.build.length === 3 && fitsBuild(dims, p.build)) fit.push(p);
    });
    if (!fit.length) return "Fits 0 printers";
    var preferred = null;
    for (var i = 0; i < fit.length; i++) {
      if (fit[i].id === "bambu-p1s" || fit[i].slug === "bambu_p1s") { preferred = fit[i]; break; }
    }
    var named = preferred || fit[0];
    var more = fit.length - 1;
    var label = "Fits " + printerName(named);
    if (more === 1) return label + " + 1 more";
    if (more > 1) return label + " + " + more + " more";
    return label;
  }

  function printFacts(input) {
    var a = (input && input.file) || {};
    var plan = (input && input.plan) || {};
    var mesh = (input && input.mesh) || null;
    var dfm = (input && input.dfm) || null;
    var dims = a.dims || (mesh && mesh.size_mm) || null;
    var kind = processKind(plan.process);
    var grams = plan.grams;
    var hours = null;
    if (input && input.breakdown && input.breakdown.machine_time && typeof input.breakdown.machine_time.hours === "number") {
      hours = input.breakdown.machine_time.hours;
    } else if (typeof grams === "number" && isFinite(grams) && grams >= 0) {
      hours = Math.round((grams / PROFILE.grams_per_hour) * 1000) / 1000;
    }
    var supports = dfm && dfm.overhangPct != null ? dfm.overhangPct >= 15 : (plan.supportsLikely == null ? null : !!plan.supportsLikely);
    var parts = plan.parts || a.parts || 1;
    var material = kind === "resin" ? "Resin" : "PLA";
    var rounded = grams != null && isFinite(grams) ? Math.round(grams) : null;
    return {
      label: "Estimate, not a quote",
      print_time_hours: hours,
      print_time_text: formatPrintTime(hours),
      parts: parts,
      parts_text: parts === 1 ? "1 part" : parts + " parts",
      layer_height_mm: kind === "resin" ? null : PROFILE.layer_height_mm,
      layer_height_text: kind === "resin" ? "Resin" : PROFILE.layer_height_mm + " mm",
      nozzle_mm: kind === "resin" ? null : PROFILE.nozzle_mm,
      nozzle_text: kind === "resin" ? "Resin" : PROFILE.nozzle_mm + " mm",
      material: material,
      grams: rounded,
      grams_text: rounded == null ? "Weight unknown" : rounded + " g",
      supports: supports,
      supports_text: supports == null ? "Supports unknown" : (supports ? "Supports yes" : "Supports no"),
      printer_fit_text: printerFitText(dims, input && input.printers, kind)
    };
  }

  function feeBlock(cost, minimumApplied) {
    return {
      estimated_unit_cost_usd: cost,
      minimum_applied: !!minimumApplied,
      estimated_price_text: minimumApplied && cost && cost[0] === cost[1] ? "$" + cost[0] + " (minimum job price)" : null,
      platform_fee_pct: null,
      platform_fee_status: "not_set",
      shipping_estimate_usd: null,
      shipping_status: "not_quoted",
      estimated_maker_payout_usd: cost,
      estimated_maker_payout_note: "Equal to the estimated unit cost because the platform fee is not set."
    };
  }

  function build(input) {
    var a = input.file || {};
    var plan = input.plan || {};
    var mesh = input.mesh || null;
    var dfm = input.dfm || null;
    var dims = a.dims || (mesh && mesh.size_mm) || null;
    var kind = processKind(plan.process);
    var grams = plan.grams;
    var fine = a.volumeCm3 != null && a.volumeCm3 < 3 && a.triangles > 20000;
    var resinPrice = null;
    if (fine && grams != null) {
      var mid = grams * 0.06 + 0.25 * 27 + (grams / 30) * 3 + 2;
      var low = Math.max(5, Math.floor(mid * 0.85 + 1e-9));
      var high = Math.max(low, Math.ceil(mid * 1.25 - 1e-9));
      resinPrice = { low: low, high: high };
    }
    var fit = dims && input.printers && input.printers.length ? fitGroup(dims, input.printers, kind) : null;
    var resinFit = fine && dims && input.printers ? fitGroup(dims, input.printers, "resin") : null;
    var out = {
      protocol: "emitrun.dispatch.v0.1-draft",
      accepts: ["emitrun.dispatch.v0-draft", "emitrun.dispatch.v0.1-draft"],
      status: "instant_estimate",
      stage: "early_access_pilot",
      price_type: "estimate",
      status_label: "Early access pilot",
      price_label: "Estimate, not a quote",
      source: {
        file_name: a.name || null,
        format: a.ext ? String(a.ext).toUpperCase() : null,
        size_bytes: a.size != null ? a.size : null,
        sha256: input.sha256 || null,
        sha256_status: input.sha256 ? "computed_in_browser" : (input.sha256Reason || "not_computed"),
        parts: plan.parts || 1,
        triangles: a.triangles || null,
        size_mm: axes(dims),
        estimated_volume_cm3: a.volumeCm3 != null ? Number(Number(a.volumeCm3).toFixed(2)) : null,
        estimated_grams: grams != null ? Math.round(grams) : null,
        repaired: !!input.repaired,
        watertight: mesh ? !!mesh.watertight : null,
        open_edges: dfm ? dfm.openEdges : null
      },
      material: {
        material: kind === "resin" ? "Resin" : "PLA",
        layer_height_mm: kind === "resin" ? null : PROFILE.layer_height_mm,
        infill_pct: kind === "resin" ? null : PROFILE.infill_pct,
        color_constraint: "any",
        color: null
      },
      print_profile: {
        layer_height_mm: PROFILE.layer_height_mm,
        layer_height_reason: PROFILE.layer_height_reason,
        walls: PROFILE.walls,
        wall_thickness_mm: PROFILE.wall_thickness_mm,
        infill_pct: PROFILE.infill_pct,
        infill_pattern: PROFILE.infill_pattern,
        infill_pattern_reason: PROFILE.infill_pattern_reason,
        nozzle_mm: PROFILE.nozzle_mm,
        density_g_cm3: PROFILE.density_g_cm3
      },
      estimate_method: "heuristic",
      printability: {
        supports_likely: dfm && dfm.overhangPct != null ? dfm.overhangPct >= 15 : null,
        supports_likely_reason: dfm && dfm.overhangPct != null ? null : "Overhang area was not measured.",
        overhang_area_pct: dfm && dfm.overhangPct != null ? Math.round(dfm.overhangPct * 10) / 10 : null,
        overhang_area_reason: dfm && dfm.overhangPct != null ? null : "Overhang area was not measured.",
        min_wall_thickness_mm: null,
        min_wall_thickness_reason: "Wall thickness is not measured. The check only flags a bounding-box dimension under 1.2 mm.",
        suggested_orientation: null,
        suggested_orientation_reason: "Orientation is not optimized. The fit check allows the part to be rotated."
      },
      plan: Object.assign({
        process: plan.process || null,
        currency: "USD",
        breakdown: input.breakdown || null,
        printer_fit: fit ? { fdm: kind === "fdm" ? fit : fitGroup(dims, input.printers, "fdm"), resin: kind === "resin" ? fit : fitGroup(dims, input.printers, "resin") } : null
      }, feeBlock(plan.cost || null, plan.minimumApplied)),
      print_facts: printFacts(input),
      note: "Early access pilot. Estimate, not a quote."
    };
    if (fine) {
      out.plan.resin_option = {
        label: "Estimate",
        process: "SLA Resin 3D Print",
        estimated_unit_cost_usd: resinPrice ? [resinPrice.low, resinPrice.high] : null,
        estimate_method: "heuristic",
        reason: resinPrice ? "Small, highly detailed geometry. This resin range is an estimate, not a quote." : "Small, highly detailed geometry. A resin price was not computed.",
        printer_fit: resinFit
      };
    }
    // TODO: Part Passport lives on PR #21 and already has design_sha256. When that lands,
    // copy source.sha256 onto the passport so a reprint can verify the same file. Do not
    // write passport records from this branch.
    out.passport_sha256_todo = "Store source.sha256 as design_sha256 on the Part Passport when PR #21 lands.";
    return out;
  }

  function read(payload) {
    if (!payload || typeof payload !== "object") return null;
    var protocol = payload.protocol;
    if (protocol !== "emitrun.dispatch.v0-draft" && protocol !== "emitrun.dispatch.v0.1-draft") return null;
    return payload;
  }

  root.EmitRunDispatch = { build: build, read: read, profile: PROFILE, slugOf: slugOf, fitGroup: fitGroup, printFacts: printFacts, formatPrintTime: formatPrintTime };
})(typeof window !== "undefined" ? window : globalThis);
