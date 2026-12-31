/* Hero side switch and live visual. Does not change the buyer Snap a photo button. */
(function () {
  "use strict";
  var hero = document.getElementById("photoMatch");
  var partTab = document.getElementById("sidePart");
  var makerTab = document.getElementById("sideMaker");
  var partPanel = document.getElementById("heroPartPanel");
  var makerPanel = document.getElementById("makerSnap");
  if (!hero || !partTab || !makerTab || !partPanel || !makerPanel) return;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var side = "buyer";

  function wantedSide() {
    var q = new URLSearchParams(location.search).get("side");
    var h = (location.hash || "").toLowerCase();
    if (q === "maker" || h === "#maker" || h === "#makersnap") return "maker";
    if (q === "buyer" || q === "part") return "buyer";
    return "buyer";
  }

  function remember(next) {
    var url = new URL(location.href);
    if (next === "maker") url.searchParams.set("side", "maker");
    else url.searchParams.delete("side");
    if (/^#(maker|makersnap)$/i.test(url.hash)) url.hash = "";
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }

  function showVisual() {
    var demo = document.getElementById("heroVisualDemo");
    var result = document.getElementById("heroVisualResult");
    var maker = document.getElementById("heroVisualMaker");
    if (!demo) return;
    var hasResult = result && result.childNodes.length > 0;
    maker.hidden = side !== "maker";
    demo.hidden = side === "maker" || hasResult;
    result.hidden = side === "maker" || !hasResult;
  }

  function setSide(next, updateUrl) {
    side = next === "maker" ? "maker" : "buyer";
    var maker = side === "maker";
    partPanel.hidden = maker;
    makerPanel.hidden = !maker;
    partTab.setAttribute("aria-selected", maker ? "false" : "true");
    makerTab.setAttribute("aria-selected", maker ? "true" : "false");
    partTab.tabIndex = maker ? -1 : 0;
    makerTab.tabIndex = maker ? 0 : -1;
    hero.dataset.side = side;
    if (updateUrl) remember(side);
    showVisual();
    window.dispatchEvent(new Event("resize"));
  }

  partTab.addEventListener("click", function () { setSide("buyer", true); });
  makerTab.addEventListener("click", function () { setSide("maker", true); });
  [partTab, makerTab].forEach(function (tab) {
    tab.addEventListener("keydown", function (e) {
      var next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = tab === partTab ? makerTab : partTab;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = tab === partTab ? makerTab : partTab;
      if (e.key === "Home") next = partTab;
      if (e.key === "End") next = makerTab;
      if (!next) return;
      e.preventDefault();
      next.focus();
      setSide(next === makerTab ? "maker" : "buyer", true);
    });
  });

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href="#makerSnap"], a[href="#maker"]');
    if (!a) return;
    e.preventDefault();
    setSide("maker", true);
    hero.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    var btn = document.getElementById("makerSnapBtn");
    if (btn) {
      btn.classList.add("demo-maker-highlight");
      setTimeout(function () { btn.classList.remove("demo-maker-highlight"); }, 2400);
    }
  });
  window.addEventListener("hashchange", function () {
    var h = (location.hash || "").toLowerCase();
    if (h === "#maker" || h === "#makersnap") setSide("maker", true);
  });

  var drop = document.getElementById("heroDropFile");
  if (drop) drop.addEventListener("click", function () {
    var quote = document.getElementById("quote");
    if (quote) quote.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    var input = document.getElementById("fileInput");
    if (input) input.click();
  });

  setSide(wantedSide(), false);
  if (wantedSide() === "maker") remember("maker");

  /* Live visual */
  var canvas = document.getElementById("heroVisualCanvas");
  var caption = document.getElementById("heroVisualCaption");
  var steps = document.getElementById("heroVisualSteps");
  var viewer = null;
  var captions = ["Photo of the broken part", "Part found", "Maker nearby", "Printing 75%", "Ready for pickup"];
  var desktop = window.matchMedia("(min-width: 960px)");

  function parseStl(buf) {
    var tris = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    function add(pts) {
      pts.forEach(function (p) { for (var k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); } });
      tris.push(pts);
    }
    var dv = new DataView(buf);
    if (buf.byteLength >= 84 && 84 + dv.getUint32(80, true) * 50 === buf.byteLength) {
      var count = dv.getUint32(80, true);
      for (var i = 0; i < count; i++) {
        var o = 84 + i * 50 + 12, t = [];
        for (var k = 0; k < 3; k++) t.push([dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)]);
        add(t);
      }
    } else {
      var lines = new TextDecoder().decode(buf).split("\n"), batch = [];
      for (var j = 0; j < lines.length; j++) {
        var w = lines[j].trim().split(/\s+/);
        if (w[0] !== "vertex") continue;
        batch.push([Number(w[1]), Number(w[2]), Number(w[3])]);
        if (batch.length === 3) { add(batch); batch = []; }
      }
    }
    return { rawTris: tris, min: min, max: max, dims: max.map(function (v, i) { return v - min[i]; }) };
  }

  function markStep(i) {
    if (caption) caption.textContent = captions[i];
    if (!steps) return;
    Array.prototype.forEach.call(steps.children, function (li, n) { li.classList.toggle("is-on", n === i); });
  }

  function startLoop() {
    if (!viewer || reduced) { markStep(3); if (viewer) viewer.setPrintProgress(75); return; }
    var t0 = performance.now();
    function frame(now) {
      if (side !== "buyer" || !desktop.matches) { requestAnimationFrame(frame); return; }
      var cycle = ((now - t0) / 1000) % 15;
      var i = Math.min(4, Math.floor(cycle / 3));
      markStep(i);
      var pct = i < 3 ? 0 : i === 3 ? Math.min(75, ((cycle - 9) / 3) * 75) : 100;
      viewer.setPrintProgress(i < 3 ? 8 : pct);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function ensureViewer() {
    if (viewer || !canvas || !window.EmitRunViewer3D || !desktop.matches) return;
    viewer = window.EmitRunViewer3D.create(canvas, { focusModel: true, heroClean: true });
    if (!viewer) return;
    viewer.setShowOverhangs(false);
    viewer.setShowOpenEdges(false);
    fetch("/demo-models/screw-organizer-drawer-m3.stl").then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      viewer.setMesh(parseStl(buf));
      startLoop();
    }).catch(function () {});
  }
  ensureViewer();
  if (desktop.addEventListener) desktop.addEventListener("change", ensureViewer);

  function showUserMesh(parsed, label) {
    var result = document.getElementById("heroVisualResult");
    if (!result || !parsed || !parsed.rawTris) return;
    result.hidden = false;
    result.innerHTML = "";
    var c = document.createElement("canvas");
    c.width = 520; c.height = 400;
    c.setAttribute("aria-label", label || "Your 3D file");
    var stage = document.createElement("div");
    stage.className = "hero-visual-stage";
    stage.appendChild(c);
    result.appendChild(stage);
    var p = document.createElement("p");
    p.className = "hero-visual-caption";
    p.textContent = label || "Your 3D file";
    result.appendChild(p);
    if (window.EmitRunViewer3D) {
      var v = window.EmitRunViewer3D.create(c, { focusModel: true, heroClean: true });
      if (v) { v.setShowOverhangs(false); v.setShowOpenEdges(false); v.setMesh(parsed); }
    }
    showVisual();
  }

  function showUserMatch() {
    var results = document.getElementById("photoMatchResults");
    var result = document.getElementById("heroVisualResult");
    if (!results || !result || side !== "buyer") return;
    var title = results.querySelector(".pm-card-title");
    if (!title) return;
    if (result.querySelector("canvas")) return;
    result.innerHTML = "";
    var p = document.createElement("p");
    p.className = "hero-visual-caption";
    p.textContent = "Part found: " + title.textContent;
    result.appendChild(p);
    var note = document.createElement("p");
    note.className = "hero-visual-credit";
    note.textContent = "Your matches are listed under the photo button.";
    result.appendChild(note);
    showVisual();
  }

  var results = document.getElementById("photoMatchResults");
  if (results && window.MutationObserver) {
    new MutationObserver(showUserMatch).observe(results, { childList: true, subtree: true });
  }

  var fileInput = document.getElementById("fileInput");
  if (fileInput) fileInput.addEventListener("change", function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f || !/\.stl$/i.test(f.name)) return;
    f.arrayBuffer().then(function (buf) { showUserMesh(parseStl(buf), "Your file: " + f.name); });
  });
  var zone = document.getElementById("dropzone");
  if (zone) zone.addEventListener("drop", function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f || !/\.stl$/i.test(f.name)) return;
    f.arrayBuffer().then(function (buf) { showUserMesh(parseStl(buf), "Your file: " + f.name); });
  });
  /* Keep the next section below the first desktop screen. */
  function fitFirstScreen() {
    if (desktop.matches) {
      var top = hero.getBoundingClientRect().top + window.scrollY;
      hero.style.minHeight = Math.ceil(window.innerHeight - top) + "px";
    } else hero.style.removeProperty("min-height");
  }
  fitFirstScreen();
  window.addEventListener("resize", fitFirstScreen);
  window.addEventListener("load", fitFirstScreen);

  /* Desktop printer scanning reuses the existing scan and result elements inside the right card. */
  var makerResults = document.getElementById("makerSnapResults");
  var makerStatus = document.getElementById("makerSnapStatus");
  var makerVisual = document.getElementById("heroVisualMaker");
  var makerIdle = document.getElementById("heroMakerIdle");
  var makerTurnstile = document.getElementById("makerSnapTurnstile");
  function placeMakerScan() {
    if (!makerResults || !makerVisual) return;
    if (desktop.matches) {
      if (makerResults.parentNode !== makerVisual) {
        makerVisual.appendChild(makerResults);
        if (makerStatus) makerVisual.appendChild(makerStatus);
        if (makerTurnstile) makerVisual.appendChild(makerTurnstile);
      }
    } else if (makerResults.parentNode !== makerPanel) {
      if (makerTurnstile) makerPanel.appendChild(makerTurnstile);
      if (makerStatus) makerPanel.appendChild(makerStatus);
      makerPanel.appendChild(makerResults);
    }
    makerVisual.classList.toggle("has-scan", makerResults.childNodes.length > 0);
    if (makerIdle) makerIdle.hidden = makerVisual.classList.contains("has-scan");
  }
  placeMakerScan();
  if (desktop.addEventListener) desktop.addEventListener("change", placeMakerScan);
  if (makerResults && window.MutationObserver) {
    new MutationObserver(placeMakerScan).observe(makerResults, { childList: true });
  }
})();
