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

  var buyerMode = "";
  var sheetClosed = false;
  function showVisual() {
    var demo = document.getElementById("heroVisualDemo");
    var result = document.getElementById("heroVisualResult");
    var maker = document.getElementById("heroVisualMaker");
    var visual = document.getElementById("heroVisual");
    if (!demo) return;
    var hasResult = !!buyerMode;
    maker.hidden = side !== "maker";
    demo.hidden = side === "maker" || (hasResult && !sheetClosed);
    result.hidden = side === "maker" || !hasResult || sheetClosed;
    var sheet = side === "buyer" && hasResult && !sheetClosed && !window.matchMedia("(min-width: 960px)").matches;
    visual.classList.toggle("buyer-sheet-open", sheet);
    var backdrop = document.getElementById("buyerSheetBackdrop");
    if (backdrop) backdrop.hidden = !sheet;
    var reopen = document.getElementById("buyerReopen");
    if (reopen) {
      reopen.hidden = !(side === "buyer" && hasResult && sheetClosed);
      reopen.textContent = snapChipLabel();
    }
    var title = document.querySelector(".buyer-sheet-title");
    if (title) title.textContent = snapChipLabel().replace(/^Your part: /, "") || "Your part";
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
  var heroFileRequested = false;
  if (drop) drop.addEventListener("click", function () {
    var input = document.getElementById("fileInput");
    if (input) { heroFileRequested = true; input.click(); }
  });

  setSide(wantedSide(), false);
  if (wantedSide() === "maker") remember("maker");

  /* Live visual */
  var canvas = document.getElementById("heroVisualCanvas");
  var caption = document.getElementById("heroVisualCaption");
  var steps = document.getElementById("heroVisualSteps");
  var viewer = null;
  var captions = ["Broken part", "Part found", "Maker nearby", "Printing 75%", "Ready for pickup"];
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

  window.EmitRunParseStl = parseStl;

  /* All buyer results stay in the right card, or in a bottom sheet on smaller screens. */
  var result = document.getElementById("heroVisualResult");
  var results = document.getElementById("photoMatchResults");
  var buyerStatus = document.getElementById("photoMatchStatus");
  var visual = document.getElementById("heroVisual");
  var photoPane = document.createElement("div");
  var filePane = document.createElement("div");
  photoPane.className = "buyer-photo-pane";
  filePane.className = "buyer-file-pane";
  filePane.hidden = true;

  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function action(text, cls, fn) {
    var b = make("button", cls, text);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }

  var sheetHead = make("div", "buyer-sheet-head");
  var handle = make("div", "buyer-sheet-handle");
  handle.setAttribute("aria-hidden", "true");
  sheetHead.appendChild(handle);
  var sheetTitle = make("span", "buyer-sheet-title", "Your part");
  sheetHead.appendChild(sheetTitle);
  var lastFocus = null;
  function closeSheet() {
    sheetClosed = true;
    visual.style.removeProperty("transform");
    showVisual();
    var restore = lastFocus && lastFocus.isConnected && !result.contains(lastFocus) ? lastFocus : document.getElementById("heroDescribeToggle");
    if (restore) restore.focus({ preventScroll: true });
  }
  var close = action("×", "buyer-sheet-close", closeSheet);
  close.setAttribute("aria-label", "Close results");
  sheetHead.appendChild(close);

  var desktopClose = action("×", "buyer-desktop-close", closeSheet);
  desktopClose.setAttribute("aria-label", "Close results");
  result.appendChild(desktopClose);

  result.appendChild(sheetHead);
  if (buyerStatus) photoPane.appendChild(buyerStatus);
  if (results) photoPane.appendChild(results);
  var photoTurnstile = document.getElementById("photoMatchTurnstile");
  if (photoTurnstile) photoPane.appendChild(photoTurnstile);
  result.appendChild(photoPane);
  result.appendChild(filePane);

  var backdrop = make("div", "buyer-sheet-backdrop");
  backdrop.id = "buyerSheetBackdrop";
  backdrop.hidden = true;
  backdrop.addEventListener("click", closeSheet);
  document.body.appendChild(backdrop);

  function snapChipLabel() {
    try {
      var saved = JSON.parse(sessionStorage.getItem("emitrun-snap") || localStorage.getItem("emitrun-snap") || "null");
      var label = saved && saved.data && ((saved.data.object && saved.data.object.label) || saved.data.description);
      label = String(label || "").replace(/^we think this is\s+/i, "").trim();
      if (label) return "Your part: " + label.charAt(0).toUpperCase() + label.slice(1);
    } catch (e) {}
    return "Your part";
  }
  var reopen = action("Your part", "buyer-reopen", function () {
    sheetClosed = false;
    showVisual();
  });
  reopen.id = "buyerReopen";
  reopen.hidden = true;
  document.body.appendChild(reopen);

  var moved = [];
  function moveInto(e, target) {
    if (!e) return;
    for (var i = 0; i < moved.length; i++) {
      if (moved[i].e === e) { target.appendChild(e); return; }
    }
    var marker = document.createComment("original position");
    e.parentNode.insertBefore(marker, e);
    moved.push({ e: e, marker: marker });
    target.appendChild(e);
  }
  function restoreFileElements() {
    if (fileViewer) { fileViewer.dispose(); fileViewer = null; }
    moved.forEach(function (item) {
      if (item.marker.parentNode) {
        item.marker.parentNode.insertBefore(item.e, item.marker);
        item.marker.remove();
      }
    });
    moved = [];
    fileRequest = false;
  }

  function openMode(mode) {
    if (!visual.classList.contains("buyer-sheet-open")) lastFocus = document.activeElement;
    if (mode !== buyerMode && mode === "photo") restoreFileElements();
    buyerMode = mode;
    sheetClosed = false;
    photoPane.hidden = mode !== "photo";
    filePane.hidden = mode !== "file";
    result.classList.toggle("is-file", mode === "file");
    result.scrollTop = 0;
    if (side !== "buyer") setSide("buyer", true);
    showVisual();
  }

  var fileRequest = false, fileSeq = 0, fileViewer = null;
  var fileInput = document.getElementById("fileInput");
  var planCard = document.getElementById("planCard");
  var quoteChips = document.getElementById("quoteChips");
  var formBuyer = document.getElementById("formBuyer");
  var intakeConfirm = document.getElementById("intakeConfirm");

  function showFile(f) {
    if (!f) return;
    restoreFileElements();
    var seq = ++fileSeq;
    filePane.innerHTML = "";
    openMode("file");
    var stage = make("div", "hero-visual-stage buyer-file-stage");
    var name = make("p", "hero-visual-caption", "Your file: " + f.name);
    var c = make("canvas");
    c.width = 520; c.height = 400;
    c.setAttribute("aria-label", "Your file: " + f.name);
    stage.appendChild(c);
    filePane.appendChild(stage);
    filePane.appendChild(name);
    moveInto(planCard, filePane);
    moveInto(quoteChips, filePane);

    if (/\.stl$/i.test(f.name) && f.size > 0 && f.size <= 26214400) {
      var ready = new Promise(function (resolve) {
        var tries = 0;
        (function wait() {
          var shared = window.EmitRunSharedFile;
          if (shared && shared.file && shared.file.name === f.name && shared.result && shared.result.tris) {
            resolve({ rawTris: shared.result.tris, dims: shared.result.bounding_box_mm, min: null, max: null });
            return;
          }
          if (++tries > 40) {
            f.arrayBuffer().then(function (buf) { resolve(parseStl(buf)); }, function () { resolve({ rawTris: [] }); });
            return;
          }
          setTimeout(wait, 50);
        })();
      });
      ready.then(function (parsed) {
        if (seq !== fileSeq || buyerMode !== "file") return;
        if (!parsed.min && parsed.rawTris && parsed.rawTris.length) {
          var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
          parsed.rawTris.forEach(function (t) { t.forEach(function (p) { for (var k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); } }); });
          parsed.min = min; parsed.max = max;
          parsed.dims = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        }
        if (!parsed.rawTris.length) throw new Error("empty");
        if (window.EmitRunViewer3D) {
          var size = Math.max(parsed.dims[0], parsed.dims[1], parsed.dims[2]);
          if (!isFinite(size) || size <= 0) throw new Error("empty");
          var scale = 145 / size;
          var previewMesh = {
            rawTris: parsed.rawTris.map(function (t) { return t.map(function (q) { return [q[0] * scale, q[1] * scale, q[2] * scale]; }); }),
            min: parsed.min.map(function (n) { return n * scale; }),
            max: parsed.max.map(function (n) { return n * scale; }),
            dims: parsed.dims.map(function (n) { return n * scale; })
          };
          var v = window.EmitRunViewer3D.create(c, { cardPreview: true });
          if (v) { fileViewer = v; v.setShowOverhangs(false); v.setShowOpenEdges(false); v.setMesh(previewMesh); }
        }
      }).catch(function () {
        if (seq === fileSeq) stage.appendChild(make("p", "buyer-file-note", "A 3D preview isn't available for this file."));
      });
    } else {
      c.hidden = true;
      stage.appendChild(make("p", "buyer-file-note", "Your file is checked privately in your browser."));
    }
  }

  function showFileRequest() {
    var request = filePane.querySelector(".buyer-file-request");
    if (!request) {
      request = make("div", "buyer-file-request");
      var back = action("← Back to file", "pm-back", function () {
        request.hidden = true;
        Array.prototype.forEach.call(filePane.children, function (e) {
          if (e !== request) e.hidden = false;
        });
        result.scrollTop = 0;
      });
      request.appendChild(back);
      request.appendChild(make("p", "buyer-question", "Request this part"));
      filePane.appendChild(request);
    }
    moveInto(formBuyer, request);
    moveInto(intakeConfirm, request);
    formBuyer.classList.remove("hidden");
    Array.prototype.forEach.call(filePane.children, function (e) {
      if (e !== request) e.hidden = true;
    });
    request.hidden = false;
    result.scrollTop = 0;
    window.dispatchEvent(new Event("resize"));
  }

  window.EmitRunBuyerStage = {
    photo: function () { if (buyerMode !== "photo") openMode("photo"); },
    reopen: function () { sheetClosed = false; openMode("photo"); },
    takeFileRequest: function () {
      if (buyerMode !== "file" || !fileRequest) return false;
      return true;
    },
    fileRequest: function () {
      fileRequest = true;
      showFileRequest();
    }
  };

  // Restore the shared intake form when the user opens the original intake section.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-intake-tab]");
    if (a && buyerMode === "file" && formBuyer && filePane.contains(formBuyer)) {
      restoreFileElements();
      buyerMode = "";
      showVisual();
    }
  }, true);

  if (fileInput) fileInput.addEventListener("change", function () {
    var f = fileInput.files && fileInput.files[0];
    var fromHero = heroFileRequested;
    heroFileRequested = false;
    if (!f) return;
    if (fromHero) showFile(f);
  }, true);
  // Reset the hero flag if the user opens the lower upload controls or cancels the picker.
  ["browseBtn", "nonStlUploadBtn"].forEach(function (id) {
    var b = document.getElementById(id);
    if (b) b.addEventListener("click", function () { heroFileRequested = false; }, true);
  });
  if (fileInput) fileInput.addEventListener("cancel", function () { heroFileRequested = false; });

  hero.addEventListener("drop", function (e) {
    if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    var f = e.dataTransfer.files[0];
    if (!/\.(stl|3mf|step|stp)$/i.test(f.name) || !fileInput) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    hero.classList.remove("is-dropping");
    try {
      var transfer = new DataTransfer();
      transfer.items.add(f);
      fileInput.files = transfer.files;
      heroFileRequested = true;
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (err) {
      showFile(f);
    }
  }, true);

  filePane.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("#sendPlanBtn")) fileRequest = true;
  }, true);

  if (intakeConfirm && window.MutationObserver) {
    new MutationObserver(function () {
      if (buyerMode === "file" && filePane.contains(intakeConfirm) && !intakeConfirm.classList.contains("hidden")) {
        formBuyer.classList.add("hidden");
        result.scrollTop = 0;
      }
    }).observe(intakeConfirm, { attributes: true, attributeFilter: ["class"] });
  }

  var hadContent = false;
  function buyerChanged(mutations) {
    var content = !!(results && results.childNodes.length) || !!(buyerStatus && buyerStatus.textContent.trim());
    if (content) {
      var added = mutations && mutations.some(function (m) {
        return m.addedNodes && m.addedNodes.length && (m.target === results || m.target === buyerStatus);
      });
      if (buyerMode !== "photo" || !hadContent || (added && sheetClosed)) openMode("photo");
      else if (added && mutations.some(function (m) { return m.target === results; })) result.scrollTop = 0;
    }
    hadContent = content;
  }
  if (window.MutationObserver && results && buyerStatus) {
    var observer = new MutationObserver(buyerChanged);
    observer.observe(results, { childList: true });
    observer.observe(buyerStatus, { childList: true, characterData: true, subtree: true });
  }

  var dragY = null;
  sheetHead.addEventListener("pointerdown", function (e) {
    if (!visual.classList.contains("buyer-sheet-open") || e.target.closest("button")) return;
    dragY = e.clientY;
    sheetHead.setPointerCapture(e.pointerId);
  });
  sheetHead.addEventListener("pointermove", function (e) {
    if (dragY === null) return;
    visual.style.transform = "translateY(" + Math.max(0, e.clientY - dragY) + "px)";
  });
  function finishDrag(e) {
    if (dragY === null) return;
    var delta = e.clientY - dragY;
    dragY = null;
    visual.style.removeProperty("transform");
    if (delta > 70) closeSheet();
  }
  sheetHead.addEventListener("pointerup", finishDrag);
  sheetHead.addEventListener("pointercancel", function () {
    dragY = null;
    visual.style.removeProperty("transform");
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && visual.classList.contains("buyer-sheet-open")) {
      e.stopImmediatePropagation();
      closeSheet();
    }
  }, true);
  window.matchMedia("(min-width: 960px)").addEventListener("change", showVisual);
  function reopenRestoredSnap() {
    if (!results || !results.childNodes.length) return;
    if (!/snap=/.test(location.hash) && !sessionStorage.getItem("emitrun-snap")) return;
    sheetClosed = false;
    openMode("photo");
  }
  window.addEventListener("emitrun-snap-restored", reopenRestoredSnap);
  window.addEventListener("emitrun-snap-shown", showVisual);
  window.addEventListener("emitrun-snap-cleared", function () {
    sheetClosed = false;
    buyerMode = "";
    showVisual();
  });
  window.addEventListener("load", reopenRestoredSnap);
  showVisual();

  /* Keep the next section below the first desktop screen. */
  function fitFirstScreen() {
    if (desktop.matches) {
      var top = hero.getBoundingClientRect().top + window.scrollY;
      var height = Math.ceil(window.innerHeight - top);
      hero.style.minHeight = height + "px";
      var hs = getComputedStyle(hero);
      var available = height - parseFloat(hs.paddingTop) - parseFloat(hs.paddingBottom);
      hero.querySelector(".hero-layout").style.height = Math.max(460, available) + "px";
    } else {
      hero.style.minHeight = "";
      hero.style.removeProperty("min-height");
      hero.querySelector(".hero-layout").style.removeProperty("height");
    }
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
