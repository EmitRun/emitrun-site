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
      return loadLibs().then(function (libs) {
        var THREE = libs.THREE, tris, unit = "millimeter";
        if (e === "stl") {
          var geo = new libs.STLLoader().parse(buf);
          var holder = new THREE.Mesh(geo);
          tris = collectTriangles(THREE, holder);
        } else {
          var group = new libs.ThreeMFLoader().parse(buf);
          tris = collectTriangles(THREE, group);
          var u = threeMfUnitScale(buf, libs.unzipSync);
          unit = u.unit;
          if (u.scale !== 1) tris = tris.map(function (t) { return t.map(function (p) { return [p[0] * u.scale, p[1] * u.scale, p[2] * u.scale]; }); });
        }
        if (!tris.length) return { ok: false, blocking: true, ext: e, message: "No triangles found in this file." };
        var ec = edgeCheck(tris);
        var d = bbox(tris).map(round2);
        return {
          ok: true, checked: true, ext: e, format: e === "stl" ? "STL" : "3MF", unit: unit,
          triangles: tris.length, bounding_box_mm: d,
          openEdges: ec.openEdges, nonManifold: ec.nonManifold, watertight: ec.watertight,
          tris: tris
        };
      }).catch(function () {
        return { ok: true, ext: e, checked: false, message: "Could not run the browser check on this file. You can still submit it." };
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

  window.EmitRunIntakeFileCheck = { inspect: inspect, renderPreview: renderPreview, maxBytes: MAX_BYTES, allowed: ALLOWED };
})();
