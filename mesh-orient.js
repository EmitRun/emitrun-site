/* Auto-orient a preview mesh: largest flat face down, Z-up, centred, real millimetres. */
(function (root) {
  function bounds(tris) {
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    tris.forEach(function (t) {
      t.forEach(function (p) {
        for (var i = 0; i < 3; i++) {
          if (p[i] < min[i]) min[i] = p[i];
          if (p[i] > max[i]) max[i] = p[i];
        }
      });
    });
    return { min: min, max: max, dims: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
  }

  function rotateTris(tris, axis) {
    return tris.map(function (t) {
      return t.map(function (p) {
        if (axis === "x") return [p[0], -p[2], p[1]];
        if (axis === "y") return [p[2], p[1], -p[0]];
        return [p[0], p[1], p[2]];
      });
    });
  }

  function orientMesh(parsed) {
    if (!parsed || !parsed.rawTris || !parsed.rawTris.length) return parsed;
    var tris = parsed.rawTris.map(function (t) { return t.map(function (p) { return p.slice(); }); });
    var b = bounds(tris);
    var tube = Math.abs(b.dims[0] - b.dims[1]) <= Math.max(b.dims[0], b.dims[1]) * 0.2 && b.dims[2] >= Math.max(b.dims[0], b.dims[1]) * 1.35
      || Math.abs(b.dims[0] - b.dims[2]) <= Math.max(b.dims[0], b.dims[2]) * 0.2 && b.dims[1] >= Math.max(b.dims[0], b.dims[2]) * 1.35
      || Math.abs(b.dims[1] - b.dims[2]) <= Math.max(b.dims[1], b.dims[2]) * 0.2 && b.dims[0] >= Math.max(b.dims[1], b.dims[2]) * 1.35;
    if (tube) {
      // A tube stands on its flat end, long axis up.
      if (b.dims[0] >= b.dims[1] && b.dims[0] >= b.dims[2]) tris = rotateTris(tris, "y");
      else if (b.dims[1] >= b.dims[0] && b.dims[1] >= b.dims[2]) tris = rotateTris(tris, "x");
    } else {
      // Largest flat face down: the shortest axis becomes Z.
      if (b.dims[0] <= b.dims[1] && b.dims[0] <= b.dims[2]) tris = rotateTris(tris, "y");
      else if (b.dims[1] <= b.dims[0] && b.dims[1] <= b.dims[2]) tris = rotateTris(tris, "x");
    }
    b = bounds(tris);
    var cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, minZ = b.min[2];
    tris = tris.map(function (t) {
      return t.map(function (p) { return [p[0] - cx, p[1] - cy, p[2] - minZ]; });
    });
    b = bounds(tris);
    return { rawTris: tris, min: b.min, max: b.max, dims: b.dims };
  }

  function bboxMatches(dims, listed, tol) {
    var a = dims.slice().sort(function (x, y) { return x - y; });
    var b = listed.slice().sort(function (x, y) { return x - y; });
    var limit = tol == null ? 0.05 : tol;
    return a.every(function (v, i) { return Math.abs(v - b[i]) <= Math.max(0.01, b[i] * limit); });
  }

  var api = { orientMesh: orientMesh, bboxMatches: bboxMatches, bounds: bounds };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmitRunMeshOrient = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
