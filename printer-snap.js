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
              id = ts.render(box, {
                sitekey: cfg.siteKey, action: "photo_match", appearance: "interaction-only",
                size: window.innerWidth < 400 ? "compact" : "flexible",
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
    return a;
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
      say("Found your printer. Please confirm it.");
      var head = el("div", "pm-result-head");
      if (preview) head.appendChild(photo("pm-thumb pm-thumb-sm"));
      head.appendChild(el("p", "pm-final-title", "Looks like " + data.match.label));
      card.appendChild(head);
      card.appendChild(specs(data.match));
      if (data.match.verified === false) card.appendChild(el("p", "pm-hint", "These specs are not yet confirmed. Please check them."));
      card.appendChild(el("p", "pm-card-model", "Confirm this printer, then add your postal code and email."));
      var ok = el("div", "printer-actions");
      ok.appendChild(button("Confirm this printer", "btn-primary", function () { openMaker(data.match); }));
      ok.appendChild(listLink("Pick it myself"));
      card.appendChild(ok);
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
        join.href = "#intake?tab=maker";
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
    var wrap = el("div", "printer-scan");
    var frame = el("div", "printer-scan-frame");
    if (preview) frame.appendChild(photo(""));
    var line = el("div", "printer-scan-line");
    line.setAttribute("aria-hidden", "true");
    frame.appendChild(line);
    ["tl", "tr", "bl", "br"].forEach(function (c) {
      var corner = el("span", "printer-corner " + c);
      corner.setAttribute("aria-hidden", "true");
      frame.appendChild(corner);
    });
    wrap.appendChild(frame);
    var steps = el("ol", "pm-steps");
    ["Finding the brand…", "Reading the model…", "Matching specs…"].forEach(function (t, i) {
      steps.appendChild(el("li", i === 0 ? "is-active" : "", t));
    });
    wrap.appendChild(steps);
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
    var timeout = setTimeout(function () {
      if (run.done || number !== current) return;
      end();
      controller.abort();
      fail("Checking your printer photo took too long.", retry);
    }, 35000);

    shrink(file).then(function (prepared) {
      if (run.done || number !== current) throw new Error("cancelled");
      preview = prepared.url;
      var frame = results.querySelector(".printer-scan-frame");
      if (frame) frame.insertBefore(photo(""), frame.firstChild);
      return token(run).then(function (t) {
        run.cancelCheck = null;
        if (run.done || number !== current) throw new Error("cancelled");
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
