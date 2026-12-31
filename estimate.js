/* Non-binding price estimate shown to buyers. Same formula as functions/_shared/estimate.js (see docs/PRICE-ESTIMATE.md). */
(function () {
  "use strict";
  var CATEGORY = { "appliance-knob": 15, "dishwasher-rack-wheel": 8, "drawer-shelf-clip": 6, "battery-cover": 12, "cable-hose-clip": 5, "small-gear-bracket": 25 };
  var LABEL = "Estimate. You pay nothing now; the early-access pilot takes no payments.";
  function grams(slug) { return (slug && CATEGORY[slug]) || 20; }
  function estimate(slug) {
    var g = grams(slug);
    var mid = g * 0.03 + (0.25 + g / 15) * 25 + 2;
    var low = Math.max(5, Math.floor(mid * 0.85));
    var high = Math.max(low + 2, Math.ceil(mid * 1.25));
    return { text: "about \u20ac" + low + "\u2013" + high, label: LABEL };
  }
  function html(slug) {
    var e = estimate(slug);
    return '<p class="pm-estimate"><strong>' + e.text + "</strong><small>" + LABEL + "</small></p>";
  }
  window.EmitRunEstimate = { estimate: estimate, html: html };
})();
