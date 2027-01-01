/* EmitRun static site: zero-dependency 3D Swarm Viewer + client-side STL/ZIP analyzer */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var dropzone = $("dropzone"), fileInput = $("fileInput"), browseBtn = $("browseBtn");
  var planEmpty = $("planEmpty"), planBody = $("planBody"), toast = $("toast");
  var canvas = $("swarmCanvas"), ctx = canvas ? canvas.getContext("2d") : null;
  var routingRail = document.querySelector(".routing-rail");
  var quorumBadge = $("quorumBadge");
  var toggleExplodeBtn = $("toggleExplode"), explodeLabel = $("explodeLabel");
  var hudModelName = $("hudModelName"), hudPhase = $("hudPhase"), hudPayoutTicker = $("hudPayoutTicker");

  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- helpers ---------- */
  function fmtBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(2) + " MB";
  }
  function num(n, d) { return Number(n).toLocaleString("en-US", { maximumFractionDigits: d == null ? 1 : d }); }

  /* Display currency: all estimates are shown in USD. */
  var CURRENCY_KEY = "emitrun-currency";
  var FX_FROM_USD = { USD: 1, EUR: 0.92, GBP: 0.79 };
  var CURRENCY_LOCALE = { USD: "en-US", EUR: "en-IE", GBP: "en-GB" };
  var currentCurrency = "USD";
  var lastRendered = null;

  function readSavedCurrency() {
    return "USD";
  }
  function convertFromUsd(amountUsd) {
    var rate = FX_FROM_USD[currentCurrency] || 1;
    return Number(amountUsd) * rate;
  }
  function formatMoney(amountUsd, opts) {
    var n = convertFromUsd(amountUsd);
    var digits = opts && opts.cents ? 2 : 0;
    try {
      return new Intl.NumberFormat(CURRENCY_LOCALE[currentCurrency] || "en-US", {
        style: "currency",
        currency: currentCurrency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }).format(n);
    } catch (e) {
      var sym = currentCurrency === "EUR" ? "€" : currentCurrency === "GBP" ? "£" : "$";
      return sym + n.toFixed(digits);
    }
  }
  function formatMoneyRange(lowUsd, highUsd) {
    return formatMoney(lowUsd) + "–" + formatMoney(highUsd);
  }
  function applyStaticMoney() {
    document.querySelectorAll("[data-money]").forEach(function (el) {
      var low = Number(el.getAttribute("data-money"));
      var high = el.getAttribute("data-money-to");
      var suffix = el.getAttribute("data-money-suffix") || "";
      if (!isFinite(low)) return;
      el.textContent = (high != null && high !== "" ? formatMoneyRange(low, Number(high)) : formatMoney(low)) + suffix;
    });
    var rate = $("makerRate");
    if (rate) rate.placeholder = formatMoney(45) + "/hr";
  }
  function setCurrency(code, persist) {
    currentCurrency = "USD";
    if (persist) {
      try { localStorage.setItem(CURRENCY_KEY, currentCurrency); } catch (e) {}
    }
    var sel = $("currencySelect");
    if (sel && sel.value !== currentCurrency) sel.value = currentCurrency;
    applyStaticMoney();
    if (typeof activeScene !== "undefined" && activeScene) updateNodeCards(activeScene, false, false);
    if (lastRendered && lastRendered.a && lastRendered.plan) renderPlan(lastRendered.a, lastRendered.plan);
  }
  currentCurrency = readSavedCurrency();
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function extOf(name) { var m = /\.([a-z0-9]+)$/i.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
  var FORMAT_LABEL = { stl: "STL mesh", step: "STEP CAD (ISO 10303)", stp: "STEP CAD (ISO 10303)", "3mf": "3MF package" };

  var toastTimer;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 2300);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? resolve() : reject(new Error("copy failed")); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  var currencySelect = $("currencySelect");
  if (currencySelect) {
    currencySelect.value = currentCurrency;
    currencySelect.addEventListener("change", function () { setCurrency(currencySelect.value, true); });
  }
  applyStaticMoney();

  /* ---------- Procedural 3D Mesh Builders (Zero External Libs) ---------- */
  function pushBox(tris, cx, cy, cz, sx, sy, sz, color, partIdx) {
    var x0 = cx - sx / 2, x1 = cx + sx / 2;
    var y0 = cy - sy / 2, y1 = cy + sy / 2;
    var z0 = cz - sz / 2, z1 = cz + sz / 2;
    var faces = [
      [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],
      [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],
      [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],
      [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],
      [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],
      [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]]
    ];
    for (var i = 0; i < faces.length; i++) {
      var f = faces[i];
      tris.push({ a: f[0], b: f[1], c: f[2], color: color, part: partIdx });
      tris.push({ a: f[0], b: f[2], c: f[3], color: color, part: partIdx });
    }
  }
  function pushCylinder(tris, cx, cy, cz, r, h, segs, color, partIdx) {
    var y0 = cy - h / 2, y1 = cy + h / 2;
    for (var i = 0; i < segs; i++) {
      var a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      var x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r;
      var x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
      tris.push({ a: [cx, y1, cz], b: [x1, y1, z1], c: [x0, y1, z0], color: color, part: partIdx });
      tris.push({ a: [cx, y0, cz], b: [x0, y0, z0], c: [x1, y0, z1], color: color, part: partIdx });
      tris.push({ a: [x0, y0, z0], b: [x0, y1, z0], c: [x1, y1, z1], color: color, part: partIdx });
      tris.push({ a: [x0, y0, z0], b: [x1, y1, z1], c: [x1, y0, z1], color: color, part: partIdx });
    }
  }

  var NODE_COLORS = ["#F6821F", "#2563EB", "#0D9488", "#94A3B8"];
  var EXPLODE_VECTORS = [
    [-1.45, 0.55, 0.35],
    [-0.48, -0.85, 0.55],
    [0.58, 0.72, -0.45],
    [1.48, -0.35, -0.35]
  ];

  function buildSensorEnclosureScene() {
    var tris = [];
    // Part 0 (Printer 1 - Orange): Sensor Housing Top
    pushCylinder(tris, 0, 0.75, 0, 0.72, 0.24, 14, NODE_COLORS[0], 0);
    pushBox(tris, 0, 0.92, 0, 0.52, 0.14, 0.52, NODE_COLORS[0], 0);
    // Part 1 (Printer 2 - Blue): Cable Gland Carrier
    pushBox(tris, 0, 0.35, 0, 1.32, 0.18, 0.84, NODE_COLORS[1], 1);
    pushCylinder(tris, -0.48, 0.18, 0.26, 0.12, 0.22, 10, NODE_COLORS[1], 1);
    pushCylinder(tris, 0.48, 0.18, 0.26, 0.12, 0.22, 10, NODE_COLORS[1], 1);
    pushCylinder(tris, -0.48, 0.18, -0.26, 0.12, 0.22, 10, NODE_COLORS[1], 1);
    pushCylinder(tris, 0.48, 0.18, -0.26, 0.12, 0.22, 10, NODE_COLORS[1], 1);
    // Part 2 (Printer 3 - Teal): PCB Cradle
    pushBox(tris, 0, -0.45, 0.12, 0.86, 0.62, 0.64, NODE_COLORS[2], 2);
    pushCylinder(tris, 0, -0.45, 0.48, 0.24, 0.22, 12, "#14B8A6", 2);
    // Part 3 (CNC Mill - Silver): 6061-T6 Mounting Bracket
    pushBox(tris, 0, -0.02, -0.42, 1.56, 0.20, 0.22, NODE_COLORS[3], 3);
    pushBox(tris, -0.68, -0.46, -0.14, 0.20, 0.92, 0.68, NODE_COLORS[3], 3);
    pushBox(tris, 0.68, -0.46, -0.14, 0.20, 0.92, 0.68, NODE_COLORS[3], 3);
    return {
      label: "Sensor Enclosure · 4 sub-parts · 3D + CNC",
      tris: tris,
      nodes: [
        { part: "Sensor Housing Top", spec: "PETG-CF · 0.2mm", pay: 24, rate: 58 },
        { part: "Cable Gland Carrier", spec: "ASA · 0.16mm", pay: 19, rate: 62 },
        { part: "PCB Cradle", spec: "PETG · 0.2mm", pay: 16, rate: 55 },
        { part: "6061-T6 Mounting Bracket", spec: "3-Axis CNC · ±0.05mm", pay: 44, rate: 86 }
      ]
    };
  }

  function buildLampScene() {
    var tris = [];
    // Part 0: Weighted Base
    pushCylinder(tris, 0, -0.92, 0, 0.92, 0.26, 16, NODE_COLORS[0], 0);
    // Part 1: Lower Articulated Arm
    pushBox(tris, -0.18, -0.24, 0, 0.22, 1.15, 0.22, NODE_COLORS[1], 1);
    pushCylinder(tris, -0.18, 0.36, 0, 0.20, 0.28, 12, NODE_COLORS[1], 1);
    // Part 2: Upper Arm + Faceted Shade
    pushBox(tris, 0.22, 0.56, 0, 0.88, 0.18, 0.20, NODE_COLORS[2], 2);
    pushCylinder(tris, 0.62, 0.34, 0, 0.52, 0.36, 10, NODE_COLORS[2], 2);
    // Part 3: CNC Heat-Sink Collar + Pivot Pin
    pushCylinder(tris, 0.62, 0.62, 0, 0.24, 0.22, 14, NODE_COLORS[3], 3);
    pushCylinder(tris, 0, -0.72, 0, 0.32, 0.18, 14, NODE_COLORS[3], 3);
    return {
      label: "6-Part Modular Desk Lamp · Several printers",
      tris: tris,
      nodes: [
        { part: "Weighted Base + Lid", spec: "PLA Matte · 0.2mm", pay: 22, rate: 56 },
        { part: "Articulated Arms (×2)", spec: "PETG · 0.2mm", pay: 26, rate: 61 },
        { part: "Faceted Shade + Diffuser", spec: "PLA Translucent", pay: 21, rate: 54 },
        { part: "CNC Heat-Sink Collar", spec: "6061-T6 · 3-Axis", pay: 32, rate: 78 }
      ]
    };
  }

  function buildEnclosureScene() {
    var tris = [];
    // Part 0: Main Chassis + Rails
    pushBox(tris, 0, -0.18, 0, 1.65, 0.72, 1.05, NODE_COLORS[0], 0);
    // Part 1: Top Lid + Vent Grilles
    pushBox(tris, 0, 0.34, 0, 1.68, 0.16, 1.08, NODE_COLORS[1], 1);
    pushBox(tris, -0.36, 0.45, 0, 0.48, 0.06, 0.64, "#3B82F6", 1);
    pushBox(tris, 0.36, 0.45, 0, 0.48, 0.06, 0.64, "#3B82F6", 1);
    // Part 2: 4 Corner Bumpers + Front Bezel
    pushBox(tris, -0.82, -0.18, 0.50, 0.20, 0.78, 0.20, NODE_COLORS[2], 2);
    pushBox(tris, 0.82, -0.18, 0.50, 0.20, 0.78, 0.20, NODE_COLORS[2], 2);
    pushBox(tris, -0.82, -0.18, -0.50, 0.20, 0.78, 0.20, NODE_COLORS[2], 2);
    pushBox(tris, 0.82, -0.18, -0.50, 0.20, 0.78, 0.20, NODE_COLORS[2], 2);
    // Part 3: CNC Rear I/O Faceplate
    pushBox(tris, 0, -0.18, -0.60, 1.48, 0.58, 0.12, NODE_COLORS[3], 3);
    return {
      label: "12-Part Enclosure Assembly · Several printers",
      tris: tris,
      nodes: [
        { part: "Chassis + 2 DIN Rails", spec: "ASA · 0.2mm (3 parts)", pay: 28, rate: 64 },
        { part: "Top Lid + 2 Vent Grilles", spec: "PETG · 0.2mm (3 parts)", pay: 24, rate: 59 },
        { part: "4 Bumpers + Front Bezel", spec: "TPU/PETG (5 parts)", pay: 22, rate: 57 },
        { part: "CNC Rear I/O Plate", spec: "Alu 5052 · ±0.05mm", pay: 38, rate: 84 }
      ]
    };
  }

  var SCENES = {
    enclosure4: buildSensorEnclosureScene(),
    lamp: buildLampScene(),
    enclosure: buildEnclosureScene()
  };

  /* ---------- Interactive 3D Canvas Swarm Renderer ---------- */
  var activeScene = SCENES.enclosure4;
  var rotY = 0.55, rotX = 0.38;
  var dragging = false, lastX = 0, lastY = 0;
  var explodeT = 0, targetExplode = 0;
  var manualOverride = false;
  var autoStart = performance.now();

  function updateNodeCards(scene, isRouting, isVerified) {
    for (var i = 0; i < 4; i++) {
      var n = scene.nodes[i] || scene.nodes[scene.nodes.length - 1];
      var pEl = $("mnodePart" + i), sEl = $("mnodeSpec" + i), payEl = $("mnodePay" + i), rEl = $("mnodeRate" + i);
      if (pEl) pEl.textContent = n.part;
      if (sEl) sEl.textContent = n.spec;
      if (payEl) payEl.textContent = formatMoney(n.pay) + " est.";
      if (rEl) rEl.textContent = "~" + formatMoney(n.rate) + "/hr est.";
      var card = document.querySelector('.mnode[data-node="' + i + '"]');
      if (card) {
        card.classList.toggle("routing", !!isRouting);
        card.classList.toggle("verified", !!isVerified);
      }
    }
    if (routingRail) routingRail.classList.toggle("active", !!isRouting);
    if (quorumBadge) quorumBadge.classList.toggle("show", !!isVerified);
  }

  function setScene(scene) {
    activeScene = scene;
    if (hudModelName) hudModelName.textContent = scene.label;
    updateNodeCards(scene, targetExplode > 0.5, false);
  }

  function totalPayout(scene) {
    var s = 0;
    for (var i = 0; i < scene.nodes.length; i++) s += scene.nodes[i].pay;
    return s;
  }

  function hexToRgb(hex) {
    var h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function renderFrame(now) {
    if (!canvas || !ctx) return;

    // Resize for HiDPI cleanly
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(300, Math.round(rect.width));
    var h = Math.max(240, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Gentle auto-play swarm cycle unless user toggled manually or prefers reduced motion
    var isRouting = false, isVerified = false;
    var sumPay = totalPayout(activeScene);
    var displayPay = 0;

    if (!reducedMotion && !manualOverride) {
      var cycle = ((now - autoStart) / 1000) % 10.0;
      if (cycle < 2.2) {
        targetExplode = 0;
        if (hudPhase) hudPhase.textContent = "Assembled · Inspecting geometry";
        displayPay = 0;
      } else if (cycle < 6.2) {
        targetExplode = 1;
        isRouting = true;
        var prog = Math.min(1, (cycle - 2.2) / 2.8);
        displayPay = sumPay * prog;
        if (hudPhase) hudPhase.textContent = "Exploded Swarm · Routing to 4 local nodes";
      } else if (cycle < 7.6) {
        targetExplode = 0;
        displayPay = sumPay;
        if (hudPhase) hudPhase.textContent = "Reassembling · Running 3-peer photo check";
      } else {
        targetExplode = 0;
        isVerified = true;
        displayPay = sumPay;
        if (hudPhase) hudPhase.textContent = "Quorum Verified ✓ · Ready for handover";
      }
      if (toggleExplodeBtn) {
        toggleExplodeBtn.setAttribute("aria-pressed", targetExplode > 0.5 ? "true" : "false");
        if (explodeLabel) explodeLabel.textContent = targetExplode > 0.5 ? "Reassemble Part" : "Explode & Route Swarm";
      }
    } else {
      isRouting = targetExplode > 0.5;
      isVerified = !isRouting && explodeT < 0.05;
      displayPay = sumPay * (isRouting ? Math.max(0.35, explodeT) : 1);
      if (hudPhase) {
        hudPhase.textContent = isRouting
          ? "Exploded Swarm · 4 local machines active"
          : "Assembled · Quorum Verified ✓";
      }
    }

    explodeT += (targetExplode - explodeT) * (reducedMotion ? 1 : 0.085);
    if (!dragging && !reducedMotion) rotY += 0.0065;

    // Whole currency units so the settled overlay equals the exact sum of the 4 node cards.
    if (hudPayoutTicker) hudPayoutTicker.textContent = formatMoney(Math.round(displayPay)) + " est.";
    updateNodeCards(activeScene, isRouting && explodeT > 0.25, isVerified);

    // Clear canvas
    ctx.clearRect(0, 0, w, h);

    // Subtle floor grid
    ctx.save();
    ctx.strokeStyle = "rgba(148,163,184,0.10)";
    ctx.lineWidth = 1;
    var cyFloor = h * 0.74;
    for (var gx = -5; gx <= 5; gx++) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + gx * 36, cyFloor - 26);
      ctx.lineTo(w / 2 + gx * 74, cyFloor + 54);
      ctx.stroke();
    }
    for (var gy = 0; gy < 4; gy++) {
      var yLine = cyFloor - 18 + gy * 20;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, yLine);
      ctx.lineTo(w * 0.88, yLine);
      ctx.stroke();
    }
    ctx.restore();

    // Soft ground shadow
    var grad = ctx.createRadialGradient(w / 2, h * 0.74, 8, w / 2, h * 0.74, Math.min(w, h) * 0.34);
    grad.addColorStop(0, "rgba(0,0,0,0.45)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.74, Math.min(w, h) * 0.34, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Project & depth-sort triangles
    var cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    var cosX = Math.cos(rotX), sinX = Math.sin(rotX);
    var scale = Math.min(w, h) * (explodeT > 0.3 ? 0.25 : 0.285);
    var cx = w / 2, cy = h * 0.48;
    var light = [0.42, 0.75, 0.51];
    var projected = [];
    var tris = activeScene.tris;

    function xform(p, ex) {
      var x = p[0] + ex[0], y = p[1] + ex[1], z = p[2] + ex[2];
      var rx = x * cosY - z * sinY;
      var rz = x * sinY + z * cosY;
      var ry = y * cosX - rz * sinX;
      var rz2 = y * sinX + rz * cosX;
      var persp = 5.4 / (5.4 - rz2);
      return [cx + rx * scale * persp, cy - ry * scale * persp, rz2, rx, ry];
    }

    for (var i = 0; i < tris.length; i++) {
      var t = tris[i];
      var ev = EXPLODE_VECTORS[t.part % 4];
      var ex = [ev[0] * explodeT * 0.85, ev[1] * explodeT * 0.65, ev[2] * explodeT * 0.65];
      var pa = xform(t.a, ex), pb = xform(t.b, ex), pc = xform(t.c, ex);
      // 3D normal in view space
      var ux = pb[3] - pa[3], uy = pb[4] - pa[4], uz = pb[2] - pa[2];
      var vx = pc[3] - pa[3], vy = pc[4] - pa[4], vz = pc[2] - pa[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      var diff = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
      var rim = Math.max(0, -nz) * 0.22;
      var shade = 0.34 + diff * 0.66 + rim;
      projected.push({
        pa: pa, pb: pb, pc: pc,
        depth: (pa[2] + pb[2] + pc[2]) / 3,
        color: t.color,
        shade: Math.min(1.18, shade)
      });
    }

    projected.sort(function (a, b) { return a.depth - b.depth; });

    for (var j = 0; j < projected.length; j++) {
      var q = projected[j];
      var rgb = hexToRgb(q.color);
      var r = Math.min(255, Math.round(rgb[0] * q.shade));
      var g = Math.min(255, Math.round(rgb[1] * q.shade));
      var b = Math.min(255, Math.round(rgb[2] * q.shade));
      ctx.beginPath();
      ctx.moveTo(q.pa[0], q.pa[1]);
      ctx.lineTo(q.pb[0], q.pb[1]);
      ctx.lineTo(q.pc[0], q.pc[1]);
      ctx.closePath();
      ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
      ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,0.22)";
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    if (!reducedMotion) requestAnimationFrame(renderFrame);
  }

  if (canvas) {
    canvas.addEventListener("pointerdown", function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      rotY += dx * 0.011;
      rotX = Math.max(-1.1, Math.min(1.1, rotX + dy * 0.011));
      if (reducedMotion) renderFrame(performance.now());
    });
    var stopDrag = function () { dragging = false; };
    canvas.addEventListener("pointerup", stopDrag);
    canvas.addEventListener("pointercancel", stopDrag);
  }

  if (toggleExplodeBtn) {
    toggleExplodeBtn.addEventListener("click", function () {
      manualOverride = true;
      targetExplode = targetExplode > 0.5 ? 0 : 1;
      toggleExplodeBtn.setAttribute("aria-pressed", targetExplode > 0.5 ? "true" : "false");
      if (explodeLabel) explodeLabel.textContent = targetExplode > 0.5 ? "Reassemble Part" : "Explode & Route Swarm";
      if (reducedMotion) renderFrame(performance.now());
    });
  }

  /* ---------- Real STL Parsing (Binary + ASCII) + Live 3D Upload Viewer ---------- */
  function looksBinaryStl(buf) {
    if (buf.byteLength < 84) return false;
    var n = new DataView(buf).getUint32(80, true);
    return 84 + n * 50 === buf.byteLength;
  }

  function parseStl(buf) {
    var tris = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], vol6 = 0, degenerate = 0;
    function add(ax, ay, az, bx, by, bz, cx, cy, cz) {
      if (!isFinite(ax + ay + az + bx + by + bz + cx + cy + cz)) { degenerate++; return; }
      var pts = [[ax, ay, az], [bx, by, bz], [cx, cy, cz]];
      for (var i = 0; i < 3; i++) {
        for (var k = 0; k < 3; k++) {
          if (pts[i][k] < min[k]) min[k] = pts[i][k];
          if (pts[i][k] > max[k]) max[k] = pts[i][k];
        }
      }
      vol6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      tris.push(pts);
    }

    if (looksBinaryStl(buf)) {
      var dv = new DataView(buf), count = dv.getUint32(80, true);
      for (var i = 0; i < count; i++) {
        var o = 84 + i * 50;
        add(
          dv.getFloat32(o + 12, true), dv.getFloat32(o + 16, true), dv.getFloat32(o + 20, true),
          dv.getFloat32(o + 24, true), dv.getFloat32(o + 28, true), dv.getFloat32(o + 32, true),
          dv.getFloat32(o + 36, true), dv.getFloat32(o + 40, true), dv.getFloat32(o + 44, true)
        );
      }
    } else {
      var text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      var re = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
      var m, batch = [];
      while ((m = re.exec(text)) !== null) {
        batch.push([parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3])]);
        if (batch.length === 3) {
          add(batch[0][0], batch[0][1], batch[0][2], batch[1][0], batch[1][1], batch[1][2], batch[2][0], batch[2][1], batch[2][2]);
          batch = [];
        }
      }
    }
    var dims = tris.length ? [max[0] - min[0], max[1] - min[1], max[2] - min[2]] : [0, 0, 0];
    var volCm3 = Math.abs(vol6 / 6) / 1000;
    return { triangles: tris.length, dims: dims, min: min, max: max, volumeCm3: volCm3, degenerate: degenerate, rawTris: tris };
  }

  function stlToScene(name, parsed, payoutLow) {
    if (!parsed.rawTris || !parsed.rawTris.length) return null;
    var cx = (parsed.min[0] + parsed.max[0]) / 2;
    var cy = (parsed.min[1] + parsed.max[1]) / 2;
    var cz = (parsed.min[2] + parsed.max[2]) / 2;
    var maxSpan = Math.max(parsed.dims[0], parsed.dims[1], parsed.dims[2], 1e-4);
    var norm = 2.0 / maxSpan;
    var step = Math.max(1, Math.floor(parsed.rawTris.length / 900));
    var out = [];
    for (var i = 0; i < parsed.rawTris.length; i += step) {
      var t = parsed.rawTris[i];
      var mx = ((t[0][0] + t[1][0] + t[2][0]) / 3 - cx) * norm;
      var my = ((t[0][1] + t[1][1] + t[2][1]) / 3 - cy) * norm;
      var pIdx = (mx >= 0 ? 1 : 0) + (my >= 0 ? 2 : 0);
      out.push({
        a: [(t[0][0] - cx) * norm, (t[0][2] - cz) * norm, (t[0][1] - cy) * norm],
        b: [(t[1][0] - cx) * norm, (t[1][2] - cz) * norm, (t[1][1] - cy) * norm],
        c: [(t[2][0] - cx) * norm, (t[2][2] - cz) * norm, (t[2][1] - cy) * norm],
        color: NODE_COLORS[pIdx],
        part: pIdx
      });
    }
    var share = Math.max(8, Math.round((payoutLow || 48) / 4));
    return {
      label: name + " · " + num(parsed.triangles, 0) + " tris",
      tris: out,
      nodes: [
        { part: "Section A (Front-L)", spec: "FDM · 0.2mm", pay: share, rate: 56 },
        { part: "Section B (Front-R)", spec: "FDM · 0.2mm", pay: share, rate: 58 },
        { part: "Section C (Rear-L)", spec: "PETG · 0.2mm", pay: share, rate: 55 },
        { part: "Section D (Interface)", spec: "CNC / Precision", pay: Math.round(share * 1.4), rate: 76 }
      ]
    };
  }

  /* ---------- ZIP Central Directory Parser ---------- */
  function parseZipEntries(buf) {
    var dv = new DataView(buf), len = buf.byteLength;
    var eocd = -1;
    for (var i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return [];
    var total = dv.getUint16(eocd + 10, true), offset = dv.getUint32(eocd + 16, true);
    var entries = [], dec = new TextDecoder("utf-8", { fatal: false });
    for (var k = 0; k < total && offset + 46 <= len; k++) {
      if (dv.getUint32(offset, true) !== 0x02014b50) break;
      var nLen = dv.getUint16(offset + 28, true), eLen = dv.getUint16(offset + 30, true), cLen = dv.getUint16(offset + 32, true);
      var name = dec.decode(new Uint8Array(buf, offset + 46, nLen));
      if (name.slice(-1) !== "/" && name.indexOf("__MACOSX/") !== 0) entries.push({ name: name, ext: extOf(name) });
      offset += 46 + nLen + eLen + cLen;
    }
    return entries;
  }

  /* ---------- Production Plan Builder ---------- */
  function buildPlan(a) {
    var parts = Math.max(1, a.parts || 1);
    var maxDim = a.dims ? Math.max(a.dims[0], a.dims[1], a.dims[2]) : 0;
    var process, reason;

    if (a.hint === "hybrid") {
      process = "Hybrid 3D + CNC";
      reason = "Load-bearing aluminum interface paired with lightweight printed brackets.";
    } else if (a.ext === "step" || a.ext === "stp") {
      process = "3-axis CNC (5-axis if undercuts)";
      reason = "STEP solids usually come from CAD with machined tolerances.";
    } else if (parts >= 4) {
      process = "FDM 3D Print · Several printers";
      reason = parts + " parts that several local makers could print at the same time.";
    } else if (parts >= 2) {
      process = "FDM 3D Print · Several printers";
      reason = parts + " parts that two local makers could print at the same time.";
    } else if (a.volumeCm3 != null && a.volumeCm3 < 3 && a.triangles > 20000) {
      process = "SLA Resin 3D Print";
      reason = "Small, highly detailed geometry suited to resin.";
    } else {
      process = "FDM 3D Print";
      reason = "A single part suitable for local 3D printing.";
    }
    if (maxDim && maxDim > 256 && process.indexOf("CNC") < 0) {
      reason += " Larger than a 256 mm bed, so it may be split into keyed sections.";
    }

    var nodes = 1;
    if (parts >= 12) nodes = 4; else if (parts >= 6) nodes = 5; else if (parts >= 4) nodes = 3; else if (parts >= 2) nodes = 2;
    if (a.hint === "hybrid") nodes = 4;

    /* One price formula: docs/PRICE-ESTIMATE.md. Measured mesh grams take priority. */
    var api = window.EmitRunIntakeFileCheck;
    var measured = a.mesh || null;
    var grams, basis;
    if (measured) {
      grams = measured.grams;
      basis = "measured file";
    } else if (a.dims && a.dims.some(function (v) { return v > 0; })) {
      grams = Math.max(2, Math.round(a.dims[0] * a.dims[1] * a.dims[2] / 1000 * 0.25 * 1.24));
      basis = "approximate size";
    } else {
      grams = 20;
      basis = "default size";
    }
    var price = api.meshPrice(grams, "PLA", null, false);
    var low = price.low, high = price.high;
    /* Buyers pay makers directly; EmitRun takes no fee during the pilot. */
    var makerLow = low, makerHigh = high;

    return {
      process: process,
      reason: reason,
      nodes: nodes,
      parts: parts,
      partsPerNode: Math.max(1, Math.ceil(parts / nodes)),
      cost: [low, high],
      makerPayout: [makerLow, makerHigh],
      grams: grams,
      basis: basis
    };
  }

  var currentDispatch = null;
  function renderPlan(a, plan) {
    if (!planEmpty || !planBody) return;
    planEmpty.classList.add("hidden");
    planBody.classList.remove("hidden");
    lastRendered = { a: a, plan: plan };
    if (meshSession && (meshSession.a === a || (meshSession.a.name === a.name && meshSession.a.size === a.size))) {
      renderDfmView();
      return;
    }
  }

  function priceForPlan(plan, dfm) {
    var api = window.EmitRunIntakeFileCheck;
    var supports = !!(dfm && dfm.overhangPct >= 15);
    if (!api || !plan) return plan;
    var price = api.meshPrice(plan.grams, "PLA", null, supports);
    return Object.assign({}, plan, { cost: [price.low, price.high], makerPayout: [price.low, price.high], supportsLikely: supports, minimumApplied: !!price.minimumApplied });
  }

  function renderUnifiedPrice(a, plan, mesh, dfm) {
    plan = priceForPlan(plan, dfm);
    var priceText = plan.minimumApplied && plan.cost[0] === plan.cost[1]
      ? formatMoney(plan.cost[0]) + " (minimum job price)"
      : formatMoneyRange(plan.cost[0], plan.cost[1]);
    var printers = quotePrinters || [];
    var api = window.EmitRunIntakeFileCheck;
    var pricedMesh = meshSession && meshSession.repairedParsed ? meshSession.repairedMesh : mesh;
    currentDispatch = window.EmitRunDispatch ? window.EmitRunDispatch.build({
      file: a,
      plan: plan,
      mesh: pricedMesh || mesh,
      dfm: dfm,
      printers: printers,
      repaired: !!(meshSession && meshSession.repairedParsed),
      sha256: meshSession && meshSession.sha256,
      sha256Reason: meshSession && meshSession.sha256Reason,
      breakdown: window.EmitRunEstimate ? (function () {
        var b = window.EmitRunEstimate.breakdown(plan.grams, "PLA", null, plan.supportsLikely);
        return { material: b.material, machine_time: b.machine_time, setup_handling: b.setup_handling, failure_allowance: b.failure_allowance, computed_usd: b.raw, minimum_usd: 8, minimum_applied: !!b.minimumApplied, regional_multiplier: b.regional_multiplier, platform_fee: b.platform_fee, shipping: b.shipping, mid_usd: b.mid, range_usd: plan.cost };
      })() : null
    }) : null;
    if (meshSession && !meshSession.sha256 && !meshSession.sha256Pending && meshSession.buf && window.crypto && crypto.subtle) {
      var hashSession = meshSession;
      hashSession.sha256Pending = true;
      crypto.subtle.digest("SHA-256", hashSession.buf).then(function (digest) {
        hashSession.sha256Pending = false;
        if (meshSession !== hashSession) return;
        hashSession.sha256 = Array.prototype.map.call(new Uint8Array(digest), function (b) { return (b + 256).toString(16).slice(1); }).join("");
        hashSession.sha256Reason = null;
        if (window.EmitRunSharedFile) window.EmitRunSharedFile.sha256 = hashSession.sha256;
        if (lastRendered) renderUnifiedPrice(lastRendered.a, lastRendered.plan, mesh, dfm);
      }).catch(function () {
        hashSession.sha256Pending = false;
        if (meshSession !== hashSession) return;
        hashSession.sha256Reason = "Browser hash failed.";
      });
    }
    var warning = "";
    if (mesh && (!mesh.watertight || mesh.volume_cm3 <= 0)) {
      warning = "The displayed model may not be fully closed. Fix the mesh for a more accurate estimate.";
      if (a.ext !== "stl") warning = "This model may not be fully closed. Its weight and price may be inaccurate.";
      if (meshSession && meshSession.repairedParsed && meshSession.repairedMesh && meshSession.repairedMesh.watertight) {
        warning = "Showing the original model. The price uses the fixed file.";
      } else if (meshSession && meshSession.repairedParsed) {
        warning = "Some gaps remain. Weight and price may be inaccurate; check the file before printing.";
      }
    }
    var warnings = warning ? [warning] : [];
    if (a.dims && a.ext === "stl" && Math.max.apply(null, a.dims) < 10)
      warnings.push("This is very small. If the STL is in inches, multiply its size by 25.4 to get millimetres.");
    if ((a.dims && Math.max.apply(null, a.dims) > 1000) || plan.grams > 1000)
      warnings.push("This part is very large (over 1 metre or 1 kg). Check the file's units and scale.");
    if (meshSession && meshSession.check && !meshSession.check.checked && a.ext !== "step" && a.ext !== "stp" && meshSession.check.message)
      warnings.push(meshSession.check.message);

    var overview = plan.basis === "measured file"
      ? "For 1 part in PLA" + (meshSession && meshSession.repairedParsed ? ", using the fixed file" : "") + "."
      : "Rough estimate: the weight could not be measured from this file.";
    var repairHtml = heroRepairBlock(a);
    planEmpty.classList.add("hidden");
    planBody.classList.remove("hidden");
    planBody.innerHTML =
      ((warnings.length || repairHtml) ? '<div class="uq-warnings">' + warnings.map(function (w) { return '<p>' + esc(w) + '</p>'; }).join("") + repairHtml + '</div>' : '') +
      '<div class="uq-price-row"><div class="uq-price"><span>Estimated price</span><strong id="quotePrice">' + esc(priceText) + '</strong><small>' + esc(overview) + ' Early access pilot.</small></div>' +
      '<div class="plan-actions"><a class="btn-primary" id="sendPlanBtn" href="#intake-buyer">Request this part</a></div></div>' +
      (window.EmitRunPrintFacts && currentDispatch && currentDispatch.print_facts ? window.EmitRunPrintFacts.html(currentDispatch.print_facts) : "") +
      priceBreakdownHtml(plan) +
      '<p class="plan-disclaimer">Estimate, not a quote</p>';
    lastPlanSummary = { line: planSummaryLine(a, plan), name: a.name, process: processFromPlan(plan) };
    $("sendPlanBtn").addEventListener("click", function (e) { e.preventDefault(); sendPlanToIntake(); });
    var heroFix = $("heroRepairMeshBtn");
    if (heroFix) heroFix.addEventListener("click", function (e) { e.preventDefault(); runInBrowserRepair(); });
    var heroDownload = $("heroDownloadRepairedBtn");
    if (heroDownload) heroDownload.addEventListener("click", function (e) { e.preventDefault(); downloadRepairedStl(); });
    if (window.EmitRunPrintFacts) window.EmitRunPrintFacts.render($("printFactsInspector"), currentDispatch && currentDispatch.print_facts);
  }

  function priceBreakdownHtml(plan) {
    var api = window.EmitRunEstimate;
    if (!api || !plan) return "";
    var b = api.breakdown(plan.grams, "PLA", null, plan.supportsLikely);
    function row(label, value) { return "<div><dt>" + esc(label) + "</dt><dd>" + esc(value) + "</dd></div>"; }
    var materialLine = b.material.grams + " g × $" + b.material.usd_per_kg + "/kg = $" + b.material.usd.toFixed(2);
    if (b.material.support_grams) materialLine = b.material.grams + " g + " + b.material.support_grams + " g supports × $" + b.material.usd_per_kg + "/kg = $" + b.material.usd.toFixed(2);
    var setupLine = "$" + Number(b.setup_handling.flat_usd).toFixed(2) + " setup";
    if (b.setup_handling.support_adder_usd) setupLine += " + $" + Number(b.setup_handling.support_adder_usd).toFixed(2) + " supports";
    setupLine += " = $" + Number(b.setup_handling.usd).toFixed(2) + ". Basic cleanup included.";
    var classLabel = { desktop_fdm_compact: "compact bedslinger", desktop_fdm: "enclosed CoreXY", desktop_fdm_large: "large format", desktop_resin_compact: "resin", desktop_resin: "resin" }[b.machine_time.printer_class] || b.machine_time.printer_class;
    var html = '<details class="price-breakdown" open><summary>How this price is built</summary><dl>' +
      row("Material", materialLine) +
      row("Machine time", b.machine_time.hours + " h × $" + b.machine_time.usd_per_hour.toFixed(2) + "/h (" + classLabel + ") = $" + b.machine_time.usd.toFixed(2)) +
      row("Setup and handling", setupLine) +
      row("Failure allowance", b.failure_allowance.pct + "% = $" + b.failure_allowance.usd.toFixed(2)) +
      row("Computed", "$" + b.raw.toFixed(2));
    if (b.mid > b.raw) html += row("Minimum job", "$8.00");
    html += row("Point estimate", "$" + b.mid.toFixed(2)) +
      row("Displayed range", b.minimumApplied && b.low === b.high ? "$" + b.low + " (minimum job price)" : "$" + b.low + "–$" + b.high) +
      row("Platform fee", "Not set") +
      row("Shipping", "Not quoted") +
      row("Regional multiplier", "1.0, not applied") +
      "</dl></details>";
    return html;
  }

  function edgeLabel(n) {
    n = Number(n) || 0;
    return num(n, 0) + (n === 1 ? " open edge" : " open edges");
  }

  function repairOutcomeLine(s) {
    var before = s.originalDfm ? s.originalDfm.openEdges : 0;
    var after = s.repairedDfm ? s.repairedDfm.openEdges : 0;
    var line = edgeLabel(before) + " -> " + num(after, 0);
    if (s.repairedMesh && s.repairedMesh.watertight) return line + ", watertight";
    var bits = [];
    if (after) bits.push(edgeLabel(after) + " remain");
    if (s.repairedDfm && s.repairedDfm.nonManifold) bits.push(num(s.repairedDfm.nonManifold, 0) + (s.repairedDfm.nonManifold === 1 ? " edge is" : " edges are") + " still shared by more than two faces");
    return line + ". " + (bits.length ? bits.join(". ") + ". " : "") + "The mesh is still not fully closed.";
  }

  function heroRepairBlock(a) {
    var s = meshSession;
    if (!s || a.ext !== "stl" || !s.originalParsed || !s.originalParsed.triangles || !window.EmitRunRepair) return "";
    var needs = s.originalMesh && (!s.originalMesh.watertight || (s.originalDfm && s.originalDfm.nonManifold > 0));
    if (s.repairedParsed) {
      return '<div class="uq-hero-repair">' +
        '<span class="uq-free-tag">Free tool</span>' +
        '<p class="uq-repair-outcome">' + esc(repairOutcomeLine(s)) + '</p>' +
        '<button type="button" class="btn-primary" id="heroDownloadRepairedBtn">Download repaired STL (free)</button>' +
        '<p class="uq-repair-local">Repair and download run in your browser. Nothing is uploaded.</p>' +
        '</div>';
    }
    if (!needs) return "";
    return '<div class="uq-hero-repair">' +
      '<span class="uq-free-tag">Free tool</span>' +
      '<button type="button" class="btn-primary" id="heroRepairMeshBtn"' + (s.repairing ? " disabled" : "") + ">" + (s.repairing ? "Fixing…" : "Fix the mesh, free") + "</button>" +
      (s.repairError ? '<p class="uq-repair-outcome">' + esc(s.repairError) + "</p>" : "") +
      '<p class="uq-repair-local">Repair and download run in your browser. Nothing is uploaded.</p>' +
      '</div>';
  }

  function showPlanError(msg) {
    if (dfmCard) dfmCard.classList.add("hidden");
    ["viewerRepair", "quoteChips", "printFactsInspector"].forEach(function (id) { if ($(id)) $(id).classList.add("hidden"); });
    meshSession = null;
    currentDispatch = null;
    lastRendered = null;
    if (!planEmpty || !planBody) return;
    planEmpty.classList.add("hidden");
    planBody.classList.remove("hidden");
    planBody.innerHTML = '<div class="plan-err">' + esc(msg) + '</div>';
  }

  function analyze(name, buf, hint, forcedParts, sampleKey, silentBoot, checked) {
    var ext = extOf(name);
    if (!FORMAT_LABEL[ext]) {
      showPlanError("Please choose an STL, 3MF or STEP file.");
      return;
    }
    var a = { name: name, ext: ext, size: buf.byteLength, hint: hint, parts: forcedParts || 1, sampleKey: sampleKey || null };
    if (ext === "zip") {
      var entries = parseZipEntries(buf);
      var models = entries.filter(function (e) { return e.ext === "stl" || e.ext === "step" || e.ext === "stp" || e.ext === "3mf" || e.ext === "obj"; });
      a.parts = forcedParts || Math.max(1, models.length);
    }
    var parsed = null;
    if ((ext === "stl" || ext === "3mf") && checked && checked.checked && checked.tris && checked.tris.length) {
      var sharedApi = window.EmitRunIntakeFileCheck;
      var smn = [Infinity, Infinity, Infinity], smx = [-Infinity, -Infinity, -Infinity];
      checked.tris.forEach(function (t) { t.forEach(function (p) {
        for (var k = 0; k < 3; k++) { if (p[k] < smn[k]) smn[k] = p[k]; if (p[k] > smx[k]) smx[k] = p[k]; }
      }); });
      parsed = { triangles: checked.tris.length, dims: sharedApi ? sharedApi.bbox(checked.tris) : checked.bounding_box_mm, min: smn, max: smx, volumeCm3: checked.mesh ? checked.mesh.volume_cm3 : null, degenerate: checked.degenerate || 0, rawTris: checked.tris };
    } else if (ext === "stl") parsed = parseStl(buf);
    if (ext === "3mf" && !parsed && checked && checked.checked && checked.tris && checked.tris.length) {
      var api = window.EmitRunIntakeFileCheck;
      var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      checked.tris.forEach(function (t) { t.forEach(function (p) {
        for (var k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
      }); });
      parsed = { triangles: checked.tris.length, dims: api.bbox(checked.tris), min: mn, max: mx, volumeCm3: checked.mesh.volume_cm3, degenerate: checked.degenerate || 0, rawTris: checked.tris };
    }
    dfmCard.open = false;
    var dfmRes = renderDfm(a, buf, parsed, checked);
    syncDropViewer(name, ext, parsed, dfmRes, !silentBoot);
    if (sampleKey && SCENES[sampleKey]) setScene(SCENES[sampleKey]);
    else if (ext === "stl") {
      var customScene = stlToScene(name, parsed, lastRendered && lastRendered.plan ? lastRendered.plan.cost[0] : 0);
      if (customScene) setScene(customScene);
    }
  }

  /* ---------- Synthetic Sample Buffers ---------- */
  function makeSampleStlBuffer(w, h, d) {
    var tris = [];
    pushBox(tris, 0, 0, 0, w, h, d, "#F6821F", 0);
    var buf = new ArrayBuffer(84 + tris.length * 50);
    var dv = new DataView(buf);
    dv.setUint32(80, tris.length, true);
    for (var i = 0; i < tris.length; i++) {
      var o = 84 + i * 50, t = tris[i];
      dv.setFloat32(o + 12, t.a[0], true); dv.setFloat32(o + 16, t.a[1], true); dv.setFloat32(o + 20, t.a[2], true);
      dv.setFloat32(o + 24, t.b[0], true); dv.setFloat32(o + 28, t.b[1], true); dv.setFloat32(o + 32, t.b[2], true);
      dv.setFloat32(o + 36, t.c[0], true); dv.setFloat32(o + 40, t.c[1], true); dv.setFloat32(o + 44, t.c[2], true);
    }
    return buf;
  }

  var SAMPLES = {
    enclosure4: function () {
      var buf = (window.EmitRunRepair && window.EmitRunRepair.makeSampleMeshBuffer)
        ? window.EmitRunRepair.makeSampleMeshBuffer("enclosure4")
        : makeSampleStlBuffer(140, 80, 36);
      return Promise.resolve({ name: "sensor-enclosure-4-part-hybrid.stl", buf: buf, hint: "hybrid", parts: 4, key: "enclosure4" });
    },
    lamp: function () {
      var buf = (window.EmitRunRepair && window.EmitRunRepair.makeSampleMeshBuffer)
        ? window.EmitRunRepair.makeSampleMeshBuffer("lamp")
        : makeSampleStlBuffer(140, 95, 70);
      return Promise.resolve({ name: "modular-desk-lamp-6-parts.stl", buf: buf, hint: "swarm", parts: 6, key: "lamp" });
    },
    enclosure: function () { return Promise.resolve({ name: "custom-enclosure-assembly-12-parts.3mf", buf: new ArrayBuffer(128400), hint: "swarm", parts: 12, key: "enclosure" }); }
  };

  /* ---------- Dropzone + Sample Wiring ---------- */
  var localFileSeq = 0;
  var quoteMesh = null;
  function clearQuoteMesh() {
    quoteMesh = null;
  }
  function rejectLocalFile(msg) {
    clearQuoteMesh();
    lastPlanSummary = null;
    showPlanError(msg);
    var el = $("buyerFile");
    if (el && (el.dataset.autofilled === "1" || el.dataset.autofilled === "plan")) {
      el.value = "";
      delete el.dataset.autofilled;
      var hint = $("buyerFileHint");
      if (hint) hint.hidden = true;
    }
  }
  function handleFile(file) {
    if (!file) return;
    var seq = ++localFileSeq;
    clearQuoteMesh();
    var ext = extOf(file.name);
    if (["stl", "3mf", "step", "stp"].indexOf(ext) < 0) {
      rejectLocalFile(/^(gcode|gco|bgcode|g|nc|tap)$/.test(ext)
        ? "Machine files (G-code) are not accepted. Please choose an STL, 3MF or STEP file."
        : "Please choose an STL, 3MF or STEP file.");
      return;
    }
    if (file.size > 26214400) {
      rejectLocalFile("That file is larger than 25 MB. Please choose a smaller file or paste a link.");
      return;
    }
    if (file.size === 0) { rejectLocalFile("That file is empty."); return; }
    var checked = window.EmitRunIntakeFileCheck ? window.EmitRunIntakeFileCheck.inspect(file) : Promise.resolve({ ok: true });
    checked.then(function (res) {
      if (seq !== localFileSeq) return;
      if (!res || res.blocking) { rejectLocalFile((res && res.message) || "Could not check this file."); return; }
      return file.arrayBuffer().then(function (buf) {
        if (seq !== localFileSeq) return;
        document.querySelectorAll(".chip").forEach(function (c) { c.classList.remove("active"); });
        analyze(file.name, buf, null, null, null, false, res);
        rememberSharedFile(file, res, buf);
        syncBuyerCardFromShared(file, res, false);
        var useBtn = $("useFileInRequestBtn");
        if (useBtn) useBtn.hidden = false;
      });
    }).catch(function () {
      if (seq === localFileSeq) rejectLocalFile("Could not check this file.");
    });
  }

  function rememberSharedFile(file, res, buf) {
    window.EmitRunSharedFile = { file: file, result: res, buf: buf, repaired: false };
  }

  function setAttachVisible(on, repaired) {
    var wrap = $("buyerCadAttachWrap"), label = $("buyerCadAttachLabel"), box = $("buyerCadAttach");
    if (wrap) wrap.hidden = !on;
    if (label) label.textContent = repaired ? "Attach this repaired file to the request" : "Attach this file to the request";
    if (box && !on) box.checked = false;
  }

  function syncBuyerCardFromShared(file, res, repaired) {
    if (!file || !res) return;
    buyerCadState.file = res.blocking || !res.ok ? null : file;
    buyerCadState.result = res;
    buyerCadState.repaired = !!repaired;
    var fileEl = $("buyerFile");
    if (buyerCadState.file && fileEl && (!fileEl.value.trim() || fileEl.dataset.autofilled)) {
      fileEl.value = file.name + (repaired ? " (repaired 3D file)" : " (3D file selected)");
      fileEl.dataset.autofilled = "1";
    }
    setAttachVisible(!!buyerCadState.file, repaired);
    if (buyerCadState.file) renderBuyerCadCheck(file, res, repaired);
    var input = $("buyerCad");
    if (input && buyerCadState.file && window.DataTransfer) {
      try {
        buyerCadState.syncing = true;
        var transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
      } catch (e) {}
      buyerCadState.syncing = false;
    }
  }

  var dropViewer = null;
  var viewerFileLabel = $("viewerFileLabel");
  var viewerPlatePill = $("viewerPlatePill");
  var viewerLegendPill = $("viewerLegendPill");
  var viewerScanOverlay = $("viewerScanOverlay");
  var viewerScanStep = $("viewerScanStep");
  var viewerScanFill = $("viewerScanFill");
  var viewerNonStlNote = $("viewerNonStlNote");
  var viewerNonStlTitle = $("viewerNonStlTitle");
  var nonStlUploadBtn = $("nonStlUploadBtn");
  var toggleOverhangsBtn = $("toggleOverhangsBtn");
  var toggleOpenEdgesBtn = $("toggleOpenEdgesBtn");
  var toggleSpinBtn = $("toggleSpinBtn");
  var resetViewBtn = $("resetViewBtn");
  var scanTimers = [];

  function clearScanTimers() {
    while (scanTimers.length) clearTimeout(scanTimers.pop());
  }

  function runScanAnimation(triCount, isStl) {
    if (!viewerScanOverlay || !viewerScanStep || !viewerScanFill) return;
    clearScanTimers();
    if (reducedMotion) {
      viewerScanOverlay.classList.add("hidden");
      return;
    }
    var steps = isStl ? [
      { t: 0,   pct: "26%", text: "Reading geometry… (" + num(triCount || 0, 0) + " tris)" },
      { t: 135, pct: "56%", text: "Checking overhangs…" },
      { t: 275, pct: "84%", text: "Scanning mesh edges…" },
      { t: 410, pct: "100%", text: "Fitting printer beds… Ready ✓" }
    ] : [
      { t: 0,   pct: "35%", text: "Reading local file metadata…" },
      { t: 190, pct: "78%", text: "Estimating envelope & process…" },
      { t: 360, pct: "100%", text: "Ready ✓" }
    ];
    viewerScanOverlay.classList.remove("hidden");
    steps.forEach(function (st) {
      scanTimers.push(setTimeout(function () {
        viewerScanStep.textContent = st.text;
        viewerScanFill.style.width = st.pct;
      }, st.t));
    });
    scanTimers.push(setTimeout(function () {
      viewerScanOverlay.classList.add("hidden");
      viewerScanFill.style.width = "0%";
    }, isStl ? 560 : 480));
  }

  function updateLegendVisibility() {
    if (!viewerLegendPill || !dropViewer) return;
    var st = dropViewer.getState();
    var fixedLegend = $("viewerFixedLegend");
    if (fixedLegend) fixedLegend.classList.toggle("hidden", !(st.repairHighlighted && st.showOpenEdges));
    viewerLegendPill.classList.toggle("hidden", !st.showOverhangs && !st.showOpenEdges);
  }

  function initDropViewer() {
    var vCanvas = $("dropViewerCanvas");
    if (!vCanvas || !window.EmitRunViewer3D) return;
    dropViewer = window.EmitRunViewer3D.create(vCanvas, {
      onPlateStatus: function (plate, fits) {
        if (!viewerPlatePill) return;
        viewerPlatePill.textContent = plate.label + " · " + (fits ? "Fits" : "Exceeds bed");
        viewerPlatePill.classList.toggle("plate-exceeds", !fits);
      }
    });
    document.querySelectorAll("[data-plate]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        document.querySelectorAll("[data-plate]").forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        if (dropViewer) dropViewer.setPlate(btn.getAttribute("data-plate"));
      });
    });
    if (toggleOverhangsBtn) {
      toggleOverhangsBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var next = toggleOverhangsBtn.getAttribute("aria-pressed") !== "true";
        toggleOverhangsBtn.setAttribute("aria-pressed", next ? "true" : "false");
        toggleOverhangsBtn.classList.toggle("active", next);
        if (dropViewer) dropViewer.setShowOverhangs(next);
        updateLegendVisibility();
      });
    }
    if (toggleOpenEdgesBtn) {
      toggleOpenEdgesBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var next = toggleOpenEdgesBtn.getAttribute("aria-pressed") !== "true";
        toggleOpenEdgesBtn.setAttribute("aria-pressed", next ? "true" : "false");
        toggleOpenEdgesBtn.classList.toggle("active", next);
        if (dropViewer) dropViewer.setShowOpenEdges(next);
        updateLegendVisibility();
      });
    }
    if (toggleSpinBtn) {
      if (reducedMotion) {
        toggleSpinBtn.setAttribute("aria-pressed", "false");
        toggleSpinBtn.textContent = "Spin";
      }
      toggleSpinBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!dropViewer) return;
        var next = !dropViewer.isSpinning();
        dropViewer.setSpinning(next);
        toggleSpinBtn.setAttribute("aria-pressed", next ? "true" : "false");
        toggleSpinBtn.textContent = next ? "Pause" : "Spin";
      });
    }
    if (resetViewBtn) {
      resetViewBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (dropViewer) dropViewer.resetView();
      });
    }
  }
  initDropViewer();

  function syncDropViewer(name, ext, parsed, dfm, shouldScan) {
    if (viewerFileLabel) viewerFileLabel.textContent = name;
    var isStlMesh = ext === "stl" && parsed && parsed.triangles > 0;
    if (viewerNonStlNote) {
      viewerNonStlNote.classList.toggle("hidden", isStlMesh);
      if (!isStlMesh && viewerNonStlTitle) {
        viewerNonStlTitle.textContent = name + " (" + ext.toUpperCase() + ") loaded locally";
      }
    }
    if (dropViewer && isStlMesh) {
      dropViewer.setMesh(parsed);
      /* Enable X-Ray pills by default when issues exist, keep user-toggleable */
      if (toggleOverhangsBtn && dfm) {
        var hasOver = dfm.overhangPct > 0.5;
        toggleOverhangsBtn.setAttribute("aria-pressed", hasOver ? "true" : "false");
        toggleOverhangsBtn.classList.toggle("active", hasOver);
        dropViewer.setShowOverhangs(hasOver);
      }
      if (toggleOpenEdgesBtn && dfm) {
        var hasEdges = dfm.openEdges > 0;
        toggleOpenEdgesBtn.setAttribute("aria-pressed", hasEdges ? "true" : "false");
        toggleOpenEdgesBtn.classList.toggle("active", hasEdges);
        dropViewer.setShowOpenEdges(hasEdges);
      }
      updateLegendVisibility();
    }
    if (shouldScan) runScanAnimation(parsed ? parsed.triangles : 0, isStlMesh);
  }

  if (dropzone && fileInput) {
    if (browseBtn) browseBtn.addEventListener("click", function (e) { e.stopPropagation(); fileInput.click(); });
    if (nonStlUploadBtn) nonStlUploadBtn.addEventListener("click", function (e) { e.stopPropagation(); fileInput.click(); });
    fileInput.addEventListener("change", function () { handleFile(fileInput.files && fileInput.files[0]); fileInput.value = ""; });
    ["dragenter", "dragover"].forEach(function (ev) {
      dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.add("drag"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.remove("drag"); });
    });
    dropzone.addEventListener("drop", function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 1) { localFileSeq++; rejectLocalFile("Please choose one file, up to 25 MB per file."); return; }
      handleFile(files && files[0]);
    });
  }
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  document.querySelectorAll(".chip").forEach(function (chip) {
    chip.addEventListener("click", function (e) {
      e.stopPropagation();
      localFileSeq++;
      clearQuoteMesh();
      document.querySelectorAll(".chip").forEach(function (c) { c.classList.remove("active"); });
      chip.classList.add("active");
      var key = chip.dataset.sample;
      SAMPLES[key]().then(function (s) { analyze(s.name, s.buf, s.hint, s.parts, s.key); });
    });
  });

  /* ---------- Agent Prompt Copy ---------- */
  var promptCache = {};
  function loadPrompt(src) {
    if (promptCache[src]) return Promise.resolve(promptCache[src]);
    return fetch(src).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }).then(function (t) { promptCache[src] = t; return t; });
  }
  document.querySelectorAll("[data-copy-src]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      loadPrompt(btn.getAttribute("data-copy-src")).then(copyText).then(function () {
        showToast("Prompt copied ✓");
        var lbl = btn.querySelector(".pill-btn-label");
        if (lbl) { var prev = lbl.textContent; lbl.textContent = "Copied ✓"; setTimeout(function () { lbl.textContent = prev; }, 1800); }
      }, function () { showToast("Could not copy. Open prompt.md and copy it manually."); });
    });
  });


  /* ---------- Early-Access Intake (Maker / Buyer) ---------- */
  var lastPlanSummary = null;
  var intakeTabs = Array.prototype.slice.call(document.querySelectorAll(".intake-tab"));
  var formMaker = $("formMaker"), formBuyer = $("formBuyer"), intakeConfirm = $("intakeConfirm");

  function setIntakeTab(role, focus) {
    role = role === "maker" ? "maker" : "buyer";
    intakeTabs.forEach(function (t) {
      var on = t.dataset.tab === role;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    if (formMaker) formMaker.classList.toggle("hidden", role !== "maker");
    if (formBuyer) formBuyer.classList.toggle("hidden", role !== "buyer");
    if (intakeConfirm) intakeConfirm.classList.add("hidden");
  }
  function scrollToIntake(role) {
    setIntakeTab(role, false);
    var sec = $("intake");
    if (sec) sec.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    try { history.replaceState(null, "", role === "maker" ? "#intake-maker" : "#intake-buyer"); } catch (e) {}
  }
  intakeTabs.forEach(function (t, idx) {
    t.addEventListener("click", function () { setIntakeTab(t.dataset.tab, false); });
    t.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        var next = intakeTabs[(idx + 1) % intakeTabs.length];
        setIntakeTab(next.dataset.tab, true);
      }
    });
  });
  document.querySelectorAll("[data-intake-tab]").forEach(function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
      scrollToIntake(el.getAttribute("data-intake-tab"));
    });
  });
  if (location.hash === "#join") setIntakeTab("maker", false);
  function requestedIntakeTab() {
    var q = "";
    try { q = new URLSearchParams(location.search).get("tab") || ""; } catch (e) {}
    if (q === "buyer" || q === "maker") return q;
    var h = location.hash || "";
    var m = h.match(/^#intake\?(?:.*&)?tab=(buyer|maker)(?:&.*)?$/);
    if (m) return m[1];
    if (h === "#intake-buyer") return "buyer";
    if (h === "#intake-maker" || h === "#join") return "maker";
    return "";
  }
  function applyHashTab(isInitialLoad) {
    var h = location.hash || "";
    var tab = requestedIntakeTab();
    if (tab) setIntakeTab(tab, false);
    if (tab || /^#intake(\?|-buyer$|-maker$|$)/.test(h)) scrollHashToIntake(isInitialLoad === true);
  }
  function scrollHashToIntake(initial) {
    var sec = $("intake");
    if (!sec) return;
    var go = function () { sec.scrollIntoView({ behavior: initial || reducedMotion ? "auto" : "smooth", block: "start" }); };
    if (initial) {
      // Wait for layout/tab switch, then correct again after full load (fonts, 3D scene) in case the browser resets scroll.
      requestAnimationFrame(function () { requestAnimationFrame(go); });
      if (document.readyState !== "complete") window.addEventListener("load", function () { setTimeout(go, 50); }, { once: true });
      else setTimeout(go, 50);
    } else {
      requestAnimationFrame(go);
    }
  }
  applyHashTab(true);
  window.addEventListener("hashchange", function () { applyHashTab(false); });

  function planSummaryLine(a, plan) {
    var bits = [a.name, FORMAT_LABEL[a.ext] || a.ext.toUpperCase(), fmtBytes(a.size)];
    bits.push(plan.parts + " part" + (plan.parts > 1 ? "s" : ""));
    if (a.dims) bits.push(num(a.dims[0], 0) + " x " + num(a.dims[1], 0) + " x " + num(a.dims[2], 0) + " mm");
    bits.push("Suggested: " + plan.process);
    if (quoteMesh) bits.push("Plastic ~" + num(quoteMesh.grams, 2) + " g");
    bits.push("Instant est. " + currentCurrency + " " + Math.round(convertFromUsd(plan.cost[0])) + "-" + Math.round(convertFromUsd(plan.cost[1])));
    return bits.join(" | ");
  }
  function processFromPlan(plan) {
    if (/hybrid/i.test(plan.process)) return "Hybrid 3D + CNC Swarm";
    if (/cnc/i.test(plan.process)) return "CNC Machining";
    return "3D Print";
  }
  function sendPlanToIntake() {
    if (!lastPlanSummary || !formBuyer) return;
    var fileEl = $("buyerFile"), hint = $("buyerFileHint"), proj = $("buyerProject");
    fileEl.value = lastPlanSummary.line;
    fileEl.dataset.autofilled = "plan";
    transferredQuoteMesh = quoteMesh;
    transferredQuoteLine = lastPlanSummary.line;
    if (hint) hint.hidden = false;
    if (proj && (!proj.value.trim() || proj.dataset.autofilled === "1")) {
      proj.value = lastPlanSummary.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ");
      proj.dataset.autofilled = "1";
    }
    var radio = formBuyer.querySelector('input[name="process"][value="' + lastPlanSummary.process + '"]');
    if (radio) {
      if (radio.type === "hidden") radio.value = lastPlanSummary.process;
      else radio.checked = true;
    }
    if (window.EmitRunBuyerStage && window.EmitRunBuyerStage.takeFileRequest()) {
      setIntakeTab("buyer", false);
      window.EmitRunBuyerStage.fileRequest();
      return;
    }
    scrollToIntake("buyer");
    try { history.replaceState(null, "", "#intake-buyer"); } catch (e) {}
    var region = $("buyerRegion");
    setTimeout(function () { (region || fileEl).focus({ preventScroll: true }); }, reducedMotion ? 0 : 650);
  }

  (function () {
    var proj = $("buyerProject");
    if (proj) proj.addEventListener("input", function () { delete proj.dataset.autofilled; });
  })();

  function setFieldError(input, errEl, msg) {
    if (errEl) { errEl.textContent = msg || ""; errEl.hidden = !msg; }
    if (input) { if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); }
  }
  function val(form, name) { var el = form.elements[name]; return el && typeof el.value === "string" ? el.value.trim() : ""; }
  function checkedValue(form, name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }

  var buyerPhotoState = { meta: null, url: null };
  var PHOTO_MAX_BYTES = 12 * 1024 * 1024;

  function clearBuyerPhoto() {
    var input = $("buyerPhoto"), preview = $("buyerPhotoPreview"), thumb = $("buyerPhotoThumb");
    buyerPhotoState = { meta: null, url: null };
    if (input) input.value = "";
    if (thumb) thumb.removeAttribute("src");
    if (preview) { preview.classList.add("hidden"); preview.hidden = true; }
    setFieldError(input, $("errBuyerPhoto"), "");
  }

  function renderBuyerPhotoPreview(meta) {
    var preview = $("buyerPhotoPreview"), thumb = $("buyerPhotoThumb");
    var nameEl = $("buyerPhotoName"), metaEl = $("buyerPhotoMeta");
    if (!preview || !thumb || !meta) return;
    buyerPhotoState = { meta: meta, url: meta.preview || null };
    if (meta.preview) thumb.src = meta.preview;
    if (nameEl) nameEl.textContent = meta.name;
    var bits = [meta.type || "image", fmtBytes(meta.size_bytes)];
    if (meta.width && meta.height) bits.push(meta.width + " × " + meta.height + " px");
    if (metaEl) metaEl.textContent = bits.join(" · ");
    preview.hidden = false;
    preview.classList.remove("hidden");
  }

  function readBuyerPhoto(file) {
    return new Promise(function (resolve) {
      if (!file) { resolve(null); return; }
      var type = String(file.type || "");
      var name = String(file.name || "");
      var looksImage = type.indexOf("image/") === 0 || /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i.test(name);
      if (!looksImage) {
        resolve({ error: "Please choose an image file (photo)." });
        return;
      }
      if (file.size > PHOTO_MAX_BYTES) {
        resolve({ error: "Please choose a photo smaller than 12 MB." });
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || "");
        var img = new Image();
        img.onload = function () {
          resolve({
            meta: {
              name: name.slice(0, 120) || "photo",
              type: (type || "image/*").slice(0, 80),
              size_bytes: file.size,
              width: img.naturalWidth || 0,
              height: img.naturalHeight || 0,
              stored: "metadata_only",
              preview: dataUrl
            }
          });
        };
        img.onerror = function () {
          resolve({ error: "Could not read that image. Try a JPG, PNG, or WebP photo." });
        };
        img.src = dataUrl;
      };
      reader.onerror = function () {
        resolve({ error: "Could not read that image. Try a JPG, PNG, or WebP photo." });
      };
      reader.readAsDataURL(file);
    });
  }

  /* Buyer 3D file: browser-side check (intake-file-check.js) and upload on submit. */
  var buyerCadState = { file: null, result: null, seq: 0 };
  var transferredQuoteMesh = null, transferredQuoteLine = null;

  function fmtMm(n) { return (Math.round(n * 100) / 100).toLocaleString("en-US"); }
  function fmtInt(n) { return Number(n || 0).toLocaleString("en-US"); }

  function hideBuyerCadCheck() {
    var box = $("buyerCadCheck"), canvas = $("buyerCadPreview"), list = $("buyerCadCheckList");
    if (list) list.textContent = "";
    if (canvas) canvas.hidden = true;
    if (box) { box.classList.add("hidden"); box.hidden = true; }
  }

  function addCheckLine(list, text, kind) {
    var li = document.createElement("li");
    li.textContent = text;
    if (kind) li.className = "cad-check-" + kind;
    list.appendChild(li);
  }

  function renderBuyerCadCheck(file, res, repaired) {
    var box = $("buyerCadCheck"), canvas = $("buyerCadPreview"), list = $("buyerCadCheckList");
    if (!box || !list) return;
    list.textContent = "";
    addCheckLine(list, file.name + " · " + (file.size >= 1048576 ? (file.size / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(file.size / 1024)) + " KB") + (repaired ? " · repaired" : ""));
    if (!res || !res.ok) {
      addCheckLine(list, (res && res.message) || "Could not check this file.", "bad");
    } else if (!res.checked) {
      addCheckLine(list, res.message, "note");
    } else {
      var d = res.bounding_box_mm;
      addCheckLine(list, "Size: " + fmtMm(d[0]) + " × " + fmtMm(d[1]) + " × " + fmtMm(d[2]) + " mm", "ok");
      addCheckLine(list, "Triangles: " + fmtInt(res.triangles), "ok");
      if (res.watertight) addCheckLine(list, "Watertight: yes, the mesh is closed", "ok");
      else addCheckLine(list, "Watertight: no, " + fmtInt(res.openEdges) + " open edge" + (res.openEdges === 1 ? "" : "s") + (res.nonManifold ? " and " + fmtInt(res.nonManifold) + " non-manifold edge" + (res.nonManifold === 1 ? "" : "s") : "") + ". You can still submit; a maker may need to repair it.", "warn");
    }
    var oldDetails = box.querySelector(".cad-details");
    if (oldDetails) oldDetails.remove();
    if (res && res.ok && res.checked && window.EmitRunIntakeFileCheck && window.EmitRunIntakeFileCheck.renderDetails) {
      window.EmitRunIntakeFileCheck.renderDetails(box, res);
    }
    box.classList.remove("hidden");
    box.hidden = false;
    if (canvas) {
      canvas.hidden = true;
      if (res && res.ok && res.checked && res.tris && window.EmitRunIntakeFileCheck) {
        canvas.hidden = false;
        window.EmitRunIntakeFileCheck.renderPreview(canvas, res.tris).then(function (drawn) { if (!drawn) canvas.hidden = true; });
      }
    }
  }

  function clearBuyerCad() {
    buyerCadState = { file: null, result: null, seq: buyerCadState.seq + 1 };
    hideBuyerCadCheck();
    setAttachVisible(false, false);
    setFieldError($("buyerCad"), $("errBuyerCad"), "");
  }

  /* Human check for buyer file uploads. The server verifies the token. */
  var turnstileLoading = null;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (!turnstileLoading) {
      turnstileLoading = new Promise(function (resolve, reject) {
        var script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.onload = function () {
          if (window.turnstile) resolve(window.turnstile);
          else { turnstileLoading = null; script.remove(); reject(new Error("Verification unavailable")); }
        };
        script.onerror = function () {
          turnstileLoading = null;
          script.remove();
          reject(new Error("Verification unavailable"));
        };
        document.head.appendChild(script);
      });
    }
    return turnstileLoading;
  }

  function uploadVerificationToken() {
    return fetch("/api/intake-upload-check", { headers: { "Accept": "application/json" }, cache: "no-store" })
      .then(function (r) {
        if (!r.ok) return "";
        return r.json().then(function (cfg) {
          if (!cfg || !cfg.required || !cfg.siteKey) return "";
          return loadTurnstile().then(function (ts) {
            return new Promise(function (resolve) {
              var box = $("buyerUploadVerification");
              if (!box) { resolve(""); return; }
              var widget = null, done = false;
              function finish(token) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                if (widget !== null) { try { ts.remove(widget); } catch (e) { /* already removed */ } }
                box.hidden = true;
                resolve(token || "");
              }
              var timer = setTimeout(function () { finish(""); }, 60000);
              box.hidden = false;
              try {
                widget = ts.render(box, {
                  sitekey: cfg.siteKey,
                  action: "intake_upload",
                  size: window.innerWidth < 400 ? "compact" : "flexible",
                  appearance: "interaction-only",
                  callback: function (token) { finish(token); },
                  "error-callback": function () { finish(""); return true; },
                  "expired-callback": function () { finish(""); }
                });
              } catch (e) { finish(""); }
            });
          });
        });
      }).catch(function () { return ""; });
  }

  (function bindBuyerCad() {
    var input = $("buyerCad");
    if (!input) return;
    input.addEventListener("change", function () {
      if (buyerCadState.syncing) return;
      var file = input.files && input.files[0];
      var fileEl = $("buyerFile");
      clearBuyerCad();
      if (!file) {
        if (fileEl && fileEl.dataset.autofilled) { fileEl.value = ""; delete fileEl.dataset.autofilled; }
        return;
      }
      var seq = buyerCadState.seq;
      if (fileEl && fileEl.dataset.autofilled) { fileEl.value = ""; delete fileEl.dataset.autofilled; }
      handleFile(file);
      var wait = 0;
      (function poll() {
        if (seq !== buyerCadState.seq) return;
        var shared = window.EmitRunSharedFile;
        if (shared && shared.file === file && shared.result) {
          if (shared.result.blocking || !shared.result.ok) {
            buyerCadState.file = null;
            hideBuyerCadCheck();
            setAttachVisible(false, false);
            setFieldError(input, $("errBuyerCad"), shared.result.message || "Could not check this file.");
          }
          return;
        }
        if (++wait > 80) return;
        setTimeout(poll, 50);
      })();
    });
  })();

  function syncBuyerCurrencyFields() {
    ["buyerSupplierCurrency", "buyerMaxPayCurrency"].forEach(function (id) {
      var el = $(id);
      if (el && (currentCurrency === "USD" || currentCurrency === "EUR" || currentCurrency === "GBP")) {
        el.value = currentCurrency;
      }
    });
  }
  syncBuyerCurrencyFields();
  if (currencySelect) {
    currencySelect.addEventListener("change", syncBuyerCurrencyFields);
  }

  (function bindDesignLicense() {
    var select = $("buyerDesignLicense");
    var flow = $("buyerNcFlow");
    var noteWrap = $("buyerPermissionNoteWrap");
    var askWrap = $("buyerDesignerAskWrap");
    if (!select || !flow) return;
    function sync() {
      var nc = select.value === "cc-by-nc" || select.value === "unsure";
      flow.hidden = !nc;
      var choice = checkedValue($("formBuyer"), "nc_permission_choice");
      if (noteWrap) noteWrap.hidden = !(nc && choice === "claimed");
      if (askWrap) askWrap.hidden = !(nc && choice === "ask");
    }
    select.addEventListener("change", sync);
    if ($("formBuyer")) $("formBuyer").addEventListener("change", sync);
    sync();
  })();

  (function bindBuyerPhoto() {
    var input = $("buyerPhoto"), clearBtn = $("buyerPhotoClear");
    if (input) {
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) { clearBuyerPhoto(); return; }
        readBuyerPhoto(file).then(function (res) {
          if (!res || res.error) {
            clearBuyerPhoto();
            setFieldError(input, $("errBuyerPhoto"), (res && res.error) || "Could not read that photo.");
            return;
          }
          setFieldError(input, $("errBuyerPhoto"), "");
          renderBuyerPhotoPreview(res.meta);
        });
      });
    }
    if (clearBtn) clearBtn.addEventListener("click", function () { clearBuyerPhoto(); });
  })();

  function validateIntake(form) {
    var role = form.dataset.role, errors = [], payload;
    if (role === "maker") {
      var cats = Array.prototype.slice.call(form.querySelectorAll('input[name="categories"]:checked')).map(function (c) { return c.value; });
      var fs = $("makerCategories");
      setFieldError(null, $("errMakerCategories"), cats.length ? "" : "Pick at least one machine category.");
      if (fs) fs.classList.toggle("fieldset-invalid", !cats.length);
      if (!cats.length) errors.push(fs);
      var models = val(form, "models");
      var picked = Array.prototype.slice.call(form.querySelectorAll('input[name="printers"]:checked')).map(function (c) { return c.value; });
      setFieldError($("makerModels"), $("errMakerModels"), models || picked.length ? "" : "Tap your printer(s), or type the model under Other.");
      if (!models && !picked.length) errors.push($("makerModels"));
      var region = val(form, "region");
      setFieldError($("makerRegion"), $("errMakerRegion"), region ? "" : "Add your city or postal area.");
      if (!region) errors.push($("makerRegion"));
      var pickup = checkedValue(form, "local_pickup");
      var pickupFs = $("makerPickup");
      setFieldError(null, $("errMakerPickup"), pickup ? "" : "Say whether you offer pickup.");
      if (pickupFs) pickupFs.classList.toggle("fieldset-invalid", !pickup);
      if (!pickup) errors.push(pickupFs);
      var turnaround = checkedValue(form, "turnaround");
      var turnFs = $("makerTurnaround");
      setFieldError(null, $("errMakerTurnaround"), turnaround ? "" : "Pick a typical turnaround window.");
      if (turnFs) turnFs.classList.toggle("fieldset-invalid", !turnaround);
      if (!turnaround) errors.push(turnFs);
      var webhook = form.elements["webhook_api_opt_in"];
      payload = {
        categories: cats,
        models: models,
        printers: picked,
        materials: val(form, "materials"),
        region: region,
        country: val(form, "country"),
        hourly_rate: val(form, "hourly_rate"),
        local_pickup: pickup === "yes",
        delivery: !!(form.elements["delivery"] && form.elements["delivery"].checked),
        turnaround: turnaround,
        nozzle_mm: val(form, "nozzle_mm"),
        enclosed: !!(form.elements["enclosed"] && form.elements["enclosed"].checked),
        tolerance_mm: val(form, "tolerance_mm"),
        lead_time_days: val(form, "lead_time_days"),
        material_colours: val(form, "material_colours"),
        accepting_jobs: !(form.elements["accepting_jobs"] && !form.elements["accepting_jobs"].checked),
        webhook_api_opt_in: !!(webhook && webhook.checked)
      };
    } else {
      var project = val(form, "project");
      var fileDetails = val(form, "file_details");
      var cadInput = $("buyerCad");
      var cadFile = buyerCadState.file || (cadInput && cadInput.files && cadInput.files[0]);
      if (cadFile && !fileDetails && !(buyerCadState.result && (buyerCadState.result.blocking || !buyerCadState.result.ok)) && buyerCadState.file === cadFile) fileDetails = cadFile.name + (buyerCadState.repaired ? " (repaired 3D file)" : " (3D file selected)");
      if (cadFile && buyerCadState.result && buyerCadState.result.blocking) {
        setFieldError(cadInput, $("errBuyerCad"), buyerCadState.result.message);
        errors.push(cadInput);
      }
      var photoInput = $("buyerPhoto");
      var photoFile = photoInput && photoInput.files && photoInput.files[0];
      var hasPart = !!(project || fileDetails || buyerPhotoState.meta);
      setFieldError($("buyerProject"), $("errBuyerProject"), hasPart ? "" : "Add a 3D file or link, a photo, or a part name / part number.");
      if (!hasPart) errors.push($("buyerProject"));
      var qtyRaw = val(form, "quantity");
      var qty = qtyRaw ? parseInt(qtyRaw, 10) : 1;
      var qtyOk = qty >= 1 && qty <= 100000;
      var procEl = form.elements["process"];
      var proc = procEl && procEl.value ? procEl.value : "3D Print";
      var needed = checkedValue(form, "needed_within");
      var neededFs = $("buyerNeeded");
      setFieldError(null, $("errBuyerNeeded"), needed ? "" : "Say when you need the part.");
      if (neededFs) neededFs.classList.toggle("fieldset-invalid", !needed);
      if (!needed) errors.push(neededFs);
      var bregion = val(form, "region");
      setFieldError($("buyerRegion"), $("errBuyerRegion"), bregion ? "" : "Add your city or postal area.");
      if (!bregion) errors.push($("buyerRegion"));
      var fulfillment = checkedValue(form, "fulfillment");
      var fulFs = $("buyerFulfillment");
      setFieldError(null, $("errBuyerFulfillment"), fulfillment ? "" : "Choose Pickup or Delivery.");
      if (fulFs) fulFs.classList.toggle("fieldset-invalid", !fulfillment);
      if (!fulfillment) errors.push(fulFs);
      if (photoFile && !buyerPhotoState.meta) {
        setFieldError(photoInput, $("errBuyerPhoto"), "Wait for the photo preview, or remove the file and try again.");
        errors.push(photoInput);
      }
      if (cadFile && (!buyerCadState.result || buyerCadState.file !== cadFile) && errors.indexOf(cadInput) < 0) {
        setFieldError(cadInput, $("errBuyerCad"), "Wait for the 3D file check to finish, or choose the file again.");
        errors.push(cadInput);
      }
      payload = {
        project: project || (buyerPhotoState.meta ? "Photo request" : "File request"),
        quantity: qtyOk ? qty : 1,
        process: proc,
        region: bregion,
        timeline: needed,
        needed_within: needed,
        file_details: fileDetails,
        fulfillment: fulfillment
      };
      if (cadFile && buyerCadState.file === cadFile && window.EmitRunIntakeFileCheck && window.EmitRunIntakeFileCheck.measurements) {
        var measured = window.EmitRunIntakeFileCheck.measurements(buyerCadState.result);
        if (measured) payload.mesh = measured;
      } else if (!cadFile && transferredQuoteMesh && fileDetails === transferredQuoteLine) {
        payload.mesh = transferredQuoteMesh;
      }
      var designSha = (meshSession && meshSession.sha256) || (window.EmitRunSharedFile && window.EmitRunSharedFile.sha256) || "";
      if (/^[a-f0-9]{64}$/.test(designSha)) payload.sha256 = designSha;
      var supplierQuote = val(form, "supplier_quote_amount");
      if (supplierQuote) {
        payload.supplier_quote_amount = Number(supplierQuote);
        payload.supplier_quote_currency = val(form, "supplier_quote_currency") || currentCurrency;
      }
      var supplierWait = checkedValue(form, "supplier_wait");
      if (supplierWait) payload.supplier_wait = supplierWait;
      var maxPay = val(form, "max_pay_amount");
      if (maxPay) {
        payload.max_pay_amount = Number(maxPay);
        payload.max_pay_currency = val(form, "max_pay_currency") || currentCurrency;
      }
      var buyerType = checkedValue(form, "buyer_type");
      if (buyerType) payload.buyer_type = buyerType;
      if (buyerPhotoState.meta) {
        payload.photo = {
          name: buyerPhotoState.meta.name,
          type: buyerPhotoState.meta.type,
          size_bytes: buyerPhotoState.meta.size_bytes,
          width: buyerPhotoState.meta.width,
          height: buyerPhotoState.meta.height,
          stored: "metadata_only"
        };
      }
      var designLicense = val(form, "design_license");
      var needsLicense = !!(cadFile || /https?:\/\//i.test(fileDetails) || /\.(stl|3mf|step|stp)\b/i.test(fileDetails));
      var allowedLicenses = ["own", "cc0", "cc-by", "cc-by-sa", "cc-by-nc", "permission", "unsure"];
      var licenseEl = $("buyerDesignLicense");
      var licenseErr = "";
      if (needsLicense && !designLicense) licenseErr = "Say whether this is your own design, or choose the licence of the downloaded design.";
      else if (designLicense && allowedLicenses.indexOf(designLicense) < 0) licenseErr = "Choose Own design, CC0, CC BY, CC BY-SA, CC BY-NC (or other non-commercial), explicit permission from designer, or Not sure.";
      setFieldError(licenseEl, $("errBuyerDesignLicense"), licenseErr);
      if (licenseErr) errors.push(licenseEl);
      if (designLicense && !licenseErr) payload.design_license = designLicense;
      if (designLicense === "cc-by-nc" || designLicense === "unsure") {
        var ncChoice = checkedValue(form, "nc_permission_choice");
        var ncErr = $("errBuyerNcChoice");
        setFieldError(null, ncErr, ncChoice ? "" : "Choose whether you already have permission, or ask us to contact the designer.");
        if (!ncChoice) errors.push($("buyerNcFlow"));
        if (ncChoice === "claimed") {
          var note = val(form, "permission_note");
          setFieldError($("buyerPermissionNote"), $("errBuyerPermissionNote"), note.length >= 3 ? "" : "Say where or how you have the designer's permission (a link or a short note).");
          if (note.length < 3) errors.push($("buyerPermissionNote"));
          else {
            payload.permission_claimed = true;
            payload.permission_note = note;
          }
        } else if (ncChoice === "ask") {
          var askUrl = val(form, "designer_ask_url");
          if (askUrl) payload.designer_ask_url = askUrl;
        }
      }
    }
    var terms = form.elements["pilot_terms_accepted"];
    var termsOk = !!(terms && terms.checked);
    setFieldError(terms, $(role === "maker" ? "errMakerTerms" : "errBuyerTerms"), termsOk ? "" : "Please tick the early-access pilot acceptance box to continue.");
    if (!termsOk) errors.push(terms);
    payload.pilot_terms_accepted = termsOk;
    payload.pilot_terms_version = "pilot-v0.4";

    var contact = val(form, "contact");
    var cErr = role === "maker" ? $("errMakerContact") : $("errBuyerContact");
    var cEl = role === "maker" ? $("makerContact") : $("buyerContact");
    setFieldError(cEl, cErr, contact.length >= 3 ? "" : "Add an email, X handle, or GitHub handle so we can reply.");
    if (contact.length < 3) errors.push(cEl);
    return { ok: !errors.length, first: errors[0], body: { role: role, contact: contact, website_url: val(form, "website_url"), pilot_terms_accepted: payload.pilot_terms_accepted, data: payload } };
  }

  [formMaker, formBuyer].forEach(function (form) {
    if (!form) return;
    function clearEditedError(t) {
      if (!t) return;
      if (t.getAttribute && t.getAttribute("aria-invalid") === "true") t.removeAttribute("aria-invalid");
      var errId = t.getAttribute && t.getAttribute("aria-describedby");
      if (errId) {
        errId.split(/\s+/).forEach(function (id) {
          var err = $(id);
          if (err && err.classList.contains("field-err")) { err.textContent = ""; err.hidden = true; }
        });
      }
      var group = t.closest && (t.closest(".pill-checks") || t.closest("fieldset"));
      if (group) {
        group.classList.remove("fieldset-invalid");
        var host = group.closest("fieldset") || group;
        host.classList.remove("fieldset-invalid");
        var fsErr = host.querySelector(".field-err");
        if (fsErr) { fsErr.textContent = ""; fsErr.hidden = true; }
      }
      if (t.name === "pilot_terms_accepted") {
        var termsErr = $(form.dataset.role === "maker" ? "errMakerTerms" : "errBuyerTerms");
        if (termsErr) { termsErr.textContent = ""; termsErr.hidden = true; }
      }
      var status = form.querySelector(".intake-status");
      if (status && status.classList.contains("err")) {
        status.textContent = "";
        status.classList.remove("err");
      }
    }
    form.addEventListener("input", function (e) { clearEditedError(e.target); });
    form.addEventListener("change", function (e) { clearEditedError(e.target); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var status = form.querySelector(".intake-status");
      var btn = form.querySelector(".intake-submit");
      var v = validateIntake(form);
      if (!v.ok) {
        status.textContent = "Please fix the highlighted fields.";
        status.classList.add("err");
        if (v.first && v.first.focus) v.first.focus();
        else if (v.first) { var inp = v.first.querySelector("input"); if (inp) inp.focus(); }
        return;
      }
      status.classList.remove("err");
      status.textContent = "Sending...";
      btn.disabled = true;
      var label = btn.textContent;
      btn.textContent = "Sending...";
      var attachBox = $("buyerCadAttach");
      var uploadFile = form.dataset.role === "buyer" && attachBox && attachBox.checked && buyerCadState.file && !(buyerCadState.result && buyerCadState.result.blocking) ? buyerCadState.file : null;
      var fetchOpts;
      if (uploadFile && window.FormData) {
        var fd = new FormData();
        fd.append("payload", JSON.stringify(v.body));
        fd.append("file", uploadFile, uploadFile.name);
        fetchOpts = { method: "POST", headers: { "Accept": "application/json" }, body: fd };
      } else {
        fetchOpts = { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(v.body) };
      }
      var prepareUpload = uploadFile && window.FormData
        ? uploadVerificationToken().then(function (token) {
            if (token) fetchOpts.body.append("cf-turnstile-response", token);
          })
        : Promise.resolve();
      prepareUpload.then(function () { return fetch("/api/intake", fetchOpts); }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
      }).then(function (res) {
        var savedWithoutFile = res.status === 503 && res.body && res.body.saved === true && res.body.id;
        if ((res.status === 201 && res.body && res.body.ok && res.body.id) || savedWithoutFile) {
          var role = form.dataset.role;
          $("confirmTitle").textContent = role === "maker" ? "Your machine is registered for early access" : "Your pilot quote request is in";
          $("confirmText").textContent = role === "maker"
            ? "Thanks for joining as a founding maker. We will reach out to the contact you shared before the first routed jobs."
            : "Thanks. We will review your part and reply to the contact you shared with a pilot quote.";
          if (uploadFile && res.body.file && res.body.file.stored === false) {
            $("confirmText").textContent = savedWithoutFile && res.body.code === "upload_verification_failed"
              ? res.body.error
              : (savedWithoutFile ? "Uploads are paused right now." : (res.body.error || "Your 3D file was not stored.")) +
                " Your request has been saved without the file. You do not need to send it again.";
          }
          var cityNote = $("confirmCityNote");
          if (cityNote) cityNote.textContent = "We'll let you know when makers near you can take jobs.";
          $("confirmId").textContent = res.body.id;
          formMaker.classList.add("hidden");
          formBuyer.classList.add("hidden");
          intakeConfirm.classList.remove("hidden");
          intakeConfirm.dataset.role = role;
          intakeConfirm.focus({ preventScroll: true });
          showBuyerLiveStatus(role, res.body);
          if (role === "buyer") showMakersNearby(v.body && v.body.data);
          form.reset();
          if (role === "buyer") { clearBuyerPhoto(); clearBuyerCad(); }
          status.textContent = "";
        } else if (res.status === 200 && res.body && res.body.ok) {
          status.textContent = "Thanks.";
        } else {
          status.textContent = (res.body && res.body.error) || "Something went wrong. Please check your details and try again.";
          status.classList.add("err");
        }
      }).catch(function () {
        status.textContent = "Could not reach the server. Please check your connection and try again.";
        status.classList.add("err");
      }).then(function () {
        btn.disabled = false;
        btn.textContent = label;
      });
    });
  });
  var confirmShare = $("confirmShare");
  if (confirmShare) confirmShare.addEventListener("click", function () {
    var url = "https://emitrun.com/#intake-maker";
    var text = "Know someone with a 3D printer? Share emitrun.com/#intake-maker";
    if (navigator.share) {
      navigator.share({ title: "EmitRun", text: text, url: url }).catch(function () {});
      return;
    }
    copyText(url).then(
      function () { showToast("Maker invite link copied."); },
      function () { showToast("Copy emitrun.com/#intake-maker"); }
    );
  });
  var confirmReset = $("confirmReset");
  if (confirmReset) confirmReset.addEventListener("click", function () {
    setIntakeTab(intakeConfirm.dataset.role || "maker", false);
    var first = (intakeConfirm.dataset.role === "buyer" ? formBuyer : formMaker);
    if (intakeConfirm.dataset.role === "buyer") clearBuyerPhoto();
    var inp = first && first.querySelector("input:not([type=hidden])");
    if (inp) inp.focus();
  });


  /* ---------- v12: In-Browser DFM & Machine Fit Check + print summary (client-side only) ---------- */
  var dfmCard = $("dfmCard"), dfmBody = $("dfmBody");
  var lastDfm = null;

  function dfmAnalyzeMesh(parsed) {
    var tris = parsed.rawTris || [], n = tris.length;
    var t0 = performance.now();
    var minZ = parsed.min[2], zSpan = parsed.dims[2] || 0;
    var bedTol = Math.max(0.05, zSpan * 0.002);
    var downArea = 0, overArea = 0, bedArea = 0;
    var maxTris = 600000;
    var step = n > maxTris ? Math.ceil(n / maxTris) : 1;
    var COS45 = Math.SQRT1_2;
    for (var i = 0; i < n; i += step) {
      var t = tris[i];
      var ux = t[1][0] - t[0][0], uy = t[1][1] - t[0][1], uz = t[1][2] - t[0][2];
      var vx = t[2][0] - t[0][0], vy = t[2][1] - t[0][1], vz = t[2][2] - t[0][2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!len) continue;
      var area = len / 2;
      if (nz >= 0) continue; /* upward or vertical faces never need supports */
      var onBed = (t[0][2] - minZ) <= bedTol && (t[1][2] - minZ) <= bedTol && (t[2][2] - minZ) <= bedTol;
      if (onBed) { bedArea += area; continue; }
      downArea += area;
      /* overhang steeper than 45° from vertical  <=>  normal more than 45° below horizontal */
      if ((-nz / len) > COS45 + 1e-9) overArea += area;
    }
    var overhangPct = downArea > 0 ? (overArea / downArea) * 100 : 0;

    /* Manifold / open-edge check on quantized vertices */
    var scale = 1e4; /* 0.0001 mm grid */
    var edges = new Map();
    var timedOut = false, checked = 0;
    for (var j = 0; j < n; j++) {
      if ((j & 4095) === 0 && performance.now() - t0 > 140) { timedOut = true; break; }
      var q = tris[j], keys = [];
      for (var k = 0; k < 3; k++) keys.push(Math.round(q[k][0] * scale) + "," + Math.round(q[k][1] * scale) + "," + Math.round(q[k][2] * scale));
      for (var e = 0; e < 3; e++) {
        var a = keys[e], b = keys[(e + 1) % 3];
        if (a === b) continue;
        var key = a < b ? a + "|" + b : b + "|" + a;
        edges.set(key, (edges.get(key) || 0) + 1);
      }
      checked++;
    }
    var openEdges = 0, nonManifold = 0;
    edges.forEach(function (c) { if (c === 1) openEdges++; else if (c > 2) nonManifold++; });

    var d = parsed.dims.slice().sort(function (x, y) { return x - y; });
    var minDim = d[0];
    var minXY = Math.min(parsed.dims[0], parsed.dims[1]);
    var ratio = minXY > 0 ? parsed.dims[2] / minXY : 0;
    var thin = minDim > 0 && minDim < 1.2;
    var tall = ratio > 8;

    return {
      ms: Math.round((performance.now() - t0) * 10) / 10,
      overhangPct: overhangPct, overhangSampled: step > 1,
      openEdges: openEdges, nonManifold: nonManifold, edgeCheckPartial: timedOut, edgeTrisChecked: checked,
      minDim: minDim, tallRatio: ratio, thin: thin, tall: tall
    };
  }

  function perms3(a) { return [[a[0],a[1],a[2]],[a[0],a[2],a[1]],[a[1],a[0],a[2]],[a[1],a[2],a[0]],[a[2],a[0],a[1]],[a[2],a[1],a[0]]]; }
  function fitsBed(dims, bed) {
    var ps = perms3(dims), bs = bed.slice().sort(function (x, y) { return y - x; });
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i].slice().sort(function (x, y) { return y - x; });
      if (p[0] <= bs[0] + 1e-6 && p[1] <= bs[1] + 1e-6 && p[2] <= bs[2] + 1e-6) return true;
    }
    /* axis-aligned orientations only for CNC would be stricter; allow any 90° rotation for both */
    return false;
  }

  function objBounds(buf) {
    var text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    var re = /^v\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/gm;
    var m, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], count = 0;
    while ((m = re.exec(text)) !== null) {
      for (var k = 0; k < 3; k++) { var v = parseFloat(m[k + 1]); if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
      count++;
    }
    return count ? { vertices: count, dims: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] } : null;
  }
  function stepBounds(buf) {
    var text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    var unit = /SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\./.test(text) ? "mm" : (/CONVERSION_BASED_UNIT\s*\(\s*'INCH'/.test(text) ? "inch" : "model units");
    var re = /CARTESIAN_POINT\s*\(\s*'[^']*'\s*,\s*\(([^)]*)\)/g;
    var m, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], count = 0;
    while ((m = re.exec(text)) !== null) {
      var parts = m[1].split(",");
      if (parts.length !== 3) continue;
      for (var k = 0; k < 3; k++) { var v = parseFloat(parts[k]); if (!isFinite(v)) continue; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
      count++;
    }
    return count ? { points: count, unit: unit, dims: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] } : null;
  }

  function dimsText(d) { return num(d[0], 1) + " × " + num(d[1], 1) + " × " + num(d[2], 1) + " mm"; }

  function pill(kind, text) { return '<span class="dfm-pill dfm-' + kind + '">' + esc(text) + '</span>'; }

  var meshSession = null;

  function downloadRepairedStl() {
    if (!meshSession || !meshSession.repairedParsed || !window.EmitRunRepair) return;
    var buf = window.EmitRunRepair.exportBinaryStl(meshSession.repairedParsed.rawTris, "EmitRun repaired binary STL");
    var blob = new Blob([buf], { type: "application/octet-stream" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    var base = (meshSession.a.name || "part").replace(/\.stl$/i, "").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "part";
    link.href = url;
    link.download = base + "-repaired.stl";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    showToast("Repaired STL downloaded (" + base + "-repaired.stl)");
  }

  var quotePrinters = null;
  var quotePrinterPromise = null;

  function measuredMesh(parsed, format, dfm) {
    var api = window.EmitRunIntakeFileCheck;
    if (!api || !parsed || !parsed.rawTris || !parsed.rawTris.length) return null;
    var m = api.measure(parsed.rawTris);
    return {
      format: format,
      size_mm: api.bbox(parsed.rawTris).map(function (v) { return Math.round(v * 1000) / 1000; }),
      volume_cm3: m.volume_cm3,
      grams: m.grams,
      watertight: !!dfm && !dfm.edgeCheckPartial && dfm.openEdges === 0 && dfm.nonManifold === 0
    };
  }

  function fullMeshCheck(parsed, checked) {
    if (!parsed || !parsed.triangles) return null;
    var d = dfmAnalyzeMesh(parsed);
    if (checked && checked.checked) {
      d.openEdges = checked.openEdges; d.nonManifold = checked.nonManifold; d.edgeCheckPartial = false;
    } else if (d.edgeCheckPartial) {
      var ec = window.EmitRunIntakeFileCheck.edgeCheck(parsed.rawTris);
      d.openEdges = ec.openEdges; d.nonManifold = ec.nonManifold; d.edgeCheckPartial = false;
    }
    return d;
  }

  function showSessionViewer(animate) {
    var s = meshSession;
    if (!s || !dropViewer || s.a.ext !== "stl") return;
    var fixed = !!(s.repairedParsed && s.showingRepaired);
    if (fixed && dropViewer.showRepair) {
      dropViewer.showRepair(s.originalParsed, s.repairedParsed, !!animate);
    } else {
      dropViewer.setMesh(s.originalParsed);
    }
    var state = dropViewer.getState();
    var show = fixed || state.openEdgeCount > 0;
    if (toggleOpenEdgesBtn) {
      toggleOpenEdgesBtn.setAttribute("aria-pressed", show ? "true" : "false");
      toggleOpenEdgesBtn.classList.toggle("active", show);
    }
    dropViewer.setShowOpenEdges(show);
    var legend = $("viewerFixedLegend");
    if (legend) legend.classList.toggle("hidden", !fixed);
    updateLegendVisibility();
  }

  function runInBrowserRepair() {
    var s = meshSession;
    if (!s || s.a.ext !== "stl" || !s.originalParsed || !s.originalParsed.triangles || !window.EmitRunRepair) return;
    if (s.repairedParsed || s.repairing) return;
    var btn = $("repairMeshBtn");
    var heroBtn = $("heroRepairMeshBtn");
    s.repairing = true;
    s.repairError = "";
    if (btn) { btn.disabled = true; btn.textContent = "Fixing…"; }
    if (heroBtn) { heroBtn.disabled = true; heroBtn.textContent = "Fixing…"; }
    setTimeout(function () {
      if (meshSession !== s) return;
      try {
        var rep = window.EmitRunRepair.repairStlMesh(s.originalParsed.rawTris);
        if (rep && rep.refused) {
          s.repairing = false;
          s.repairError = rep.reason || "Repair stopped. The original file was kept.";
          renderDfmView();
          if ($("repairStatus")) $("repairStatus").textContent = s.repairError;
          return;
        }
        if (!rep || !rep.triangles) throw new Error("Empty mesh");
        var repDfm = fullMeshCheck(rep);
        s.repairedParsed = rep;
        s.repairedDfm = repDfm;
        s.repairedMesh = measuredMesh(rep, "STL", repDfm);
        s.repairStats = rep.stats;
        s.showingRepaired = true;
        s.repairing = false;
        renderDfmView();
        clearScanTimers();
        if (viewerScanOverlay) viewerScanOverlay.classList.add("hidden");
        showSessionViewer(true);
        offerRepairedAttachment(s);
      } catch (err) {
        s.repairing = false;
        s.repairError = "Could not fix this mesh. Try another file or ask a maker to review it.";
        renderDfmView();
        $("repairStatus").textContent = s.repairError;
      }
    }, 30);
  }

  function offerRepairedAttachment(s) {
    if (!s || !s.repairedParsed || !window.EmitRunRepair) return;
    var buf = window.EmitRunRepair.exportBinaryStl(s.repairedParsed.rawTris, "EmitRun repaired binary STL");
    var name = String(s.a.name || "part.stl").replace(/\.stl$/i, "") + "-repaired.stl";
    var file = new File([buf], name, { type: "model/stl" });
    var mesh = s.repairedMesh || {};
    var dfm = s.repairedDfm || {};
    var res = {
      ok: true, checked: true, ext: "stl", format: "STL",
      triangles: s.repairedParsed.triangles,
      bounding_box_mm: mesh.size_mm || s.repairedParsed.dims,
      mesh: mesh,
      openEdges: dfm.openEdges || 0,
      nonManifold: dfm.nonManifold || 0,
      degenerate: 0,
      watertight: !!mesh.watertight,
      tris: s.repairedParsed.rawTris
    };
    rememberSharedFile(file, res, buf);
    window.EmitRunSharedFile.repaired = true;
    s.buf = buf;
    s.sha256 = null;
    s.sha256Pending = false;
    s.a = Object.assign({}, s.a, { name: name, size: buf.byteLength });
    if (lastRendered) renderDfmView();
    syncBuyerCardFromShared(file, res, true);
  }

  function setRepairView(fixed) {
    var s = meshSession;
    if (!s || !s.repairedParsed) return;
    s.showingRepaired = !!fixed;
    renderDfmView();
    showSessionViewer(false);
  }

  function chip(text, kind, href) {
    var cls = "uq-chip" + (kind ? " uq-" + kind : "");
    if (href) return '<a class="' + cls + '" href="' + href + '">' + esc(text) + '</a>';
    return '<span class="' + cls + '">' + esc(text) + '</span>';
  }

  function renderQuotePrinters() {
    var s = meshSession;
    if (!s || !lastRendered) return;
    var api = window.EmitRunIntakeFileCheck;
    var dims = lastRendered.a.dims;
    var printers = quotePrinters;
    var holder = $("quotePrinterChip");
    var list = $("dfmMachines");
    if (!holder || !list) return;
    if (!printers) {
      holder.innerHTML = chip("Checking printers…", "", "/printers");
      list.innerHTML = "";
      return;
    }
    if (!printers.length) {
      holder.innerHTML = chip("See printers →", "", "/printers");
      list.innerHTML = '<li class="dfm-machine">Printer list is not available right now. <a href="/printers">See printers</a></li>';
      return;
    }
    if (!dims) {
      holder.innerHTML = chip("See printers →", "", "/printers");
      list.innerHTML = '<li class="dfm-machine">Size unknown. Export an STL to check printer fit.</li>';
      return;
    }
    var process = lastRendered && lastRendered.plan ? lastRendered.plan.process : "";
    var kind = /resin|sla|msla/i.test(process) ? "resin" : "fdm";
    var scoped = printers.filter(function (p) { return (p.kind || (p.process === "Resin" ? "resin" : "fdm")) === kind; });
    var fit = api.printerFit(dims, scoped);
    holder.innerHTML = chip("Fits " + fit.length + " of " + scoped.length + " " + (kind === "resin" ? "resin" : "filament") + " printers →", fit.length ? "ok" : "warn", "/printers");
    list.innerHTML = scoped.map(function (p) {
      var known = Array.isArray(p.build) && p.build.length === 3;
      var ok = known && api.printerFit(dims, [p]).length > 0;
      return '<li class="dfm-machine"><span class="dfm-machine-name">' + esc(p.label || ((p.brand || "") + " " + (p.model || "")).trim()) +
        (known ? ' <small>(' + esc(p.build.join(" × ")) + ' mm)</small>' : '') + '</span>' +
        pill(ok ? "ok" : "muted", !known ? "Unknown size" : ok ? "Fits" : "Too large for this printer") + '</li>';
    }).join("");
    if (lastDfm) lastDfm.machines = scoped.map(function (p) {
      return p.label + ": " + (api.printerFit(dims, [p]).length ? "Fits" : "Not confirmed");
    });
  }

  function loadQuotePrinters() {
    if (quotePrinters && quotePrinters.length) return;
    if (quotePrinterPromise) return;
    quotePrinterPromise = window.EmitRunIntakeFileCheck.loadPrinters().then(function (list) {
      quotePrinters = list;
      quotePrinterPromise = null;
      renderQuotePrinters();
      var s = meshSession;
      if (s && lastRendered && currentDispatch) {
        var a = lastRendered.a;
        if (lastRendered) renderUnifiedPrice(lastRendered.a, lastRendered.plan, s.repairedParsed && s.showingRepaired ? s.repairedMesh : s.originalMesh, s.repairedParsed && s.showingRepaired ? s.repairedDfm : s.originalDfm);
      }
    });
  }

  function renderDfmView() {
    if (!dfmCard || !dfmBody || !meshSession) return;
    var s = meshSession, base = s.a;
    var isRep = !!(s.repairedParsed && s.showingRepaired);
    var parsed = isRep ? s.repairedParsed : s.originalParsed;
    var dfm = isRep ? s.repairedDfm : s.originalDfm;
    var mesh = isRep ? s.repairedMesh : s.originalMesh;
    var pricedMesh = s.repairedParsed ? s.repairedMesh : s.originalMesh;

    var a = Object.assign({}, base);
    a.dims = pricedMesh ? pricedMesh.size_mm.slice() : (s.otherDims || null);
    a.mesh = pricedMesh || null;
    a.volumeCm3 = pricedMesh ? pricedMesh.volume_cm3 : null;
    a.triangles = (s.repairedParsed || s.originalParsed || {}).triangles || null;
    var plan = priceForPlan(buildPlan(a), dfm);
    lastRendered = { a: a, plan: plan };
    if (pricedMesh && !base.sampleKey) {
      quoteMesh = {
        format: pricedMesh.format,
        size_mm: pricedMesh.size_mm.slice(),
        volume_cm3: pricedMesh.volume_cm3,
        grams: pricedMesh.grams,
        watertight: pricedMesh.watertight
      };
    } else quoteMesh = null;

    // The summary follows the displayed model; pricing and material use the fixed file after repair.
    var chips = [];
    var shownDims = mesh ? mesh.size_mm : a.dims;
    if (shownDims) chips.push(chip("Size " + dimsText(shownDims)));
    chips.push(chip((pricedMesh ? "Plastic ~" : "Rough plastic ~") + num(plan.grams, plan.grams < 1 ? 3 : 1) + " g"));
    if (dfm) {
      var supports = dfm.overhangPct >= 15;
      chips.push(chip(supports ? "Supports likely" : "Few supports needed", supports ? "warn" : "ok"));
    }
    if (mesh) {
      chips.push(chip(mesh.watertight ? "Watertight" : (dfm.openEdges ? num(dfm.openEdges, 0) + (dfm.openEdges === 1 ? " open edge" : " open edges") : "Check mesh"), mesh.watertight ? "ok" : "warn"));
    }
    var chipsEl = $("quoteChips");
    chipsEl.innerHTML = chips.join("") + '<span id="quotePrinterChip" class="uq-printer-chip"></span>';
    chipsEl.classList.remove("hidden");

    var repairEl = $("viewerRepair");
    var canRepair = base.ext === "stl" && !!s.originalParsed && s.originalParsed.triangles > 0;
    repairEl.classList.toggle("hidden", !canRepair);
    var fixedDone = !!s.repairedParsed;
    var needs = canRepair && s.originalMesh && (!s.originalMesh.watertight || s.originalDfm.nonManifold > 0);
    var fixBtn = $("repairMeshBtn");
    fixBtn.disabled = !!s.repairing;
    fixBtn.textContent = s.repairing ? "Fixing…" : "Fix the mesh";
    fixBtn.classList.toggle("hidden", fixedDone || !needs);
    $("downloadRepairedBtn").classList.toggle("hidden", !fixedDone);
    $("repairToggle").classList.toggle("hidden", !fixedDone);
    $("viewOriginalBtn").setAttribute("aria-pressed", fixedDone && !isRep ? "true" : "false");
    $("viewOriginalBtn").classList.toggle("active", fixedDone && !isRep);
    $("viewFixedBtn").setAttribute("aria-pressed", isRep ? "true" : "false");
    $("viewFixedBtn").classList.toggle("active", isRep);

    var status = $("repairStatus");
    var statusText = "";
    if (fixedDone) {
      var holes = (s.repairStats && s.repairStats.holesFilled) || 0;
      statusText = holes ? num(holes, 0) + (holes === 1 ? " hole closed" : " holes closed") : "Mesh checked and cleaned";
      if (s.repairedDfm.openEdges || s.repairedDfm.nonManifold) {
        statusText += " · " + (s.repairedDfm.openEdges
          ? num(s.repairedDfm.openEdges, 0) + " open edges remain"
          : "some mesh problems remain");
      }
    } else if (s.repairError) {
      statusText = s.repairError;
    } else if (canRepair && !needs) {
      statusText = "No repair needed";
    }
    status.textContent = statusText;
    status.className = "uq-status" + (fixedDone ? (s.repairedMesh.watertight ? " uq-status-ok" : " uq-status-warn") : "");

    renderUnifiedPrice(a, plan, mesh, dfm);
    if (window.EmitRunPrintFacts) window.EmitRunPrintFacts.render($("printFactsInspector"), currentDispatch && currentDispatch.print_facts);

    var rec = {
      name: base.name,
      format: FORMAT_LABEL[base.ext] || base.ext.toUpperCase(),
      size: base.size,
      dims: shownDims,
      triangles: parsed && parsed.triangles ? parsed.triangles : null,
      volume: mesh ? mesh.volume_cm3 : null,
      checks: [], machines: [], notes: [], sample: !!base.sampleKey, repairNote: null
    };
    var rows = [
      ["File", base.name + " · " + rec.format + " · " + fmtBytes(base.size)],
      ["Suggested method", plan.process + " — " + plan.reason]
    ];
    if (base.parts > 1) rows.push(["Parts", num(base.parts, 0)]);
    if (shownDims) rows.push(["Size (X × Y × Z)", dimsText(shownDims)]);
    if (parsed && parsed.triangles) rows.push(["Triangles", num(parsed.triangles, 0)]);
    if (mesh) {
      rows.push(["Volume", num(mesh.volume_cm3, mesh.volume_cm3 < 1 ? 4 : 2) + " cm³"]);
      rows.push(["Plastic", num(pricedMesh.grams, pricedMesh.grams < 1 ? 4 : 2) + " g PLA (15% infill + walls)" + (s.repairedParsed ? ", fixed file" : "")]);
    }
    if (dfm) {
      rows.push(["Steep overhangs (over 45°)", num(dfm.overhangPct, 1) + "% of downward area" + (dfm.overhangSampled ? " (sampled)" : "")]);
      rows.push(["Mesh edges", num(dfm.openEdges, 0) + " open edges" + (dfm.nonManifold ? " · " + num(dfm.nonManifold, 0) + " edges shared by more than two faces" : "")]);
      rows.push(["Thin / tall shape", (dfm.thin ? "Thin — " : dfm.tall ? "Tall and narrow — " : "Pass — ") +
        "smallest dimension " + num(dfm.minDim, 2) + " mm · height ÷ smallest width " + num(dfm.tallRatio, 1)]);
    }
    if (fixedDone) {
      rec.repairNote = "Mesh repair: " + s.originalDfm.openEdges + " -> " + s.repairedDfm.openEdges + " open edges.";
      rows.push(["Repair", num(s.originalDfm.openEdges, 0) + " → " + num(s.repairedDfm.openEdges, 0) + " open edges · " + num(s.repairStats.addedFaces || 0, 0) + " faces added"]);
    }
    rows.push(["Estimated price", (plan.minimumApplied && plan.cost[0] === plan.cost[1] ? formatMoney(plan.cost[0]) + " (minimum job price)" : formatMoneyRange(plan.cost[0], plan.cost[1])) + " USD"]);
    if (base.sampleKey) rec.notes.push("This is a sample model. Upload your own file to check your part.");
    rec.notes = rec.notes.concat(s.notes || []);
    rec.checks = rows.map(function (r) { return r[0] + ": " + r[1]; });
    if (dfm) rec.dfm = dfm;
    lastDfm = rec;

    dfmBody.innerHTML =
      '<dl class="uq-details">' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join("") + '</dl>' +
      (rec.notes.length ? '<ul class="dfm-notes">' + rec.notes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>' : '') +
      '<p class="dfm-sub">Fit on each printer · <a href="/printers">See printers</a></p>' +
      '<ul class="dfm-machines uq-machines" id="dfmMachines"></ul>' +
      '<p class="plan-disclaimer">Checked in your browser. Choosing a file does not upload it. These are automatic hints, not a guarantee; a maker reviews every request.</p>';
    dfmCard.classList.remove("hidden");
    renderQuotePrinters();
    loadQuotePrinters();
  }

  function renderDfm(a, buf, parsed, checked) {
    if (!dfmCard || !dfmBody) return null;
    var dfm = parsed && parsed.triangles > 0 ? fullMeshCheck(parsed, checked) : null;
    var mesh = dfm ? measuredMesh(parsed, a.ext === "3mf" ? "3MF" : "STL", dfm) : null;
    var notes = [], otherDims = null;
    if (a.ext === "stl" && !dfm) notes.push("No readable triangles found in this STL. Re-export it as binary or ASCII STL.");
    else if (!dfm && (a.ext === "3mf" || a.ext === "zip")) notes.push("The 3D shape could not be measured here. Upload an STL for a full check.");
    else if (a.ext === "step" || a.ext === "stp") {
      var sb = stepBounds(buf);
      if (sb) {
        otherDims = sb.unit === "mm" ? sb.dims : null;
        notes.push("Approximate size of this STEP file: " + sb.dims.map(function (v) { return num(v, 1); }).join(" × ") + " " + (sb.unit === "mm" ? "mm" : sb.unit) + ".");
      }
      notes.push("Upload an STL to preview the model and check the mesh.");
    } else if (!dfm && a.ext === "obj") {
      var ob = objBounds(buf);
      if (ob) otherDims = ob.dims;
    }
    meshSession = {
      a: a, buf: buf, check: checked || null,
      originalParsed: parsed, originalDfm: dfm, originalMesh: mesh,
      repairedParsed: null, repairedDfm: null, repairedMesh: null,
      repairStats: null, showingRepaired: false,
      notes: notes, otherDims: otherDims
    };
    renderDfmView();
    return dfm;
  }

  (function () {
    function on(id, fn) {
      var el = $(id);
      if (el) el.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
    }
    on("repairMeshBtn", runInBrowserRepair);
    on("openInspectorBtn", function () {
      var quote = $("quote");
      if (quote) quote.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    });
    on("useFileInRequestBtn", function () {
      if (lastPlanSummary) sendPlanToIntake();
      var card = $("buyerCadCheck") || $("formBuyer");
      if (card) card.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    });
    on("downloadRepairedBtn", downloadRepairedStl);
    on("viewOriginalBtn", function () { setRepairView(false); });
    on("viewFixedBtn", function () { setRepairView(true); });
    on("copyDispatchBtn", function () {
      if (!currentDispatch) return;
      copyText(JSON.stringify(currentDispatch, null, 2)).then(
        function () { showToast("Copied for your AI agent."); },
        function () { showToast("Could not copy. Please try again."); }
      );
    });
  })();

  function buildJobCard(r) {
    var L = [];
    L.push("# EmitRun print summary");
    L.push("");
    L.push("- Part / file: " + r.name);
    L.push("- Format: " + r.format + " (" + fmtBytes(r.size) + ")");
    L.push("- Bounding box (X × Y × Z): " + (r.dims ? dimsText(r.dims) : "not measured in browser for this format"));
    L.push("- Triangles: " + (r.triangles != null ? num(r.triangles, 0) : "n/a"));
    L.push("- Estimated solid volume: " + (r.volume ? num(r.volume, 1) + " cm³" : "n/a"));
    if (r.sample) L.push("- Source: built-in EmitRun sample (representative specs)");
    if (r.repairNote) L.push("- " + r.repairNote);
    L.push("");
    L.push("## DFM checks (in-browser hints)");
    if (r.checks.length) r.checks.forEach(function (c) { L.push("- " + c); });
    else L.push("- Not computed for this format.");
    r.notes.forEach(function (x) { L.push("- " + x.replace(/^· /, "  - ")); });
    L.push("");
    L.push("## Compatible machines (bed fit)");
    if (r.machines.length) r.machines.forEach(function (m) { L.push("- " + m); });
    else L.push("- Unknown until geometry is measured (export STL for a bed-fit check).");
    L.push("");
    L.push("## Maker checklist (pilot design)");
    L.push("- [ ] Confirm the part is allowed under the Early-Access Pilot Terms (https://emitrun.com/terms#prohibited).");
    L.push("- [ ] Review this Job Card: material, dimensions, orientation, supports.");
    L.push("- [ ] Manual start only after a bed-clear photo. Nothing is triggered remotely on the printer.");
    L.push("- [ ] Photo 1 of 3: front angle after printing / machining.");
    L.push("- [ ] Photo 2 of 3: side angle.");
    L.push("- [ ] Photo 3 of 3: top / detail angle, with caliper measurement if requested.");
    L.push("- [ ] Note any defects before handoff.");
    L.push("");
    L.push("---");
    L.push("Generated locally in your browser by https://emitrun.com — the file never left your device.");
    L.push("EmitRun is an early-access unpaid pilot: this Job Card is a planning aid, not an order, quote or payment.");
    L.push("");
    return L.join("\n");
  }

  function downloadJobCard() {
    if (!lastDfm) return;
    var md = buildJobCard(lastDfm);
    var blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    var base = (lastDfm.name || "part").replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "part";
    link.href = url; link.download = "emitrun-day1-job-card-" + base + ".md";
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    showToast("print summary downloaded.");
  }

  /* ---------- Boot ---------- */
  SAMPLES.enclosure4().then(function (s) { analyze(s.name, s.buf, s.hint, s.parts, s.key, true); });
  if (canvas) requestAnimationFrame(renderFrame);

  window.EmitRun = { dfmAnalyzeMesh: dfmAnalyzeMesh, fitsBed: fitsBed, buildJobCard: buildJobCard, lastDfm: function () { return lastDfm; }, parseStl: parseStl, parseZipEntries: parseZipEntries, buildPlan: buildPlan, samples: SAMPLES, analyze: analyze, viewer: function () { return dropViewer; }, repairCurrentMesh: runInBrowserRepair, meshSession: function () { return meshSession; } };
  /* Buyer request: show the live "Searching nearby makers" screen and the non-binding estimate. */
  function showBuyerLiveStatus(role, body) {
    var host = document.getElementById("confirmLive");
    if (!host) {
      host = document.createElement("div");
      host.id = "confirmLive";
      var ref = $("confirmId");
      if (ref && ref.parentNode) ref.parentNode.parentNode.insertBefore(host, ref.parentNode.nextSibling);
    }
    host.innerHTML = "";
    if (!body) return;
    if (role === "maker") {
      if (body.maker_url) {
        var mp = document.createElement("p");
        var ma = document.createElement("a");
        ma.className = "btn-primary";
        ma.href = body.maker_url;
        ma.textContent = "Open Maker page (turn on phone pop-ups & go online)";
        mp.appendChild(ma);
        host.appendChild(mp);
      }
      return;
    }
    if (role !== "buyer") return;
    if (body.estimate && body.estimate.text) {
      var p = document.createElement("p");
      p.className = "buyer-estimate";
      var s = document.createElement("strong");
      s.textContent = body.estimate.text;
      var small = document.createElement("small");
      small.textContent = body.estimate.label || "";
      p.appendChild(s); p.appendChild(small);
      host.appendChild(p);
    }
    if (body.status_url && window.EmitRunLiveStatus) {
      try {
        var u = new URL(body.status_url, location.origin);
        var live = document.createElement("div");
        live.dataset.ref = u.searchParams.get("r") || "";
        live.dataset.token = u.searchParams.get("t") || "";
        host.appendChild(live);
        window.EmitRunLiveStatus.mount(live);
      } catch (e) {}
    }
  }

  function showMakersNearby(data) {
    var panel = $("makersNearby");
    if (!panel) return;
    var area = data && data.region ? data.region : "";
    if (!area) { panel.hidden = true; return; }
    panel.hidden = false;
    panel.textContent = "Checking makers in your area…";
    var q = "/api/makers/discover?area=" + encodeURIComponent(area);
    if (data.material) q += "&material=" + encodeURIComponent(data.material);
    fetch(q, { headers: { Accept: "application/json" } }).then(function (r) { return r.json(); }).then(function (j) {
      panel.textContent = (j && j.summary) || "No makers here yet. We'll alert makers nearby and tell you when one claims it.";
    }).catch(function () {
      panel.textContent = "No makers here yet. We'll alert makers nearby and tell you when one claims it.";
    });
  }

})();

/* Links inside the pilot-terms label open the terms without toggling the checkbox. */
document.querySelectorAll(".terms-check a").forEach(function (a) {
  a.addEventListener("click", function (e) { e.stopPropagation(); });
});
