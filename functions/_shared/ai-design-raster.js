// Orthographic silhouette raster for the correction loop. No canvas, no GPU.

function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function adler32(bytes) {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function zlibStore(raw) {
  const blocks = [];
  for (let i = 0; i < raw.length; i += 65535) {
    const slice = raw.subarray(i, Math.min(raw.length, i + 65535));
    const last = i + 65535 >= raw.length;
    const block = new Uint8Array(5 + slice.length);
    block[0] = last ? 1 : 0;
    block[1] = slice.length & 255;
    block[2] = slice.length >> 8;
    block[3] = ~slice.length & 255;
    block[4] = (~slice.length >> 8) & 255;
    block.set(slice, 5);
    blocks.push(block);
  }
  const body = new Uint8Array(2 + blocks.reduce((n, b) => n + b.length, 0) + 4);
  body[0] = 0x78; body[1] = 0x01;
  let p = 2;
  for (const b of blocks) { body.set(b, p); p += b.length; }
  const ad = adler32(raw);
  body[p] = (ad >>> 24) & 255; body[p + 1] = (ad >>> 16) & 255; body[p + 2] = (ad >>> 8) & 255; body[p + 3] = ad & 255;
  return body;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out[4] = type.charCodeAt(0); out[5] = type.charCodeAt(1); out[6] = type.charCodeAt(2); out[7] = type.charCodeAt(3);
  out.set(data, 8);
  const crcBuf = out.subarray(4, 8 + data.length);
  dv.setUint32(8 + data.length, crc32(crcBuf));
  return out;
}

export function encodePngGray(width, height, pixels) {
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height);
  ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = zlibStore(raw);
  const sig = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function project(p, view) {
  if (view === "front") return [p[0], p[2]];
  if (view === "side") return [p[1], p[2]];
  return [p[0], p[1]];
}

function fillTri(pix, w, h, a, b, c) {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-6) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const p = [x + 0.5, y + 0.5];
      const w0 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const w1 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]);
      const w2 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
      if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) pix[y * w + x] = 0;
    }
  }
}

export function renderSilhouettes(tris, size = 128) {
  const views = ["front", "side", "top"];
  const out = {};
  for (const view of views) {
    let min = [Infinity, Infinity], max = [-Infinity, -Infinity];
    const projected = tris.map((t) => t.map((p) => {
      const q = project(p, view);
      if (q[0] < min[0]) min[0] = q[0];
      if (q[1] < min[1]) min[1] = q[1];
      if (q[0] > max[0]) max[0] = q[0];
      if (q[1] > max[1]) max[1] = q[1];
      return q;
    }));
    const span = Math.max(max[0] - min[0], max[1] - min[1], 1);
    const pad = 8;
    const scale = (size - pad * 2) / span;
    const pix = new Uint8Array(size * size);
    pix.fill(255);
    for (const t of projected) {
      const pts = t.map((q) => [
        pad + (q[0] - min[0]) * scale,
        size - (pad + (q[1] - min[1]) * scale)
      ]);
      fillTri(pix, size, size, pts[0], pts[1], pts[2]);
    }
    out[view] = encodePngGray(size, size, pix);
  }
  return out;
}

export function bytesToBase64(bytes) {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}
