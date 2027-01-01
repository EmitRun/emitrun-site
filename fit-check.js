/* EmitRun fit check: place a licensed reference board inside the inspector STL.
   Browser-only. three.js r188 (MIT) and three-mesh-bvh (MIT) are self-hosted.
   Reference models are approximate. Check against the real part. */
(function () {
  "use strict";

  var MANIFEST_URL = "/fit-check/manifest.json";
  var SAMPLE_CASE_URL = "/fit-check/sample-case.stl";
  var CREDIT_LINE = "電子部品 3Dライブラリ / sin1's studio / CC BY 4.0 / https://github.com/sin1n24/electronic-parts-3d";
  var libsPromise = null;
  var manifestPromise = null;
  var caseParsed = null;
  var ui = null;
  var sceneState = null;

  function $(id) { return document.getElementById(id); }

  function loadLibs() {
    if (!libsPromise) {
      libsPromise = Promise.all([
        import("/vendor/three/three.module.js"),
        import("/vendor/three/addons/loaders/STLLoader.js"),
        import("/vendor/three-mesh-bvh/index.module.js")
      ]).then(function (m) {
        return { THREE: m[0], STLLoader: m[1].STLLoader, MeshBVH: m[2].MeshBVH };
      });
    }
    return libsPromise;
  }

  function loadManifest() {
    if (!manifestPromise) {
      manifestPromise = fetch(MANIFEST_URL).then(function (r) {
        if (!r.ok) throw new Error("manifest");
        return r.json();
      });
    }
    return manifestPromise;
  }

  function hookInspector() {
    if (!window.EmitRunViewer3D || window.EmitRunViewer3D.__fitCheckHooked) return;
    var create = window.EmitRunViewer3D.create;
    window.EmitRunViewer3D.create = function (canvas, opts) {
      var viewer = create.call(this, canvas, opts);
      if (!viewer || !canvas || canvas.id !== "dropViewerCanvas") return viewer;
      var setMesh = viewer.setMesh;
      var showRepair = viewer.showRepair;
      viewer.setMesh = function (parsed) {
        var result = setMesh.apply(this, arguments);
        caseParsed = parsed && parsed.rawTris && parsed.rawTris.length ? parsed : null;
        window.dispatchEvent(new CustomEvent("emitrun:inspector-mesh", { detail: caseParsed }));
        return result;
      };
      if (showRepair) {
        viewer.showRepair = function (original, fixed) {
          var result = showRepair.apply(this, arguments);
          caseParsed = fixed && fixed.rawTris && fixed.rawTris.length ? fixed : caseParsed;
          window.dispatchEvent(new CustomEvent("emitrun:inspector-mesh", { detail: caseParsed }));
          return result;
        };
      }
      return viewer;
    };
    window.EmitRunViewer3D.__fitCheckHooked = true;
  }

  function geometryFromParsed(THREE, parsed) {
    var tris = parsed.rawTris || [];
    var pos = new Float32Array(tris.length * 9);
    for (var i = 0; i < tris.length; i++) {
      var t = tris[i], o = i * 9;
      pos[o] = t[0][0]; pos[o + 1] = t[0][1]; pos[o + 2] = t[0][2];
      pos[o + 3] = t[1][0]; pos[o + 4] = t[1][1]; pos[o + 5] = t[1][2];
      pos[o + 6] = t[2][0]; pos[o + 7] = t[2][1]; pos[o + 8] = t[2][2];
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    return geo;
  }

  function ensureScene() {
    if (sceneState) return Promise.resolve(sceneState);
    return loadLibs().then(function (libs) {
      var THREE = libs.THREE;
      var canvas = $("fitCheckCanvas");
      var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      var scene = new THREE.Scene();
      var camera = new THREE.PerspectiveCamera(42, 1, 0.1, 4000);
      camera.up.set(0, 0, 1);
      scene.add(new THREE.AmbientLight(0xffffff, 0.72));
      var key = new THREE.DirectionalLight(0xffffff, 0.85);
      key.position.set(40, -60, 90);
      scene.add(key);
      var fill = new THREE.DirectionalLight(0xffffff, 0.28);
      fill.position.set(-50, 40, 30);
      scene.add(fill);
      sceneState = {
        libs: libs,
        renderer: renderer,
        scene: scene,
        camera: camera,
        caseMesh: null,
        partMesh: null,
        hitMesh: null,
        caseBvh: null,
        partBvh: null,
        yaw: 0.7,
        pitch: 0.55,
        dist: 180,
        target: new THREE.Vector3(),
        dragging: false,
        lastX: 0,
        lastY: 0,
        raf: 0,
        dirty: true
      };
      bindOrbit(canvas);
      window.addEventListener("resize", function () { sceneState.dirty = true; });
      window.addEventListener("emitrun:themechange", function () { sceneState.dirty = true; paint(); });
      tick();
      return sceneState;
    });
  }

  function bindOrbit(canvas) {
    canvas.addEventListener("pointerdown", function (e) {
      sceneState.dragging = true;
      sceneState.lastX = e.clientX;
      sceneState.lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!sceneState.dragging) return;
      sceneState.yaw -= (e.clientX - sceneState.lastX) * 0.008;
      sceneState.pitch = Math.max(0.08, Math.min(1.45, sceneState.pitch + (e.clientY - sceneState.lastY) * 0.008));
      sceneState.lastX = e.clientX;
      sceneState.lastY = e.clientY;
      sceneState.dirty = true;
    });
    function end() { if (sceneState) sceneState.dragging = false; }
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      sceneState.dist = Math.max(30, Math.min(800, sceneState.dist * (e.deltaY > 0 ? 1.08 : 0.92)));
      sceneState.dirty = true;
    }, { passive: false });
  }

  function resize() {
    var canvas = $("fitCheckCanvas");
    if (!canvas || !sceneState) return;
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    sceneState.renderer.setSize(w, h, false);
    sceneState.camera.aspect = w / h;
    sceneState.camera.updateProjectionMatrix();
  }

  function paint() {
    if (!sceneState) return;
    var dark = document.documentElement.getAttribute("data-theme") !== "light";
    sceneState.renderer.setClearColor(dark ? 0x0b0e17 : 0xf4f6fa, 1);
  }

  function frameCamera() {
    var THREE = sceneState.libs.THREE;
    var box = new THREE.Box3();
    if (sceneState.caseMesh) box.expandByObject(sceneState.caseMesh);
    if (sceneState.partMesh) box.expandByObject(sceneState.partMesh);
    if (box.isEmpty()) return;
    box.getCenter(sceneState.target);
    var size = box.getSize(new THREE.Vector3()).length();
    sceneState.dist = Math.max(40, size * 1.35);
  }

  function tick() {
    if (!sceneState) return;
    if (sceneState.dirty) {
      sceneState.dirty = false;
      resize();
      paint();
      var t = sceneState.target;
      var cp = Math.cos(sceneState.pitch), sp = Math.sin(sceneState.pitch);
      sceneState.camera.position.set(
        t.x + Math.sin(sceneState.yaw) * cp * sceneState.dist,
        t.y + Math.cos(sceneState.yaw) * cp * sceneState.dist,
        t.z + sp * sceneState.dist
      );
      sceneState.camera.lookAt(t);
      sceneState.renderer.render(sceneState.scene, sceneState.camera);
    }
    sceneState.raf = requestAnimationFrame(tick);
  }

  function clearPart() {
    if (!sceneState) return;
    ["partMesh", "hitMesh"].forEach(function (key) {
      var mesh = sceneState[key];
      if (!mesh) return;
      sceneState.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      sceneState[key] = null;
    });
    sceneState.partBvh = null;
  }

  function setCaseGeometry(geo) {
    var THREE = sceneState.libs.THREE;
    if (sceneState.caseMesh) {
      sceneState.scene.remove(sceneState.caseMesh);
      sceneState.caseMesh.geometry.dispose();
      sceneState.caseMesh.material.dispose();
    }
    geo.computeBoundingBox();
    geo.boundsTree = new sceneState.libs.MeshBVH(geo);
    sceneState.caseBvh = geo.boundsTree;
    var mat = new THREE.MeshPhongMaterial({
      color: 0x8aa0b8,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    sceneState.caseMesh = new THREE.Mesh(geo, mat);
    sceneState.scene.add(sceneState.caseMesh);
    frameCamera();
    sceneState.dirty = true;
  }

  function setPartGeometry(geo) {
    var THREE = sceneState.libs.THREE;
    clearPart();
    geo.computeBoundingBox();
    geo.computeVertexNormals();
    geo.boundsTree = new sceneState.libs.MeshBVH(geo);
    sceneState.partBvh = geo.boundsTree;
    var mat = new THREE.MeshPhongMaterial({
      color: 0x3ec6c0,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide
    });
    sceneState.partMesh = new THREE.Mesh(geo, mat);
    sceneState.scene.add(sceneState.partMesh);
    centerPartInCase();
    frameCamera();
    sceneState.dirty = true;
    updateClearance();
  }

  function worldBox(mesh) {
    mesh.updateMatrixWorld(true);
    var box = mesh.geometry.boundingBox.clone();
    box.applyMatrix4(mesh.matrixWorld);
    return box;
  }

  function centerPartInCase() {
    if (!sceneState.caseMesh || !sceneState.partMesh) return;
    var c = worldBox(sceneState.caseMesh);
    var p = worldBox(sceneState.partMesh);
    var cc = c.getCenter(new sceneState.libs.THREE.Vector3());
    var pc = p.getCenter(new sceneState.libs.THREE.Vector3());
    sceneState.partMesh.position.x += cc.x - pc.x;
    sceneState.partMesh.position.y += cc.y - pc.y;
    sceneState.partMesh.position.z += (c.min.z + 2.4) - p.min.z;
    sceneState.partMesh.updateMatrixWorld(true);
  }

  function snapFace(axis, sign) {
    if (!sceneState || !sceneState.caseMesh || !sceneState.partMesh) return;
    var THREE = sceneState.libs.THREE;
    var c = worldBox(sceneState.caseMesh);
    var p = worldBox(sceneState.partMesh);
    var origin = p.getCenter(new THREE.Vector3());
    var dir = new THREE.Vector3();
    dir[axis] = sign;
    var raycaster = new THREE.Raycaster(origin, dir, 0, 500);
    var hits = raycaster.intersectObject(sceneState.caseMesh, false);
    var delta = 0;
    if (hits.length) {
      var face = sign > 0 ? p.max[axis] : p.min[axis];
      delta = hits[0].point[axis] - face;
      /* Keep a hair of clearance so a flush snap is not reported as a collision. */
      delta -= sign * 0.05;
    } else if (axis === "x") delta = sign > 0 ? c.max.x - p.max.x : c.min.x - p.min.x;
    else if (axis === "y") delta = sign > 0 ? c.max.y - p.max.y : c.min.y - p.min.y;
    else delta = sign > 0 ? c.max.z - p.max.z : c.min.z - p.min.z;
    sceneState.partMesh.position[axis] += delta;
    sceneState.partMesh.updateMatrixWorld(true);
    sceneState.dirty = true;
    updateClearance();
  }

  function rotatePart(axis) {
    if (!sceneState || !sceneState.partMesh) return;
    sceneState.partMesh.rotation[axis] += Math.PI / 2;
    sceneState.partMesh.updateMatrixWorld(true);
    sceneState.dirty = true;
    updateClearance();
  }

  function nudge(axis, dir, step) {
    if (!sceneState || !sceneState.partMesh) return;
    sceneState.partMesh.position[axis] += dir * step;
    sceneState.partMesh.updateMatrixWorld(true);
    sceneState.dirty = true;
    updateClearance();
  }

  function triangleHitsCase(index) {
    var THREE = sceneState.libs.THREE;
    var part = sceneState.partMesh;
    var cse = sceneState.caseMesh;
    var pos = part.geometry.getAttribute("position");
    var tri = new THREE.Triangle();
    tri.a.fromBufferAttribute(pos, index * 3).applyMatrix4(part.matrixWorld);
    tri.b.fromBufferAttribute(pos, index * 3 + 1).applyMatrix4(part.matrixWorld);
    tri.c.fromBufferAttribute(pos, index * 3 + 2).applyMatrix4(part.matrixWorld);
    var inv = cse.matrixWorld.clone().invert();
    tri.a.applyMatrix4(inv); tri.b.applyMatrix4(inv); tri.c.applyMatrix4(inv);
    var hit = false;
    sceneState.caseBvh.shapecast({
      intersectsBounds: function (box) { return box.intersectsTriangle(tri); },
      intersectsTriangle: function (other) {
        if (other.intersectsTriangle(tri)) { hit = true; return true; }
        return false;
      }
    });
    return hit;
  }

  function minGapMm() {
    var THREE = sceneState.libs.THREE;
    var part = sceneState.partMesh;
    var cse = sceneState.caseMesh;
    var pos = part.geometry.getAttribute("position");
    var invCase = cse.matrixWorld.clone().invert();
    var invPart = part.matrixWorld.clone().invert();
    var target = {};
    var min = Infinity;
    var step = Math.max(1, Math.floor(pos.count / 400));
    var p = new THREE.Vector3();
    for (var i = 0; i < pos.count; i += step) {
      p.fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld).applyMatrix4(invCase);
      var hit = sceneState.caseBvh.closestPointToPoint(p, target);
      if (hit && hit.distance < min) min = hit.distance;
    }
    var cpos = cse.geometry.getAttribute("position");
    var cstep = Math.max(1, Math.floor(cpos.count / 300));
    for (var j = 0; j < cpos.count; j += cstep) {
      p.fromBufferAttribute(cpos, j).applyMatrix4(cse.matrixWorld).applyMatrix4(invPart);
      var hit2 = sceneState.partBvh.closestPointToPoint(p, target);
      if (hit2 && hit2.distance < min) min = hit2.distance;
    }
    return min;
  }

  function updateClearance() {
    var readout = $("fitCheckClearance");
    var status = $("fitCheckStatus");
    if (!sceneState || !sceneState.caseMesh || !sceneState.partMesh || !sceneState.caseBvh) {
      if (readout) readout.textContent = "Load a case and a reference part to measure clearance.";
      return;
    }
    sceneState.partMesh.updateMatrixWorld(true);
    sceneState.caseMesh.updateMatrixWorld(true);
    var THREE = sceneState.libs.THREE;
    var pos = sceneState.partMesh.geometry.getAttribute("position");
    var triCount = Math.floor(pos.count / 3);
    var hitFlags = new Uint8Array(triCount);
    var hits = 0;
    var checkCount = Math.min(triCount, 1800);
    var stride = Math.max(1, Math.floor(triCount / checkCount));
    for (var i = 0; i < triCount; i += stride) {
      if (triangleHitsCase(i)) { hitFlags[i] = 1; hits++; }
    }
    if (sceneState.hitMesh) {
      sceneState.scene.remove(sceneState.hitMesh);
      sceneState.hitMesh.geometry.dispose();
      sceneState.hitMesh.material.dispose();
      sceneState.hitMesh = null;
    }
    if (hits) {
      var hitPos = [];
      for (var t = 0; t < triCount; t++) {
        if (!hitFlags[t] && !(stride > 1 && hitFlags[t - (t % stride)])) continue;
        if (!hitFlags[t] && stride > 1) {
          /* keep sampled hits only */
        }
        if (!hitFlags[t]) continue;
        for (var k = 0; k < 3; k++) {
          hitPos.push(pos.getX(t * 3 + k), pos.getY(t * 3 + k), pos.getZ(t * 3 + k));
        }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(hitPos, 3));
      var mat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
      sceneState.hitMesh = new THREE.Mesh(geo, mat);
      sceneState.hitMesh.position.copy(sceneState.partMesh.position);
      sceneState.hitMesh.rotation.copy(sceneState.partMesh.rotation);
      sceneState.scene.add(sceneState.hitMesh);
    }
    var gap = hits ? 0 : minGapMm();
    if (!isFinite(gap)) gap = 0;
    if (readout) {
      readout.textContent = hits
        ? "Collision: reference mesh intersects the case. Min gap 0.0 mm."
        : "Min gap " + gap.toFixed(1) + " mm (approximate).";
      readout.classList.toggle("is-hit", !!hits);
    }
    if (status) status.textContent = hits ? "Intersections highlighted in red." : "No triangle intersection found.";
    sceneState.dirty = true;
  }

  function setStatus(text) {
    var el = $("fitCheckStatus");
    if (el) el.textContent = text;
  }

  function renderList(parts, query) {
    var list = $("fitCheckList");
    if (!list) return;
    var q = (query || "").trim().toLowerCase();
    list.innerHTML = "";
    parts.filter(function (p) {
      if (!q) return true;
      return (p.name + " " + p.vendor + " " + p.id).toLowerCase().indexOf(q) >= 0;
    }).slice(0, 40).forEach(function (part) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fit-check-item";
      btn.setAttribute("data-part", part.id);
      btn.innerHTML = "<strong></strong><span></span>";
      btn.querySelector("strong").textContent = part.name;
      btn.querySelector("span").textContent = part.vendor + " · " + part.dims_mm.join(" × ") + " mm · " + part.licence;
      btn.addEventListener("click", function () { pickPart(part); });
      list.appendChild(btn);
    });
  }

  function showCredit(part) {
    var el = $("fitCheckCredit");
    if (!el) return;
    var extra = part.licence === "CC BY 4.0"
      ? CREDIT_LINE
      : part.credit + " / " + part.licence + " / " + CREDIT_LINE;
    el.textContent = extra + ". " + part.modified + " Reference model, check against your real part.";
  }

  function pickPart(part) {
    setStatus("Loading " + part.name + "…");
    Promise.all([ensureScene(), loadLibs()]).then(function (pair) {
      var libs = pair[1];
      return fetch(part.file).then(function (r) {
        if (!r.ok) throw new Error("part");
        return r.arrayBuffer();
      }).then(function (buf) {
        var geo = new libs.STLLoader().parse(buf);
        if (!sceneState.caseMesh) return loadSampleCase().then(function () { return geo; });
        return geo;
      }).then(function (geo) {
        setPartGeometry(geo);
        showCredit(part);
        setStatus(part.name + " loaded as a semi-transparent reference.");
        $("fitCheckPanel").hidden = false;
        $("fitCheckStage").hidden = false;
      });
    }).catch(function () {
      setStatus("Could not load that reference model.");
    });
  }

  function loadSampleCase() {
    return Promise.all([ensureScene(), loadLibs()]).then(function (pair) {
      return fetch(SAMPLE_CASE_URL).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
        var geo = new pair[1].STLLoader().parse(buf);
        setCaseGeometry(geo);
        setStatus("Sample open tray loaded. Drop your own STL case to replace it.");
      });
    });
  }

  function useInspectorCase() {
    if (!caseParsed) return Promise.resolve(false);
    return ensureScene().then(function () {
      setCaseGeometry(geometryFromParsed(sceneState.libs.THREE, caseParsed));
      setStatus("Using the STL currently in the inspector.");
      return true;
    });
  }

  function openPanel() {
    var panel = $("fitCheckPanel");
    var stage = $("fitCheckStage");
    if (!panel) return;
    panel.hidden = false;
    stage.hidden = false;
    loadManifest().then(function (data) {
      renderList(data.parts || [], $("fitCheckSearch").value);
    }).catch(function () { setStatus("Could not load the part catalog."); });
    var ready = caseParsed ? useInspectorCase() : loadSampleCase();
    ready.then(function () { if (sceneState) sceneState.dirty = true; });
  }

  function bindUi() {
    ui = $("fitCheckPanel");
    if (!ui) return;
    $("fitCheckOpen").addEventListener("click", openPanel);
    $("fitCheckClose").addEventListener("click", function () {
      ui.hidden = true;
      $("fitCheckStage").hidden = true;
    });
    $("fitCheckSearch").addEventListener("input", function () {
      loadManifest().then(function (data) { renderList(data.parts || [], $("fitCheckSearch").value); });
    });
    $("fitCheckSample").addEventListener("click", function () { loadSampleCase(); });
    $("fitCheckUseFile").addEventListener("click", function () {
      useInspectorCase().then(function (ok) {
        if (!ok) setStatus("Drop an STL in the inspector first, or load the sample tray.");
      });
    });
    ui.querySelectorAll("[data-snap]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var v = btn.getAttribute("data-snap");
        snapFace(v.charAt(0), v.charAt(1) === "+" ? 1 : -1);
      });
    });
    ui.querySelectorAll("[data-rot]").forEach(function (btn) {
      btn.addEventListener("click", function () { rotatePart(btn.getAttribute("data-rot")); });
    });
    ui.querySelectorAll("[data-nudge]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var spec = btn.getAttribute("data-nudge").split(":");
        nudge(spec[0], Number(spec[1]), Number(spec[2]));
      });
    });
    window.addEventListener("emitrun:inspector-mesh", function () {
      if (!ui.hidden && caseParsed) useInspectorCase();
    });
  }

  hookInspector();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindUi);
  else bindUi();

  window.EmitRunFitCheck = {
    open: openPanel,
    hookInspector: hookInspector
  };
})();
