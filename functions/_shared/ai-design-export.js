// STL plus a Bambu-ready 3MF using the existing print profile contract.
import { encode3mf, encodeStl } from "./mesh-preview.js";

export const PRINT_PROFILE = Object.freeze({
  layer_height_mm: 0.2,
  walls: 2,
  wall_thickness_mm: 0.8,
  infill_pct: 15,
  infill_pattern: "gyroid",
  nozzle_mm: 0.4,
  material: "PLA",
  density_g_cm3: 1.24
});

function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function zipStore(files) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = enc.encode(file.name);
    const data = typeof file.data === "string" ? enc.encode(file.data) : file.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, 0, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true);
    local.set(name, 30); local.set(data, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 0, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local); centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let p = 0;
  for (const part of locals) { out.set(part, p); p += part.length; }
  for (const part of centrals) { out.set(part, p); p += part.length; }
  out.set(end, p);
  return out;
}

export function encodeBambu3mf(tris, profile = PRINT_PROFILE) {
  const base = encode3mf(tris);
  // Rebuild with Bambu-oriented metadata. Geometry stays millimetre 3MF.
  const verts = [];
  const faces = [];
  const index = new Map();
  const idOf = (p) => {
    const key = p.map((n) => Math.round(n * 1000)).join(",");
    if (!index.has(key)) { index.set(key, verts.length); verts.push(p); }
    return index.get(key);
  };
  for (const t of tris || []) faces.push(t.map(idOf));
  const model = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    "<metadata name=\"Title\">EmitRun AI design draft</metadata>" +
    "<metadata name=\"Application\">EmitRun</metadata>" +
    "<resources><object id=\"1\" type=\"model\"><mesh><vertices>" +
    verts.map((p) => '<vertex x="' + p[0] + '" y="' + p[1] + '" z="' + p[2] + '"/>').join("") +
    "</vertices><triangles>" +
    faces.map((f) => '<triangle v1="' + f[0] + '" v2="' + f[1] + '" v3="' + f[2] + '"/>').join("") +
    "</triangles></mesh></object></resources><build><item objectid=\"1\"/></build></model>";
  const settings = {
    layer_height: String(profile.layer_height_mm),
    wall_loops: String(profile.walls),
    sparse_infill_density: profile.infill_pct + "%",
    sparse_infill_pattern: profile.infill_pattern,
    nozzle_diameter: [String(profile.nozzle_mm)],
    filament_type: [profile.material],
    printer_model: "Bambu Lab P1S",
    print_settings_id: "EmitRun 0.20mm PLA draft"
  };
  void base;
  return zipStore([
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/json"/></Types>' },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>' },
    { name: "3D/3dmodel.model", data: model },
    { name: "Metadata/project_settings.config", data: JSON.stringify(settings) },
    { name: "Metadata/model_settings.config", data: JSON.stringify({ objects: [{ id: 1, name: "AI design draft" }], profile }) }
  ]);
}

export function exportPrintFiles(tris) {
  return { stl: encodeStl(tris), threemf: encodeBambu3mf(tris), profile: PRINT_PROFILE };
}
