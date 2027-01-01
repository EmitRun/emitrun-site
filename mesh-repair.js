/* EmitRun In-Browser STL Mesh Repair, Procedural Sample Generator & Binary STL Exporter */
(function () {
  "use strict";

  function addBox(tris, x0, y0, z0, x1, y1, z1) {
    /* Outward-facing CCW triangles for an axis-aligned box [x0,x1] x [y0,y1] x [z0,z1] */
    var p = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
    ];
    var f = [
      [0, 3, 2], [0, 2, 1], /* bottom (-Z) */
      [4, 5, 6], [4, 6, 7], /* top (+Z) */
      [0, 1, 5], [0, 5, 4], /* front (-Y) */
      [2, 3, 7], [2, 7, 6], /* back (+Y) */
      [0, 4, 7], [0, 7, 3], /* left (-X) */
      [1, 2, 6], [1, 6, 5]  /* right (+X) */
    ];
    for (var i = 0; i < f.length; i++) {
      tris.push([p[f[i][0]].slice(), p[f[i][1]].slice(), p[f[i][2]].slice()]);
    }
  }

  function addPrism(tris, poly2d, z0, z1) {
    var n = poly2d.length;
    if (n < 3) return;
    /* Ensure CCW in XY */
    var area = 0;
    for (var i = 0; i < n; i++) {
      var a = poly2d[i], b = poly2d[(i + 1) % n];
      area += a[0] * b[1] - b[0] * a[1];
    }
    var pts = area >= 0 ? poly2d : poly2d.slice().reverse();
    /* Bottom (-Z) and Top (+Z) fan from centroid */
    var cx = 0, cy = 0;
    for (var k = 0; k < n; k++) { cx += pts[k][0]; cy += pts[k][1]; }
    cx /= n; cy /= n;
    for (var j = 0; j < n; j++) {
      var p0 = pts[j], p1 = pts[(j + 1) % n];
      /* bottom */
      tris.push([[cx, cy, z0], [p1[0], p1[1], z0], [p0[0], p0[1], z0]]);
      /* top */
      tris.push([[cx, cy, z1], [p0[0], p0[1], z1], [p1[0], p1[1], z1]]);
      /* side */
      tris.push([[p0[0], p0[1], z0], [p1[0], p1[1], z0], [p1[0], p1[1], z1]]);
      tris.push([[p0[0], p0[1], z0], [p1[0], p1[1], z1], [p0[0], p0[1], z1]]);
    }
  }

  function addCylinder(tris, cx, cy, r, z0, z1, segs) {
    var poly = [];
    for (var i = 0; i < segs; i++) {
      var a = (i / segs) * Math.PI * 2;
      poly.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    addPrism(tris, poly, z0, z1);
  }

  function exportBinaryStl(rawTris, headerText) {
    var n = rawTris.length;
    var buf = new ArrayBuffer(84 + n * 50);
    var u8 = new Uint8Array(buf);
    var hdr = headerText || "EmitRun local binary STL";
    for (var h = 0; h < Math.min(80, hdr.length); h++) u8[h] = hdr.charCodeAt(h) & 0x7f;
    var dv = new DataView(buf);
    dv.setUint32(80, n, true);
    for (var i = 0; i < n; i++) {
      var t = rawTris[i];
      var a = t[0], b = t[1], c = t[2];
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      var o = 84 + i * 50;
      dv.setFloat32(o, nx / len, true);
      dv.setFloat32(o + 4, ny / len, true);
      dv.setFloat32(o + 8, nz / len, true);
      dv.setFloat32(o + 12, a[0], true); dv.setFloat32(o + 16, a[1], true); dv.setFloat32(o + 20, a[2], true);
      dv.setFloat32(o + 24, b[0], true); dv.setFloat32(o + 28, b[1], true); dv.setFloat32(o + 32, b[2], true);
      dv.setFloat32(o + 36, c[0], true); dv.setFloat32(o + 40, c[1], true); dv.setFloat32(o + 44, c[2], true);
      dv.setUint16(o + 48, 0, true);
    }
    return buf;
  }

  /* Realistic procedural 3D hardware sample STL meshes (watertight, Z-up in mm) */
  function makeSampleMeshBuffer(kind) {
    var tris = [];
    if (kind === "lamp") {
      /* Modular 6-part desk lamp silhouette (~140 x 95 x 70 mm) */
      addCylinder(tris, 0, 0, 47.5, 0, 12, 24);        /* weighted base */
      addCylinder(tris, 0, 0, 14, 12, 34, 18);         /* stem collar */
      addBox(tris, -10, -10, 32, 10, 10, 56);          /* articulated neck */
      addBox(tris, -70, -28, 52, 70, 28, 70);          /* wide diffuser hood (creates real overhangs!) */
      addCylinder(tris, -52, 0, 11, 46, 52, 14);       /* left lens boss */
      addCylinder(tris, 52, 0, 11, 46, 52, 14);        /* right lens boss */
      return exportBinaryStl(tris, "EmitRun sample: modular-desk-lamp-6-parts");
    }
    /* Default: Flanged Sensor Enclosure / Mounting Bracket (~140 x 80 x 36 mm) */
    addBox(tris, -52, -32, 0, 52, 32, 6);              /* base plate */
    /* 4 outer mounting flanges / ears */
    addBox(tris, -70, -30, 0, -51.5, -10, 5.8);
    addBox(tris, -70, 10, 0, -51.5, 30, 5.8);
    addBox(tris, 51.5, -30, 0, 70, -10, 5.8);
    addBox(tris, 51.5, 10, 0, 70, 30, 5.8);
    /* 4 bolt bosses */
    addCylinder(tris, -61, -20, 6, 6, 10, 14);
    addCylinder(tris, -61, 20, 6, 6, 10, 14);
    addCylinder(tris, 61, -20, 6, 6, 10, 14);
    addCylinder(tris, 61, 20, 6, 6, 10, 14);
    /* Enclosure perimeter walls (hollow cavity inside!) */
    addBox(tris, -48, -31.8, 5.8, 48, -24, 28.2);            /* front wall */
    addBox(tris, -48, 24, 5.8, 48, 31.8, 28.2);              /* back wall */
    addBox(tris, -47.8, -24.2, 5.8, -40, 24.2, 28.2);            /* left wall */
    addBox(tris, 40, -24.2, 5.8, 47.8, 24.2, 28.2);              /* right wall */
    /* Internal PCB standoffs */
    addCylinder(tris, -26, -12, 4.5, 6, 16, 12);
    addCylinder(tris, 26, -12, 4.5, 6, 16, 12);
    addCylinder(tris, -26, 12, 4.5, 6, 16, 12);
    addCylinder(tris, 26, 12, 4.5, 6, 16, 12);
    /* Top sensor hood & overhanging cable-gland lip (triggers subtle overhang highlight!) */
    addBox(tris, -48, -32, 28, 48, 32, 36);            /* top lid */
    addBox(tris, -24, -40, 26, 24, -31.5, 34);           /* front overhang visor */
    addCylinder(tris, 0, 32, 9, 14, 26, 14);           /* rear cable gland */
    return exportBinaryStl(tris, "EmitRun sample: sensor-enclosure-4-part-hybrid");
  }

  /* ---------- Deterministic In-Browser STL Mesh Repair ---------- */
  function repairStlMesh(rawTris) {
    var t0 = performance.now();
    if (!rawTris || !rawTris.length) {
      return {
        rawTris: [], triangles: 0, dims: [0, 0, 0], min: [0, 0, 0], max: [0, 0, 0], volumeCm3: 0,
        stats: { weldedVertices: 0, removedDegenerate: 0, removedDuplicates: 0, flippedFaces: 0, holesFilled: 0, addedFaces: 0, ms: 0 }
      };
    }

    /* 1. Compute bounding box for adaptive weld epsilon */
    var minX = Infinity, minY = Infinity, minZ = Infinity;
    var maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (var i = 0; i < rawTris.length; i++) {
      var tr = rawTris[i];
      for (var k = 0; k < 3; k++) {
        var p = tr[k];
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
    }
    var dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
    var diag = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    /* Adaptive weld tolerance: closes floating-point micro-cracks (1e-3 to 1.5e-2 mm) without collapsing real details */
    var eps = Math.max(1e-3, Math.min(0.015, diag * 1e-4));
    var invEps = 1 / eps;

    /* 2. Spatial vertex welding */
    var vMap = new Map();
    var verts = [];      /* [sumX, sumY, sumZ, count] */
    var rawVertCount = rawTris.length * 3;
    function getVert(p) {
      var gx = Math.round(p[0] * invEps);
      var gy = Math.round(p[1] * invEps);
      var gz = Math.round(p[2] * invEps);
      var key = gx + "," + gy + "," + gz;
      var idx = vMap.get(key);
      if (idx === undefined) {
        idx = verts.length;
        vMap.set(key, idx);
        verts.push([p[0], p[1], p[2], 1]);
      } else {
        var v = verts[idx];
        v[0] += p[0]; v[1] += p[1]; v[2] += p[2]; v[3] += 1;
      }
      return idx;
    }

    var indexed = [];
    for (var i2 = 0; i2 < rawTris.length; i2++) {
      var q = rawTris[i2];
      indexed.push([getVert(q[0]), getVert(q[1]), getVert(q[2])]);
    }
    /* Average welded vertex positions */
    var V = new Array(verts.length);
    for (var vi = 0; vi < verts.length; vi++) {
      var vv = verts[vi];
      var inv = 1 / vv[3];
      V[vi] = [vv[0] * inv, vv[1] * inv, vv[2] * inv];
    }

    /* 3. Remove degenerate & duplicate triangles */
    var faces = [];
    var faceSet = new Set();
    var removedDegenerate = 0, removedDuplicates = 0;
    for (var fi = 0; fi < indexed.length; fi++) {
      var f = indexed[fi];
      var a = f[0], b = f[1], c = f[2];
      if (a === b || b === c || c === a) { removedDegenerate++; continue; }
      var pa = V[a], pb = V[b], pc = V[c];
      var ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
      var vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) { removedDegenerate++; continue; }
      var s0 = a, s1 = b, s2 = c, tmp;
      if (s0 > s1) { tmp = s0; s0 = s1; s1 = tmp; }
      if (s1 > s2) { tmp = s1; s1 = s2; s2 = tmp; }
      if (s0 > s1) { tmp = s0; s0 = s1; s1 = tmp; }
      var fkey = s0 + "," + s1 + "," + s2;
      if (faceSet.has(fkey)) { removedDuplicates++; continue; }
      faceSet.add(fkey);
      faces.push([a, b, c]);
    }

    /* 4. Consistent winding per connected component (BFS over manifold edges) + outward orientation */
    function edgeKey(u, v) { return u < v ? u + "|" + v : v + "|" + u; }
    var edgeAdj = new Map();
    for (var ti = 0; ti < faces.length; ti++) {
      var ft = faces[ti];
      for (var e = 0; e < 3; e++) {
        var u = ft[e], v = ft[(e + 1) % 3];
        var ek = edgeKey(u, v);
        var list = edgeAdj.get(ek);
        if (!list) { list = []; edgeAdj.set(ek, list); }
        list.push([ti, u, v]);
      }
    }

    var visited = new Uint8Array(faces.length);
    var flippedFaces = 0;
    for (var start = 0; start < faces.length; start++) {
      if (visited[start]) continue;
      visited[start] = 1;
      var queue = [start];
      var comp = [start];
      var head = 0;
      while (head < queue.length) {
        var cur = queue[head++];
        var fc = faces[cur];
        for (var e2 = 0; e2 < 3; e2++) {
          var u2 = fc[e2], v2 = fc[(e2 + 1) % 3];
          var adj = edgeAdj.get(edgeKey(u2, v2));
          if (!adj || adj.length !== 2) continue;
          var other = adj[0][0] === cur ? adj[1] : adj[0];
          var nb = other[0];
          if (visited[nb]) continue;
          visited[nb] = 1;
          /* Shared edge should run opposite (v2 -> u2) in neighbor; if same (u2 -> v2), flip neighbor */
          var nf = faces[nb];
          var sameDir =
            (nf[0] === u2 && nf[1] === v2) ||
            (nf[1] === u2 && nf[2] === v2) ||
            (nf[2] === u2 && nf[0] === v2);
          if (sameDir) {
            var sw = nf[1]; nf[1] = nf[2]; nf[2] = sw;
            flippedFaces++;
          }
          queue.push(nb);
          comp.push(nb);
        }
      }
      /* Check signed volume of component; if negative and reasonably closed, flip component outward */
      var compVol6 = 0;
      for (var ci = 0; ci < comp.length; ci++) {
        var cf = faces[comp[ci]];
        var p0 = V[cf[0]], p1 = V[cf[1]], p2 = V[cf[2]];
        compVol6 +=
          p0[0] * (p1[1] * p2[2] - p1[2] * p2[1]) -
          p0[1] * (p1[0] * p2[2] - p1[2] * p2[0]) +
          p0[2] * (p1[0] * p2[1] - p1[1] * p2[0]);
      }
      if (compVol6 < -1e-6) {
        for (var ci2 = 0; ci2 < comp.length; ci2++) {
          var cf2 = faces[comp[ci2]];
          var sw2 = cf2[1]; cf2[1] = cf2[2]; cf2[2] = sw2;
          flippedFaces++;
        }
      }
    }

    /* 5. Boundary-loop hole filling (trace closed loops up to 128 edges and cap them) */
    var edgeCounts = new Map();
    var directedBoundary = [];
    for (var fi2 = 0; fi2 < faces.length; fi2++) {
      var f2 = faces[fi2];
      for (var e3 = 0; e3 < 3; e3++) {
        var u3 = f2[e3], v3 = f2[(e3 + 1) % 3];
        var ek3 = edgeKey(u3, v3);
        edgeCounts.set(ek3, (edgeCounts.get(ek3) || 0) + 1);
      }
    }
    var outMap = new Map();
    for (var fi3 = 0; fi3 < faces.length; fi3++) {
      var f3 = faces[fi3];
      for (var e4 = 0; e4 < 3; e4++) {
        var u4 = f3[e4], v4 = f3[(e4 + 1) % 3];
        if (edgeCounts.get(edgeKey(u4, v4)) === 1) {
          var id = directedBoundary.length;
          directedBoundary.push([u4, v4, 0]); /* [u, v, used] */
          var arr = outMap.get(u4);
          if (!arr) { arr = []; outMap.set(u4, arr); }
          arr.push(id);
        }
      }
    }

    var MAX_LOOP = 128;
    var holesFilled = 0, addedFaces = 0;
    for (var bi = 0; bi < directedBoundary.length; bi++) {
      if (directedBoundary[bi][2]) continue;
      /* Trace loop starting from directedBoundary[bi] */
      var loopEdges = [bi];
      var loopVerts = [directedBoundary[bi][0], directedBoundary[bi][1]];
      var startVert = directedBoundary[bi][0];
      var curVert = directedBoundary[bi][1];
      var seenVerts = new Set([startVert, curVert]);
      var closed = false;

      for (var step = 0; step < MAX_LOOP; step++) {
        var outs = outMap.get(curVert);
        if (!outs || !outs.length) break;
        var picked = -1;
        /* Prefer an edge that closes back to startVert */
        for (var oi = 0; oi < outs.length; oi++) {
          var eid = outs[oi];
          if (directedBoundary[eid][2]) continue;
          if (directedBoundary[eid][1] === startVert) { picked = eid; break; }
        }
        if (picked < 0) {
          for (var oi2 = 0; oi2 < outs.length; oi2++) {
            var eid2 = outs[oi2];
            if (directedBoundary[eid2][2]) continue;
            if (!seenVerts.has(directedBoundary[eid2][1])) { picked = eid2; break; }
          }
        }
        if (picked < 0) break;
        loopEdges.push(picked);
        var nxt = directedBoundary[picked][1];
        if (nxt === startVert) { closed = true; break; }
        seenVerts.add(nxt);
        loopVerts.push(nxt);
        curVert = nxt;
      }

      if (closed && loopVerts.length >= 3) {
        for (var le = 0; le < loopEdges.length; le++) directedBoundary[loopEdges[le]][2] = 1;
        var kLen = loopVerts.length;
        /* Cap with reverse winding (v -> u) so each boundary edge becomes manifold */
        if (kLen === 3) {
          faces.push([loopVerts[0], loopVerts[2], loopVerts[1]]);
          addedFaces += 1;
        } else if (kLen === 4) {
          var pA = V[loopVerts[0]], pB = V[loopVerts[1]], pC = V[loopVerts[2]], pD = V[loopVerts[3]];
          var dAC = (pA[0]-pC[0])*(pA[0]-pC[0]) + (pA[1]-pC[1])*(pA[1]-pC[1]) + (pA[2]-pC[2])*(pA[2]-pC[2]);
          var dBD = (pB[0]-pD[0])*(pB[0]-pD[0]) + (pB[1]-pD[1])*(pB[1]-pD[1]) + (pB[2]-pD[2])*(pB[2]-pD[2]);
          if (dAC <= dBD) {
            faces.push([loopVerts[0], loopVerts[2], loopVerts[1]]);
            faces.push([loopVerts[0], loopVerts[3], loopVerts[2]]);
          } else {
            faces.push([loopVerts[1], loopVerts[3], loopVerts[2]]);
            faces.push([loopVerts[1], loopVerts[0], loopVerts[3]]);
          }
          addedFaces += 2;
        } else {
          var cx2 = 0, cy2 = 0, cz2 = 0;
          for (var li = 0; li < kLen; li++) {
            var pv = V[loopVerts[li]];
            cx2 += pv[0]; cy2 += pv[1]; cz2 += pv[2];
          }
          var cIdx = V.length;
          V.push([cx2 / kLen, cy2 / kLen, cz2 / kLen]);
          for (var li2 = 0; li2 < kLen; li2++) {
            var uL = loopVerts[li2], vL = loopVerts[(li2 + 1) % kLen];
            faces.push([vL, uL, cIdx]);
            addedFaces += 1;
          }
        }
        holesFilled++;
      }
    }

    /* 6. Rebuild rawTris + exact bounding box & volume */
    var outTris = new Array(faces.length);
    var oMin = [Infinity, Infinity, Infinity], oMax = [-Infinity, -Infinity, -Infinity], vol6 = 0;
    for (var oi3 = 0; oi3 < faces.length; oi3++) {
      var of = faces[oi3];
      var a3 = V[of[0]], b3 = V[of[1]], c3 = V[of[2]];
      outTris[oi3] = [a3.slice(), b3.slice(), c3.slice()];
      var pts3 = [a3, b3, c3];
      for (var pi = 0; pi < 3; pi++) {
        for (var pk = 0; pk < 3; pk++) {
          if (pts3[pi][pk] < oMin[pk]) oMin[pk] = pts3[pi][pk];
          if (pts3[pi][pk] > oMax[pk]) oMax[pk] = pts3[pi][pk];
        }
      }
      vol6 += a3[0] * (b3[1] * c3[2] - b3[2] * c3[1]) - a3[1] * (b3[0] * c3[2] - b3[2] * c3[0]) + a3[2] * (b3[0] * c3[1] - b3[1] * c3[0]);
    }
    var outDims = outTris.length ? [oMax[0] - oMin[0], oMax[1] - oMin[1], oMax[2] - oMin[2]] : [0, 0, 0];
    var outVolume = Math.abs(vol6 / 6) / 1000;
    var inVol6 = 0;
    for (var iv = 0; iv < rawTris.length; iv++) {
      var ip = rawTris[iv];
      inVol6 += ip[0][0] * (ip[1][1] * ip[2][2] - ip[1][2] * ip[2][1]) - ip[0][1] * (ip[1][0] * ip[2][2] - ip[1][2] * ip[2][0]) + ip[0][2] * (ip[1][0] * ip[2][1] - ip[1][1] * ip[2][0]);
    }
    var inVolume = Math.abs(inVol6 / 6) / 1000;
    var inDims = [dx, dy, dz];
    var volumeChange = inVolume > 1e-6 ? Math.abs(outVolume - inVolume) / inVolume : (outVolume > 1e-6 ? 1 : 0);
    var keptTriangles = rawTris.length - removedDegenerate - removedDuplicates;
    var triangleDrop = keptTriangles > 0 ? Math.max(0, keptTriangles - outTris.length) / keptTriangles : (rawTris.length && !outTris.length ? 1 : 0);
    var dimChange = 0;
    for (var di = 0; di < 3; di++) {
      if (inDims[di] > 1e-6) dimChange = Math.max(dimChange, Math.abs(outDims[di] - inDims[di]) / inDims[di]);
    }
    if (!outTris.length || volumeChange > 0.20 || triangleDrop > 0.20 || dimChange > 0.02) {
      var why = !outTris.length
        ? "Repair stopped. The fixed mesh had no triangles left, so the original file was kept."
        : volumeChange > 0.20
        ? "Repair stopped. The fixed mesh volume changed by more than 20%, so the original file was kept."
        : triangleDrop > 0.20
          ? "Repair stopped. The fixed mesh lost more than 20% of its triangles, so the original file was kept."
          : "Repair stopped. The fixed mesh size changed by more than 2%, so the original file was kept.";
      return {
        refused: true,
        reason: why,
        rawTris: rawTris,
        triangles: rawTris.length,
        dims: inDims,
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
        volumeCm3: inVolume,
        degenerate: 0,
        stats: {
          weldedVertices: 0, removedDegenerate: removedDegenerate, removedDuplicates: removedDuplicates,
          flippedFaces: flippedFaces, holesFilled: holesFilled, addedFaces: addedFaces,
          volumeChange: Math.round(volumeChange * 1000) / 1000,
          triangleDrop: Math.round(triangleDrop * 1000) / 1000,
          ms: Math.round((performance.now() - t0) * 10) / 10
        }
      };
    }

    return {
      rawTris: outTris,
      triangles: outTris.length,
      dims: outDims,
      min: oMin,
      max: oMax,
      volumeCm3: outVolume,
      degenerate: 0,
      stats: {
        weldedVertices: Math.max(0, rawVertCount - V.length),
        removedDegenerate: removedDegenerate,
        removedDuplicates: removedDuplicates,
        flippedFaces: flippedFaces,
        holesFilled: holesFilled,
        addedFaces: addedFaces,
        ms: Math.round((performance.now() - t0) * 10) / 10
      }
    };
  }

  window.EmitRunRepair = {
    makeSampleMeshBuffer: makeSampleMeshBuffer,
    repairStlMesh: repairStlMesh,
    exportBinaryStl: exportBinaryStl
  };
})();
