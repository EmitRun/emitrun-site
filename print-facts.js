/* Print facts strip. Values come from the same estimate inputs as the price. */
(function (root) {
  "use strict";

  var ICONS = {
    time: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.8"/></svg>',
    parts: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="8" width="10" height="10" rx="1.5"/><path d="M10 8V6.5A1.5 1.5 0 0 1 11.5 5H18a1.5 1.5 0 0 1 1.5 1.5V14A1.5 1.5 0 0 1 18 15.5H16"/></svg>',
    layer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 12h16M4 16h16"/></svg>',
    nozzle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v5l-2 3h-2L9 9V4z"/><path d="M12 12v5"/><path d="M10.5 19h3"/></svg>',
    material: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 5v2.2M12 16.8V19"/></svg>',
    weight: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9h10l1.5 10h-13L7 9z"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0"/></svg>',
    supports: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14"/><path d="M8 7v10M16 7v10M8 17h8"/><path d="M12 7v6"/></svg>',
    printer: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="7" rx="1"/><path d="M7 11v3h10v-3"/><rect x="8" y="14" width="8" height="6" rx="1"/></svg>'
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function items(facts) {
    if (!facts) return [];
    return [
      { key: "time", value: facts.print_time_text, tip: "Estimated print time from the same gram rate used for the price." },
      { key: "parts", value: facts.parts_text, tip: "How many parts this file is priced as." },
      { key: "layer", value: facts.layer_height_text, tip: "Quoted layer height for this estimate." },
      { key: "nozzle", value: facts.nozzle_text, tip: "Quoted nozzle size for this estimate." },
      { key: "material", value: facts.material, tip: "Material chosen for this upload. PLA is the default for now." },
      { key: "weight", value: facts.grams_text, tip: "Estimated plastic weight for this file, rounded to the nearest gram." },
      { key: "supports", value: facts.supports_text, tip: "Whether supports are likely, using the same overhang check as the price." },
      { key: "printer", value: facts.printer_fit_text, tip: "Printers whose build volume can take this part, including rotation." }
    ];
  }

  function html(facts) {
    if (!facts) return "";
    var rows = items(facts).map(function (item) {
      return '<li class="print-fact" tabindex="0">' +
        '<span class="print-fact-icon">' + ICONS[item.key] + "</span>" +
        '<span class="print-fact-value">' + esc(item.value) + "</span>" +
        '<span class="print-fact-tip" role="tooltip">' + esc(item.tip) + "</span>" +
        "</li>";
    }).join("");
    return '<div class="print-facts" aria-label="Print facts for this file">' +
      '<p class="print-facts-label">Estimate, not a quote</p>' +
      '<ul class="print-facts-row">' + rows + "</ul>" +
      "</div>";
  }

  function render(target, facts) {
    if (!target) return;
    if (!facts) {
      target.innerHTML = "";
      target.classList.add("hidden");
      return;
    }
    target.innerHTML = html(facts);
    target.classList.remove("hidden");
  }

  root.EmitRunPrintFacts = { html: html, render: render, items: items };
})(typeof window !== "undefined" ? window : globalThis);
