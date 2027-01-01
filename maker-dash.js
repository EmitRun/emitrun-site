(function () {
  "use strict";
  var root = document.getElementById("makerDash");
  if (!root) return;
  var msg = document.getElementById("mdMsg");
  function say(t) { if (msg) msg.textContent = t || ""; }
  function post(body) {
    return fetch("/api/maker/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  var login = document.getElementById("mdLogin");
  if (login) {
    login.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = (document.getElementById("mdEmail") || {}).value || "";
      fetch("/api/maker/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: email })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) { say((res.j && (res.j.message || res.j.error)) || "Could not send the sign-in email."); })
        .catch(function () { say("Could not reach the server."); });
    });
  }
  root.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-action]");
    if (!btn) return;
    var action = btn.getAttribute("data-action");
    if (action === "accepting") {
      post({ action: "accepting", accepting_jobs: btn.getAttribute("data-on") !== "1" }).then(function (r) {
        say(r.ok ? "Saved." : (r.error || "Could not save."));
        if (r.ok) location.reload();
      });
    }
    if (action === "accept" || action === "decline") {
      var est = document.getElementById("est-" + btn.getAttribute("data-id"));
      post({ action: action, request_id: btn.getAttribute("data-id"), maker_estimate_usd: est ? est.value : null }).then(function (r) {
        say(r.ok ? "Saved." : (r.error || "Could not save."));
        if (r.ok) location.reload();
      });
    }
    if (action === "stage") {
      var price = document.getElementById("price-" + btn.getAttribute("data-job"));
      post({ action: "stage", job_id: btn.getAttribute("data-job"), next: btn.getAttribute("data-next"), final_price_usd: price ? price.value : null }).then(function (r) {
        say(r.ok ? "Saved." : (r.error || "Could not save."));
        if (r.ok) location.reload();
      });
    }
  });
  var cap = document.getElementById("mdCap");
  if (cap) {
    cap.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post({
        action: "capabilities",
        country: (document.getElementById("mdCountry") || {}).value,
        coarse_region: (document.getElementById("mdRegion") || {}).value,
        materials: (document.getElementById("mdMaterials") || {}).value,
        material_colours: (document.getElementById("mdColours") || {}).value,
        nozzle_mm: Number((document.getElementById("mdNozzle") || {}).value || 0.4),
        enclosed: !!(document.getElementById("mdEnclosed") || {}).checked,
        tolerance_mm: Number((document.getElementById("mdTol") || {}).value || 0.3),
        lead_time_days: Number((document.getElementById("mdLead") || {}).value || 2),
        local_pickup: !!(document.getElementById("mdPickup") || {}).checked,
        delivery: !!(document.getElementById("mdDelivery") || {}).checked,
        printers: Array.prototype.slice.call(document.querySelectorAll("#makerDash input[name=printers]:checked")).map(function (c) { return c.value; })
      }).then(function (r) { say(r.ok ? "Capabilities saved." : (r.error || "Could not save.")); });
    });
  }
  var photo = document.getElementById("mdPhoto");
  if (photo) {
    photo.addEventListener("submit", function (ev) {
      ev.preventDefault();
      fetch("/api/maker/dashboard", { method: "POST", body: new FormData(photo) })
        .then(function (r) { return r.json(); })
        .then(function (r) { say(r.ok ? "Photo stored." : (r.error || "Could not store the photo.")); })
        .catch(function () { say("Could not reach the server."); });
    });
  }
})();
