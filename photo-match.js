/* Homepage photo banner: snap or pick a photo, shrink it, show matching parts, then request a nearby maker in one step. */
(function () {
  var box = document.getElementById("photoMatch");
  if (!box) return;
  var input = document.getElementById("photoMatchInput");
  var status = document.getElementById("photoMatchStatus");
  var results = document.getElementById("photoMatchResults");
  var email = document.getElementById("photoMatchEmail");
  var tsBox = document.getElementById("photoMatchTurnstile");
  var siteKey = null;
  var photoBlob = null, photoUrl = null, lastData = null, geoArea = "", geoLoaded = false;
  function loadGeo() {
    if (geoLoaded) return Promise.resolve(geoArea);
    geoLoaded = true;
    return fetch("/api/geo", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (d) { if (d && d.area) geoArea = d.area; return geoArea; })
      .catch(function () { return ""; });
  }

  function say(text) { status.textContent = text; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fallback(msg) {
    results.innerHTML = "";
    say(msg || "Photo matching is not available right now.");
    var p = el("p");
    var a = el("a", "btn-primary", "Type what's broken");
    a.href = "/parts/search";
    p.appendChild(a);
    results.appendChild(p);
  }

  // data: URLs are used instead of blob: URLs because the site security policy (img-src) allows data: but not blob:.
  function dataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error("read")); };
      fr.readAsDataURL(blob);
    });
  }

  function shrink(file) {
    return dataUrl(file).then(function (url) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          try {
            var max = 1024;
            var scale = Math.min(1, max / Math.max(img.width, img.height));
            var c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(img.width * scale));
            c.height = Math.max(1, Math.round(img.height * scale));
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            c.toBlob(function (b) { b ? resolve(b) : reject(new Error("resize")); }, "image/jpeg", 0.82);
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error("image")); };
        img.src = url;
      });
    });
  }

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = function () { window.turnstile ? resolve(window.turnstile) : reject(new Error("ts")); };
      s.onerror = function () { reject(new Error("ts")); };
      document.head.appendChild(s);
    });
  }

  // Renders an interaction-only Turnstile widget in the given box and resolves with a token (or "").
  function widgetToken(key, action, target) {
    return loadTurnstile().then(function (ts) {
      return new Promise(function (resolve) {
        var id = null, done = false;
        function finish(t) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (id !== null) { try { ts.remove(id); } catch (e) {} }
          resolve(t || "");
        }
        var timer = setTimeout(function () { finish(""); }, 30000);
        try {
          id = ts.render(target, {
            sitekey: key, action: action, appearance: "interaction-only",
            size: window.innerWidth < 400 ? "compact" : "flexible",
            callback: function (t) { finish(t); },
            "error-callback": function () { finish(""); return true; },
            "expired-callback": function () { finish(""); }
          });
        } catch (e) { finish(""); }
      });
    });
  }

  function token() {
    var cfg = siteKey !== null ? Promise.resolve(siteKey) : fetch("/api/photo-match", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (c) { siteKey = (c && c.siteKey) || ""; return siteKey; });
    return cfg.then(function (key) {
      if (!key) return "";
      return widgetToken(key, "photo_match", tsBox);
    }).catch(function () { return ""; });
  }

  function uploadToken() {
    return fetch("/api/intake-upload-check", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (cfg) {
        if (!cfg || !cfg.required || !cfg.siteKey) return "";
        var target = document.getElementById("pmReqTurnstile") || tsBox;
        return widgetToken(cfg.siteKey, "intake_upload", target);
      }).catch(function () { return ""; });
  }

  /* Shared scanning component for buyer photos, descriptions and printer photos. */
  function scanComponent(src, labels, alt, text) {
    var wrap = el("div", "printer-scan");
    var frame = el("div", "printer-scan-frame");
    if (src) {
      var img = el("img");
      img.src = src; img.alt = alt || "Your photo";
      frame.appendChild(img);
    } else if (text != null) {
      frame.appendChild(el("p", "scan-description", text || "Searching…"));
    }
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
    labels.forEach(function (t, i) { steps.appendChild(el("li", i === 0 ? "is-active" : "", t)); });
    wrap.appendChild(steps);
    return wrap;
  }
  function scanning() {
    results.innerHTML = "";
    say("Looking at your part…");
    var wrap = scanComponent(photoUrl, ["Looking at your part…"], "Your photo");
    var steps = wrap.querySelector(".pm-steps");
    if (steps) steps.hidden = true;
    results.appendChild(wrap);
    var labels = ["Looking at your part…", "Searching the catalog…", "Choosing the best matches…"];
    var index = 0;
    var interval = setInterval(function () {
      if (!wrap.isConnected || index >= labels.length - 1) { clearInterval(interval); return; }
      index++;
      say(labels[index]);
    }, 700);
    return interval;
  }
  window.EmitRunScan = scanComponent;

  var matchIndex = 0, searchSequence = 0;
  function smallButton(label, cls, fn) {
    var b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function partIcon(m) {
    var ns = "http://www.w3.org/2000/svg";
    var text = String((m && (m.slug || "")) + " " + (m && m.title || "")).toLowerCase();
    var paths, kind = "";
    function has(words) { return words.some(function (w) { return text.indexOf(w) >= 0; }); }
    if (has(["knob", "dial", "button"])) {
      kind = "knob";
      paths = ["M20 32a12 12 0 1 0 24 0a12 12 0 1 0-24 0", "M32 23v9", "M12 32a20 20 0 1 0 40 0a20 20 0 1 0-40 0", "M32 5v4", "M56 32h4", "M4 32h4", "M32 56v4"];
    } else if (has(["wheel", "gear", "roller"])) {
      paths = ["M24 32a8 8 0 1 0 16 0a8 8 0 1 0-16 0", "M28 6h8l3 9 9-3 6 6-3 9 8 3v8l-8 3 3 9-6 6-9-3-3 8h-8l-3-8-9 3-6-6 3-9-8-3v-8l8-3-3-9 6-6 9 3z"];
    } else if (has(["cable", "cord", "charger", "usb"])) {
      paths = ["M20 8h24v16H20z", "M25 8V3", "M39 8V3", "M16 24h32v10H16z", "M32 34v10c0 16 20 16 20 0"];
    } else if (has(["clip", "bracket", "hook", "hinge", "latch"])) {
      paths = ["M14 12h14v28h22v14H14z", "M20 12V8h20", "M40 20h12v12", "M22 46h2", "M40 46h2"];
    } else if (has(["battery", "cover", "cap", "lid"])) {
      paths = ["M20 14h24v5h5v39H15V19h5z", "M26 9h12v5", "M24 37h16", "M32 29v16"];
    } else if (has(["comb", "brush"])) {
      paths = ["M10 16h44v14H10z", "M14 30v20", "M23 30v20", "M32 30v20", "M41 30v20", "M50 30v20"];
    } else {
      paths = ["M32 8l22 12v24L32 56 10 44V20z", "M10 20l22 12 22-12", "M32 32v24"];
    }
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 64 64");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "buyer-part-icon");
    paths.forEach(function (d) {
      var path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function localAsset(url) {
    if (typeof url !== "string" || !url) return "";
    if (url.indexOf("data:image/") === 0) return url;
    try {
      var u = new URL(url, location.origin);
      return u.origin === location.origin ? u.href : "";
    } catch (e) { return ""; }
  }

  var previews = [];
  function releaseViewers(container) {
    previews.slice().forEach(function (v) {
      if (container === v.visual || container.contains(v.visual)) v.release();
    });
  }
  window.EmitRunReleasePartPreviews = releaseViewers;
  if (window.MutationObserver && results) {
    new MutationObserver(function () {
      previews.slice().forEach(function (v) {
        if (v.visual.isConnected) v.seen = true;
        else if (v.seen) v.release();
      });
    }).observe(results, { childList: true, subtree: true });
  }

  var modelCache = {};
  function matchModel(m) {
    if (m.licence === "home-print-only") return "";
    if (m.mesh && m.mesh.rawTris && m.mesh.rawTris.length) return m.mesh;
    if (m.userStl && typeof m.userStl.arrayBuffer === "function") return m.userStl;
    var candidates = [m.stl, typeof m.userStl === "string" ? m.userStl : "", m.model && m.model.stl];
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i];
      if (typeof candidate !== "string" || !candidate || candidate.indexOf("data:") === 0) continue;
      var local = localAsset(candidate);
      if (local) return local;
    }
    var text = (String(m.title || "") + " " + String(m.slug || "") + " " + String(m.model && m.model.title || "")).toLowerCase().replace(/[-_]/g, " ");
    if (text.indexOf("screw organizer") >= 0 || text.indexOf("screw organiser") >= 0) {
      return location.origin + "/demo-models/" + (text.indexOf("cabinet") >= 0 ? "screw-organizer-cabinet-3-bay.stl" : "screw-organizer-drawer-m3.stl");
    }
    return "";
  }
  function licenceAllowsMesh(m) {
    if (!m) return false;
    if (m.mesh_url) return true;
    if (m.licence === "home-print-only") return false;
    var license = String(m.model && m.model.license || m.license || "");
    if (/\bnd\b|no-?deriv/i.test(license)) return false;
    return !license || /cc0|cc by|public domain|mit/i.test(license);
  }
  function decodeGlb(buf) {
    var bytes = new Uint8Array(buf), dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("glb");
    var jsonLen = dv.getUint32(12, true);
    var json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)));
    var acc = json.accessors[0], view = json.bufferViews[acc.bufferView];
    var start = 20 + jsonLen + 8 + (view.byteOffset || 0);
    var floats = new Float32Array(buf, start, acc.count * 3);
    var tris = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (var i = 0; i < acc.count; i += 3) {
      var t = [];
      for (var k = 0; k < 3; k++) {
        var p = [floats[(i + k) * 3], floats[(i + k) * 3 + 1], floats[(i + k) * 3 + 2]];
        t.push(p);
        for (var a = 0; a < 3; a++) { if (p[a] < min[a]) min[a] = p[a]; if (p[a] > max[a]) max[a] = p[a]; }
      }
      tris.push(t);
    }
    return { rawTris: tris, min: min, max: max, dims: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
  }
  function normalizedPreview(parsed) {
    if (!parsed || !parsed.rawTris || !parsed.rawTris.length) throw new Error("model");
    var oriented = window.EmitRunMeshOrient ? window.EmitRunMeshOrient.orientMesh(parsed) : parsed;
    if (!oriented || !oriented.rawTris || !oriented.rawTris.length) throw new Error("model");
    return oriented;
  }
  function parsePreview(buf) {
    var bytes = new Uint8Array(buf);
    if (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) return decodeGlb(buf);
    return normalizedPreview(window.EmitRunParseStl && window.EmitRunParseStl(buf));
  }
  function loadPreview(source) {
    if (source && source.rawTris) return Promise.resolve().then(function () { return source.dims ? source : normalizedPreview(source); });
    if (typeof source !== "string") return source.arrayBuffer().then(parsePreview);
    if (!modelCache[source]) {
      modelCache[source] = fetch(source).then(function (res) {
        if (!res.ok) throw new Error("model");
        return res.arrayBuffer();
      }).then(parsePreview).catch(function (e) { delete modelCache[source]; throw e; });
    }
    return modelCache[source];
  }

  function photoCrop(m) {
    var wrap = el("div", "buyer-photo-crop");
    if (!photoUrl) return wrap;
    var img = el("img", "buyer-match-photo");
    img.src = photoUrl;
    img.alt = "Your photo";
    wrap.appendChild(img);
    var box = m && m.box;
    if (box) {
      var mark = el("span", "buyer-photo-box");
      mark.style.left = (box.x * 100) + "%";
      mark.style.top = (box.y * 100) + "%";
      mark.style.width = (box.w * 100) + "%";
      mark.style.height = (box.h * 100) + "%";
      wrap.appendChild(mark);
    }
    return wrap;
  }

  function heldMeshUrl(m) {
    var url = m && m.mesh_url ? String(m.mesh_url) : "";
    if (!url || /[?&]draft=block(?:&|$)/.test(url) || /printables\.com|thingiverse\.com/i.test(url)) return "";
    try {
      var parsed = new URL(url, location.origin);
      if (parsed.origin !== location.origin) return "";
      if (parsed.pathname === "/api/part-mesh" || parsed.pathname === "/api/ai-design" || parsed.pathname === "/api/job-model" || parsed.pathname.indexOf("/api/job") === 0) {
        return parsed.pathname + parsed.search;
      }
    } catch (e) {}
    return "";
  }
  function partVisual(m) {
    var visual = el("div", "buyer-match-visual");
    var disposed = false, frame = 0, viewer = null;
    var meshUrl = heldMeshUrl(m);
    var source = meshUrl;
    var entry = { visual: visual, seen: false, release: release };
    previews.push(entry);
    function release() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      if (viewer) viewer.dispose();
      viewer = null;
      previews = previews.filter(function (v) { return v !== entry; });
    }
    function showFallback() {
      visual.innerHTML = "";
      if (m && m.slug === "ai-design" && !m.mesh_url) {
        visual.dataset.preview = "shimmer";
        visual.appendChild(el("div", "ai-shimmer"));
        return;
      }
      visual.dataset.preview = "photo";
      var thumbUrl = m && (m.thumbnail || (m.model && m.model.thumbnail));
      if (!thumbUrl && m && (m.slug === "no-exact-file" || m.preview === "none" || (m.made_for_you && !m.mesh_url))) {
        visual.dataset.preview = "none";
        visual.appendChild(el("p", "snap-no-file", "No exact file yet"));
        return;
      }
      if (thumbUrl) {
        var img = el("img", "buyer-source-thumb");
        img.src = String(thumbUrl).indexOf("/api/part-thumb") === 0 ? thumbUrl : "/api/part-thumb?u=" + encodeURIComponent(thumbUrl);
        img.alt = (m.model && m.model.title) || m.title || "Part image";
        img.addEventListener("error", function () {
          visual.innerHTML = "";
          if (photoUrl) visual.appendChild(photoCrop(m));
          else {
            visual.dataset.preview = "none";
            visual.appendChild(el("p", "snap-no-file", "No exact file yet"));
          }
        });
        visual.appendChild(img);
        var credit = el("span", "buyer-preview-credit", "Image from " + ((m.model && m.model.source) || "the source"));
        visual.appendChild(credit);
        return;
      }
      if (photoUrl) visual.appendChild(photoCrop(m));
      else {
        visual.dataset.preview = "none";
        visual.appendChild(el("p", "snap-no-file", "No exact file yet"));
      }
    }
    var viewMode = "photo";
    var photoLayer = null;
    function setView(next) {
      viewMode = next;
      visual.dataset.view = next;
      if (photoLayer) photoLayer.classList.toggle("is-out", next === "3d");
      var canvas = visual.querySelector("canvas");
      if (canvas) canvas.classList.toggle("is-in", next === "3d");
      Array.prototype.forEach.call(visual.querySelectorAll(".snap-view-pill button"), function (btn) {
        btn.setAttribute("aria-pressed", btn.dataset.view === next ? "true" : "false");
        btn.classList.toggle("is-on", btn.dataset.view === next);
      });
    }
    function addPill() {
      if (visual.querySelector(".snap-view-pill")) return;
      var pill = el("div", "snap-view-pill");
      pill.setAttribute("role", "group");
      pill.setAttribute("aria-label", "Photo or 3D");
      ["photo", "3d"].forEach(function (mode) {
        var btn = smallButton(mode === "photo" ? "Photo" : "3D", "", function () {
          if (mode === "3d" && !visual.querySelector("canvas") && source) loadHeldMesh();
          setView(mode);
        });
        btn.dataset.view = mode;
        pill.appendChild(btn);
      });
      visual.appendChild(pill);
      setView(viewMode);
    }
    function showPhotoFirst() {
      visual.innerHTML = "";
      visual.dataset.preview = "photo";
      photoLayer = el("div", "snap-photo-layer");
      var thumbUrl = m && (m.thumbnail || (m.model && m.model.thumbnail));
      if (thumbUrl) {
        var img = el("img", "buyer-source-thumb");
        img.src = String(thumbUrl).indexOf("/api/part-thumb") === 0 ? thumbUrl : "/api/part-thumb?u=" + encodeURIComponent(thumbUrl);
        img.alt = (m.model && m.model.title) || m.title || "Part image";
        photoLayer.appendChild(img);
      } else if (photoUrl) photoLayer.appendChild(photoCrop(m));
      else photoLayer.appendChild(el("p", "snap-no-file", "Made for you"));
      visual.appendChild(photoLayer);
      addPill();
    }
    var meshStarted = false;
    function loadHeldMesh() {
      if (meshStarted || !source) return;
      meshStarted = true;
      loadPreview(source).then(function (parsed) {
        if (!disposed) start(parsed);
      }).catch(function () {
        if (!disposed && viewMode === "3d") showFallback();
      });
    }
    function start(parsed) {
      visual.dataset.preview = "model";
      function attempt() {
        if (disposed) return;
        if (visual.isConnected) entry.seen = true;
        else if (entry.seen) { release(); return; }
        var rect = visual.getBoundingClientRect();
        if (!visual.isConnected || rect.width < 2 || rect.height < 2) {
          frame = requestAnimationFrame(attempt);
          return;
        }
        var old = visual.querySelector("canvas");
        if (old) old.remove();
        if (!parsed || !window.EmitRunViewer3D) { showFallback(); return; }
        var c = el("canvas");
        c.setAttribute("role", "img");
        c.setAttribute("aria-label", "3D model: " + (m.title || "part") + ". Drag to rotate.");
        visual.appendChild(c);
        viewer = window.EmitRunViewer3D.create(c, { cardPreview: true, color: [0.96, 0.53, 0.20] });
        if (!viewer) { showFallback(); return; }
        c._buyerViewer = viewer;
        viewer.setShowOverhangs(false);
        viewer.setShowOpenEdges(false);
        viewer.setMesh(parsed);
        viewer.redraw();
        var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced && viewer.setSpinning) viewer.setSpinning(false);
        visual._mesh = parsed;
        if (viewMode !== "photo") setView("3d");
        else {
          var delay = reduced || !photoUrl ? 0 : 700;
          setTimeout(function () { if (!disposed && viewMode === "photo") setView("3d"); }, delay);
        }
        if (typeof visual._onMesh === "function") visual._onMesh(parsed);
        frame = requestAnimationFrame(function () { if (!disposed && viewer) viewer.redraw(); });
        if (typeof source === "string" && source.indexOf("/demo-models/") >= 0) {
          var credit = el("span", "buyer-preview-credit");
          credit.appendChild(document.createTextNode("Ivan Marchand · "));
          var license = el("a", null, "CC BY 4.0");
          license.href = "https://creativecommons.org/licenses/by/4.0/";
          license.target = "_blank"; license.rel = "noopener noreferrer";
          credit.appendChild(license);
          visual.appendChild(credit);
        }
      }
      frame = requestAnimationFrame(attempt);
    }
    if (source && window.EmitRunViewer3D) {
      showPhotoFirst();
      if (!photoUrl && !(m && (m.thumbnail || (m.model && m.model.thumbnail)))) loadHeldMesh();
      else {
        var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 200); };
        idle(function () { if (!disposed) loadHeldMesh(); });
      }
    } else showFallback();
    return visual;
  }

  function sourceBadge(m) {
    var model = m.model;
    var official = m.official || String(m.slug || "").indexOf("official-") === 0 || (model && String(model.title || "").indexOf("Official") === 0);
    var label;
    if (m.licence === "home-print-only") label = "Print it yourself" + (model && model.license ? " · " + model.license : " · Home printing only");
    else if (official) label = "Official" + (model && model.license ? " · " + model.license : "");
    else if (model) label = "Community · " + (model.license || "See source");
    else label = "Custom part · Made by a local maker";
    return el("span", "buyer-badge" + (m.licence === "home-print-only" ? " is-home" : official ? " is-official" : ""), label);
  }

  function estimate(m) {
    if (m && (m.price_label || m.licence === "home-print-only" || (m.model && m.model.commercial_ok === false))) {
      var free = el("p", "buyer-estimate");
      free.appendChild(el("strong", null, "Free to print yourself"));
      free.appendChild(el("small", null, "Early access pilot"));
      return free;
    }
    if (!window.EmitRunEstimate) return el("div");
    var e = m && m.estimate ? m.estimate : window.EmitRunEstimate.estimate(m || {});
    var p = el("p", "buyer-estimate");
    p.title = e.label || "Estimate, not a quote";
    p.setAttribute("aria-label", (e.text || "") + ". Estimate, not a quote");
    p.appendChild(el("strong", null, e.text || "Estimate, not a quote"));
    var grams = e.grams != null ? e.grams : (e.breakdown && e.breakdown.material && e.breakdown.material.grams);
    var hours = e.hours != null ? e.hours : (e.breakdown && e.breakdown.machine_time && e.breakdown.machine_time.hours);
    var detail = [];
    if (grams != null) detail.push(grams + " g");
    if (hours != null) detail.push(Math.max(1, Math.round(hours * 60)) + " min print");
    p.appendChild(el("small", null, (detail.length ? detail.join(" · ") + " · " : "") + "Estimate, not a quote"));
    return p;
  }

  function optionTitle(m) {
    var title = String((m && m.title) || "Match");
    if (m && m.slug === "ai-design") return "AI design (draft)";
    return title;
  }
  function factsLine(m) {
    if (m && (m.price_label || m.licence === "home-print-only" || (m.model && m.model.commercial_ok === false))) {
      return "Free to print yourself · home printing";
    }
    var e = m && m.estimate ? m.estimate : (window.EmitRunEstimate ? window.EmitRunEstimate.estimate(m || {}) : null);
    var price = (e && e.text) || "Estimate, not a quote";
    var material = (m && (m.material || (m.estimate && m.estimate.material))) || "PETG";
    var hours = e && (e.hours != null ? e.hours : (e.breakdown && e.breakdown.machine_time && e.breakdown.machine_time.hours));
    var time = hours != null ? Math.max(1, Math.round(hours * 60)) + " min" : "";
    return [price, material, time].filter(Boolean).join(" · ");
  }
  function primaryLabel(m) {
    if (!m) return "We'll have it designed for you";
    if (m.licence === "home-print-only" || (m.model && m.model.commercial_ok === false)) return "Print it yourself";
    if (m.slug === "ai-design") return m.mesh_url ? "Use this AI draft" : "We'll have it designed for you";
    if (m.made_for_you && m.mesh_url) return "Yes, this one";
    if (m.slug === "no-exact-file" || m.made_for_you) return "We'll have it designed for you";
    return "Yes, this one";
  }

  function renderMatches(list, data, fullMatches) {
    var wrap = el("div", "snap-options");
    var carousel = el("div", "buyer-carousel");
    carousel.tabIndex = 0;
    carousel.setAttribute("role", "region");
    carousel.setAttribute("aria-label", "Best match");
    var slide = el("div", "buyer-slide");
    carousel.appendChild(slide);
    var dots = el("div", "buyer-dots");
    dots.setAttribute("role", "tablist");
    var facts = el("p", "snap-facts");
    var optionName = el("p", "snap-option-name");
    var bar = el("div", "snap-sticky-bar");
    var overlayOn = false;
    function dispose() { releaseViewers(slide); }
    function go(next) {
      if (!list.length) return;
      dispose();
      matchIndex = (next + list.length) % list.length;
      render();
      persistSnap(data);
    }
    function paintOverlay(stage, m) {
      Array.prototype.forEach.call(stage.querySelectorAll(".snap-overlay-photo, .snap-ghost"), function (node) { node.remove(); });
      if (!overlayOn || !photoUrl) return;
      var img = el("img", "snap-overlay-photo");
      img.src = photoUrl;
      img.alt = "";
      stage.appendChild(img);
      drawGhost(stage, true, m, data);
    }
    function render() {
      slide.innerHTML = "";
      bar.innerHTML = "";
      var m = list[matchIndex], index = matchIndex;
      var stage = el("div", "snap-preview-stage");
      var visual = partVisual(m);
      var toggle = smallButton("", "snap-overlay-toggle", function () {
        overlayOn = !overlayOn;
        toggle.setAttribute("aria-pressed", overlayOn ? "true" : "false");
        toggle.classList.toggle("is-on", overlayOn);
        paintOverlay(stage, m);
      });
      toggle.setAttribute("aria-label", "Compare with my photo");
      toggle.setAttribute("aria-pressed", overlayOn ? "true" : "false");
      if (overlayOn) toggle.classList.add("is-on");
      toggle.title = "Compare with my photo";
      stage.appendChild(visual);
      stage.appendChild(toggle);
      slide.appendChild(stage);
      if (overlayOn) paintOverlay(stage, m);
      visual._onMesh = function () { if (overlayOn) paintOverlay(stage, m); };
      var title = optionTitle(m);
      optionName.textContent = (matchIndex === 0 ? "Best match · " : "Other options · ") + title;
      if (m.related) optionName.textContent += " · Related, not the same part";
      facts.textContent = factsLine(m);
      facts.title = "Estimate, not a quote";
      var primary;
      if (m.licence === "home-print-only" || (m.model && m.model.commercial_ok === false)) primary = printYourselfLink(m);
      else primary = smallButton(primaryLabel(m), "btn-primary pm-make", function () {
        if (m.slug === "ai-design" && !m.mesh_url) {
          dispose();
          logMatch(data, "made-for-you");
          finalStep(null, index);
          return;
        }
        dispose();
        logMatch(data, m.slug === "ai-design" ? "ai-design" : (m.made_for_you || m.slug === "no-exact-file" ? "made-for-you" : (m.option_id || m.slug)));
        finalStep(m.slug === "ai-design" || (m.made_for_you && m.mesh_url) || !(m.made_for_you || m.slug === "no-exact-file") ? m : null, index);
      });
      bar.appendChild(primary);
      if (list.length > 1) bar.appendChild(smallButton("Next", "btn-ghost buyer-next", function () { go(matchIndex + 1); }));
      Array.prototype.forEach.call(dots.children, function (dot, i) {
        dot.classList.toggle("is-active", i === matchIndex);
        dot.setAttribute("aria-current", i === matchIndex ? "true" : "false");
      });
    }
    list.forEach(function (m, i) {
      var dot = smallButton(String(i + 1), "buyer-dot", function () { go(i); });
      dot.setAttribute("aria-label", "Show option " + (i + 1));
      dots.appendChild(dot);
    });
    carousel.appendChild(dots);

    var touch = null;
    slide.addEventListener("touchstart", function (e) {
      if (e.target.closest("canvas,button") || e.touches.length !== 1) { touch = null; return; }
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    slide.addEventListener("touchend", function (e) {
      if (!touch) return;
      var t = e.changedTouches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y;
      touch = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (e.cancelable) e.preventDefault();
        go(matchIndex + (dx < 0 ? 1 : -1));
      }
    }, { passive: false });
    carousel._go = go;
    wrap._go = go;
    if (matchIndex >= list.length) matchIndex = 0;
    wrap.appendChild(carousel);
    wrap.appendChild(optionName);
    wrap.appendChild(facts);
    wrap.appendChild(bar);
    wrap._go = go;
    render();
    return wrap;
  }

  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    var t = e.target;
    if (t && t.closest && t.closest("input,textarea,select,[contenteditable=true],[role=tablist],canvas")) return;
    var carousel = results.querySelector(".buyer-carousel");
    if (!carousel || !carousel.getClientRects().length || !carousel._go) return;
    e.preventDefault();
    carousel._go(matchIndex + (e.key === "ArrowRight" ? 1 : -1));
  });

  function noneOfThese(data) {
    releaseViewers(results);
    results.innerHTML = "";
    say("");
    var panel = el("div", "buyer-none");
    panel.appendChild(el("p", "buyer-question", "Let's find your part"));
    panel.appendChild(el("p", "pm-card-model", "Tell us a bit more about it, or send it as a custom request."));
    var form = el("form", "buyer-more");
    var label = el("label", null, "Describe it in more detail");
    label.htmlFor = "buyerMoreDescription";
    var area = el("textarea");
    area.id = "buyerMoreDescription"; area.rows = 3; area.maxLength = 200;
    area.value = data && data.voice ? (data.description || "") : "";
    area.placeholder = "For example: a round cabinet door knob, about 3 cm wide";
    form.appendChild(label); form.appendChild(area);
    var search = el("button", "btn-ghost", "Search again");
    search.type = "submit";
    form.appendChild(search);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var value = area.value.trim();
      if (!value) { area.focus({ preventScroll: true }); return; }
      var field = document.getElementById("heroDescribeInput");
      var describe = document.getElementById("heroDescribeBox");
      if (field && describe) {
        describe.hidden = false;
        document.getElementById("heroDescribeToggle").setAttribute("aria-expanded", "true");
        field.value = value;
        describe.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
    });
    panel.appendChild(form);
    panel.appendChild(smallButton(photoUrl ? "Send my photo as a custom request" : "Send as a custom request", "btn-primary", function () { finalStep(null, -1); }));
    panel.appendChild(smallButton("← Back to matches", "pm-back", function () { if (lastData) show(lastData, true); }));
    results.appendChild(panel);
  }

  /* Step 2: results with match cards */
  function showUnsafe(u) {
    results.innerHTML = "";
    say("");
    var card = el("div", "pm-card");
    card.setAttribute("role", "status");
    card.appendChild(el("p", "pm-final-title", u.title || "We can't make this one safely"));
    if (u.reason) card.appendChild(el("p", "pm-card-model", u.reason));
    if (u.suggestion) card.appendChild(el("p", "pm-card-model", u.suggestion));
    results.appendChild(card);
  }

  function deepLink(url) {
    try {
      var u = new URL(url, location.origin);
      var path = u.pathname.replace(/\/+$/, "");
      if (!path || path === "") return "";
      if (/miele\.com$/i.test(u.hostname) && path.split("/").filter(Boolean).length < 3) return "";
      return u.href;
    } catch (e) { return ""; }
  }

  function printYourselfLink(u) {
    var href = deepLink(u.print_yourself_url || (u.model && u.model.url) || "");
    if (!href) {
      var note = el("p", "pm-card-model", "Official file from " + ((u.model && u.model.designer) || "the brand") + ", home printing only. Search: " + (u.title || u.name || "the official file"));
      return note;
    }
    var a = el("a", "btn-primary pm-make", "Print it yourself");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.background = "#F6821F";
    a.style.color = "#06060E";
    return a;
  }

  function showPrintYourself(u) {
    results.innerHTML = "";
    say("");
    var card = el("div", "pm-card buyer-home-only");
    card.setAttribute("role", "status");
    var home = { title: (lastData && lastData.description) || "Home-print part", licence: "home-print-only" };
    card.appendChild(partVisual(home));
    card.appendChild(el("p", "pm-final-title", home.title));
    card.appendChild(sourceBadge(home));
    card.appendChild(el("p", "pm-card-model", u.message || u.error || ""));
    card.appendChild(printYourselfLink(u));
    results.appendChild(card);
  }

  function startAiDesign(data) {
    if (!photoBlob || data.ai_started) return;
    data.ai_started = true;
    window.__emitrunAiDesignId = "";
    var fd = new FormData();
    fd.append("photo", photoBlob, "photo.jpg");
    if (data.description) fd.append("label", data.description);
    if (data.object && data.object.label) fd.append("label", data.object.label);
    if (data.object && data.object.fit_class) fd.append("fit_class", data.object.fit_class);
    if (data.object && data.object.diameter_mm) fd.append("scale_hint", String(data.object.diameter_mm) + " mm");
    fetch("/api/ai-design", { method: "POST", body: fd }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (d) {
      var card = (data.options || []).find(function (c) { return c.slug === "ai-design"; });
      if (!card) return;
      if (d && d.ok && d.status === "ready") {
        window.__emitrunAiDesignId = d.id;
        card.mesh_url = d.mesh_url;
        card.print_url = d.print_url;
        card.progress_label = "";
        card.title = "AI design (draft)";
      } else {
        card.progress_label = (d && (d.pending || d.error === "Print file coming")) ? "Print file coming" : ((d && d.error) || "Could not design this from the photo.");
      }
      if (lastData === data) show(data, true);
    }).catch(function () {});
  }

  function show(data, keepIndex) {
    releaseViewers(results);
    lastData = data;
    if (!keepIndex) matchIndex = 0;
    results.innerHTML = "";
    if (window.EmitRunBuyerStage) window.EmitRunBuyerStage.photo();

    if (data.unsafe) { showUnsafe(data.unsafe); return; }
    if (data.licence === "home-print-only") { showPrintYourself(data); return; }
    if (data.not_a_part) {
      var np = el("div", "pm-card");
      np.setAttribute("role", "status");
      np.appendChild(el("p", "pm-final-title", data.not_a_part.title || "This doesn't look like a broken part"));
      np.appendChild(el("p", "pm-card-model", data.not_a_part.message || ""));
      var desc = el("a", "btn-primary", "Describe the part instead");
      desc.href = "/parts/search";
      np.appendChild(desc);
      results.appendChild(np);
      say("This doesn't look like a broken household part.");
      return;
    }
    var matches = data.options || data.matches || [];
    var closest = !matches.length && Array.isArray(data.closest) ? data.closest : [];
    var list = matches.length ? matches : closest;
    if (data.ai_design && data.ai_design.available && data.no_match && !list.some(function (card) { return card.slug === "ai-design"; })) {
      list = [{ slug: "ai-design", title: "AI design (draft)", made_for_you: false, progress_label: "", mesh_url: null, draft_kind: "block" }].concat(list);
      data.options = list;
      startAiDesign(data);
    }
    say("");
    var core = el("div", "snap-core");
    var head = el("div", "snap-compact-head");
    if (photoUrl) {
      var thumb = el("img", "snap-thumb");
      thumb.src = photoUrl;
      thumb.alt = "Your photo";
      head.appendChild(thumb);
    }
    head.appendChild(el("p", "snap-match-line", matchLine(data)));
    core.appendChild(head);
    var note = helperNote(data);
    if (note) core.appendChild(el("p", "snap-help-note", note));

    var geoBox = el("div", "pm-geo");
    var geoLab = el("label", null, "Your postal / ZIP code (optional — starts searching makers as soon as you pick)");
    geoLab.htmlFor = "pmGeoPostal";
    var geoInp = el("input");
    geoInp.id = "pmGeoPostal"; geoInp.type = "text"; geoInp.maxLength = 30;
    geoInp.autocomplete = "postal-code"; geoInp.placeholder = "e.g. 10115 DE or 78701 US";
    if (geoArea) geoInp.value = geoArea;
    geoInp.addEventListener("input", function () { geoArea = geoInp.value.trim(); });
    geoBox.appendChild(geoLab); geoBox.appendChild(geoInp);
    geoBox.hidden = true;
    core.appendChild(geoBox);
    loadGeo().then(function (a) { if (a && !geoInp.value) { geoInp.value = a; geoArea = a; } });

    var cards = list.length ? renderMatches(list, data, matches.length) : el("div", "pm-cards");
    if (list.length) core.appendChild(cards);
    var help = el("label", "snap-help");
    var helpBox = el("input");
    helpBox.type = "checkbox";
    helpBox.id = "snapHelpImprove";
    help.appendChild(helpBox);
    help.appendChild(document.createTextNode("Help improve EmitRun"));
    core.appendChild(help);
    var again = el("button", "btn-ghost pm-again", "Snap again");
    again.type = "button";
    again.addEventListener("click", function () {
      clearSnap();
      results.innerHTML = "";
      say("");
      if (input) input.click();
    });
    core.appendChild(again);
    results.appendChild(core);
    snapOpenedAt = Date.now();
    logMatch(data, list[0] ? (list[0].option_id || list[0].slug) : "none", true);
    persistSnap(data);
    window.dispatchEvent(new CustomEvent("emitrun-snap-shown", { detail: { label: partLabel(data) } }));
  }

  var snapOpenedAt = 0;
  function logMatch(data, chosen, opening) {
    if (!data || !data.snap_id) return;
    var help = document.getElementById("snapHelpImprove");
    var event = {
      snap_id: data.snap_id,
      identified_type: data.object && data.object.label || data.description,
      confidence: data.confidence || 0,
      options: (data.options || data.matches || []).map(function (o, i) { return { id: o.option_id || o.slug, rank: o.rank || (i + 1) }; }),
      chosen: chosen,
      dwell_ms: snapOpenedAt ? Date.now() - snapOpenedAt : 0,
      outcome: chosen === "none" ? "none" : (opening ? "shown" : "chosen"),
      help_improve: !!(help && help.checked)
    };
    var fd = new FormData();
    fd.append("event", JSON.stringify(event));
    if (event.help_improve && photoBlob) fd.append("crop", photoBlob, "crop.jpg");
    fetch("/api/snap-match-event", { method: "POST", body: fd }).catch(function () {});
  }
  var selectedPartId = null;
  function ghostBox(data) {
    var parts = (data && data.parts) || [];
    var chosen = selectedPartId != null ? parts.find(function (p) { return p.id === selectedPartId && p.box; }) : null;
    if (!chosen) {
      chosen = parts.filter(function (p) { return p && p.box; }).sort(function (a, b) {
        return (b.box.w * b.box.h) - (a.box.w * a.box.h);
      })[0] || null;
    }
    return chosen && chosen.box ? chosen.box : { x: 0.15, y: 0.25, w: 0.7, h: 0.5 };
  }
  function meshBounds(mesh) {
    if (mesh && mesh.dims && mesh.min) return mesh;
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    (mesh && mesh.rawTris || []).forEach(function (t) {
      t.forEach(function (p) {
        for (var i = 0; i < 3; i++) {
          if (p[i] < min[i]) min[i] = p[i];
          if (p[i] > max[i]) max[i] = p[i];
        }
      });
    });
    return { rawTris: mesh.rawTris, min: min, max: max, dims: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
  }
  function drawGhost(stage, on, option, data) {
    var old = stage.querySelector(".snap-ghost");
    if (old) old.remove();
    if (!on || !option || !stage) return;
    var visual = results.querySelector(".buyer-match-visual");
    var mesh = visual && visual._mesh;
    var canvas = el("canvas", "snap-ghost");
    var box = ghostBox(data);
    canvas.style.left = (box.x * 100) + "%";
    canvas.style.top = (box.y * 100) + "%";
    canvas.style.width = (box.w * 100) + "%";
    canvas.style.height = (box.h * 100) + "%";
    stage.appendChild(canvas);
    function paint() {
      if (!canvas.isConnected) return;
      var w = Math.max(40, Math.round((stage.clientWidth || 320) * box.w));
      var h = Math.max(40, Math.round((stage.clientHeight || 240) * box.h));
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, w, h);
      var liveMesh = (results.querySelector(".buyer-match-visual") || {})._mesh || mesh;
      if (!liveMesh || !liveMesh.rawTris || !liveMesh.rawTris.length) {
        var thumbUrl = option.thumbnail || (option.model && option.model.thumbnail);
        if (!thumbUrl) return;
        var ghostImg = new Image();
        ghostImg.onload = function () {
          if (!canvas.isConnected) return;
          ctx.clearRect(0, 0, w, h);
          ctx.globalAlpha = 0.78;
          ctx.drawImage(ghostImg, 0, 0, w, h);
        };
        ghostImg.src = String(thumbUrl).indexOf("/api/part-thumb") === 0 ? thumbUrl : "/api/part-thumb?u=" + encodeURIComponent(thumbUrl);
        return;
      }
      var fitted = meshBounds(liveMesh);
      var dims = fitted.dims;
      var sx = (w * 0.86) / Math.max(dims[0], 1), sy = (h * 0.86) / Math.max(dims[2] || dims[1], 1);
      var s = Math.min(sx, sy);
      var cx = ((fitted.min[0] + fitted.max[0]) / 2) || 0;
      var cz = ((fitted.min[2] + fitted.max[2]) / 2) || 0;
      ctx.beginPath();
      fitted.rawTris.forEach(function (t) {
        ctx.moveTo(w / 2 + (t[0][0] - cx) * s, h / 2 - (t[0][2] - cz) * s);
        ctx.lineTo(w / 2 + (t[1][0] - cx) * s, h / 2 - (t[1][2] - cz) * s);
        ctx.lineTo(w / 2 + (t[2][0] - cx) * s, h / 2 - (t[2][2] - cz) * s);
        ctx.closePath();
      });
      ctx.fillStyle = "rgba(246,130,31,.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,236,210,.95)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    paint();
    if (visual) visual._onMesh = function () { paint(); };
    if (!stage.clientHeight) {
      var img = stage.querySelector("img");
      if (img) img.addEventListener("load", paint, { once: true });
    }
  }
  window.addEventListener("emitrun-snap-part", function (ev) {
    if (!lastData || !lastData.parts) return;
    var part = lastData.parts.find(function (p) { return p.id === (ev.detail && ev.detail.id); });
    if (!part) return;
    var opts = lastData.part_options && lastData.part_options[part.id];
    var next = Object.assign({}, lastData, {
      description: part.label,
      options: opts && opts.length ? opts : lastData.options,
      matches: opts && opts.length ? opts : lastData.matches
    });
    show(next, false);
  });

  function partLabel(data) {
    var label = (data && data.object && data.object.label) || (data && data.description) || "this part";
    label = String(label).replace(/^we think this is\s+/i, "").replace(/\.$/, "").trim();
    if (!label || /^this object$/i.test(label)) label = "this part";
    return label;
  }
  function matchLine(data) {
    var label = partLabel(data);
    label = label.charAt(0).toUpperCase() + label.slice(1);
    var conf = data && typeof data.confidence === "number" ? " · " + Math.round(data.confidence * 100) + "%" : "";
    return label + conf;
  }
  function helperNote(data) {
    var blob = [partLabel(data), data && data.description, data && data.note].filter(Boolean).join(" ");
    if (/\b(cable|cord|wire|charger|earphone|earbud|headphone|lightning|usb)\b/i.test(blob)) {
      var thing = /\b(earphone|earbud|headphone)\b/i.test(blob) ? "earphone cable" : partLabel(data);
      return "We can't print the " + thing + ". A local maker can print a clip, strain relief, or organiser that helps it.";
    }
    return (data && data.note) || "";
  }
  function readSnap() {
    try {
      return JSON.parse(sessionStorage.getItem("emitrun-snap") || localStorage.getItem("emitrun-snap") || "null");
    } catch (e) { return null; }
  }
  function clearSnap() {
    try { sessionStorage.removeItem("emitrun-snap"); } catch (e) {}
    try { localStorage.removeItem("emitrun-snap"); } catch (e) {}
    photoUrl = null;
    photoBlob = null;
    lastData = null;
    matchIndex = 0;
    if (/snap=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
    window.dispatchEvent(new Event("emitrun-snap-cleared"));
  }
  function persistSnap(data) {
    try {
      var id = data.snap_id || ("s" + Date.now().toString(36));
      data.snap_id = id;
      var packed = JSON.stringify({ id: id, card: matchIndex, photoUrl: photoUrl, data: data });
      try { sessionStorage.setItem("emitrun-snap", packed); } catch (e) {}
      try { localStorage.setItem("emitrun-snap", packed); } catch (e) {}
      var hash = "#snap=" + encodeURIComponent(id) + "&card=" + matchIndex;
      if (location.hash !== hash) {
        if (/snap=/.test(location.hash)) history.replaceState({ emitrunSnap: id }, "", hash);
        else history.pushState({ emitrunSnap: id }, "", hash);
      }
    } catch (e) {}
  }

  function restoreSnap() {
    try {
      var saved = readSnap();
      var hash = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
      if (!saved || !saved.data) return;
      if (hash.get("snap") && hash.get("snap") !== saved.id) return;
      photoUrl = saved.photoUrl || photoUrl;
      matchIndex = Number(hash.get("card") || saved.card || 0) || 0;
      show(saved.data, true);
      if (window.EmitRunBuyerStage && window.EmitRunBuyerStage.reopen) window.EmitRunBuyerStage.reopen();
      else if (window.EmitRunBuyerStage) window.EmitRunBuyerStage.photo();
      window.dispatchEvent(new Event("emitrun-snap-restored"));
    } catch (e) {}
  }

  /* Steps 3-5: inline final step */
  function finalStep(match, idx) {
    if (match && match.licence === "home-print-only") { showPrintYourself(match); return; }
    results.innerHTML = "";
    say("");
    var panel = el("div", "pm-final");
    var back = el("button", "pm-back", "\u2190 Back to matches");
    back.type = "button";
    back.addEventListener("click", function () { if (lastData) show(lastData, true); });
    panel.appendChild(back);

    var stage = el("div", "pm-stage");
    var view = el("div", "pm-preview");
    // Real 3D spin only when the server offers a hosted STL for a free-to-use model (m.stl). Otherwise a gentle tilt preview.
    var tilt = el("div", "pm-tilt");
    var pic = el("img");
    if (photoUrl) {
      pic.src = photoUrl;
      pic.alt = "Your photo of the broken part";
      tilt.appendChild(pic);
    } else {
      view.hidden = true;
    }
    view.appendChild(tilt);
    stage.appendChild(view);
    var info = el("div", "pm-final-info");
    if (match) {
      info.appendChild(el("p", "pm-final-title", match.title));
      if (match.model) {
        var credit = el("p", "pm-credit");
        var link = el("a", null, match.model.title);
        link.href = match.model.url;
        link.target = "_blank";
        link.rel = "nofollow noopener";
        credit.appendChild(document.createTextNode("Model: "));
        credit.appendChild(link);
        credit.appendChild(document.createTextNode(" by " + match.model.designer + " \u00b7 " + match.model.license + (match.model.commercial_ok ? "" : " (personal use only)")));
        info.appendChild(credit);
      }
    } else {
      info.appendChild(el("p", "pm-final-title", photoUrl ? "Your part, from your photo" : "Your part, from your description"));
      info.appendChild(el("p", "pm-credit", "Identified as " + partLabel(lastData) + "."));
    }
    info.appendChild(el("p", "pm-attached", photoUrl ? "\u2713 Your photo and description are attached. Nothing to retype." : "\u2713 Your description is attached. Nothing to retype."));
    stage.appendChild(info);
    panel.appendChild(stage);

    var form = el("form", "pm-form");
    form.noValidate = true;
    var when = el("fieldset", "pm-when");
    when.appendChild(el("legend", null, "When do you need it?"));
    [["asap", "As soon as possible"], ["this_week", "This week"], ["no_rush", "No rush"]].forEach(function (o, i) {
      var id = "pmWhen" + i;
      var lab = el("label", "pm-pill");
      var r = el("input");
      r.type = "radio"; r.name = "pm_when"; r.value = o[0]; r.id = id;
      if (i === 0) r.checked = true;
      lab.appendChild(r);
      lab.appendChild(el("span", null, o[1]));
      when.appendChild(lab);
    });
    form.appendChild(when);
    form.appendChild(el("p", "pm-hint", "Same day where available. This is an unpaid early-access request, not an order."));

    function field(id, label, type, attrs) {
      var w = el("div", "pm-field");
      var l = el("label", null, label);
      l.htmlFor = id;
      var inp = el("input");
      inp.id = id; inp.type = type;
      for (var k in attrs) inp.setAttribute(k, attrs[k]);
      w.appendChild(l); w.appendChild(inp);
      form.appendChild(w);
      return inp;
    }
    var postal = field("pmPostal", "Postal / ZIP code", "text", { maxlength: "30", required: "required", autocomplete: "postal-code" });
    if (geoArea) postal.value = geoArea;
    var earlyNote = el("p", "pm-early-pill");
    earlyNote.hidden = true;
    form.insertBefore(earlyNote, form.firstChild);
    var draftState = { id: null, token: null };
    if (postal.value.trim()) {
      var desc0 = (lastData && lastData.description) || "Photo request";
      fetch("/api/early-search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          project: (match ? match.title : desc0).slice(0, 160),
          chosen_part: match && match.slug ? match.slug : undefined,
          region: postal.value.trim().slice(0, 120),
          model_url: match && match.model && match.model.url ? match.model.url : undefined,
          draft_kind: match && match.draft_kind ? match.draft_kind : undefined,
          ai_design_id: window.__emitrunAiDesignId || undefined,
          await_photo: Boolean(photoUrl),
          file_details: "Early photo request: " + desc0
        })
      }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (d) {
        if (d && d.code === "home_print_only") { showPrintYourself(d); return; }
        if (d && d.ok && d.draft_id && d.draft_token) {
          draftState.id = d.draft_id;
          draftState.token = d.draft_token;
          earlyNote.textContent = "Searching nearby online makers while you finish\u2026";
          earlyNote.hidden = false;
        }
      }).catch(function () {});
    }
    var mail = field("pmEmail", "Email", "email", { maxlength: "254", required: "required", autocomplete: "email" });
    if (email && email.value.trim()) mail.value = email.value.trim();
    var noteW = el("div", "pm-field");
    var noteL = el("label", null, "Note (optional)");
    noteL.htmlFor = "pmNote";
    var note = el("textarea");
    note.id = "pmNote"; note.rows = 2; note.maxLength = 500;
    noteW.appendChild(noteL); noteW.appendChild(note);
    form.appendChild(noteW);

    var termsW = el("label", "pm-terms");
    var terms = el("input");
    terms.type = "checkbox"; terms.id = "pmTerms";
    termsW.appendChild(terms);
    var ts = el("span");
    ts.appendChild(document.createTextNode("I accept the "));
    var tl = el("a", null, "early-access pilot terms");
    tl.href = "/terms"; tl.target = "_blank"; tl.rel = "noopener";
    ts.appendChild(tl);
    ts.appendChild(document.createTextNode("."));
    termsW.appendChild(ts);
    form.appendChild(termsW);

    var tsDiv = el("div");
    tsDiv.id = "pmReqTurnstile";
    form.appendChild(tsDiv);
    if (window.EmitRunEstimate) { var estBox = el("div", null, ""); estBox.innerHTML = window.EmitRunEstimate.html(match && match.slug); form.appendChild(estBox.firstChild); }
    var submit = el("button", "btn-primary pm-submit", "Request a nearby maker");
    submit.type = "submit";
    form.appendChild(submit);
    var msg = el("p", "pm-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    form.appendChild(msg);
    panel.appendChild(form);
    results.appendChild(panel);
    var resultCard = document.getElementById("heroVisualResult");
    if (resultCard) resultCard.scrollTop = 0;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var pc = postal.value.trim(), em = mail.value.trim();
      if (!pc) { msg.textContent = "Please enter your postal / ZIP code."; postal.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.textContent = "Please enter a valid email address."; mail.focus(); return; }
      if (!terms.checked) { msg.textContent = "Please accept the early-access pilot terms."; terms.focus(); return; }
      var chosen = form.querySelector('input[name="pm_when"]:checked');
      var desc = (lastData && lastData.description) || "Photo request";
      var details = [photoUrl ? "Photo request from the homepage." : "Voice description from the homepage.", (photoUrl ? "AI description: " : "Description: ") + desc];
      if (match) {
        details.push("Chosen part: " + match.title + " (" + match.url + ")");
        if (match.model) details.push("Model: " + match.model.title + " by " + match.model.designer + ", " + match.model.license + " (" + match.model.url + ")");
      } else details.push("Chosen part: none of the suggestions.");
      if (note.value.trim()) details.push("Note: " + note.value.trim());
      var payload = {
        role: "buyer", contact: em, website_url: "", pilot_terms_accepted: true,
        data: {
          project: (match ? match.title : desc).slice(0, 160),
          needed_within: chosen ? chosen.value : "asap",
          region: pc.slice(0, 120),
          file_details: details.join("\n").slice(0, 1000)
        }
      };
      // Confirmed match: send the photo's fingerprint (not the photo) so the matcher learns this part.
      if (match && match.slug && match.slug !== "made-for-you" && match.slug !== "ai-design") {
        payload.data.chosen_part = match.slug;
        if (match.model && match.model.url) payload.data.model_url = match.model.url;
        if (lastData && typeof lastData.learn_vec === "string") payload.data.learn_vec = lastData.learn_vec;
      }
      if (!match || match.made_for_you || match.slug === "ai-design") {
        payload.data.made_for_you = true;
        payload.data.draft_kind = (match && match.draft_kind) || "block";
      }
      if (window.__emitrunAiDesignId) payload.data.ai_design_id = window.__emitrunAiDesignId;
      if (draftState.id && draftState.token) {
        payload.data.draft_id = draftState.id;
        payload.data.draft_token = draftState.token;
      }
      if (window.EmitRunSnapParts && window.EmitRunSnapParts.kitPayload) {
        var kit = window.EmitRunSnapParts.kitPayload();
        if (kit) {
          payload.data.parts = kit.parts;
          payload.data.split_allowed = true;
        }
      }
      submit.disabled = true;
      msg.textContent = "Sending your request\u2026";
      uploadToken().then(function (t) {
        var fd = new FormData();
        fd.append("payload", JSON.stringify(payload));
        if (photoBlob) fd.append("photo", photoBlob, "photo.jpg");
        if (t) fd.append("cf-turnstile-response", t);
        return fetch("/api/intake", { method: "POST", headers: { Accept: "application/json" }, body: fd });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
      }).then(function (res) {
        var b = res.body || {};
        var saved = (res.status === 201 && b.ok && b.id) || (res.status === 503 && b.saved === true && b.id);
        if (!saved) {
          if (b.code === "unsafe_part" && b.unsafe) { showUnsafe(b.unsafe); return; }
          if (b.code === "home_print_only") { showPrintYourself(b); return; }
          submit.disabled = false;
          msg.textContent = b.error || "Could not send your request. Please try again.";
          return;
        }
        results.innerHTML = "";
        say("");
        var done = el("div", "pm-done");
        done.appendChild(el("div", "pm-done-check", "\u2713"));
        done.appendChild(el("h3", null, "Your request is in!"));
        done.appendChild(el("p", "pm-done-ref", "Reference: " + b.id));
        done.appendChild(el("p", null, "We've emailed you a confirmation."));
        if (b.saved === true && b.file && b.file.stored === false) done.appendChild(el("p", "pm-hint", "Your request was saved, but the photo could not be stored this time."));
        done.appendChild(el("p", "pm-hint", "Unpaid early-access pilot: nothing is ordered and nothing is charged."));
        if (b.status_url && window.__emitrunAiDesignId) {
          try {
            var suAi = new URL(b.status_url, location.origin);
            fetch("/api/ai-design?action=attach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ design_id: window.__emitrunAiDesignId, request_id: b.id, status_token: suAi.searchParams.get("t") }) }).catch(function () {});
          } catch (e) {}
        }
        if (b.status_url && window.EmitRunLiveStatus) {
          try {
            var su = new URL(b.status_url, location.origin);
            var live = el("div", null, "");
            live.dataset.ref = su.searchParams.get("r") || "";
            live.dataset.token = su.searchParams.get("t") || "";
            done.appendChild(live);
            window.EmitRunLiveStatus.mount(live);
          } catch (e) {}
        }
        results.appendChild(done);
        var resultCard = document.getElementById("heroVisualResult");
    if (resultCard) resultCard.scrollTop = 0;
      }).catch(function () {
        submit.disabled = false;
        msg.textContent = "Could not send your request. Please check your connection and try again.";
      });
    });
  }

  var uploadInput = document.getElementById("photoMatchUpload");
  var photoSeq = 0;
  function handlePhoto(file) {
    if (!file) return;
    var seq = ++photoSeq;
    photoBlob = null;
    photoUrl = null;
    lastData = null;
    selectedPartId = null;
    results.innerHTML = "";
    say("Preparing your photo\u2026");
    shrink(file).then(function (blob) {
      photoBlob = blob;
      return dataUrl(blob).then(function (u) {
      photoUrl = u;
      var timer = scanning();
      var scanBegan = Date.now();
      return token().then(function (t) {
        var fd = new FormData();
        fd.append("photo", blob, "photo.jpg");
        fd.append("cf-turnstile-response", t);
        if (email && email.value.trim()) fd.append("email", email.value.trim());
        return fetch("/api/photo-match", { method: "POST", body: fd });
      }).then(function (r) {
        var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        var wait = reduced ? 0 : Math.max(0, 600 - (Date.now() - scanBegan));
        return new Promise(function (resolve) { setTimeout(function () { resolve(r); }, wait); });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          clearInterval(timer);
          if (seq !== photoSeq) return;
          if (data && data.ok) show(data);
          else if (data && data.error && r.status < 500 && r.status !== 429) { results.innerHTML = ""; say(data.error); }
          else fallback(data && data.message);
        });
      });
      });
    }, function () {
      fallback("We couldn't prepare this photo, so it was not sent. Please try another photo or type what's broken.");
      return null;
    }).catch(function () { fallback(); }).then(function () { input.value = ""; if (uploadInput) uploadInput.value = ""; });
  }
  input.addEventListener("change", function () { handlePhoto(input.files && input.files[0]); });
  if (uploadInput) uploadInput.addEventListener("change", function () { handlePhoto(uploadInput.files && uploadInput.files[0]); });
  var describeTimer = null;
  function stopDescribe() { clearInterval(describeTimer); describeTimer = null; }
  window.EmitRunPhoto = {
    searching: function (text) {
      stopDescribe();
      ++photoSeq;
      photoBlob = null;
      photoUrl = null;
      releaseViewers(results);
      results.innerHTML = "";
      say("");
      var wrap = scanComponent(null, ["Reading your description…", "Searching the catalog…"], "", text);
      results.appendChild(wrap);
      describeTimer = setInterval(function () {
        if (!wrap.isConnected) { stopDescribe(); return; }
        var items = wrap.querySelectorAll(".pm-steps li");
        items[0].className = "is-done";
        items[1].className = "is-active";
        stopDescribe();
      }, 350);
      return Date.now();
    },
    searchDone: stopDescribe,
    searchFail: function (message) {
      stopDescribe();
      results.innerHTML = "";
      say(message);
    },
    photo: handlePhoto,
    voiceStart: function () { ++photoSeq; },
    voice: function (data) {
      stopDescribe();
      ++photoSeq;
      photoBlob = null;
      photoUrl = null;
      show(data);
    }
  };

  /* Prefill the request form when arriving from "Request this part". */
  try {
    var part = new URLSearchParams(location.search).get("part");
    var field = document.getElementById("buyerProject");
    if (part && field && !field.value) field.value = part.slice(0, 160);
  } catch (e) {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", restoreSnap);
  else restoreSnap();
  window.addEventListener("hashchange", restoreSnap);
  window.addEventListener("popstate", function () {
    if (readSnap()) restoreSnap();
  });
})();
