(function () {
  "use strict";
  var root = document.getElementById("fleetApp");
  if (!root) return;
  var demo = root.getAttribute("data-demo") === "1";
  var token = root.getAttribute("data-token") || "";
  var state = { catalog: [], printers: [], tablesReady: false, comingSoon: false, match: null };
  var sheet = document.getElementById("fleetSheet");
  var form = document.getElementById("fleetForm");

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function ago(iso) {
    var t = Date.parse(iso || "");
    if (!t) return "Updated by you";
    var mins = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (mins < 1) return "Updated by you, just now";
    if (mins === 1) return "Updated by you, 1 min ago";
    if (mins < 60) return "Updated by you, " + mins + " min ago";
    var hrs = Math.round(mins / 60);
    return "Updated by you, " + hrs + " h ago";
  }
  function statusLabel(s) {
    if (s === "printing") return "Printing EmitRun job";
    if (s === "paused") return "Paused";
    if (s === "offline") return "Offline";
    return "Idle";
  }
  function readyAt(iso) {
    var t = Date.parse(iso || "");
    if (!t) return "";
    try { return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; }
  }
  function catalogById(id) {
    return (state.catalog || []).filter(function (p) { return p.id === id; })[0] || null;
  }

  function render() {
    var count = state.printers.length;
    var printing = state.printers.filter(function (p) { return p.status === "printing"; }).length;
    $("fleetCount").textContent = count + " printer" + (count === 1 ? "" : "s") + ", " + printing + " printing";
    var soon = $("fleetSoon");
    if (soon) soon.hidden = !state.comingSoon;
    var add = $("fleetAdd");
    if (add) add.disabled = !!state.comingSoon && !demo;
    var grid = $("fleetGrid");
    if (state.comingSoon && !demo) {
      grid.innerHTML = "";
      return;
    }
    if (!state.printers.length) {
      grid.innerHTML = '<p class="fleet-empty">Add your first printer</p>';
      return;
    }
    grid.innerHTML = state.printers.map(function (p) {
      var slots = (p.slots || []).map(function (s) {
        return '<button type="button" class="fleet-slot" data-edit="' + esc(p.printer_id) + '" data-slot="' + s.slot_index + '">' +
          '<span class="fleet-swatch" style="background:' + esc(s.colour_hex || "#888") + '"></span>' +
          esc(s.material || (s.can_load ? "Can load" : "Empty")) +
          "<small>" + (s.grams_left != null ? esc(String(Math.round(s.grams_left))) + " g" : "grams n/a") +
          (s.humidity_pct != null ? " · " + esc(String(s.humidity_pct)) + "% RH" : "") + "</small></button>";
      }).join("");
      var job = "";
      if (p.status === "printing" || p.status === "paused") {
        var pct = p.progress_pct != null ? p.progress_pct : 0;
        job = '<p class="fleet-job"><strong>' + esc(p.job_name || "EmitRun job") + "</strong></p>" +
          '<div class="fleet-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>' +
          '<p class="fleet-meta">' + pct + "% done" +
          (p.minutes_left != null ? " · " + p.minutes_left + " min left" : "") +
          (p.ready_at ? " · ready at " + readyAt(p.ready_at) : "") +
          (p.layer_current != null && p.layer_total != null ? " · layer " + p.layer_current + "/" + p.layer_total : "") +
          "</p>";
      }
      return '<article class="fleet-card">' +
        '<div class="fleet-card-top"><div><h3>' + esc(p.name) + '</h3><p class="fleet-model">' + esc(p.model || "") +
        " · " + esc(p.feeder) + " · " + (p.enclosed ? "enclosed" : "open") + " · " + esc(p.nozzle_mm) + " mm " + esc(p.nozzle_type) +
        "</p></div><span class=\"fleet-pill " + esc(p.status) + "\">" + statusLabel(p.status) + "</span></div>" +
        job +
        '<div class="fleet-slots">' + slots + "</div>" +
        '<p class="fleet-updated">' + ago(p.updated_at) + "</p>" +
        '<div class="fleet-actions">' +
        '<button type="button" class="btn-primary" data-edit="' + esc(p.printer_id) + '">Edit printer</button>' +
        '<button type="button" class="btn-ghost" data-remove="' + esc(p.printer_id) + '">Remove printer</button>' +
        '<button type="button" class="btn-ghost fleet-link" disabled>Connect live (EmitRun Link), coming soon</button>' +
        "</div></article>";
    }).join("");
    var match = $("fleetMatch");
    if (match) {
      if (state.match && state.match.results) {
        match.hidden = false;
        match.innerHTML = "<h3>Job matching example</h3><p>" + esc(state.match.job.name) + " · " +
          esc(state.match.job.material) + " · " + state.match.job.grams + " g · needs enclosure. A printer matches when the bed fits, the loaded material matches or can be loaded, grams left cover part grams × 1.15, and enclosure or hardened nozzle requirements are met.</p><ul>" +
          state.match.results.map(function (r) {
            return "<li><strong>" + esc(r.name) + "</strong>: " + (r.match ? "match" : "no match") + " (" + esc(r.reason) + ")</li>";
          }).join("") + "</ul>";
      } else {
        match.hidden = true;
      }
    }
  }

  function fillCatalog() {
    var sel = $("fpCatalog");
    sel.innerHTML = state.catalog.map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.label) + "</option>";
    }).join("");
  }

  function fillFromCatalog() {
    var spec = catalogById($("fpCatalog").value);
    if (!spec) return;
    $("fpBuild").value = spec.build.join(" × ") + " mm";
    $("fpEnclosed").checked = !!spec.enclosed;
    $("fpFeeder").value = spec.feeder;
  }

  function openSheet(printer, slotIndex) {
    $("fpId").value = printer ? printer.printer_id : "";
    fillCatalog();
    $("fpCatalog").value = printer ? printer.catalog_id : (state.catalog[0] && state.catalog[0].id) || "";
    $("fpName").value = printer ? printer.name : "";
    $("fpNozzle").value = printer ? printer.nozzle_mm : 0.4;
    $("fpNozzleType").value = printer ? printer.nozzle_type : "brass";
    $("fpStatus").value = printer ? printer.status : "idle";
    $("fpJob").value = printer && printer.job_name ? printer.job_name : "";
    $("fpProgress").value = printer && printer.progress_pct != null ? printer.progress_pct : "";
    $("fpMinutes").value = printer && printer.minutes_left != null ? printer.minutes_left : "";
    $("fpLayer").value = printer && printer.layer_current != null ? printer.layer_current : "";
    $("fpLayers").value = printer && printer.layer_total != null ? printer.layer_total : "";
    fillFromCatalog();
    if (printer) {
      $("fpEnclosed").checked = !!printer.enclosed;
      $("fpFeeder").value = printer.feeder;
      $("fpBuild").value = [printer.build_x, printer.build_y, printer.build_z].join(" × ") + " mm";
    }
    var slots = printer ? printer.slots : [];
    var idx = slotIndex == null ? 0 : slotIndex;
    var slot = slots[idx] || {};
    $("fpSlotIndex").value = String(idx);
    $("fpMaterial").value = slot.material || "PLA";
    $("fpColour").value = slot.colour || "";
    $("fpHex").value = slot.colour_hex || "#888888";
    $("fpGrams").value = slot.grams_left != null ? slot.grams_left : "";
    $("fpHumidity").value = slot.humidity_pct != null ? slot.humidity_pct : "";
    $("fpCanLoad").checked = !!slot.can_load;
    sheet.hidden = false;
    var card = sheet.querySelector(".fleet-sheet-card");
    if (card) card.scrollTop = 0;
    $("fpCatalog").focus();
  }

  function closeSheet() { sheet.hidden = true; }

  function collectPrinter() {
    var id = $("fpId").value;
    var current = state.printers.filter(function (p) { return p.printer_id === id; })[0];
    var spec = catalogById($("fpCatalog").value) || {};
    var feeder = $("fpFeeder").value;
    var slots = current && current.slots ? current.slots.slice() : [];
    var idx = Number($("fpSlotIndex").value || 0);
    slots[idx] = {
      slot_index: idx,
      material: $("fpMaterial").value,
      colour: $("fpColour").value,
      colour_hex: $("fpHex").value,
      grams_left: $("fpGrams").value,
      humidity_pct: $("fpHumidity").value,
      can_load: $("fpCanLoad").checked
    };
    return {
      printer_id: id || undefined,
      catalog_id: $("fpCatalog").value,
      name: $("fpName").value,
      nozzle_mm: $("fpNozzle").value,
      nozzle_type: $("fpNozzleType").value,
      enclosed: $("fpEnclosed").checked,
      feeder: feeder,
      can_load: spec.materials || [],
      status: $("fpStatus").value,
      job_name: $("fpJob").value,
      progress_pct: $("fpProgress").value,
      minutes_left: $("fpMinutes").value,
      layer_current: $("fpLayer").value,
      layer_total: $("fpLayers").value,
      slots: slots
    };
  }

  function load() {
    var url = "/api/maker/printers" + (demo ? "?demo=1" : (token ? "?t=" + encodeURIComponent(token) : ""));
    return fetch(url, { headers: { Accept: "application/json" } }).then(function (r) { return r.json(); }).then(function (data) {
      state.catalog = data.catalog || [];
      state.printers = data.printers || [];
      state.tablesReady = !!data.tables_ready;
      state.comingSoon = !!data.coming_soon;
      state.match = data.match_example || null;
      render();
    }).catch(function () {
      state.comingSoon = !demo;
      render();
    });
  }

  root.addEventListener("click", function (ev) {
    var edit = ev.target.closest("[data-edit]");
    if (edit) {
      var printer = state.printers.filter(function (p) { return p.printer_id === edit.getAttribute("data-edit"); })[0];
      openSheet(printer, edit.getAttribute("data-slot"));
      return;
    }
    var remove = ev.target.closest("[data-remove]");
    if (!remove) return;
    var printerId = remove.getAttribute("data-remove");
    if (demo) {
      state.printers = state.printers.filter(function (p) { return p.printer_id !== printerId; });
      render();
      return;
    }
    fetch("/api/maker/printers" + (token ? "?t=" + encodeURIComponent(token) : ""), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ action: "delete", printer_id: printerId })
    }).then(function (r) { return r.json(); }).then(function (r) {
      if (!r.ok) { $("fleetMsg").textContent = r.error || "Could not remove the printer."; return; }
      load();
    });
  });
  $("fleetAdd").addEventListener("click", function () { openSheet(null, 0); });
  $("fpCatalog").addEventListener("change", fillFromCatalog);
  $("fpCancel").addEventListener("click", closeSheet);
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var body = collectPrinter();
    if (demo) {
      var next = Object.assign({}, body, {
        printer_id: body.printer_id || ("demo_" + Date.now()),
        model: (catalogById(body.catalog_id) || {}).label,
        build_x: (catalogById(body.catalog_id) || { build: [0, 0, 0] }).build[0],
        build_y: (catalogById(body.catalog_id) || { build: [0, 0, 0] }).build[1],
        build_z: (catalogById(body.catalog_id) || { build: [0, 0, 0] }).build[2],
        updated_at: new Date().toISOString(),
        slots: body.slots
      });
      var found = false;
      state.printers = state.printers.map(function (p) {
        if (p.printer_id === next.printer_id) { found = true; return Object.assign({}, p, next); }
        return p;
      });
      if (!found) state.printers.push(next);
      closeSheet();
      render();
      return;
    }
    fetch("/api/maker/printers" + (token ? "?t=" + encodeURIComponent(token) : ""), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (r) {
      if (!r.ok) { $("fleetMsg").textContent = r.error || "Could not save."; return; }
      closeSheet();
      load();
    });
  });

  load();
})();
