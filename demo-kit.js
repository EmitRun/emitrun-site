/* EmitRun homepage demo: Philips Fixables kit split across nearby printers.
   Simple stand-in shapes labelled with the real catalog part names. No requests are sent. */
(function () {
  "use strict";
  var root = document.getElementById("kitDemo");
  var canvas = document.getElementById("kitCanvas");
  if (!root || !canvas) return;
  var ctx = canvas.getContext("2d");
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var PHILIPS_PARTS = [
    { slug: "official-philips-oneblade-comb-1-3mm", url: "https://www.printables.com/model/1289421-philips-fixables-oneblade-1-3mm-comb", name: "Philips OneBlade beard comb 1-3 mm", short: "OneBlade 1-3 mm", kind: "comb", teeth: 7, color: "#F6821F" },
    { slug: "official-philips-oneblade-comb-5mm", url: "https://www.printables.com/model/1486689-philips-fixables-oneblade-5mm-comb", name: "Philips OneBlade beard comb 5 mm", short: "OneBlade 5 mm", kind: "comb", teeth: 5, color: "#2563EB" },
    { slug: "official-philips-hair-clipper-comb-7-24mm", url: "https://www.printables.com/model/1344860-philips-fixables-hair-clipper-comb-7-24-mm", name: "Philips hair clipper comb 7-24 mm", short: "Clipper 7-24 mm", kind: "comb", teeth: 9, color: "#0D9488" },
    { slug: "official-philips-hair-clipper-comb-3-15mm", url: "https://www.printables.com/model/1486719-philips-fixables-hair-clipper-comb-3-15-mm", name: "Philips hair clipper comb 3-15 mm", short: "Clipper 3-15 mm", kind: "comb", teeth: 8, color: "#A855F7" },
    { slug: "official-philips-shaver-protecting-cap", url: "https://www.printables.com/model/1487311-philips-fixables-shaver-protecting-cap", name: "Philips shaver protecting cap", short: "Shaver cap", kind: "cap", color: "#E11D48" }
  ];
  var CAPTIONS = [
    "The Philips Fixables kit: 5 real parts from our catalog. Tap a part to see details.",
    "Split it: each part can be printed on its own.",
    "Made nearby: each part goes to a printer nearby, so they print at the same time.",
    "It comes back together."
  ];
  var ASSEMBLED = [[-1.5, 0.62, 0], [-0.75, 0.62, 0], [0, 0.62, 0], [0.75, 0.62, 0], [0, -0.62, 0]];
  var SPLIT = [[-1.7, 0.75, 0.2], [-0.85, -0.8, -0.2], [0.05, 0.85, 0.3], [0.95, -0.75, -0.3], [1.75, 0.7, 0.1]];
  var NEARBY = [[-1.8, -0.55, 0], [-0.9, -0.55, 0], [0, -0.55, 0], [0.9, -0.55, 0], [1.8, -0.55, 0]];
  var NEARBY_NARROW = [[-1.15, 1.25, 0], [0, 1.25, 0], [1.15, 1.25, 0], [-0.6, -0.75, 0], [0.6, -0.75, 0]];

  function box(out, x0, y0, z0, x1, y1, z1) {
    var v = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
    var f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
    for (var i = 0; i < f.length; i++) out.push([v[f[i][0]], v[f[i][1]], v[f[i][2]]]);
  }
  function shape(p) {
    var t = [];
    if (p.kind === "cap") {
      box(t, -0.42, -0.1, -0.36, 0.42, 0.1, 0.36);
      box(t, -0.42, -0.1, -0.36, -0.34, 0.22, 0.36);
      box(t, 0.34, -0.1, -0.36, 0.42, 0.22, 0.36);
      box(t, -0.42, -0.1, -0.36, 0.42, 0.22, -0.28);
      box(t, -0.42, -0.1, 0.28, 0.42, 0.22, 0.36);
    } else {
      box(t, -0.32, -0.08, 0.12, 0.32, 0.08, 0.3);
      var n = p.teeth, w = 0.64 / n;
      for (var i = 0; i < n; i++) {
        var x = -0.32 + i * w;
        box(t, x + w * 0.2, -0.05, -0.32, x + w * 0.8, 0.05, 0.14);
      }
    }
    return t;
  }
  PHILIPS_PARTS.forEach(function (p) { p.tris = shape(p); p.standin = true; });

  var SOURCE = "https://github.com/ivan-marchand/parametric-screw-organizer";
  var SCREW_PARTS = [
    { name: "Screw organizer cabinet (3 drawers)", short: "Cabinet", file: "/demo-models/screw-organizer-cabinet-3-bay.stl", color: "#F6821F" },
    { name: "Screw organizer drawer M2", short: "Drawer M2", file: "/demo-models/screw-organizer-drawer-m2.stl", color: "#2563EB" },
    { name: "Screw organizer drawer M3", short: "Drawer M3", file: "/demo-models/screw-organizer-drawer-m3.stl", color: "#0D9488" },
    { name: "Screw organizer drawer M4", short: "Drawer M4", file: "/demo-models/screw-organizer-drawer-m4.stl", color: "#A855F7" }
  ];
  var KITS = {
    philips: { id: "philips", label: "Philips Fixables kit · 5 parts", homeOnly: true, parts: PHILIPS_PARTS,
      captions: [
        "The Philips Fixables kit: 5 real parts from our catalog, shown as simple stand-in shapes. Tap a part to see details.",
        "Split it: each part can be printed on its own.",
        "Each part can be printed at home from the official Philips file.",
        "It comes back together."
      ] },
    screw: { id: "screw", label: "Screw organizer kit · 4 parts", homeOnly: false, parts: SCREW_PARTS,
      captions: [
        "The screw organizer: a cabinet and 3 drawers, from real 3D files by Ivan Marchand (CC BY 4.0). Tap a part to see details.",
        "Split it: each part can be printed on its own.",
        "Made nearby: each part goes to a printer nearby, so they print at the same time.",
        "It comes back together."
      ] }
  };
  var kit = KITS.philips;
  var PARTS = kit.parts;

  /* Layouts per part count. Philips keeps its original 5-part layout. */
  function layout(n, kind) {
    if (n === 5) return kind === "assembled" ? ASSEMBLED : kind === "split" ? SPLIT : NEARBY;
    var out = [];
    for (var i = 0; i < n; i++) {
      var x = (i - (n - 1) / 2);
      if (kind === "assembled") out.push([x * 0.95, 0, 0]);
      else if (kind === "split") out.push([x * 1.25, (i % 2 ? -0.7 : 0.7), 0]);
      else out.push([x * 1.2, -0.55, 0]);
    }
    return out;
  }
  function narrowNearby(n) {
    if (n === 5) return NEARBY_NARROW;
    var out = [];
    for (var i = 0; i < n; i++) out.push(i < 2 ? [(i - 0.5) * 1.3, 1.2, 0] : [(i - 2.5) * 1.1, -0.75, 0]);
    return out;
  }

  function parseStl(buf) {
    var tris = [], dv = new DataView(buf);
    if (buf.byteLength >= 84 && 84 + dv.getUint32(80, true) * 50 === buf.byteLength) {
      var count = dv.getUint32(80, true);
      for (var i = 0; i < count; i++) {
        var t = [], o = 84 + i * 50 + 12;
        for (var k = 0; k < 3; k++) t.push([dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)]);
        tris.push(t);
      }
      return tris;
    }
    var lines = new TextDecoder().decode(buf).split("\n"), batch = [];
    for (var j = 0; j < lines.length; j++) {
      var w = lines[j].trim().split(/\s+/);
      if (w[0] !== "vertex") continue;
      batch.push([Number(w[1]), Number(w[2]), Number(w[3])]);
      if (batch.length === 3) { tris.push(batch); batch = []; }
    }
    return tris;
  }

  /* Real files: STL Z-up to viewer Y-up, centred, scaled together, with size and volume for the sheet. */
  function prepareReal(parts, meshes) {
    var span = 0;
    var info = meshes.map(function (tris) {
      var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], vol6 = 0;
      tris.forEach(function (t) {
        t.forEach(function (q) { for (var a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], q[a]); mx[a] = Math.max(mx[a], q[a]); } });
        var p0 = t[0], p1 = t[1], p2 = t[2];
        vol6 += p0[0] * (p1[1] * p2[2] - p1[2] * p2[1]) - p0[1] * (p1[0] * p2[2] - p1[2] * p2[0]) + p0[2] * (p1[0] * p2[1] - p1[1] * p2[0]);
      });
      var dims = mx.map(function (v, a) { return v - mn[a]; });
      span = Math.max(span, dims[0], dims[1], dims[2]);
      return { mn: mn, mx: mx, dims: dims, volume: Math.abs(vol6) / 6 };
    });
    var scale = 1.15 / (span || 1);
    parts.forEach(function (p, i) {
      var f = info[i], cx = (f.mn[0] + f.mx[0]) / 2, cy = (f.mn[1] + f.mx[1]) / 2;
      p.tris = meshes[i].map(function (t) { return t.map(function (q) { return [(q[0] - cx) * scale, (q[2] - f.mn[2]) * scale - 0.25, -(q[1] - cy) * scale]; }); });
      p.size = f.dims.map(function (v) { return Math.round(v); });
      /* Rough grams: walls and infill approximated as 35% of the solid volume, PLA 1.24 g/cm3. */
      p.grams = Math.max(1, Math.round(f.volume / 1000 * 0.35 * 1.24));
    });
  }
  var screwLoaded = null;
  function loadScrew() {
    if (!screwLoaded) screwLoaded = Promise.all(SCREW_PARTS.map(function (p) {
      return fetch(p.file).then(function (r) { if (!r.ok) throw new Error("missing"); return r.arrayBuffer(); }).then(parseStl);
    })).then(function (meshes) { prepareReal(SCREW_PARTS, meshes); return true; }).catch(function () { screwLoaded = null; return false; });
    return screwLoaded;
  }

  var step = 0, selected = -1, yaw = 0.5, pitch = 0.55, raf = 0;
  var from = null, animStart = 0, current = layout(PARTS.length, "assembled").map(function (a) { return a.slice(); });

  function targetFor(s) { var n = PARTS.length; return s === 0 || s === 3 ? layout(n, "assembled") : s === 1 ? layout(n, "split") : (canvas.clientWidth < 520 ? narrowNearby(n) : layout(n, "nearby")); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function positions(now) {
    var target = targetFor(step);
    if (!from) return target;
    var t = Math.min(1, (now - animStart) / 700);
    var e = 1 - Math.pow(1 - t, 3);
    var out = target.map(function (p, i) { return [lerp(from[i][0], p[0], e), lerp(from[i][1], p[1], e), lerp(from[i][2], p[2], e)]; });
    if (t >= 1) from = null;
    return out;
  }

  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  var hits = [];

  function draw(now) {
    raf = 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(200, Math.round(rect.width)), h = Math.max(200, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var light = false; /* the demo viewport is always dark */
    var pos = positions(now);
    current = pos;
    var narrow = w < 520;
    var scale = 1, cx = 0, cy = 0;
    var cyaw = Math.cos(yaw), syaw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    function proj(p, off) {
      var x = p[0] + off[0], y = p[1] + off[1], z = p[2] + off[2];
      var rx = x * cyaw - z * syaw, rz = x * syaw + z * cyaw;
      var ry = y * cp - rz * sp, rz2 = y * sp + rz * cp;
      var persp = 8 / (8 - rz2);
      return [cx + rx * scale * persp, cy - ry * scale * persp, rz2, rx, ry];
    }
    /* Fit the current parts, printer outlines and label anchors to this canvas. */
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function include(point, off) {
      var q = proj(point, off);
      minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]);
      minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]);
    }
    PARTS.forEach(function (part, idx) {
      if (!part.bounds) {
        var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        part.tris.forEach(function (tri) {
          tri.forEach(function (v) {
            for (var axis = 0; axis < 3; axis++) {
              lo[axis] = Math.min(lo[axis], v[axis]);
              hi[axis] = Math.max(hi[axis], v[axis]);
            }
          });
        });
        part.bounds = [];
        for (var corner = 0; corner < 8; corner++) {
          part.bounds.push([corner & 1 ? hi[0] : lo[0], corner & 2 ? hi[1] : lo[1], corner & 4 ? hi[2] : lo[2]]);
        }
      }
      part.bounds.forEach(function (v) { include(v, pos[idx]); });
      if (step !== 0 || narrow) include([0, 0.45, 0], pos[idx]);
      if (step === 2) {
        var o = targetFor(2)[idx], base = [o[0], o[1] - 0.75, o[2]];
        [[-0.38,0,-0.3],[0.38,0,-0.3],[0.38,0,0.3],[-0.38,0,0.3],[-0.38,0.9,-0.3],[0.38,0.9,-0.3]].forEach(function (v) { include(v, base); });
      }
    });
    var margin = narrow ? 16 : 24;
    var topSpace = 40, bottomSpace = step === 3 ? 36 : margin;
    var availW = Math.max(1, w - 2 * margin), availH = Math.max(1, h - topSpace - bottomSpace);
    scale = Math.min(availW / Math.max(0.001, maxX - minX), availH / Math.max(0.001, maxY - minY));
    cx = w / 2 - (minX + maxX) / 2 * scale;
    cy = topSpace + availH / 2 - (minY + maxY) / 2 * scale;

    var list = [];
    var L = [0.42, 0.75, 0.51];
    for (var i = 0; i < PARTS.length; i++) {
      var tris = PARTS[i].tris;
      for (var k = 0; k < tris.length; k++) {
        var t = tris[k];
        var a = proj(t[0], pos[i]), b = proj(t[1], pos[i]), c = proj(t[2], pos[i]);
        var ux = b[3]-a[3], uy = b[4]-a[4], uz = b[2]-a[2], vx = c[3]-a[3], vy = c[4]-a[4], vz = c[2]-a[2];
        var nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx, nl = Math.hypot(nx, ny, nz) || 1;
        var diff = Math.max(0, (nx*L[0]+ny*L[1]+nz*L[2]) / nl);
        list.push({ a: a, b: b, c: c, part: i, depth: (a[2]+b[2]+c[2])/3, shade: Math.min(1.15, 0.42 + diff*0.7) });
      }
    }
    if (step === 2) {
      for (var m = 0; m < PARTS.length; m++) drawPrinter(proj, m, light);
    }
    list.sort(function (p, q) { return p.depth - q.depth; });
    hits = [];
    for (var j = 0; j < list.length; j++) {
      var q = list[j], rgb = hex(PARTS[q.part].color);
      var dim = selected >= 0 && selected !== q.part ? 0.45 : 1;
      ctx.beginPath();
      ctx.moveTo(q.a[0], q.a[1]); ctx.lineTo(q.b[0], q.b[1]); ctx.lineTo(q.c[0], q.c[1]); ctx.closePath();
      ctx.fillStyle = "rgb(" + rgb.map(function (v) { return Math.min(255, Math.round(v * q.shade * dim)); }).join(",") + ")";
      ctx.fill();
      if (selected === q.part) { ctx.strokeStyle = light ? "#0F172A" : "#FFFFFF"; ctx.lineWidth = 1.4; ctx.stroke(); }
      hits.push(q);
    }
    ctx.font = "600 " + (w < 480 ? 12 : 13) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (var n = 0; n < PARTS.length; n++) {
      if (step === 0 && !narrow) continue;
      var top = proj([0, 0.45, 0], pos[n]);
      var label = narrow ? PARTS[n].short : PARTS[n].name.replace("Philips ", "");
      if (step === 2) label += kit.homeOnly ? " - home printer" : " - Printer " + (n + 1);
      var half = ctx.measureText(label).width / 2 + 4;
      ctx.fillStyle = selected === n ? "#F6821F" : "#F8FAFC";
      ctx.fillText(label, Math.max(half, Math.min(w - half, top[0])), Math.max(16, top[1] - 8));
    }
    if (step === 3) {
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.fillStyle = "#0F9D58";
      ctx.fillText(kit.homeOnly ? "Done" : "Checked ✓", cx, h - 14);
    }
    if (from && !reduced) schedule();
  }

  function drawPrinter(proj, m, light) {
    var o = targetFor(2)[m];
    var base = [o[0], o[1] - 0.75, o[2]];
    var corners = [[-0.38,0,-0.3],[0.38,0,-0.3],[0.38,0,0.3],[-0.38,0,0.3]].map(function (c) { return proj(c, base); });
    ctx.beginPath();
    corners.forEach(function (c, i) { if (i) ctx.lineTo(c[0], c[1]); else ctx.moveTo(c[0], c[1]); });
    ctx.closePath();
    ctx.fillStyle = light ? "rgba(100,116,139,0.25)" : "rgba(148,163,184,0.22)";
    ctx.fill();
    ctx.strokeStyle = light ? "#64748B" : "#94A3B8";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    var l = proj([-0.38, 0, -0.3], base), r = proj([0.38, 0, -0.3], base);
    var lt = proj([-0.38, 0.9, -0.3], base), rt = proj([0.38, 0.9, -0.3], base);
    ctx.beginPath();
    ctx.moveTo(l[0], l[1]); ctx.lineTo(lt[0], lt[1]); ctx.lineTo(rt[0], rt[1]); ctx.lineTo(r[0], r[1]);
    ctx.stroke();
  }

  function schedule() { if (!raf) raf = requestAnimationFrame(draw); }

  var caption = document.getElementById("demoCaption");
  var count = document.getElementById("demoCount");
  var prev = document.getElementById("demoPrev");
  var next = document.getElementById("demoNext");
  function setStep(s) {
    s = Math.max(0, Math.min(3, s));
    if (s === step && from === null && root.dataset.started) return;
    root.dataset.started = "1";
    from = reduced ? null : current.map(function (p) { return p.slice(); });
    animStart = performance.now();
    step = s;
    root.dataset.step = String(s);
    root.querySelectorAll(".demo-step").forEach(function (b) {
      var on = Number(b.dataset.step) === s;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.classList.toggle("active", on);
    });
    caption.textContent = kit.captions[s];
    count.textContent = "Step " + (s + 1) + " of 4";
    prev.disabled = s === 0;
    next.textContent = s === 3 ? "Start again" : "Next →";
    closeSheet();
    schedule();
  }
  root.querySelectorAll(".demo-step").forEach(function (b) {
    b.addEventListener("click", function () { setStep(Number(b.dataset.step)); });
  });
  prev.addEventListener("click", function () { setStep(step - 1); });
  next.addEventListener("click", function () { setStep(step === 3 ? 0 : step + 1); });

  /* Part details */
  var sheet = document.getElementById("demoSheet");
  var partsBar = document.getElementById("demoParts");
  var printers = null;
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function priceText() {
    var g = 20;
    var mid = g * 0.03 + 0.25 * 27 + (g / 30) * 3 + 2;
    var low = Math.max(5, Math.floor(mid * 0.85 + 1e-9));
    var high = Math.max(low, Math.ceil(mid * 1.25 - 1e-9));
    return "about $" + low + "–" + high;
  }
  function hours(h) { return h < 1 ? Math.round(h * 60) + " min" : (Math.round(h * 10) / 10) + " h"; }
  function loadPrinters() {
    if (printers) return Promise.resolve(printers);
    return fetch("/api/printers", { headers: { Accept: "application/json" } }).then(function (r) { return r.json(); }).then(function (d) {
      printers = (d.printers || []).filter(function (p) { return p.kind === "fdm" && (p.materials || []).indexOf("PLA") >= 0; });
      return printers;
    }).catch(function () { printers = []; return printers; });
  }
  function closeSheet() { sheet.hidden = true; selected = -1; syncChips(); schedule(); }
  function syncChips() {
    partsBar.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", Number(b.dataset.part) === selected ? "true" : "false"); });
  }
  function priceFor(grams) {
    var g = grams || 20;
    var mid = g * 0.03 + 0.25 * 27 + (g / 30) * 3 + 2;
    var low = Math.max(5, Math.floor(mid * 0.85 + 1e-9));
    var high = Math.max(low, Math.ceil(mid * 1.25 - 1e-9));
    return "about $" + low + "–" + high;
  }
  function fits(list, size) {
    if (!size) return [];
    var want = size.slice().sort(function (a, b) { return a - b; });
    return list.filter(function (x) {
      var bed = (x.build || []).slice().sort(function (a, b) { return a - b; });
      return bed.length === 3 && want.every(function (v, k) { return v <= bed[k]; });
    });
  }
  function openPart(i) {
    selected = i;
    syncChips();
    var p = PARTS[i];
    var forKit = kit;
    sheet.hidden = false;
    var html = '<button type="button" class="demo-sheet-close" aria-label="Close part details">×</button>' +
      '<h3 id="demoSheetName">' + esc(p.name) + '</h3>';
    if (kit.homeOnly) {
      html += '<p><strong>Size:</strong> not listed in our catalog</p>' +
        '<p><a class="btn-primary demo-sheet-link" href="' + esc(p.url) + '" target="_blank" rel="noopener">Print it yourself, free from Philips</a></p>' +
        '<p class="demo-licence-note">Philips allows these files for home printing only, so EmitRun makers can\'t sell them.</p>' +
        '<p><a href="/parts/' + esc(p.slug) + '">Open in catalog</a></p>' +
        '<p class="demo-standin">Shown as a simple stand-in shape, not the Philips file.</p>';
    } else {
      html += '<p><strong>Size:</strong> ' + (p.size ? esc(p.size.join(" × ")) + " mm" : "loading…") + '</p>' +
        '<p class="demo-example-price"><strong>Estimated price:</strong> ' + esc(priceFor(p.grams)) + ' <small>Example, not live. Estimate from our price formula' + (p.grams ? ", about " + p.grams + " g per part" : "") + '.</small></p>' +
        '<p><a class="btn-primary demo-sheet-link" href="' + SOURCE + '" target="_blank" rel="noopener">Open the source files</a></p>' +
        '<p class="demo-sheet-printers"><strong>Printers that fit</strong> (PLA): <span>loading…</span></p>' +
        '<p class="demo-standin">Design by Ivan Marchand · CC BY 4.0 · <a href="' + SOURCE + '" target="_blank" rel="noopener">GitHub</a>. Real file, shown unmodified in shape (converted to binary STL only).</p>';
    }
    sheet.innerHTML = html;
    sheet.querySelector(".demo-sheet-close").addEventListener("click", closeSheet);
    schedule();
    if (kit.homeOnly) return;
    loadPrinters().then(function (list) {
      if (selected !== i || kit !== forKit) return;
      var sizeEl = sheet.querySelector("p");
      if (p.size && sizeEl) sizeEl.innerHTML = '<strong>Size:</strong> ' + esc(p.size.join(" × ")) + " mm";
      var ok = fits(list, p.size);
      var pick = ["bambu-a1", "bambu-p1s", "prusa-mk4s", "creality-k1-max"].map(function (id) { return ok.find(function (x) { return x.id === id; }); }).filter(Boolean);
      for (var k = 0; pick.length < 3 && k < ok.length; k++) if (pick.indexOf(ok[k]) < 0) pick.push(ok[k]);
      var span = sheet.querySelector(".demo-sheet-printers span");
      if (span) span.innerHTML = pick.length ? pick.slice(0, 4).map(function (x) { return '<a href="/printers#' + esc(x.id) + '">' + esc(x.label) + '</a>'; }).join(" · ") + ' · <a href="/printers">all printers</a>' : '<a href="/printers">See printers</a>';
    });
  }
  function buildChips() {
    partsBar.textContent = "";
    PARTS.forEach(function (p, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "demo-part";
      b.dataset.part = String(i);
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = '<span class="demo-swatch" style="background:' + p.color + '"></span><span class="demo-part-full">' + esc(p.name) + '</span><span class="demo-part-short">' + esc(p.short || p.name) + '</span>';
      b.setAttribute("aria-label", p.name);
      b.addEventListener("click", function () { if (selected === i) closeSheet(); else openPart(i); });
      partsBar.appendChild(b);
    });
  }
  buildChips();

  var timeEl = document.getElementById("demoTime");
  var noteEl = root.querySelector(".demo-note");
  var labelEl = document.querySelector(".demo-kit-label");
  function updateKitText() {
    var n = PARTS.length;
    if (labelEl) labelEl.textContent = kit.label;
    if (kit.homeOnly) {
      timeEl.hidden = true;
      noteEl.textContent = "Demo only. The shapes are simple stand-ins labelled with the real Philips part names. Philips Fixables files are licensed CC BY-NC-ND 4.0 (home printing only); EmitRun does not host, show or modify them.";
    } else {
      timeEl.hidden = false;
      var grams = PARTS.reduce(function (sum, p) { return sum + (p.grams || 20); }, 0);
      var longest = Math.max.apply(null, PARTS.map(function (p) { return p.grams || 20; }));
      timeEl.textContent = "Example, not live. Print time from our estimate formula: 1 printer: ~" + hours(grams / 30) + " · split across " + n + " nearby: ~" + hours(longest / 30);
      noteEl.innerHTML = 'Demo only. Real 3D files: Parametric Screw Organizer by Ivan Marchand, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, from <a href="' + SOURCE + '" target="_blank" rel="noopener">GitHub</a>. See <a href="/demo-models/CREDITS.txt">credits</a>.';
    }
  }
  function setKit(id) {
    var nextKit = KITS[id] || KITS.philips;
    var apply = function () {
      kit = nextKit;
      PARTS = kit.parts;
      root.dataset.kit = kit.id;
      root.querySelectorAll(".demo-kit-tab").forEach(function (b) {
        var on = b.dataset.kit === kit.id;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.classList.toggle("active", on);
      });
      closeSheet();
      buildChips();
      updateKitText();
      step = -1;
      from = null;
      current = layout(PARTS.length, "assembled").map(function (q) { return q.slice(); });
      root.dataset.started = "";
      setStep(0);
    };
    if (nextKit.id === "screw") loadScrew().then(function (ok) { if (ok) apply(); });
    else apply();
  }
  root.querySelectorAll(".demo-kit-tab").forEach(function (b) {
    b.addEventListener("click", function () { setKit(b.dataset.kit); });
  });

  function inside(px, py, q) {
    function s(a, b) { return (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]); }
    var d1 = s(q.a, q.b), d2 = s(q.b, q.c), d3 = s(q.c, q.a);
    var neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  }

  var down = null, moved = false;
  canvas.addEventListener("pointerdown", function (e) {
    down = { x: e.clientX, y: e.clientY, yaw: yaw, pitch: pitch, t: Date.now() };
    moved = false;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!down) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
    if (!moved) return;
    if (Math.abs(dx) > Math.abs(dy) * 1.2) return; /* horizontal swipe changes step on release */
    yaw = down.yaw + dx * 0.01;
    pitch = Math.max(0.05, Math.min(1.3, down.pitch + dy * 0.008));
    schedule();
  });
  function up(e) {
    if (!down) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    var wasTap = !moved;
    var swipe = Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2;
    down = null;
    if (swipe) { setStep(dx < 0 ? Math.min(3, step + 1) : Math.max(0, step - 1)); return; }
    if (!wasTap) return;
    var r = canvas.getBoundingClientRect();
    var px = e.clientX - r.left, py = e.clientY - r.top;
    for (var i = hits.length - 1; i >= 0; i--) {
      if (inside(px, py, hits[i])) { openPart(hits[i].part); return; }
    }
    if (selected >= 0) closeSheet();
  }
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", function () { down = null; });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });
  window.addEventListener("resize", schedule);
  window.addEventListener("emitrun:themechange", schedule);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) schedule(); }).observe(canvas);
  }

  var makerLink = root.querySelector(".demo-maker-links a");
  var makerHighlight = 0;
  if (makerLink) makerLink.addEventListener("click", function (e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var target = document.getElementById("makerSnapBtn");
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    target.classList.add("demo-maker-highlight");
    clearTimeout(makerHighlight);
    makerHighlight = setTimeout(function () { target.classList.remove("demo-maker-highlight"); }, 2400);
  });

  updateKitText();

  root.dataset.step = "0";
  schedule();
})();
