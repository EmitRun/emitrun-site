/* Buyer's camera-free print progress. Uses the existing EmitRun 3D viewer. */
(function () {
  "use strict";

  function calculate(p, now) {
    if (p.done_at) return { percent: 100, label: "100% · Ready for pickup" };
    var from = Date.parse(p.segment_started_at || p.started_at);
    var total = Number(p.segment_minutes != null ? p.segment_minutes : p.print_duration_minutes) * 60000;
    var elapsed = Math.max(0, now - from);
    var base = Number(p.segment_percent || 0);
    var fraction = total > 0 ? Math.min(1, elapsed / total) : 1;
    var percent = Math.min(99, Math.max(0, Math.floor(base + (100 - base) * fraction + 1e-8)));
    var left = Math.ceil(Math.max(0, total - elapsed) / 60000);
    var h = Math.floor(left / 60), m = left % 60;
    var time = h ? h + " h" + (m ? " " + m + " min" : "") : m + " min";
    return { percent: percent, label: "Printing… " + percent + "% · " + (left > 0 ? "about " + time + " left" : "waiting for the maker to mark it done") };
  }

  function parseStl(buf) {
    var dv = new DataView(buf), tris = [];
    if (buf.byteLength >= 84 && 84 + dv.getUint32(80, true) * 50 === buf.byteLength) {
      var count = dv.getUint32(80, true);
      for (var i = 0; i < count; i++) {
        var t = [], o = 84 + i * 50 + 12;
        for (var k = 0; k < 3; k++) t.push([dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)]);
        tris.push(t);
      }
      return tris;
    }
    var text = new TextDecoder().decode(buf);
    if (!/^\s*solid\b/i.test(text)) throw new Error("Not an STL file.");
    var re = /\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi, m, batch = [];
    while ((m = re.exec(text))) {
      batch.push([Number(m[1]), Number(m[2]), Number(m[3])]);
      if (batch.length === 3) { tris.push(batch); batch = []; }
    }
    if (batch.length) throw new Error("Incomplete STL file.");
    return tris;
  }

  async function parseModel(buf, format) {
    if (format === "STL") return parseStl(buf);
    if (format !== "3MF") throw new Error("No preview.");
    var libs = await Promise.all([import("/vendor/three/three.module.js"), import("/vendor/three/addons/loaders/3MFLoader.js")]);
    var root = new libs[1].ThreeMFLoader().parse(buf);
    var tris = [], v = new libs[0].Vector3();
    root.updateMatrixWorld(true);
    root.traverse(function (obj) {
      if (!obj.isMesh || !obj.geometry) return;
      var g = obj.geometry, pos = g.getAttribute("position"), idx = g.getIndex();
      if (!pos) return;
      var count = idx ? idx.count : pos.count;
      for (var i = 0; i + 2 < count; i += 3) {
        var t = [];
        for (var k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(obj.matrixWorld);
          t.push([v.x, v.y, v.z]);
        }
        tris.push(t);
      }
    });
    return tris;
  }

  function prepare(tris) {
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    var clean = [];
    for (var i = 0; i < tris.length; i++) {
      var t = tris[i];
      if (!t.every(function (p) { return p.every(Number.isFinite); })) continue;
      clean.push(t);
      for (var j = 0; j < 3; j++) for (var k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], t[j][k]);
        max[k] = Math.max(max[k], t[j][k]);
      }
    }
    if (!clean.length) throw new Error("Empty model.");
    return { rawTris: clean, min: min, max: max, dims: max.map(function (x, i) { return x - min[i]; }) };
  }

  var scripts = {};
  function loadScript(src) {
    if (!scripts[src]) scripts[src] = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { delete scripts[src]; s.remove(); reject(new Error("Could not load script.")); };
      document.head.appendChild(s);
    });
    return scripts[src];
  }

  function create(host, query, icon) {
    var section = document.createElement("section");
    section.className = "print-live";
    section.setAttribute("aria-label", "Print progress");
    section.innerHTML =
      '<div class="print-visual"><div class="print-icon" aria-hidden="true">' + icon + '</div></div>' +
      '<div class="print-details"><p class="print-label"></p>' +
      '<div class="print-track" role="progressbar" aria-label="Estimated print progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="print-fill"></div></div>' +
      '<p class="print-note">Progress is estimated from the maker\'s print time. No cameras are used.</p></div>';
    var radar = host.querySelector(".jl-radar");
    radar.parentNode.insertBefore(section, radar);
    radar.hidden = true;

    var visual = section.querySelector(".print-visual");
    var iconEl = section.querySelector(".print-icon");
    var label = section.querySelector(".print-label");
    var track = section.querySelector(".print-track");
    var fill = section.querySelector(".print-fill");
    var data = null, offset = 0, viewer = null, loading = false, current = 0;

    function fallback() {
      var c = visual.querySelector("canvas");
      if (c) c.remove();
      iconEl.hidden = false;
    }

    function render() {
      if (!data) return;
      var p = calculate(data, Date.now() + offset);
      current = p.percent;
      if (label.textContent !== p.label) label.textContent = p.label;
      track.setAttribute("aria-valuenow", String(p.percent));
      track.setAttribute("aria-valuetext", p.label);
      fill.style.width = p.percent + "%";
      if (viewer) viewer.setPrintProgress(current);
    }

    async function loadModel(format) {
      loading = true;
      try {
        var results = await Promise.all([
          fetch("/api/job-model?" + query, { cache: "no-store" }),
          window.EmitRunViewer3D ? Promise.resolve() : loadScript("/viewer3d.js?v=3")
        ]);
        if (!results[0].ok) throw new Error("No model.");
        var mesh = prepare(await parseModel(await results[0].arrayBuffer(), format));
        var canvas = document.createElement("canvas");
        canvas.className = "print-canvas";
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", "Estimated 3D view of your part being printed layer by layer");
        section.addEventListener("wheel", function (e) {
          if (e.target === canvas) e.stopPropagation();
        }, { capture: true, passive: true });
        visual.appendChild(canvas);
        viewer = window.EmitRunViewer3D.create(canvas, { focusModel: true });
        if (!viewer || viewer.mode === "none") throw new Error("No viewer.");
        viewer.setShowOverhangs(false);
        viewer.setShowOpenEdges(false);
        viewer.setSpinning(false);
        viewer.setMesh(mesh);
        viewer.setPrintProgress(current);
        iconEl.hidden = true;
      } catch (e) {
        viewer = null;
        fallback();
      }
    }

    var interval = setInterval(function () {
      if (!document.hidden) render();
    }, 5000);

    return {
      update: function (p) {
        data = p;
        offset = p.server_time ? Date.parse(p.server_time) - Date.now() : 0;
        render();
        if (p.model && !loading) loadModel(p.model);
        if (p.done_at) clearInterval(interval);
      },
      remove: function () {
        clearInterval(interval);
        section.remove();
        radar.hidden = false;
      }
    };
  }

  var api = { calculate: calculate, parseStl: parseStl, prepare: prepare, create: create, loadScript: loadScript };
  if (typeof window !== "undefined") window.EmitRunPrintStatus = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
