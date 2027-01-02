/* EmitRun Live 3D STL Turntable + Build-Plate Grid + DFM X-Ray Overlays (WebGL + Canvas 2D fallback, zero external deps) */
(function () {
  "use strict";

  var PLATES = [
    { id: "bambu", label: "Bambu 256", w: 256, d: 256, h: 256 },
    { id: "voron", label: "Voron 350", w: 350, d: 350, h: 350 },
    { id: "prusa", label: "Prusa XL 360", w: 360, d: 360, h: 360 },
    { id: "cnc",   label: "CNC 300×200", w: 300, d: 200, h: 80 }
  ];

  /* Minimal 4x4 column-major matrix math */
  function mat4Mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }
  function mat4Perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2);
    var nf = 1 / (near - far);
    var o = new Float32Array(16);
    o[0] = f / aspect;
    o[5] = f;
    o[10] = (far + near) * nf;
    o[11] = -1;
    o[14] = (2 * far * near) * nf;
    return o;
  }
  function mat4LookAt(eye, center, up) {
    var zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    var zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    var xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    var o = new Float32Array(16);
    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
    o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
    o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    o[15] = 1;
    return o;
  }

  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }
  function createProgram(gl, vsSrc, fsSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function extractOverlays(parsed) {
    var tris = parsed.rawTris || [];
    var n = tris.length;
    var minZ = parsed.min[2], zSpan = parsed.dims[2] || 0;
    var bedTol = Math.max(0.05, zSpan * 0.002);
    var COS45 = Math.SQRT1_2;
    var overhangFlags = new Uint8Array(n);
    var overhangCount = 0;

    var scale = 1e4;
    var edgeMap = new Map();
    for (var i = 0; i < n; i++) {
      var t = tris[i];
      var a = t[0], b = t[1], c = t[2];
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (len > 0 && nz < 0) {
        var onBed = (a[2] - minZ) <= bedTol && (b[2] - minZ) <= bedTol && (c[2] - minZ) <= bedTol;
        if (!onBed && (-nz / len) > COS45 + 1e-9) {
          overhangFlags[i] = 1;
          overhangCount++;
        }
      }
      var keys = [
        Math.round(a[0] * scale) + "," + Math.round(a[1] * scale) + "," + Math.round(a[2] * scale),
        Math.round(b[0] * scale) + "," + Math.round(b[1] * scale) + "," + Math.round(b[2] * scale),
        Math.round(c[0] * scale) + "," + Math.round(c[1] * scale) + "," + Math.round(c[2] * scale)
      ];
      for (var e = 0; e < 3; e++) {
        var ka = keys[e], kb = keys[(e + 1) % 3];
        if (ka === kb) continue;
        var ek = ka < kb ? ka + "|" + kb : kb + "|" + ka;
        var rec = edgeMap.get(ek);
        if (!rec) {
          edgeMap.set(ek, { count: 1, p0: t[e], p1: t[(e + 1) % 3] });
        } else {
          rec.count++;
        }
      }
    }

    var openEdgePts = [];
    edgeMap.forEach(function (rec) {
      if (rec.count === 1) {
        openEdgePts.push(rec.p0, rec.p1);
      }
    });

    return {
      overhangFlags: overhangFlags,
      overhangCount: overhangCount,
      openEdgePts: openEdgePts,
      openEdgeCount: openEdgePts.length / 2
    };
  }

  function createViewer(canvasEl, opts) {
    if (!canvasEl) return null;
    opts = opts || {};
    var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var state = {
      yaw: 0.62,
      pitch: 0.46,
      zoom: 1.0,
      spinning: !reducedMotion,
      dragging: false,
      lastX: 0,
      lastY: 0,
      plateId: "bambu",
      showOverhangs: true,
      showOpenEdges: true,
      theme: document.documentElement.getAttribute("data-theme") !== "light" ? "dark" : "light",
      model: null,
      fitsCurrentPlate: true,
      rafId: 0,
      dirty: true,
      mode: "none"
    };

    /* Try WebGL first */
    var gl = null;
    try {
      gl = canvasEl.getContext("webgl", { antialias: true, alpha: false, preserveDrawingBuffer: true }) ||
           canvasEl.getContext("experimental-webgl", { antialias: true, alpha: false, preserveDrawingBuffer: true });
    } catch (e) { gl = null; }

    var ctx2d = null;
    var meshProg = null, lineProg = null;
    var meshPosBuf = null, meshNormBuf = null, meshFlagBuf = null, meshVertCount = 0;
    var openEdgeBuf = null, openEdgeVertCount = 0;
    var repairEdgeBuf = null, repairEdgeCount = 0, repairProgress = 1, repairStart = null, repair2d = [];
    function repairColor() {
      var t = repairProgress;
      return [1.0 + (0.10 - 1.0) * t, 0.22 + (0.78 - 0.22) * t, 0.34 + (0.40 - 0.34) * t];
    }
    var gridBuf = null, gridColorBuf = null, gridVertCount = 0;

    if (gl) {
      var meshVS = [
        "attribute vec3 aPos;",
        "attribute vec3 aNorm;",
        "attribute float aFlag;",
        "uniform mat4 uMVP;",
        "varying vec3 vNorm;",
        "varying float vFlag;",
        "varying float vHeight;",
        "void main(){",
        "  vHeight = aPos.y;",
        "  vNorm = aNorm;",
        "  vFlag = aFlag;",
        "  gl_Position = uMVP * vec4(aPos, 1.0);",
        "}"
      ].join("\n");
      var meshFS = [
        "precision mediump float;",
        "varying vec3 vNorm;",
        "varying float vFlag;",
        "uniform vec3 uBaseColor;",
        "uniform vec3 uOverColor;",
        "uniform float uShowOver;",
        "uniform float uIsDark;",
        "uniform vec3 uRepairColor;",
        "varying float vHeight;",
        "uniform float uPrintMode;",
        "uniform float uPrintCut;",
        "void main(){",
        "  if (uPrintMode > 0.5 && uPrintMode < 1.5 && vHeight > uPrintCut) discard;",
        "  if (uPrintMode > 1.5 && vHeight <= uPrintCut) discard;",
        "  vec3 n = normalize(vNorm);",
        "  vec3 l1 = normalize(vec3(0.55, 0.72, 0.42));",
        "  vec3 l2 = normalize(vec3(-0.6, 0.3, -0.7));",
        "  float d1 = max(dot(n, l1), 0.0);",
        "  float d2 = max(dot(n, l2), 0.0) * 0.35;",
        "  float hemi = 0.5 + 0.5 * n.y;",
        "  float shade = (uIsDark > 0.5 ? 0.34 : 0.44) + d1 * 0.56 + d2 + hemi * 0.14;",
        "  bool isOver = (uShowOver > 0.5) && (vFlag > 0.5);",
        "  vec3 col = isOver ? uOverColor : uBaseColor;",
        "  if (vFlag > 1.5) { col = uRepairColor; shade = max(shade, 0.9); }",
        "  if (isOver) shade = max(shade, 0.78);",
        "  if (uPrintMode > 1.5) { gl_FragColor = vec4(col, 0.18); return; }",
        "  if (uPrintMode > 0.5) {",
        "    float layer = mod(vHeight, 0.2);",
        "    shade *= (layer < 0.06 ? 0.94 : 1.0);",
        "    if (uPrintCut - vHeight < 0.4) col = uOverColor;",
        "  }",
        "  gl_FragColor = vec4(col * min(shade, 1.18), 1.0);",
        "}"
      ].join("\n");

      var lineVS = [
        "attribute vec3 aPos;",
        "attribute vec3 aCol;",
        "uniform mat4 uMVP;",
        "varying vec3 vCol;",
        "void main(){",
        "  vCol = aCol;",
        "  gl_Position = uMVP * vec4(aPos, 1.0);",
        "}"
      ].join("\n");
      var lineFS = [
        "precision mediump float;",
        "varying vec3 vCol;",
        "void main(){ gl_FragColor = vec4(vCol, 1.0); }"
      ].join("\n");

      meshProg = createProgram(gl, meshVS, meshFS);
      lineProg = createProgram(gl, lineVS, lineFS);
      if (meshProg && lineProg) {
        state.mode = "webgl";
        meshPosBuf = gl.createBuffer();
        meshNormBuf = gl.createBuffer();
        meshFlagBuf = gl.createBuffer();
        openEdgeBuf = gl.createBuffer();
        repairEdgeBuf = gl.createBuffer();
        gridBuf = gl.createBuffer();
        gridColorBuf = gl.createBuffer();
        gl.enable(gl.DEPTH_TEST);
      } else {
        gl = null;
      }
    }

    if (!gl) {
      ctx2d = canvasEl.getContext("2d");
      state.mode = "2d";
    }

    function getPlate() {
      if (opts.cardPreview) return { id: "preview", label: "Preview", w: 220, d: 220, h: 10000 };
      for (var i = 0; i < PLATES.length; i++) if (PLATES[i].id === state.plateId) return PLATES[i];
      return PLATES[0];
    }

    function checkFitsPlate(dims, plate) {
      if (opts.cardPreview) return true;
      if (!dims) return true;
      var pDims = dims.slice().sort(function (a, b) { return b - a; });
      var bDims = [plate.w, plate.d, plate.h].sort(function (a, b) { return b - a; });
      return pDims[0] <= bDims[0] + 1e-4 && pDims[1] <= bDims[1] + 1e-4 && pDims[2] <= bDims[2] + 1e-4;
    }

    function rebuildGridBuffers() {
      if (!gl) return;
      var plate = getPlate();
      var fits = state.model ? checkFitsPlate(state.model.dims, plate) : true;
      state.fitsCurrentPlate = fits;
      var hw = plate.w / 2, hd = plate.d / 2;
      var step = 20;
      var pos = [], col = [];
      var isDark = state.theme === "dark";
      var gLine = isDark ? [0.22, 0.27, 0.38] : [0.78, 0.82, 0.88];
      var gAxis = isDark ? [0.35, 0.42, 0.56] : [0.60, 0.66, 0.76];
      var bCol = fits
        ? (isDark ? [0.96, 0.51, 0.12] : [0.85, 0.43, 0.08])
        : [0.94, 0.27, 0.27];

      function pushSeg(x0, z0, x1, z1, c) {
        pos.push(x0, 0, z0, x1, 0, z1);
        col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
      }

      for (var x = -Math.floor(hw / step) * step; x <= hw; x += step) {
        if (Math.abs(x) >= hw - 0.5) continue;
        pushSeg(x, -hd, x, hd, x === 0 ? gAxis : gLine);
      }
      for (var z = -Math.floor(hd / step) * step; z <= hd; z += step) {
        if (Math.abs(z) >= hd - 0.5) continue;
        pushSeg(-hw, z, hw, z, z === 0 ? gAxis : gLine);
      }
      /* Outer border (double-stroked slightly for crispness) */
      pushSeg(-hw, -hd, hw, -hd, bCol);
      pushSeg(hw, -hd, hw, hd, bCol);
      pushSeg(hw, hd, -hw, hd, bCol);
      pushSeg(-hw, hd, -hw, -hd, bCol);
      var inset = 1.5;
      pushSeg(-hw + inset, -hd + inset, hw - inset, -hd + inset, bCol);
      pushSeg(hw - inset, -hd + inset, hw - inset, hd - inset, bCol);
      pushSeg(hw - inset, hd - inset, -hw + inset, hd - inset, bCol);
      pushSeg(-hw + inset, hd - inset, -hw + inset, -hd + inset, bCol);

      gridVertCount = pos.length / 3;
      gl.bindBuffer(gl.ARRAY_BUFFER, gridBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, gridColorBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(col), gl.STATIC_DRAW);
    }

    function setMesh(parsed) {
      repairEdgeCount = 0; repairStart = null; repairProgress = 1; repair2d = [];
      state.repairHighlighted = false;
      if (!parsed || !parsed.rawTris || !parsed.rawTris.length) {
        state.model = null;
        meshVertCount = 0;
        openEdgeVertCount = 0;
        state.dirty = true;
        return;
      }
      var ov = extractOverlays(parsed);
      var cx = (parsed.min[0] + parsed.max[0]) / 2;
      var cy = (parsed.min[1] + parsed.max[1]) / 2;
      var minZ = parsed.min[2];
      var tris = parsed.rawTris;
      var n = tris.length;

      /* Convert STL Z-up (x, y, z) -> Viewer Y-up (x - cx, z - minZ, -(y - cy)) so part sits at Y=0 on the plate */
      var posArr = new Float32Array(n * 9);
      var normArr = new Float32Array(n * 9);
      var flagArr = new Float32Array(n * 3);
      var tris2d = gl ? null : [];
      var step2d = gl ? 1 : Math.max(1, Math.floor(n / 1800));

      for (var i = 0; i < n; i++) {
        var t = tris[i];
        var ax = t[0][0] - cx, ay = t[0][2] - minZ, az = -(t[0][1] - cy);
        var bx = t[1][0] - cx, by = t[1][2] - minZ, bz = -(t[1][1] - cy);
        var cx2 = t[2][0] - cx, cy2 = t[2][2] - minZ, cz2 = -(t[2][1] - cy);
        var ux = bx - ax, uy = by - ay, uz = bz - az;
        var vx = cx2 - ax, vy = cy2 - ay, vz = cz2 - az;
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        var p = i * 9;
        posArr[p] = ax; posArr[p+1] = ay; posArr[p+2] = az;
        posArr[p+3] = bx; posArr[p+4] = by; posArr[p+5] = bz;
        posArr[p+6] = cx2; posArr[p+7] = cy2; posArr[p+8] = cz2;
        normArr[p] = nx; normArr[p+1] = ny; normArr[p+2] = nz;
        normArr[p+3] = nx; normArr[p+4] = ny; normArr[p+5] = nz;
        normArr[p+6] = nx; normArr[p+7] = ny; normArr[p+8] = nz;
        var fl = ov.overhangFlags[i] ? 1 : 0;
        flagArr[i * 3] = fl; flagArr[i * 3 + 1] = fl; flagArr[i * 3 + 2] = fl;
        if (tris2d && (i % step2d === 0)) {
          tris2d.push({ a: [ax, ay, az], b: [bx, by, bz], c: [cx2, cy2, cz2], n: [nx, ny, nz], over: fl === 1 });
        }
      }

      var openPts = ov.openEdgePts;
      var oePos = new Float32Array(openPts.length * 3);
      var oe2d = gl ? null : [];
      for (var j = 0; j < openPts.length; j++) {
        var pt = openPts[j];
        var ox = pt[0] - cx, oy = pt[2] - minZ, oz = -(pt[1] - cy);
        oePos[j * 3] = ox; oePos[j * 3 + 1] = oy; oePos[j * 3 + 2] = oz;
        if (oe2d) oe2d.push([ox, oy, oz]);
      }

      state.model = {
        dims: parsed.dims.slice(),
        height: parsed.dims[2] || 20,
        radius: Math.max(parsed.dims[0], parsed.dims[1], parsed.dims[2], 20) * 0.65,
        overhangCount: ov.overhangCount,
        openEdgeCount: ov.openEdgeCount,
        tris2d: tris2d,
        oe2d: oe2d
      };

      if (gl) {
        meshVertCount = n * 3;
        gl.bindBuffer(gl.ARRAY_BUFFER, meshPosBuf);
        gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshNormBuf);
        gl.bufferData(gl.ARRAY_BUFFER, normArr, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshFlagBuf);
        gl.bufferData(gl.ARRAY_BUFFER, flagArr, gl.STATIC_DRAW);

        openEdgeVertCount = openPts.length;
        gl.bindBuffer(gl.ARRAY_BUFFER, openEdgeBuf);
        gl.bufferData(gl.ARRAY_BUFFER, oePos, gl.STATIC_DRAW);
        rebuildGridBuffers();
      } else {
        state.fitsCurrentPlate = checkFitsPlate(parsed.dims, getPlate());
      }
      state.dirty = true;
      if (opts.onPlateStatus) opts.onPlateStatus(getPlate(), state.fitsCurrentPlate);
    }

    function showRepair(original, fixed, animate) {
      setMesh(fixed);
      if (!state.model) return;
      var before = extractOverlays(original).openEdgePts;
      var remaining = new Set();
      function key(p) { return Math.round(p[0] * 1000) + "," + Math.round(p[1] * 1000) + "," + Math.round(p[2] * 1000); }
      var after = extractOverlays(fixed).openEdgePts;
      for (var r = 0; r < after.length; r += 2) {
        remaining.add([key(after[r]), key(after[r + 1])].sort().join("|"));
      }
      var cx = (fixed.min[0] + fixed.max[0]) / 2;
      var cy = (fixed.min[1] + fixed.max[1]) / 2;
      var minZ = fixed.min[2];
      var pts = [];
      for (var i = 0; i < before.length; i += 2) {
        var ek = [key(before[i]), key(before[i + 1])].sort().join("|");
        if (remaining.has(ek)) continue;
        for (var j = 0; j < 2; j++) {
          var p = before[i + j];
          pts.push([p[0] - cx, p[2] - minZ, -(p[1] - cy)]);
        }
      }
      state.repairHighlighted = true;
      repairProgress = animate && !reducedMotion ? 0 : 1;
      repairStart = repairProgress < 1 ? performance.now() : null;
      var added = fixed.stats ? (fixed.stats.addedFaces || 0) : 0;
      var first = Math.max(0, fixed.rawTris.length - added);
      if (gl) {
        repairEdgeCount = pts.length;
        var flat = [];
        pts.forEach(function (p) { flat.push(p[0], p[1], p[2]); });
        gl.bindBuffer(gl.ARRAY_BUFFER, repairEdgeBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(flat), gl.STATIC_DRAW);
        var flags = new Float32Array(fixed.rawTris.length * 3);
        var ov = extractOverlays(fixed);
        for (var f = 0; f < fixed.rawTris.length; f++) {
          var value = f >= first ? 2 : (ov.overhangFlags[f] ? 1 : 0);
          flags[f * 3] = value; flags[f * 3 + 1] = value; flags[f * 3 + 2] = value;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, meshFlagBuf);
        gl.bufferData(gl.ARRAY_BUFFER, flags, gl.STATIC_DRAW);
      } else {
        repair2d = pts;
        if (added && state.model.tris2d) {
          for (var q = first; q < fixed.rawTris.length; q++) {
            var tr = fixed.rawTris[q];
            var xy = tr.map(function (p) { return [p[0] - cx, p[2] - minZ, -(p[1] - cy)]; });
            state.model.tris2d.push({ a: xy[0], b: xy[1], c: xy[2], n: [0, 1, 0], over: false, repaired: true });
          }
        }
      }
      state.dirty = true;
    }

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = canvasEl.getBoundingClientRect();
      var w = opts.cardPreview ? Math.max(1, Math.round(rect.width * dpr)) : Math.max(260, Math.round(rect.width * dpr));
      var h = opts.cardPreview ? Math.max(1, Math.round(rect.height * dpr)) : Math.max(220, Math.round(rect.height * dpr));
      if (canvasEl.width !== w || canvasEl.height !== h) {
        canvasEl.width = w;
        canvasEl.height = h;
        state.dirty = true;
      }
    }

    /* The viewer's Y axis is the STL's Z axis, measured from the bottom of the part. */
    function printCut() {
      if (!state.model) return 0;
      var height = state.model.dims[2] || 0;
      var layer = Math.floor(height * state.printPercent / 100 / 0.2 + 1e-8);
      return state.printPercent <= 0 ? -0.001 : layer * 0.2;
    }
    function clip2d(points, cut, above) {
      var out = [];
      for (var i = 0; i < points.length; i++) {
        var a = points[i], b = points[(i + 1) % points.length];
        var ai = above ? a[1] > cut : a[1] <= cut;
        var bi = above ? b[1] > cut : b[1] <= cut;
        if (ai) out.push(a);
        if (ai !== bi) {
          var f = (cut - a[1]) / (b[1] - a[1]);
          out.push([a[0] + (b[0] - a[0]) * f, cut, a[2] + (b[2] - a[2]) * f]);
        }
      }
      return out;
    }

    function previewDistance(w, h) {
      var modelR = state.model ? Math.max(state.model.radius, 8) : 40;
      var fit = opts.fitMesh ? 2.85 : 2.35;
      return modelR * fit * Math.max(1, h / Math.max(1, w)) / state.zoom;
    }

    function previewTargetY() {
      if (opts.fitMesh) return state.model ? state.model.height * 0.5 : 10;
      return (state.model ? state.model.height * 0.42 : 20) + 22;
    }

    function renderWebGL() {
      resize();
      var w = canvasEl.width, h = canvasEl.height;
      gl.viewport(0, 0, w, h);
      var isDark = state.theme === "dark";
      if (opts.heroClean) { if (isDark) gl.clearColor(15/255, 18/255, 29/255, 1.0); else gl.clearColor(1, 1, 1, 1); }
      else if (isDark) gl.clearColor(0.043, 0.055, 0.090, 1.0);
      else gl.clearColor(0.955, 0.963, 0.980, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      var plate = getPlate();
      var plateR = Math.max(plate.w, plate.d) * 0.56;
      var modelR = state.model ? state.model.radius : 80;
      var targetY = opts.cardPreview ? previewTargetY() : state.model ? state.model.height * (opts.heroClean ? 0.5 : 0.42) : 20;
      var dist = opts.cardPreview ? previewDistance(w, h) : (opts.focusModel && state.model ? modelR * 3.5 * Math.max(1, h / w) : Math.max(modelR * 2.35, plateR * 1.42)) / state.zoom;
      var cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      var eye = [
        Math.sin(state.yaw) * cp * dist,
        targetY + sp * dist,
        Math.cos(state.yaw) * cp * dist
      ];
      var proj = mat4Perspective(0.68, w / h, Math.max(0.5, dist * 0.01), dist * 12);
      var view = mat4LookAt(eye, [0, targetY, 0], [0, 1, 0]);
      var mvp = mat4Mul(proj, view);

      /* 1. Draw Build Plate Grid */
      if (gridVertCount > 0 && !opts.heroClean && !opts.cardPreview) {
        gl.useProgram(lineProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(lineProg, "uMVP"), false, mvp);
        var lPos = gl.getAttribLocation(lineProg, "aPos");
        var lCol = gl.getAttribLocation(lineProg, "aCol");
        gl.bindBuffer(gl.ARRAY_BUFFER, gridBuf);
        gl.enableVertexAttribArray(lPos);
        gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, gridColorBuf);
        gl.enableVertexAttribArray(lCol);
        gl.vertexAttribPointer(lCol, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, gridVertCount);
      }

      /* 2. Draw 3D Mesh */
      if (meshVertCount > 0) {
        gl.useProgram(meshProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(meshProg, "uMVP"), false, mvp);
        var base = opts.cardPreview && opts.color ? opts.color : isDark ? [0.64, 0.72, 0.84] : [0.38, 0.46, 0.58];
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uBaseColor"), base);
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uOverColor"), [0.965, 0.51, 0.122]);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uShowOver"), state.showOverhangs ? 1.0 : 0.0);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uIsDark"), isDark ? 1.0 : 0.0);
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uRepairColor"), repairColor());

        var aPos = gl.getAttribLocation(meshProg, "aPos");
        var aNorm = gl.getAttribLocation(meshProg, "aNorm");
        var aFlag = gl.getAttribLocation(meshProg, "aFlag");
        gl.bindBuffer(gl.ARRAY_BUFFER, meshPosBuf);
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshNormBuf);
        gl.enableVertexAttribArray(aNorm);
        gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshFlagBuf);
        gl.enableVertexAttribArray(aFlag);
        gl.vertexAttribPointer(aFlag, 1, gl.FLOAT, false, 0, 0);
        var printing = state.printPercent != null && state.printPercent < 100;
        var cut = printing ? printCut() : 0;
        gl.uniform1f(gl.getUniformLocation(meshProg, "uPrintCut"), cut);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uPrintMode"), printing ? 1.0 : 0.0);
        if (state.printPercent != null) gl.uniform3fv(gl.getUniformLocation(meshProg, "uBaseColor"), isDark ? [0.965, 0.51, 0.122] : [0.85, 0.38, 0.05]);
        gl.drawArrays(gl.TRIANGLES, 0, meshVertCount);
        if (printing) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.uniform1f(gl.getUniformLocation(meshProg, "uPrintMode"), 2.0);
          gl.uniform3fv(gl.getUniformLocation(meshProg, "uBaseColor"), base);
          gl.drawArrays(gl.TRIANGLES, 0, meshVertCount);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }

      /* 3. Draw Open Mesh Edges X-Ray in bright coral-red */
      if (state.showOpenEdges && openEdgeVertCount > 0) {
        gl.useProgram(lineProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(lineProg, "uMVP"), false, mvp);
        gl.depthRange(0.0, 0.996); /* slight bias toward camera so edges pop cleanly over faces */
        var ePos = gl.getAttribLocation(lineProg, "aPos");
        var eCol = gl.getAttribLocation(lineProg, "aCol");
        gl.bindBuffer(gl.ARRAY_BUFFER, openEdgeBuf);
        gl.enableVertexAttribArray(ePos);
        gl.vertexAttribPointer(ePos, 3, gl.FLOAT, false, 0, 0);
        gl.disableVertexAttribArray(eCol);
        gl.vertexAttrib3f(eCol, 1.0, 0.22, 0.34);
        gl.drawArrays(gl.LINES, 0, openEdgeVertCount);
        gl.depthRange(0.0, 1.0);
      }
      if (state.showOpenEdges && repairEdgeCount > 0) {
        gl.useProgram(lineProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(lineProg, "uMVP"), false, mvp);
        gl.depthRange(0.0, 0.996);
        var rp = gl.getAttribLocation(lineProg, "aPos");
        var rc = gl.getAttribLocation(lineProg, "aCol");
        var color = repairColor();
        gl.bindBuffer(gl.ARRAY_BUFFER, repairEdgeBuf);
        gl.enableVertexAttribArray(rp);
        gl.vertexAttribPointer(rp, 3, gl.FLOAT, false, 0, 0);
        gl.disableVertexAttribArray(rc);
        gl.vertexAttrib3f(rc, color[0], color[1], color[2]);
        gl.drawArrays(gl.LINES, 0, repairEdgeCount);
        gl.depthRange(0.0, 1.0);
      }
    }

    function render2D() {
      resize();
      var w = canvasEl.width, h = canvasEl.height;
      var isDark = state.theme === "dark";
      ctx2d.fillStyle = opts.heroClean ? (isDark ? "#0F121D" : "#FFFFFF") : (isDark ? "#0B0E17" : "#F4F6FA");
      ctx2d.fillRect(0, 0, w, h);

      var plate = getPlate();
      var plateR = Math.max(plate.w, plate.d) * 0.56;
      var modelR = state.model ? state.model.radius : 80;
      var targetY = opts.cardPreview ? previewTargetY() : state.model ? state.model.height * (opts.heroClean ? 0.5 : 0.42) : 20;
      var dist = opts.cardPreview ? previewDistance(w, h) : (opts.focusModel && state.model ? modelR * 3.5 : Math.max(modelR * 2.35, plateR * 1.42)) / state.zoom;
      var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
      var cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      var fov = Math.min(w, h) * 1.15;

      function proj(pt) {
        var x = pt[0], y = pt[1] - targetY, z = pt[2];
        var rx = x * cy - z * sy;
        var rz = x * sy + z * cy;
        var ry = y * cp - rz * sp;
        var rz2 = y * sp + rz * cp + dist;
        if (rz2 < 1) rz2 = 1;
        return [w / 2 + (rx / rz2) * fov, h / 2 - (ry / rz2) * fov, rz2];
      }

      /* Plate border */
      var hw = plate.w / 2, hd = plate.d / 2;
      var corners = [proj([-hw, 0, -hd]), proj([hw, 0, -hd]), proj([hw, 0, hd]), proj([-hw, 0, hd])];
      ctx2d.strokeStyle = state.fitsCurrentPlate ? (isDark ? "#F6821F" : "#D96E14") : "#EF4444";
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      ctx2d.moveTo(corners[0][0], corners[0][1]);
      for (var c = 1; c < 4; c++) ctx2d.lineTo(corners[c][0], corners[c][1]);
      ctx2d.closePath();
      if (!opts.heroClean && !opts.cardPreview) ctx2d.stroke();

      /* Triangles sorted back-to-front */
      if (state.model && state.model.tris2d) {
        var list = [];
        for (var i = 0; i < state.model.tris2d.length; i++) {
          var tr = state.model.tris2d[i];
          var pa = proj(tr.a), pb = proj(tr.b), pc = proj(tr.c);
          if (state.printPercent != null && state.printPercent < 100) {
          var cut2d = printCut();
          [[false], [true]].forEach(function (side) {
            var poly = clip2d([tr.a, tr.b, tr.c], cut2d, side[0]).map(proj);
            if (poly.length >= 3) list.push({ poly: poly, pa: pa, pb: pb, pc: pc, z: poly.reduce(function (sum, q) { return sum + q[2]; }, 0) / poly.length, over: tr.over, repaired: tr.repaired, n: tr.n, ghost: side[0], printing: true });
          });
        } else list.push({ pa: pa, pb: pb, pc: pc, z: (pa[2] + pb[2] + pc[2]) / 3, over: tr.over, repaired: tr.repaired, n: tr.n });
        }
        list.sort(function (u, v) { return v.z - u.z; });
        for (var j = 0; j < list.length; j++) {
          var it = list[j];
          var isOver = state.showOverhangs && it.over;
          var shade = Math.max(0.35, Math.min(1.0, 0.55 + it.n[1] * 0.35 + it.n[0] * 0.25));
          if (it.repaired) {
            var c2 = repairColor();
            ctx2d.fillStyle = "rgb(" + c2.map(function (x) { return Math.round(x * 255); }).join(",") + ")";
          } else if (isOver) {
            ctx2d.fillStyle = "rgb(246,130,31)";
          } else {
            var base = opts.cardPreview && opts.color ? opts.color.map(function (c) { return c * 255; }) : isDark ? [155, 175, 205] : [96, 116, 145];
            ctx2d.fillStyle = "rgb(" + Math.round(base[0] * shade) + "," + Math.round(base[1] * shade) + "," + Math.round(base[2] * shade) + ")";
          }
          if (it.printing) {
            ctx2d.fillStyle = it.ghost ? (isDark ? "rgba(165,180,205,0.18)" : "rgba(80,100,130,0.18)") :
              "rgb(" + Math.round(246 * shade) + "," + Math.round(130 * shade) + "," + Math.round(31 * shade) + ")";
            ctx2d.beginPath();
            it.poly.forEach(function (q, k) { if (k) ctx2d.lineTo(q[0], q[1]); else ctx2d.moveTo(q[0], q[1]); });
            ctx2d.closePath();
            ctx2d.fill();
            continue;
          }
          ctx2d.beginPath();
          ctx2d.moveTo(it.pa[0], it.pa[1]);
          ctx2d.lineTo(it.pb[0], it.pb[1]);
          ctx2d.lineTo(it.pc[0], it.pc[1]);
          ctx2d.closePath();
          ctx2d.fill();
        }
      }
      /* Open edges */
      if (state.showOpenEdges && state.model && state.model.oe2d && state.model.oe2d.length) {
        ctx2d.strokeStyle = "#FF3B5C";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        for (var k = 0; k < state.model.oe2d.length; k += 2) {
          var p0 = proj(state.model.oe2d[k]), p1 = proj(state.model.oe2d[k + 1]);
          ctx2d.moveTo(p0[0], p0[1]);
          ctx2d.lineTo(p1[0], p1[1]);
        }
        ctx2d.stroke();
      }
      if (state.showOpenEdges && repair2d.length) {
        var rc2 = repairColor();
        ctx2d.strokeStyle = "rgb(" + rc2.map(function (x) { return Math.round(x * 255); }).join(",") + ")";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        for (var rk = 0; rk < repair2d.length; rk += 2) {
          var ra = proj(repair2d[rk]), rb = proj(repair2d[rk + 1]);
          ctx2d.moveTo(ra[0], ra[1]);
          ctx2d.lineTo(rb[0], rb[1]);
        }
        ctx2d.stroke();
      }
    }

    var disposed = false, connected = false, observer = null, lastTick = 0;
    function onResize() { state.dirty = true; }
    function onTheme(e) {
      state.theme = (e && e.detail && e.detail.theme === "dark") ? "dark" : "light";
      if (gl) rebuildGridBuffers();
      state.dirty = true;
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(state.rafId);
      if (observer) observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("emitrun:themechange", onTheme);
      if (gl) {
        [meshPosBuf, meshNormBuf, meshFlagBuf, openEdgeBuf, repairEdgeBuf, gridBuf, gridColorBuf].forEach(function (b) { if (b) gl.deleteBuffer(b); });
        if (meshProg) gl.deleteProgram(meshProg);
        if (lineProg) gl.deleteProgram(lineProg);
        var lose = gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      }
      state.model = null;
      canvasEl._buyerViewer = null;
    }

    function tick(now) {
      if (disposed) return;
      if (opts.cardPreview) {
        if (canvasEl.isConnected) connected = true;
        else if (connected) { dispose(); return; }
        var rect = canvasEl.getBoundingClientRect();
        if (!canvasEl.isConnected || rect.width < 2 || rect.height < 2) {
          state.dirty = true;
          lastTick = 0;
          state.rafId = requestAnimationFrame(tick);
          return;
        }
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvasEl.width !== Math.max(1, Math.round(rect.width * dpr)) || canvasEl.height !== Math.max(1, Math.round(rect.height * dpr))) state.dirty = true;
      }
      if (repairStart !== null) {
        var elapsed = (performance.now() - repairStart) / 1200;
        repairProgress = Math.max(0, Math.min(1, (elapsed - 0.15) / 0.85));
        if (elapsed >= 1) { repairProgress = 1; repairStart = null; }
        state.dirty = true;
      }
      if (state.spinning && !state.dragging) {
        if (opts.cardPreview) state.yaw += (lastTick && now ? Math.min(80, now - lastTick) : 16) * 0.0003;
        else state.yaw += 0.0085;
        state.dirty = true;
      }
      if (state.dirty) {
        state.dirty = false;
        if (gl) renderWebGL(); else if (ctx2d) render2D();
      }
      lastTick = now || 0;
      state.rafId = requestAnimationFrame(tick);
    }

    /* Pointer orbit + wheel zoom */
    canvasEl.addEventListener("pointerdown", function (e) {
      state.dragging = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      try { canvasEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvasEl.addEventListener("pointermove", function (e) {
      if (!state.dragging) return;
      var dx = e.clientX - state.lastX;
      var dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.yaw -= dx * 0.009;
      state.pitch = Math.max(-0.2, Math.min(1.42, state.pitch + dy * 0.008));
      state.dirty = true;
    });
    function endDrag() { state.dragging = false; }
    canvasEl.addEventListener("pointerup", endDrag);
    canvasEl.addEventListener("pointercancel", endDrag);
    canvasEl.addEventListener("wheel", function (e) {
      if (opts.cardPreview) return;
      e.preventDefault();
      var factor = e.deltaY > 0 ? 0.92 : 1.09;
      state.zoom = Math.max(0.45, Math.min(3.2, state.zoom * factor));
      state.dirty = true;
    }, { passive: false });

    window.addEventListener("resize", onResize);
    window.addEventListener("emitrun:themechange", onTheme);
    if (opts.cardPreview && window.ResizeObserver) {
      observer = new ResizeObserver(onResize);
      observer.observe(canvasEl.parentElement || canvasEl);
    }

    state.rafId = requestAnimationFrame(tick);

    return {
      mode: state.mode,
      dispose: dispose,
      redraw: function () { if (!disposed) state.dirty = true; },
      plates: PLATES,
      setMesh: setMesh,
      showRepair: showRepair,
      setPrintProgress: function (percent) {
        var next = percent == null ? null : Math.max(0, Math.min(100, Number(percent) || 0));
        if (state.printPercent !== next) { state.printPercent = next; state.dirty = true; }
      },
      setPlate: function (id) {
        state.plateId = id;
        if (gl) rebuildGridBuffers();
        else state.fitsCurrentPlate = state.model ? checkFitsPlate(state.model.dims, getPlate()) : true;
        state.dirty = true;
        if (opts.onPlateStatus) opts.onPlateStatus(getPlate(), state.fitsCurrentPlate);
      },
      setShowOverhangs: function (v) { state.showOverhangs = !!v; state.dirty = true; },
      setShowOpenEdges: function (v) { state.showOpenEdges = !!v; state.dirty = true; },
      setSpinning: function (v) { state.spinning = !!v; state.dirty = true; },
      isSpinning: function () { return state.spinning; },
      resetView: function () { state.yaw = 0.62; state.pitch = 0.46; state.zoom = 1.0; state.dirty = true; },
      getState: function () {
        return {
          mode: state.mode,
          plateId: state.plateId,
          fitsCurrentPlate: state.fitsCurrentPlate,
          showOverhangs: state.showOverhangs,
          showOpenEdges: state.showOpenEdges,
          spinning: state.spinning,
          theme: state.theme,
          overhangCount: state.model ? state.model.overhangCount : 0,
          openEdgeCount: state.model ? state.model.openEdgeCount : 0,
          repairHighlighted: !!state.repairHighlighted,
          printPercent: state.printPercent == null ? null : state.printPercent,
          repairProgress: repairProgress
        };
      }
    };
  }

  window.EmitRunViewer3D = { create: createViewer, PLATES: PLATES };
})();
