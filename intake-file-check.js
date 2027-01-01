/* EmitRun intake file check (browser-only, three.js r188, MIT, self-hosted under /vendor/three).
   Shows a small preview, the bounding-box size in mm, the triangle count and a basic
   watertight check for an STL or 3MF chosen in the buyer intake form, before submit.
   three.js is loaded only when a file is chosen. Nothing here uploads the file. */
(function () {
  "use strict";

  var MAX_BYTES = 25 * 1024 * 1024;
  var ALLOWED = ["stl", "3mf", "step", "stp"];
  var THREE_BASE = "/vendor/three/";
  var libsPromise = null;

  function ext(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || "");
    return m ? m[1].toLowerCase() : "";
  }

  function loadLibs() {
    if (!libsPromise) {
      libsPromise = Promise.all([
        import(THREE_BASE + "three.module.js"),
        import(THREE_BASE + "addons/loaders/STLLoader.js"),
        import(THREE_BASE + "addons/loaders/3MFLoader.js"),
        import(THREE_BASE + "addons/libs/fflate.module.js")
      ]).then(function (m) {
        return { THREE: m[0], STLLoader: m[1].STLLoader, ThreeMFLoader: m[2].ThreeMFLoader, unzipSync: m[3].unzipSync };
      });
    }
    return libsPromise;
  }

  /* Looks like machine instructions (G-code) rather than geometry? */
  function looksLikeGcode(buf) {
    var head = new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, 4096));
    if (/^\s*solid\b/i.test(head) && /facet\s+normal/i.test(head)) return false;
    var lines = head.split(/\r?\n/).slice(0, 60);
    var hits = 0;
    for (var i = 0; i < lines.length; i++) {
      if (/^\s*(;|\(|$)/.test(lines[i])) continue;
      if (/^\s*(G\d+|M\d+|T\d+)\b/i.test(lines[i])) hits++;
    }
    return hits >= 3;
  }

  function sniff(buf) {
    var b = new Uint8Array(buf);
    if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07)) return "3mf";
    var head = new TextDecoder("utf-8", { fatal: false }).decode(b.slice(0, 2048));
    if (/ISO-10303-21/i.test(head)) return "step";
    if (looksLikeGcode(buf)) return "gcode";
    return "stl-or-unknown";
  }

  /* 3MF unit -> millimetres (3MF default unit is millimetre). */
  var UNIT_MM = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
  function threeMfUnitScale(buf, unzipSync) {
    try {
      var files = unzipSync(new Uint8Array(buf));
      var names = Object.keys(files);
      for (var i = 0; i < names.length; i++) {
        if (/\.model$/i.test(names[i])) {
          var xml = new TextDecoder("utf-8").decode(files[names[i]].slice(0, 65536));
          var m = /<model\b[^>]*\bunit\s*=\s*["']([a-z]+)["']/i.exec(xml);
          if (m && UNIT_MM[m[1].toLowerCase()]) return { unit: m[1].toLowerCase(), scale: UNIT_MM[m[1].toLowerCase()] };
        }
      }
    } catch (e) { /* fall through to default */ }
    return { unit: "millimeter", scale: 1 };
  }

  /* Collect world-space triangles from a geometry or an object tree. */
  function collectTriangles(THREE, root) {
    var tris = [];
    root.updateMatrixWorld(true);
    root.traverse(function (obj) {
      if (!obj.isMesh || !obj.geometry) return;
      var g = obj.geometry;
      var pos = g.getAttribute("position");
      if (!pos) return;
      var idx = g.getIndex();
      var count = idx ? idx.count : pos.count;
      var v = new THREE.Vector3();
      for (var i = 0; i + 2 < count; i += 3) {
        var t = [];
        for (var k = 0; k < 3; k++) {
          var vi = idx ? idx.getX(i + k) : i + k;
          v.fromBufferAttribute(pos, vi).applyMatrix4(obj.matrixWorld);
          t.push([v.x, v.y, v.z]);
        }
        tris.push(t);
      }
    });
    return tris;
  }

  /* Basic watertight check: every edge must be shared by exactly two triangles.
     Vertices are welded on a 0.0001 mm grid. */
  function edgeCheck(tris) {
    var scale = 1e4, edges = new Map();
    function key(p) { return Math.round(p[0] * scale) + "," + Math.round(p[1] * scale) + "," + Math.round(p[2] * scale); }
    var degenerate = 0;
    for (var j = 0; j < tris.length; j++) {
      var t = tris[j], ks = [key(t[0]), key(t[1]), key(t[2])];
      if (ks[0] === ks[1] || ks[1] === ks[2] || ks[0] === ks[2]) { degenerate++; continue; }
      for (var e = 0; e < 3; e++) {
        var a = ks[e], b = ks[(e + 1) % 3];
        var ek = a < b ? a + "|" + b : b + "|" + a;
        edges.set(ek, (edges.get(ek) || 0) + 1);
      }
    }
    var open = 0, nonManifold = 0;
    edges.forEach(function (c) { if (c === 1) open++; else if (c > 2) nonManifold++; });
    return { openEdges: open, nonManifold: nonManifold, degenerate: degenerate, watertight: tris.length > 0 && open === 0 && nonManifold === 0 };
  }

  function bbox(tris) {
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (var i = 0; i < tris.length; i++) for (var k = 0; k < 3; k++) for (var a = 0; a < 3; a++) {
      var c = tris[i][k][a];
      if (c < min[a]) min[a] = c;
      if (c > max[a]) max[a] = c;
    }
    return tris.length ? [max[0] - min[0], max[1] - min[1], max[2] - min[2]] : [0, 0, 0];
  }

  function round2(n) { return Math.round(n * 100) / 100; }


  /* Standalone STL reader. Binary files are identified by their exact byte length,
     because a binary header may also begin with the word "solid". */
  function parseStlMesh(buf) {
    var dv = new DataView(buf), tris = [], i;
    if (buf.byteLength >= 84 && 84 + dv.getUint32(80, true) * 50 === buf.byteLength) {
      var count = dv.getUint32(80, true);
      for (i = 0; i < count; i++) {
        var t = [], o = 84 + i * 50 + 12;
        for (var k = 0; k < 3; k++) t.push([dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)]);
        tris.push(t);
      }
      return tris;
    }
    var text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    if (!/^\s*solid\b/i.test(text)) throw new Error("Not an STL file.");
    var re = /\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi, m, batch = [];
    while ((m = re.exec(text))) {
      batch.push([Number(m[1]), Number(m[2]), Number(m[3])]);
      if (batch.length === 3) { tris.push(batch); batch = []; }
    }
    if (batch.length) throw new Error("Incomplete STL triangle.");
    var facets = (text.match(/\bfacet\s+normal\b/gi) || []).length;
    if (facets && facets !== tris.length) throw new Error("Incomplete STL facets.");
    return tris;
  }

  /* Volume uses signed tetrahedra. Walls: 0.8 mm (two 0.4 mm walls).
     shell = min(volume, surface area * 0.8 mm); printed = shell + 15% of the rest.
     grams = printed cm3 * 1.24 g/cm3 (PLA). Supports and purge material are excluded.
     Layer height 0.2 mm and gyroid infill are the quoted profile; grams use walls and infill only. */
  function measure(tris) {
    var vol6 = 0, area = 0, o = tris[0][0];
    for (var i = 0; i < tris.length; i++) {
      var t = tris[i];
      for (var k = 0; k < 3; k++) for (var a = 0; a < 3; a++) {
        if (!Number.isFinite(t[k][a])) throw new Error("File contains invalid coordinates.");
      }
      var p = [t[0][0] - o[0], t[0][1] - o[1], t[0][2] - o[2]];
      var q = [t[1][0] - o[0], t[1][1] - o[1], t[1][2] - o[2]];
      var r = [t[2][0] - o[0], t[2][1] - o[1], t[2][2] - o[2]];
      vol6 += p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
      var ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
      var vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    var volume = Math.abs(vol6) / 6, shell = Math.min(volume, area * 0.8);
    var grams = (shell + 0.15 * (volume - shell)) / 1000 * 1.24;
    return { volume_cm3: volume / 1000, grams: Math.round(grams * 100) / 100 };
  }

  /* Same price formula as functions/_shared/estimate.js, for one PLA part. */
  function meshPrice(grams, material, printerClass, supportsLikely) {
    var p = (typeof window !== "undefined" && window.EmitRunPricing) || {
      material_usd_per_kg: { default: 22, PLA: 22, PETG: 22, ABS: 23, ASA: 28, TPU: 35, Resin: 30 },
      grams_per_hour: 21.470955652717056,
      machine_usd_per_hour: { desktop_fdm_compact: 1, desktop_fdm: 1.25, desktop_fdm_large: 2, desktop_resin_compact: 1.5, desktop_resin: 1.5 },
      default_printer_class: "desktop_fdm", setup_flat_usd: 5, support_part_adder_usd: 1.5, support_material_pct: 10,
      post_processing_adder_usd: 0, failure_allowance_pct: { default: 10, PLA: 10, PETG: 10, ABS: 15, ASA: 15, TPU: 15, Resin: 15 },
      range_low: 0.8, range_high: 1.25, minimum_usd: 8
    };
    var key = material && p.material_usd_per_kg[material] != null ? material : "default";
    var usdPerKg = p.material_usd_per_kg[key];
    var cls = printerClass && p.machine_usd_per_hour[printerClass] != null ? printerClass : p.default_printer_class;
    var supports = !!supportsLikely;
    var billed = grams * (supports ? 1 + p.support_material_pct / 100 : 1);
    var hours = grams / p.grams_per_hour;
    var subtotal = billed * (usdPerKg / 1000) + hours * p.machine_usd_per_hour[cls] + p.setup_flat_usd + (supports ? p.support_part_adder_usd : 0) + p.post_processing_adder_usd;
    var failurePct = p.failure_allowance_pct[key] != null ? p.failure_allowance_pct[key] : p.failure_allowance_pct.default;
    var raw = subtotal * (1 + failurePct / 100);
    var low = Math.max(p.minimum_usd, Math.round(raw * p.range_low));
    var high = Math.max(low, Math.ceil(raw * p.range_high - 1e-9));
    var minimumApplied = raw < p.minimum_usd;
    var text = minimumApplied && low === high ? "$" + low + " (minimum job price)" : "about $" + low + "–" + high;
    return { low: low, high: high, mid: Math.round(Math.max(p.minimum_usd, raw) * 100) / 100, minimumApplied: minimumApplied, text: text };
  }

  /* Same fit rule as maker matching: sorted dimensions allow the part to be rotated. */
  function printerFit(size, printers) {
    var s = size.slice().sort(function (a, b) { return a - b; });
    return printers.filter(function (p) {
      if (!Array.isArray(p.build) || p.build.length !== 3) return false;
      var b = p.build.slice().sort(function (a, b) { return a - b; });
      return s.every(function (v, i) { return v <= b[i] + 1e-6; });
    });
  }

  var printersPromise = null;
  function loadPrinters() {
    if (!printersPromise) {
      printersPromise = fetch("/api/printers", { headers: { Accept: "application/json" } })
        .then(function (r) { if (!r.ok) throw new Error("Printer list unavailable"); return r.json(); })
        .then(function (d) { return Array.isArray(d.printers) ? d.printers : []; })
        .catch(function () { printersPromise = null; return []; });
    }
    return printersPromise;
  }

  function n(v, digits) {
    var p = Math.pow(10, digits == null ? 2 : digits);
    return (Math.round(v * p) / p).toLocaleString("en-US", { maximumFractionDigits: digits == null ? 2 : digits });
  }

  function measurements(res) {
    if (!res || !res.ok || !res.checked || !res.mesh) return null;
    return { format: res.format, size_mm: res.mesh.size_mm.slice(), volume_cm3: res.mesh.volume_cm3,
      grams: res.mesh.grams, watertight: !!res.watertight };
  }

  function renderDetails(container, res) {
    if (!container || !res) return Promise.resolve();
    var old = container.querySelector(".cad-details");
    if (old) old.remove();
    var details = document.createElement("div");
    details.className = "cad-details";
    container.appendChild(details);
    var ul = document.createElement("ul");
    ul.className = "cad-check-list";
    details.appendChild(ul);
    function line(text, kind, parent) {
      var li = document.createElement("li");
      li.textContent = text;
      if (kind) li.className = "cad-check-" + kind;
      (parent || ul).appendChild(li);
      return li;
    }
    function printerLink(li) {
      li.appendChild(document.createTextNode(" "));
      var a = document.createElement("a");
      a.href = "/printers";
      a.textContent = "See printers";
      li.appendChild(a);
    }
    if (!res.checked || !res.mesh) { details.remove(); return Promise.resolve(); }
    var m = res.mesh, d = res.bounding_box_mm;
    line("Volume: " + n(m.volume_cm3, m.volume_cm3 < 1 ? 4 : 2) + " cm³", "ok");
    line("Estimated material: " + n(m.grams, m.grams < 1 ? 4 : 2) + " g PLA (15% infill + walls)", "ok");
    var price = meshPrice(m.grams);
    line("Price estimate for 1 part: " + price.text + " (non-binding)", "ok");
    if (!res.watertight || m.volume_cm3 <= 0 || (res.degenerate && res.degenerate === res.triangles)) {
      line("Warning: this mesh is not watertight or may be broken. Volume, weight and price may be inaccurate, and a maker may need to repair it.", "warn");
    }
    if (res.ext === "stl" && Math.max.apply(null, d) < 10) {
      line("This is very small. Inches? STL files have no units. If these numbers are inches, the size would be " +
        d.map(function (v) { return n(v * 25.4); }).join(" × ") + " mm. The values above assume millimetres.", "warn");
    }
    if (Math.max.apply(null, d) > 1000 || m.grams > 1000) {
      line("Warning: this part is huge (over 1 metre or 1 kg). Check the file's units and scale.", "warn");
    }
    var fitLine = line("Checking which printers it fits…", "note");
    var privateLine = line("Checked in your browser. Choosing a file does not upload it.", "note");
    return loadPrinters().then(function (printers) {
      fitLine.textContent = "";
      if (!printers.length) {
        fitLine.textContent = "Printer fit is not available right now.";
      } else {
        var fit = printerFit(m.size_mm, printers);
        if (fit.length) {
          fitLine.className = "cad-check-ok";
          fitLine.textContent = "Fits " + fit.length + " of our " + printers.length + " printers, for example " +
            fit.slice(0, 3).map(function (p) { return p.label; }).join(", ") + ".";
        } else {
          fitLine.className = "cad-check-warn";
          fitLine.textContent = "Warning: this part fits none of our " + printers.length + " printers with known sizes. It may need to be split into parts.";
        }
      }
      printerLink(fitLine);
    });
  }

  /* Inspect a File. Resolves to a result object; never rejects. */
  function inspect(file) {
    var e = ext(file && file.name);
    if (!file) return Promise.resolve(null);
    if (ALLOWED.indexOf(e) < 0) {
      return Promise.resolve({ ok: false, blocking: true, ext: e, message: /^(gcode|gco|bgcode|g|nc|tap)$/.test(e)
        ? "Machine files (G-code) are not accepted. Please choose an STL, 3MF or STEP file."
        : "Please choose an STL, 3MF or STEP file." });
    }
    if (file.size > MAX_BYTES) return Promise.resolve({ ok: false, blocking: true, ext: e, message: "That file is larger than 25 MB. Please choose a smaller file or paste a link." });
    if (file.size === 0) return Promise.resolve({ ok: false, blocking: true, ext: e, message: "That file is empty." });
    return file.arrayBuffer().then(function (buf) {
      var kind = sniff(buf);
      if (kind === "gcode") return { ok: false, blocking: true, ext: e, message: "This looks like a machine file (G-code). Please choose an STL, 3MF or STEP file." };
      if (e === "3mf" && kind !== "3mf") return { ok: false, blocking: true, ext: e, message: "This .3mf file does not look like a 3MF file." };
      if ((e === "step" || e === "stp") && kind !== "step") return { ok: false, blocking: true, ext: e, message: "This file does not look like a STEP file." };
      if (e === "stl" && (kind === "3mf" || kind === "step")) return { ok: false, blocking: true, ext: e, message: "This file is not an STL. Rename it with the right extension or choose another file." };
      if (e === "step" || e === "stp") {
        return { ok: true, ext: e, format: "STEP", checked: false, message: "STEP file recognised. Size and mesh checks for STEP run after you submit; the browser check covers STL and 3MF." };
      }
      var parsed = e === "stl" ? Promise.resolve({ tris: null }) : loadLibs();
      return parsed.then(function (libs) {
        var tris, unit = "millimeter";
        if (e === "stl") {
          tris = parseStlMesh(buf);
        } else {
          var group = new libs.ThreeMFLoader().parse(buf);
          tris = collectTriangles(libs.THREE, group);
          var u = threeMfUnitScale(buf, libs.unzipSync);
          unit = u.unit;
          if (u.scale !== 1) tris = tris.map(function (t) { return t.map(function (p) { return [p[0] * u.scale, p[1] * u.scale, p[2] * u.scale]; }); });
        }
        if (!tris.length) return { ok: false, blocking: true, ext: e, message: "No triangles found in this file." };
        var mesh = measure(tris);
        var ec = edgeCheck(tris);
        var raw = bbox(tris);
        var d = raw.map(round2);
        mesh.size_mm = raw.map(function (v) { return Math.round(v * 1000) / 1000; });
        if (!Number.isFinite(mesh.volume_cm3) || !Number.isFinite(mesh.grams)) throw new Error("Invalid mesh measurements.");
        return {
          ok: true, checked: true, ext: e, format: e === "stl" ? "STL" : "3MF", unit: unit,
          triangles: tris.length, bounding_box_mm: d, mesh: mesh,
          openEdges: ec.openEdges, nonManifold: ec.nonManifold, degenerate: ec.degenerate, watertight: ec.watertight,
          tris: tris
        };
      }).catch(function () {
        return { ok: true, ext: e, checked: false, broken: true, message: "Warning: this 3D file looks broken or could not be read, so its size and weight are unknown. You can still submit it, but a maker may need to repair it." };
      });
    });
  }

  /* Small static preview drawn with three.js (one frame, no animation loop). */
  function renderPreview(canvas, tris) {
    return loadLibs().then(function (libs) {
      var THREE = libs.THREE;
      var renderer;
      try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); } catch (err) { return false; }
      var w = canvas.clientWidth || 240, h = canvas.clientHeight || 180;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      var positions = new Float32Array(tris.length * 9);
      var step = Math.max(1, Math.floor(tris.length / 60000));
      var n = 0;
      for (var i = 0; i < tris.length; i += step) for (var k = 0; k < 3; k++) {
        positions[n++] = tris[i][k][0]; positions[n++] = tris[i][k][2]; positions[n++] = -tris[i][k][1]; /* Z-up -> Y-up */
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, n), 3));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      var dark = document.documentElement.getAttribute("data-theme") !== "light";
      var mat = new THREE.MeshStandardMaterial({ color: dark ? 0x7dd3fc : 0x2563eb, roughness: 0.55, metalness: 0.05, flatShading: true });
      var mesh = new THREE.Mesh(geo, mat);
      var scene = new THREE.Scene();
      scene.add(mesh);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
      var dir = new THREE.DirectionalLight(0xffffff, 1.6); dir.position.set(3, 5, 4); scene.add(dir);
      var r = (geo.boundingSphere && geo.boundingSphere.radius) || 1;
      var c = geo.boundingSphere ? geo.boundingSphere.center : new THREE.Vector3();
      var cam = new THREE.PerspectiveCamera(35, w / h, r / 100, r * 100);
      cam.position.set(c.x + r * 1.9, c.y + r * 1.5, c.z + r * 2.3);
      cam.lookAt(c);
      renderer.render(scene, cam);
      renderer.dispose();
      geo.dispose(); mat.dispose();
      return true;
    }).catch(function () { return false; });
  }

  window.EmitRunIntakeFileCheck = { inspect: inspect, renderPreview: renderPreview, renderDetails: renderDetails, measurements: measurements, printerFit: printerFit, meshPrice: meshPrice, measure: measure, edgeCheck: edgeCheck, bbox: bbox, loadPrinters: loadPrinters, maxBytes: MAX_BYTES, allowed: ALLOWED };
})();
