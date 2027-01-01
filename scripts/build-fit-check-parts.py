#!/usr/bin/env python3
"""Build the compact fit-check STL set from the electronic-parts-3d library.

Reads a local clone (default /tmp/ep3d) and writes binary STLs plus a JSON
manifest. CC BY-SA folders and mega2560 are excluded on purpose.
"""
from __future__ import annotations

import json
import os
import struct
import subprocess
import sys
from pathlib import Path

import numpy as np
import trimesh
import fast_simplification

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(os.environ.get("EP3D_SRC", "/tmp/ep3d"))
OUT = ROOT / "fit-check" / "parts"
MANIFEST = ROOT / "fit-check" / "manifest.json"
TARGET_TRIS = 4500
MAX_BBOX_SHRINK_MM = 0.5

# Curated v1 set: datasheet CC BY, NodeMCU MIT, vendor MIT/Apache.
# TODO: add CC BY-SA parts (Arduino/, Espressif/, KiCad/, mega2560) in a later version.
PARTS = [
    # id, name, vendor, source path relative to library root, licence, credit, folder
    ("uno-r3", "Arduino UNO Rev3", "Arduino", "STL/uno_r3.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("arduino-nano", "Arduino Nano", "Arduino", "STL/nano.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-pico", "Raspberry Pi Pico", "Raspberry Pi", "STL/pico.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-pico-w", "Raspberry Pi Pico W", "Raspberry Pi", "STL/picow.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-pico-2", "Raspberry Pi Pico 2", "Raspberry Pi", "STL/pico2.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-pico-2-w", "Raspberry Pi Pico 2 W", "Raspberry Pi", "STL/pico2w.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-4b", "Raspberry Pi 4 Model B", "Raspberry Pi", "STL/rpi4b.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-5", "Raspberry Pi 5", "Raspberry Pi", "STL/rpi5.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-3b-plus", "Raspberry Pi 3 Model B+", "Raspberry Pi", "STL/rpi3bp.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-zero-w", "Raspberry Pi Zero W", "Raspberry Pi", "STL/pizerow.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("rpi-zero-2-w", "Raspberry Pi Zero 2 W", "Raspberry Pi", "STL/pizero2w.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("esp32-devkitc", "ESP32-DevKitC-32E", "Espressif", "STL/esp32_devkitc.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("esp32-wroom-32e", "ESP32-WROOM-32E", "Espressif", "STL/esp32_wroom32e.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("xiao-esp32c3", "XIAO ESP32C3", "Seeed Studio", "STL/xiao_esp32c3.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("xiao-esp32s3", "XIAO ESP32S3", "Seeed Studio", "STL/xiao_esp32s3.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("xiao-rp2040", "XIAO RP2040", "Seeed Studio", "STL/xiao_rp2040.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("nodemcu", "NodeMCU DevKit v1.0", "NodeMCU", "STL/nodemcu.stl", "MIT", "NodeMCU Team / sin1's studio", "datasheet"),
    ("nucleo-64", "STM32 Nucleo-64", "STMicroelectronics", "STL/nucleo64.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("usb-c-5077", "USB-C receptacle 16-pin", "Neltron", "STL/usbc5077.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("usb-c-power", "USB-C power connector UJC-HP-3", "CUI Devices", "STL/usbcujc.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("usb-a-receptacle", "USB-A receptacle", "Neltron", "STL/usba5075.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("usb-micro-b", "USB micro-B receptacle", "Hirose", "STL/usbzx62.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("hc-sr04", "HC-SR04 ultrasonic sensor", "ElecFreaks", "STL/hcsr04.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("dht11", "DHT11 temperature and humidity sensor", "Aosong", "STL/dht11.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("bme280", "BME280 sensor module", "Akizuki", "STL/bme280.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("oled-096", "0.96 inch OLED 128x64", "SUNHOKEY", "STL/oled096.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("sg90", "SG90 micro servo", "Tower Pro", "STL/sg90.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("battery-18650", "18650 battery holder", "Comfortable Electronic", "STL/bhc18650.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("battery-9v", "9V battery holder", "Comfortable Electronic", "STL/bh9v.stl", "CC BY 4.0", "電子部品 3Dライブラリ / sin1's studio", "datasheet"),
    ("m5-core2", "M5Stack Core2 v1.3", "M5Stack", "M5Stack/STL/m5_core2_v13.stl", "MIT", "M5Stack", "M5Stack"),
    ("m5-cores3-se", "M5Stack CoreS3 SE", "M5Stack", "M5Stack/STL/m5_cores3_se.stl", "MIT", "M5Stack", "M5Stack"),
    ("m5-stickc-plus", "M5StickC Plus", "M5Stack", "M5Stack/STL/m5_stickc_plus.stl", "MIT", "M5Stack", "M5Stack"),
    ("m5-atom-lite", "M5Stack ATOM Lite", "M5Stack", "M5Stack/STL/m5_atom_lite.stl", "MIT", "M5Stack", "M5Stack"),
    ("m5-atoms3", "M5Stack AtomS3", "M5Stack", "M5Stack/STL/m5_atoms3.stl", "MIT", "M5Stack", "M5Stack"),
    ("m5-stamp-s3", "M5Stamp S3", "M5Stack", "M5Stack/STL/m5_stamp_s3.stl", "MIT", "M5Stack", "M5Stack"),
    ("adafruit-huzzah32", "Adafruit HUZZAH32 ESP32 Feather", "Adafruit", "Adafruit/STL/ada_3405.stl", "MIT", "Adafruit Industries", "Adafruit"),
    ("adafruit-feather-esp32s3", "Adafruit Feather ESP32-S3", "Adafruit", "Adafruit/STL/ada_5323.stl", "MIT", "Adafruit Industries", "Adafruit"),
    ("adafruit-qtpy-rp2040", "Adafruit QT Py RP2040", "Adafruit", "Adafruit/STL/ada_4900.stl", "MIT", "Adafruit Industries", "Adafruit"),
    ("adafruit-qtpy-esp32s3", "Adafruit QT Py ESP32-S3", "Adafruit", "Adafruit/STL/ada_5426.stl", "MIT", "Adafruit Industries", "Adafruit"),
    ("adafruit-feather-nrf52840", "Adafruit Feather nRF52840 Express", "Adafruit", "Adafruit/STL/ada_4062.stl", "MIT", "Adafruit Industries", "Adafruit"),
    ("waveshare-esp32-c3-lcd", "Waveshare ESP32-C3-LCD-1.47", "Waveshare", "Waveshare/STL/ws_esp32_c3_lcd_1_47.stl", "Apache-2.0", "Waveshare", "Waveshare"),
    ("waveshare-esp32-c5-zero", "Waveshare ESP32-C5-Zero", "Waveshare", "Waveshare/STL/ws_esp32_c5_zero.stl", "Apache-2.0", "Waveshare", "Waveshare"),
    ("lilygo-t-display", "LILYGO T-Display", "LILYGO", "LILYGO/STL/lg_t_display.stl", "MIT", "Xinyuan-LilyGO", "LILYGO"),
    ("lilygo-t-display-s3", "LILYGO T-Display-S3", "LILYGO", "LILYGO/STL/lg_t_display_s3.stl", "MIT", "Xinyuan-LilyGO", "LILYGO"),
]


def stl_triangles(path: Path) -> int:
    data = path.read_bytes()
    if data[:5].lower() == b"solid" and b"facet" in data[:400].lower():
        return data.lower().count(b"facet normal")
    if len(data) < 84:
        return 0
    return struct.unpack_from("<I", data, 80)[0]


def bbox_mm(path: Path) -> list[float]:
    data = path.read_bytes()
    xs, ys, zs = [], [], []
    if data[:5].lower() == b"solid" and b"facet" in data[:400].lower():
        for line in data.decode("utf-8", "ignore").splitlines():
            parts = line.split()
            if len(parts) == 4 and parts[0] == "vertex":
                xs.append(float(parts[1])); ys.append(float(parts[2])); zs.append(float(parts[3]))
    else:
        n = struct.unpack_from("<I", data, 80)[0]
        off = 84
        for _ in range(n):
            vals = struct.unpack_from("<12fH", data, off)
            for i in range(3):
                xs.append(vals[3 + i * 3]); ys.append(vals[4 + i * 3]); zs.append(vals[5 + i * 3])
            off += 50
    if not xs:
        return [0, 0, 0]
    return [round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2), round(max(zs) - min(zs), 2)]


def write_binary_stl(path: Path, vertices: np.ndarray, faces: np.ndarray) -> None:
    tris = vertices[faces]
    n = len(faces)
    buf = bytearray(80)
    buf += struct.pack("<I", n)
    for tri in tris:
        a, b, c = tri
        nrm = np.cross(b - a, c - a)
        buf += struct.pack("<12fH", float(nrm[0]), float(nrm[1]), float(nrm[2]),
                           float(a[0]), float(a[1]), float(a[2]),
                           float(b[0]), float(b[1]), float(b[2]),
                           float(c[0]), float(c[1]), float(c[2]), 0)
    path.write_bytes(buf)


def blender_decimate(path: Path, target: int) -> None:
    script = Path("/tmp/fit-blender-decimate.py")
    script.write_text(
        "import bpy, sys\n"
        "src, target = sys.argv[sys.argv.index('--')+1:]\n"
        "target=int(target)\n"
        "bpy.ops.wm.read_factory_settings(use_empty=True)\n"
        "bpy.ops.wm.stl_import(filepath=src)\n"
        "obj=bpy.context.selected_objects[0]\n"
        "for _ in range(5):\n"
        "    tris=len(obj.data.polygons)\n"
        "    if tris<=target: break\n"
        "    mod=obj.modifiers.new('decimate','DECIMATE')\n"
        "    mod.ratio=max(0.12, min(0.9, target/float(tris)))\n"
        "    bpy.context.view_layer.objects.active=obj\n"
        "    obj.select_set(True)\n"
        "    bpy.ops.object.modifier_apply(modifier=mod.name)\n"
        "bpy.ops.wm.stl_export(filepath=src, export_selected_objects=True, ascii_format=False)\n"
    )
    subprocess.check_call(
        ["blender", "--background", "--python", str(script), "--", str(path), str(target)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def convert_mesh(src: Path, dst: Path) -> dict:
    mesh = trimesh.load(src, force="mesh")
    src_ext = mesh.extents.copy()
    verts = np.asarray(mesh.vertices, dtype=np.float64)
    faces = np.asarray(mesh.faces, dtype=np.int32)
    modified = False
    if len(faces) > TARGET_TRIS:
        best = (verts, faces)
        for reduction in (0.4, 0.5, 0.6, 0.7, 0.78, 0.85, 0.9):
            out = fast_simplification.simplify(verts, faces, target_reduction=reduction)
            pv, pf = np.asarray(out[0]), np.asarray(out[1])
            ext = pv.max(0) - pv.min(0)
            if np.max(src_ext - ext) <= MAX_BBOX_SHRINK_MM and len(pf) < len(best[1]):
                best = (pv, pf)
                modified = True
                if len(pf) <= TARGET_TRIS:
                    break
            elif np.max(src_ext - ext) > MAX_BBOX_SHRINK_MM:
                break
        verts, faces = best
    dst.parent.mkdir(parents=True, exist_ok=True)
    write_binary_stl(dst, verts, faces)
    if len(faces) > TARGET_TRIS + 800:
        blender_decimate(dst, TARGET_TRIS)
        mesh2 = trimesh.load(dst, force="mesh")
        ext = mesh2.extents
        if np.max(src_ext - ext) <= 0.8:
            verts = np.asarray(mesh2.vertices)
            faces = np.asarray(mesh2.faces)
            modified = True
        else:
            write_binary_stl(dst, verts, faces)
    return {
        "triangles": int(len(faces)),
        "bytes": dst.stat().st_size,
        "dims_mm": [round(float(x), 2) for x in (np.asarray(verts).max(0) - np.asarray(verts).min(0))],
        "modified": modified or int(len(faces)) != int(len(mesh.faces)),
        "source_triangles": int(len(mesh.faces)),
    }


def write_sample_case(path: Path) -> None:
    """Open tray sized for Raspberry Pi and Arduino-class boards. Units mm, Z-up."""
    # Outer 92 x 68 x 22, wall 2.2, floor 2.2, open top.
    ox, oy, oz = 92.0, 68.0, 22.0
    wall, floor = 2.2, 2.2
    tris = []

    def add_box(x0, y0, z0, x1, y1, z1):
        v = [
            (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
            (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
        ]
        faces = [
            (0, 1, 2), (0, 2, 3),
            (4, 6, 5), (4, 7, 6),
            (0, 4, 5), (0, 5, 1),
            (1, 5, 6), (1, 6, 2),
            (2, 6, 7), (2, 7, 3),
            (3, 7, 4), (3, 4, 0),
        ]
        for a, b, c in faces:
            tris.append((v[a], v[b], v[c]))

    # Floor and four walls (simple union of boxes; overlapping faces are fine for a visual case).
    add_box(0, 0, 0, ox, oy, floor)
    add_box(0, 0, floor, wall, oy, oz)
    add_box(ox - wall, 0, floor, ox, oy, oz)
    add_box(wall, 0, floor, ox - wall, wall, oz)
    add_box(wall, oy - wall, floor, ox - wall, oy, oz)

    path.parent.mkdir(parents=True, exist_ok=True)
    buf = bytearray(80)
    buf += struct.pack("<I", len(tris))
    for a, b, c in tris:
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        buf += struct.pack("<12fH", nx, ny, nz, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], 0)
    path.write_bytes(buf)


def main() -> int:
    if not SRC.exists():
        print("Missing library clone at", SRC, file=sys.stderr)
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    total = 0
    for pid, name, vendor, source, licence, credit, folder in PARTS:
        src = SRC / source
        if not src.exists():
            print("missing", src, file=sys.stderr)
            return 1
        dst = OUT / f"{pid}.stl"
        info = convert_mesh(src, dst)
        total += info["bytes"]
        modified_note = "Decimated and stored as binary STL for the browser fit check." if info["modified"] else "Converted to binary STL for the browser fit check; triangle layout unchanged."
        records.append({
            "id": pid,
            "name": name,
            "vendor": vendor,
            "dims_mm": info["dims_mm"],
            "licence": licence,
            "credit": credit,
            "source": source,
            "source_url": "https://github.com/sin1n24/electronic-parts-3d/blob/main/" + source,
            "file": f"/fit-check/parts/{pid}.stl",
            "folder": folder,
            "modified": modified_note,
            "triangles": info["triangles"],
            "bytes": info["bytes"],
        })
        print(f"{pid:28} {info['triangles']:5} tris  {info['bytes']:7} B  {info['dims_mm']}")
    sample = ROOT / "fit-check" / "sample-case.stl"
    write_sample_case(sample)
    manifest = {
        "version": 1,
        "units": "mm",
        "credit": "電子部品 3Dライブラリ / sin1's studio / CC BY 4.0 / https://github.com/sin1n24/electronic-parts-3d",
        "todo": "TODO: add CC BY-SA parts from Arduino/, Espressif/, KiCad/ and mega2560 in a later version. They are not bundled in v1.",
        "excluded_licences": ["CC BY-SA 4.0"],
        "parts": records,
        "sample_case": {
            "file": "/fit-check/sample-case.stl",
            "name": "Sample open tray",
            "note": "Generated open tray for the fit-check demo. Inner size is about 87.6 x 63.6 x 19.8 mm.",
            "licence": "CC0-1.0",
        },
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    print("parts", len(records), "total_bytes", total)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
