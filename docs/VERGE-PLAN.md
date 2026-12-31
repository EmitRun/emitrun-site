# verge: plan for a maker-page "Check my print file"

Status: preparation only. Not integrated into the website.

## What verge is

Reviewed [jshph/verge](https://github.com/jshph/verge), version 0.5.5, commit `323ea79`. It is a Rust library and command-line tool, also available as a Python package. It reads filament-printer `.gcode`, Prusa `.bgcode` and OrcaSlicer/Bambu `.gcode.3mf` files and checks toolpaths against a machine profile.

**Licence:** MIT. EmitRun may use, modify and redistribute it, including commercially, if the copyright and licence notices are retained. It is provided without warranty.

**Where it runs:**
- **Local CLI:** available now. `verge check <file> --machine <profile.json> --json` exits 0 on pass and 1 on failure.
- **Browser / WebAssembly:** no official browser build or wrapper was found. The core library has few dependencies and can parse byte buffers, so a browser port is plausible but untested.
- **Cloudflare Worker:** no official Worker build was found. Core checks could be compiled to WebAssembly, but input handling would need adaptation.
- The CLI reads files from disk. Compressed `.bgcode` deflate blocks currently call an external `python3` process, and `.gcode.3mf` extraction uses a filesystem path in the CLI. These paths need browser-compatible byte-based input before all three formats work in a browser or Worker.

## Prepared profiles

Run `node scripts/build-verge-profiles.mjs` to regenerate `data/machine-profiles/verge/` from `functions/_shared/printers.js`.
There are 60 files, one per printer, plus `index.json`. Each profile is a top-level verge `MachineProfile` and can be passed directly to `verge check ... --machine data/machine-profiles/verge/<printer-id>.json`.

- 50 are filament printers, checked locally with verge 0.5.5 on a small G-code sample.
- 10 are resin printers, marked unsupported because verge checks filament toolpaths.
- `resin-other` has no known build size; its zero dimensions are placeholders.
- Bed size and height come from EmitRun's database. Our database does not store nozzle, firmware or motion settings. Three printers reuse verge presets; others use labelled assumptions.
- Every profile records verified and unverified fields in `emitrun`, which verge ignores. All remain `ready_for_green_light: false` until a maker or administrator confirms them.

## Proposed maker flow

1. On `/maker`, add **Check my print file**. Preselect the maker's saved printer and show its name and nozzle. Require confirmation of the actual nozzle and firmware.
2. The maker drops `.gcode`, `.bgcode` or `.gcode.3mf`. Cap the file size and unpacked size, and check every plate in a multi-plate 3MF.
3. Run verge in a browser Web Worker. Do not upload or store the file. Load its profile as static JSON from Cloudflare Pages.
4. Show **green** only if verge reports no errors and no unresolved warnings, the selected profile is confirmed, and every plate passes. Otherwise show **amber** (needs review or unverified profile) or **red** (errors), with plain-language reasons. Resin printers get "not supported". Keep a short note that this is an automated check and the maker remains responsible for the printer.

## Implementation and cost

1. Prototype a small WebAssembly wrapper around a pinned verge release. Replace filesystem reads with in-memory input and replace the Python deflate step with a pure-Rust or browser decompressor.
2. Self-host the WebAssembly file and retain the MIT notice. If needed, add `'wasm-unsafe-eval'` to the maker page's content security policy without allowing arbitrary JavaScript.
3. Verify remaining printer profiles and test representative files for each format before enabling green results.
4. Until a browser build exists, an interim option is for technically comfortable makers to run the free CLI on their own computer.

Expected hosting cost: **€0**, using existing free static hosting and the maker's own device. No paid service, subscription or new server.

## Risks

- **False confidence:** a pass does not guarantee a safe print. Generic or unverified profiles can miss collisions, especially with modified nozzles, dual-nozzle printers and purge areas.
- **Firmware and shape differences:** verge only distinguishes Marlin, Klipper and Bambu. Circular or unusual beds and resin machines need separate handling.
- **Porting work:** browser support needs changes upstream or a maintained patch for `.bgcode` and `.gcode.3mf`.
- **Untrusted files:** large files, compressed archives and malformed input can exhaust memory. Use limits and a Web Worker; pin and review the verge version.
- **Privacy:** sliced files can contain buyer designs or printer details. Keep processing local and do not log file contents.
- **Maker privacy and anonymity:** maker-page checks must not reveal a maker's identity or address.
