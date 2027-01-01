(function () {
  var section = document.getElementById("makerSnap");
  var input = document.getElementById("makerSnapInput");
  if (!section || !input) return;
  var status = document.getElementById("makerSnapStatus");
  var results = document.getElementById("makerSnapResults");
  var selected = document.getElementById("makerSelectedPrinters");
  var current = 0;
  var cleanup = function () {};
  var preview = "";

  function say(t) { status.textContent = t || ""; status.classList.remove("printer-progress"); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function readData(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error("read")); };
      fr.readAsDataURL(blob);
    });
  }
  function shrink(file) {
    return readData(file).then(function (url) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          try {
            var scale = Math.min(1, 1024 / Math.max(img.width, img.height));
            var c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(img.width * scale));
            c.height = Math.max(1, Math.round(img.height * scale));
            var ctx = c.getContext("2d");
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(img, 0, 0, c.width, c.height);
            c.toBlob(function (b) {
              if (!b) return reject(new Error("resize"));
              readData(b).then(function (data) { resolve({ blob: b, url: data }); }, reject);
            }, "image/jpeg", 0.82);
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error("image")); };
        img.src = url;
      });
    });
  }

  var turnstileLoading = null;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (turnstileLoading) return turnstileLoading;
    turnstileLoading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = function () { window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")); };
      s.onerror = function () { s.remove(); reject(new Error("turnstile")); };
      document.head.appendChild(s);
    }).catch(function (e) { turnstileLoading = null; throw e; });
    return turnstileLoading;
  }

  function token(run) {
    return fetch("/api/printer-identify", { headers: { Accept: "application/json" }, cache: "no-store", signal: run.signal })
      .then(function (r) {
        if (!r.ok) throw new Error("config");
        return r.json();
      })
      .then(function (cfg) {
        if (!cfg.siteKey) return "";
        return loadTurnstile().then(function (ts) {
          return new Promise(function (resolve, reject) {
            if (run.done) return reject(new Error("cancelled"));
            var box = document.getElementById("makerSnapTurnstile");
            var id = null, finished = false;
            function finish(t) {
              if (finished) return;
              finished = true;
              clearTimeout(timer);
              remove();
              if (t) resolve(t); else reject(new Error("turnstile"));
            }
            function remove() {
              if (id !== null) { try { ts.remove(id); } catch (e) {} id = null; }
            }
            var timer = setTimeout(function () { finish(""); }, 20000);
            run.cancelCheck = function () { finish(""); };
            try {
              if (!desktopCard()) {
                var snap = section.querySelector(".hero-snap");
                if (snap && snap.nextElementSibling !== box) snap.insertAdjacentElement("afterend", box);
              }
              id = ts.render(box, {
                sitekey: cfg.siteKey, action: "photo_match", appearance: "interaction-only",
                theme: document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark",
                size: box.getBoundingClientRect().width > 0 && box.getBoundingClientRect().width < 300 ? "compact" : "normal",
                "before-interactive-callback": function () {
                  if (finished || run.done) return;
                  clearTimeout(timer);
                  timer = setTimeout(function () { finish(""); }, 90000);
                  if (run.interactive) run.interactive();
                  requestAnimationFrame(function () {
                    if (!finished && box.isConnected) box.scrollIntoView({ block: "center", behavior: "auto" });
                  });
                },
                callback: function (t) { finish(t); },
                "error-callback": function () { finish(""); return true; },
                "expired-callback": function () { finish(""); },
                "timeout-callback": function () { finish(""); }
              });
            } catch (e) { finish(""); }
          });
        });
      });
  }

  function specs(p) {
    var dl = el("dl", "printer-spec-list");
    var rows = [
      ["Build volume", p.build ? p.build.join(" × ") + " mm" : "Depends on the printer"],
      ["Process", p.kind === "resin" ? "Resin" : "FDM"],
      ["Materials", (p.materials || []).join(", ")]
    ];
    if (p.multicolor) rows.push(["Multi-colour", p.multicolor]);
    if (p.enclosed) rows.push(["Enclosure", "Enclosed"]);
    rows.forEach(function (r) {
      dl.appendChild(el("dt", "", r[0]));
      dl.appendChild(el("dd", "", r[1]));
    });
    return dl;
  }
  function photo(cls) {
    var img = el("img", cls);
    img.src = preview;
    img.alt = "Your printer photo";
    return img;
  }
  function button(label, cls, fn) {
    var b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function listLink(label) {
    var a = el("a", "btn-ghost", label || "Pick it from a list");
    a.href = "/printers";
    return bindPicker(a);
  }

  function addPrinter(printer) {
    if (!selected || !printer || !printer.id) return;
    var existing = Array.prototype.filter.call(selected.querySelectorAll('input[name="printers"]'), function (x) { return x.value === printer.id; })[0];
    if (!existing) {
      if (selected.querySelectorAll('input[name="printers"]').length >= 18) return;
      var item = el("div", "maker-selected-printer");
      var label = el("label");
      var box = el("input");
      box.type = "checkbox";
      box.name = "printers";
      box.value = printer.id;
      box.checked = true;
      label.appendChild(box);
      label.appendChild(el("strong", "", printer.label || ((printer.brand || "") + " " + (printer.model || ""))));
      item.appendChild(label);
      var bits = [];
      if (printer.build) bits.push("Build volume " + printer.build.join(" × ") + " mm");
      if (printer.materials && printer.materials.length) bits.push(printer.materials.join(", "));
      item.appendChild(el("p", "field-help", bits.join(" · ")));
      selected.appendChild(item);
    } else existing.checked = true;
    var mats = document.getElementById("makerMaterials");
    if (mats && printer.materials) {
      var have = mats.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
      printer.materials.forEach(function (m) { if (have.indexOf(m) < 0) have.push(m); });
      var joined = have.join(", ");
      if (joined.length <= 200) mats.value = joined;
    }
    var cat = document.querySelector('input[name="categories"][value^="Home 3D Printer"]');
    if (cat) cat.checked = true;
  }

  function openMaker(printer) {
    addPrinter(printer);
    var tab = document.getElementById("tabMaker");
    if (tab) tab.click();
    var field = document.getElementById("makerPrinters");
    if (field) field.scrollIntoView({ block: "center", behavior: "auto" });
    var region = document.getElementById("makerRegion");
    if (region) region.focus({ preventScroll: true });
  }

  var shownPrinter = null, shownManual = false;
  var catalogPromise = null;
  function catalog() {
    if (!catalogPromise) catalogPromise = fetch("/data/parts.json").then(function (r) {
      if (!r.ok) throw new Error("catalog");
      return r.json();
    }).catch(function () { catalogPromise = null; return null; });
    return catalogPromise;
  }
  function partSize(p) {
    var d = p.dimensions_mm || p.size_mm || p.dimensions || p.dims;
    if (d && !Array.isArray(d)) d = [d.x || d.width, d.y || d.depth || d.length, d.z || d.height];
    if (!Array.isArray(d) || d.length !== 3) return null;
    d = d.map(Number);
    return d.every(function (v) { return v > 0 && isFinite(v); }) ? d : null;
  }
  function catalogPercentage(data, printer) {
    var parts = data && data.parts, b = printer.build;
    if (!Array.isArray(parts) || !parts.length || !Array.isArray(b) || b.length !== 3) return null;
    var sizes = parts.map(partSize);
    if (sizes.some(function (d) { return !d; })) return null;
    var count = sizes.filter(function (d) {
      return d[2] <= b[2] && ((d[0] <= b[0] && d[1] <= b[1]) || (d[1] <= b[0] && d[0] <= b[1]));
    }).length;
    return Math.round(100 * count / parts.length);
  }

  function showVolume(printer, manual) {
    shownPrinter = printer;
    shownManual = manual;
    results.innerHTML = "";
    say(manual ? "Printer selected." : "Found your printer. Please confirm it.");
    var card = el("div", "pm-card printer-reveal printer-volume-result");
    var scene = el("div", "pv-scene");
    var canvas = el("canvas", "pv-canvas");
    var hasBuild = Array.isArray(printer.build) && printer.build.length === 3 && printer.build.every(function (v) { return Number(v) > 0; });
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", hasBuild ? "3D model of " + printer.label + ", build volume " + printer.build.join(" × ") + " mm. Drag or use the left and right arrow keys to rotate." : "Build volume not listed");
    scene.appendChild(canvas);
    if (!hasBuild) scene.appendChild(el("p", "pv-empty", "Build volume depends on the printer."));
    if (preview) scene.appendChild(photo("pv-photo"));
    if (hasBuild) {
      var credit = el("p", "pv-credit");
      var source = el("a", "", "Screw organizer drawer by Ivan Marchand");
      source.href = "https://github.com/ivan-marchand/parametric-screw-organizer";
      source.target = "_blank"; source.rel = "noopener";
      var licence = el("a", "", "CC BY 4.0");
      licence.href = "https://creativecommons.org/licenses/by/4.0/";
      licence.target = "_blank"; licence.rel = "noopener";
      credit.appendChild(source);
      credit.appendChild(document.createTextNode(" · "));
      credit.appendChild(licence);
      scene.appendChild(credit);
    }
    card.appendChild(scene);

    var details = el("div", "pv-details");
    var head = el("div", "pv-head");
    head.appendChild(el("p", "pv-title", printer.label));
    head.appendChild(el("span", "pv-label", manual ? "Your pick" : "Looks like"));
    details.appendChild(head);
    var chips = el("div", "pv-chips");
    var values = [hasBuild ? printer.build.join(" × ") + " mm" : "Build volume varies", printer.kind === "resin" ? "Resin" : "FDM"].concat(printer.materials || []);
    values.filter(function (v, i) { return v && values.indexOf(v) === i; }).forEach(function (v) { chips.appendChild(el("span", "pv-chip", v)); });
    details.appendChild(chips);
    if (printer.verified === false) details.appendChild(el("p", "pv-note", "These specs are not yet confirmed. Please check them."));
    var fit = el("p", "pv-note");
    fit.hidden = true;
    details.appendChild(fit);
    var compare = el("p", "pv-note", "");
    compare.hidden = true;
    details.appendChild(compare);
    var ok = el("div", "printer-actions pv-actions");
    ok.appendChild(button("Join as a maker", "btn-primary", function () { openMaker(printer); }));
    ok.appendChild(listLink("Not this one? Pick it"));
    details.appendChild(ok);
    card.appendChild(details);
    results.appendChild(card);
    if (hasBuild && window.EmitRunPrinterVolume) window.EmitRunPrinterVolume.create(canvas, printer);
    if (hasBuild && window.EmitRunPrinterVolume && window.EmitRunPrinterVolume.fitScale) {
      var scale = window.EmitRunPrinterVolume.fitScale(window.EmitRunPrinterVolume.sample, printer.build);
      if (scale < 0.999) {
        compare.textContent = "The sample drawer is shown scaled down so it fits this printer.";
        compare.hidden = false;
      }
    }
    if (hasBuild) catalog().then(function (data) {
      var pct = catalogPercentage(data, printer);
      if (pct !== null) {
        fit.textContent = "Fits about " + pct + "% of parts in our catalog";
        fit.hidden = false;
      }
    });
  }

  function picker() {
    cleanup();
    current++;
    var previous = results.querySelector(".printer-volume-result") ? shownPrinter : null;
    var previousManual = shownManual;
    results.innerHTML = "";
    say("");
    var card = el("div", "pm-card printer-reveal pv-picker");
    var label = el("label", "pv-title", "Pick your printer");
    label.htmlFor = "pvPrinterSelect";
    card.appendChild(label);
    var select = el("select", "pv-select");
    select.id = "pvPrinterSelect";
    var first = el("option", "", "Loading printers…");
    first.value = "";
    select.appendChild(first);
    select.disabled = true;
    card.appendChild(select);
    var all = el("a", "hero-text-link", "See the full printer list");
    all.href = "/printers";
    var actions = el("div", "printer-actions");
    actions.appendChild(button(previous ? "Back" : "Cancel", "btn-ghost", function () {
      if (previous) showVolume(previous, previousManual);
      else { results.innerHTML = ""; say(""); }
    }));
    card.appendChild(actions);
    card.appendChild(all);
    results.appendChild(card);
    var number = current;
    var printers = [];
    fetch("/printers.json").then(function (r) {
      if (!r.ok) throw new Error("catalog");
      return r.json();
    }).then(function (data) {
      if (number !== current || !card.isConnected) return;
      printers = data.printers || [];
      first.textContent = "Choose a printer";
      printers.forEach(function (p) {
        var option = el("option", "", p.label);
        option.value = p.id;
        select.appendChild(option);
      });
      select.disabled = false;
      select.focus({ preventScroll: true });
    }).catch(function () {
      if (number !== current || !card.isConnected) return;
      first.textContent = "Printer list unavailable";
      say("Open the full printer list to choose your printer.");
    });
    select.addEventListener("change", function () {
      var p = printers.filter(function (x) { return x.id === select.value; })[0];
      if (p) showVolume(p, true);
    });
  }
  function bindPicker(link) {
    if (!link) return link;
    link.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      picker();
    });
    return link;
  }

  function show(data, retry) {
    results.innerHTML = "";
    if (!data || !data.ok) {
      fail((data && (data.message || data.error)) || "Printer photo check is not available right now.", retry);
      return;
    }
    var card = el("div", "pm-card printer-reveal");
    if (data.status === "not_printer") {
      say("");
      card.appendChild(el("p", "pm-final-title", "This doesn't look like a 3D printer"));
      card.appendChild(el("p", "pm-card-model", "No problem. Try another photo of your printer, or pick it from the list."));
      var actions = el("div", "printer-actions");
      actions.appendChild(button("Try another photo", "btn-primary", function () { input.click(); }));
      actions.appendChild(listLink());
      card.appendChild(actions);
    } else if (data.status === "match" && data.match) {
      showVolume(data.match, false);
      return;
    } else {
      say("We weren't sure. Pick the closest model.");
      card.appendChild(el("p", "pm-final-title", "Which printer is it?"));
      var choices = (data.choices || []).slice(0, 3);
      var chosen = choices[0] || null;
      choices.forEach(function (p, i) {
        var label = el("label", "printer-choice");
        var radio = el("input");
        radio.type = "radio";
        radio.name = "printerChoice";
        radio.checked = i === 0;
        radio.addEventListener("change", function () { chosen = p; });
        radio.addEventListener("click", function () { showVolume(p, true); });
        label.appendChild(radio);
        var body = el("div");
        body.appendChild(el("strong", "", p.label));
        body.appendChild(specs(p));
        if (p.verified === false) body.appendChild(el("p", "pm-hint", "Specs not yet confirmed"));
        label.appendChild(body);
        card.appendChild(label);
      });
      var opts = el("div", "printer-actions");
      if (chosen) opts.appendChild(button("Confirm selected printer", "btn-primary", function () { openMaker(chosen); }));
      opts.appendChild(listLink("Pick it myself"));
      card.appendChild(opts);
    }
    if (desktopCard()) {
      if (preview && data.status !== "not_printer") {
        var oldThumb = card.querySelector(".pm-thumb");
        if (oldThumb) oldThumb.remove();
        card.insertBefore(resultFrame(), card.firstChild);
      }
      if (data.status === "match" && data.match) {
        var confirmButton = card.querySelector(".printer-actions .btn-primary");
        if (confirmButton) confirmButton.textContent = "Join as a maker";
      } else if (data.status === "not_printer") {
        var join = el("a", "btn-ghost", "Join as a maker");
        join.href = "#intake-maker";
        join.addEventListener("click", function (e) { e.preventDefault(); openMaker(null); });
        card.querySelector(".printer-actions").appendChild(join);
      } else {
        var uncertain = card.querySelector(".printer-actions .btn-primary");
        if (uncertain) uncertain.textContent = "Join as a maker";
      }
    }
    results.appendChild(card);
  }

  function desktopCard() {
    return !!document.getElementById("heroVisualMaker") && window.matchMedia("(min-width: 960px)").matches;
  }
  function resultFrame() {
    var frame = el("div", "printer-scan-frame printer-result-frame");
    frame.appendChild(photo(""));
    ["tl", "tr", "bl", "br"].forEach(function (c) {
      var corner = el("span", "printer-corner " + c);
      corner.setAttribute("aria-hidden", "true");
      frame.appendChild(corner);
    });
    return frame;
  }

  function fail(message, retry) {
    results.innerHTML = "";
    say("");
    var card = el("div", "pm-card printer-reveal");
    card.appendChild(el("p", "pm-final-title", message));
    card.appendChild(el("p", "pm-card-model", "You can try again or pick your printer from the list."));
    var actions = el("div", "printer-actions");
    actions.appendChild(button("Try again", "btn-primary", retry));
    actions.appendChild(listLink());
    card.appendChild(actions);
    results.appendChild(card);
  }

  function scan() {
    results.innerHTML = "";
    var photoImg = preview ? photo("") : null;
    var wrap = window.EmitRunScan(photoImg ? photoImg.src : null, ["Finding the brand…", "Reading the model…", "Matching specs…"], "Your printer photo");
    var frame = wrap.querySelector(".printer-scan-frame");
    var steps = wrap.querySelector(".pm-steps");
    results.appendChild(wrap);
    var index = 0;
    var interval = setInterval(function () {
      if (index >= 2) { clearInterval(interval); return; }
      index++;
      Array.prototype.forEach.call(steps.children, function (li, i) {
        li.className = i < index ? "is-done" : i === index ? "is-active" : "";
      });
      say(steps.children[index].textContent);
      status.classList.add("printer-progress");
    }, 1200);
    say("Finding the brand…");
    status.classList.add("printer-progress");
    return function () { clearInterval(interval); };
  }

  function start(file) {
    cleanup();
    var number = ++current;
    var controller = new AbortController();
    var run = { done: false, signal: controller.signal, cancelCheck: null };
    var began = Date.now();
    preview = "";
    var stop = scan();
    var revealTimer = null;
    function end() {
      run.done = true;
      stop();
      clearTimeout(timeout);
      clearTimeout(revealTimer);
      if (run.cancelCheck) { run.cancelCheck(); run.cancelCheck = null; }
    }
    cleanup = function () { end(); controller.abort(); };
    function retry() { start(file); }
    var timeout;
    function deadline(ms) {
      clearTimeout(timeout);
      timeout = setTimeout(function () {
        if (run.done || number !== current) return;
        end();
        controller.abort();
        fail("Checking your printer photo took too long.", retry);
      }, ms);
    }
    deadline(35000);
    run.interactive = function () {
      stop();
      say("Complete the security check to continue.");
      deadline(95000);
    };

    shrink(file).then(function (prepared) {
      if (run.done || number !== current) throw new Error("cancelled");
      preview = prepared.url;
      var frame = results.querySelector(".printer-scan-frame");
      if (frame) frame.insertBefore(photo(""), frame.firstChild);
      return token(run).then(function (t) {
        run.cancelCheck = null;
        run.interactive = null;
        if (run.done || number !== current) throw new Error("cancelled");
        deadline(30000);
        var fd = new FormData();
        fd.append("photo", prepared.blob, "printer.jpg");
        if (t) fd.append("cf-turnstile-response", t);
        return fetch("/api/printer-identify", { method: "POST", body: fd, signal: run.signal });
      });
    }).then(function (r) {
      return r.json();
    }).then(function (data) {
      if (run.done || number !== current) return;
      var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var wait = reduced ? 0 : Math.max(0, 600 - (Date.now() - began));
      revealTimer = setTimeout(function () {
        if (run.done || number !== current) return;
        end();
        show(data, retry);
        if (!desktopCard() && results.isConnected) {
          var shown = results.getBoundingClientRect();
          if (shown.top < 0 || shown.top > window.innerHeight - 240) results.scrollIntoView({ block: "start", behavior: "auto" });
        }
      }, wait);
    }).catch(function (e) {
      if (run.done || number !== current) return;
      end();
      var code = e && e.message;
      var message = code === "turnstile" ? "We couldn't complete the security check." :
        code === "image" || code === "read" || code === "resize" ? "We couldn't read that photo." :
        "Printer photo check is not available right now.";
      fail(message, retry);
    });
  }

  bindPicker(document.getElementById("makerPickList"));
  bindPicker(document.getElementById("makerIdlePick"));
  bindPicker(document.getElementById("makerIdlePickMobile"));

  var idleStarted = false;
  function startIdle() {
    if (idleStarted || !window.EmitRunPrinterVolume || !window.EmitRunPrinterVolume.createIdle) return;
    var desktopIdle = document.getElementById("makerIdleCanvas");
    var mobileIdle = document.getElementById("makerIdleCanvasMobile");
    var mobileWrap = document.getElementById("makerIdleMobile");
    if (desktopIdle) window.EmitRunPrinterVolume.createIdle(desktopIdle);
    if (mobileIdle) window.EmitRunPrinterVolume.createIdle(mobileIdle);
    idleStarted = true;
    function syncMobileIdle() {
      if (!mobileWrap) return;
      var picked = results && results.childNodes.length > 0;
      mobileWrap.hidden = picked;
    }
    syncMobileIdle();
    if (results && window.MutationObserver) new MutationObserver(syncMobileIdle).observe(results, { childList: true });
  }
  var makerTab = document.getElementById("sideMaker");
  function tapToSnap(canvas) {
    if (!canvas) return;
    var start = null;
    canvas.addEventListener("pointerdown", function (e) { start = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener("pointerup", function (e) {
      if (!start) return;
      var moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      start = null;
      if (moved < 8) {
        var input = document.getElementById("makerSnapInput");
        if (input) input.click();
      }
    });
  }
  tapToSnap(document.getElementById("makerIdleCanvas"));
  tapToSnap(document.getElementById("makerIdleCanvasMobile"));
  var partDrop = document.getElementById("heroPartDrop");
  if (partDrop) partDrop.addEventListener("click", function () {
    var drop = document.getElementById("heroDropFile");
    if (drop) drop.click();
  });
  if (makerTab) makerTab.addEventListener("click", startIdle);
  if (location.search.indexOf("side=maker") >= 0 || /^#(maker|makersnap)$/i.test(location.hash)) startIdle();

  input.addEventListener("change", function () {
    var file = input.files && input.files[0];
    input.value = "";
    if (file) start(file);
  });

  var form = document.getElementById("formMaker");
  if (form && selected) form.addEventListener("reset", function () {
    setTimeout(function () { selected.innerHTML = ""; }, 0);
  });
  var params = new URLSearchParams(location.search);
  var ids = params.getAll("printer").slice(0, 18);
  if (ids.length) {
    fetch("/printers.json").then(function (r) {
      if (!r.ok) throw new Error("catalog");
      return r.json();
    }).then(function (data) {
      var found = (data.printers || []).filter(function (p) { return ids.indexOf(p.id) >= 0; });
      found.forEach(addPrinter);
      if (found.length) openMaker(null);
    }).catch(function () {
      if (selected) selected.appendChild(el("p", "field-help", "We couldn't load your selection. Type your printer model below or open the printer list again."));
    });
  }
  if (location.hash === "#makers") location.replace("/printers#makers");
})();
