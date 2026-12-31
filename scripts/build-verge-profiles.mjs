// Generates verge MachineProfile JSON files from EmitRun's printer database.
// Run: node scripts/build-verge-profiles.mjs
// Presets exported from verge 0.5.5 (MIT, Copyright (c) 2026 Verge Contributors), commit 323ea79.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PRINTERS, printerLabel } from "../functions/_shared/printers.js";

const out = new URL("../data/machine-profiles/verge/", import.meta.url);
const PRESETS = {"a1-mini":{"name":"Bambu Lab A1 mini 0.4 nozzle","firmware":"bambu","bed_size":[180,180],"printable_height":180,"origin":[90,90],"bed_slinger_y":true,"nozzle_diameter":0.4,"filament_diameter":1.75,"max_velocity":500,"max_z_velocity":15,"max_accel":10000,"max_jerk":50000,"max_z_accel":500,"square_corner_velocity":8,"max_volumetric_flow":21,"max_retract_speed":50,"max_tilt_deg":0,"min_layer_time":6,"min_print_speed":10,"fan_spinup_time":1.2,"fans":{"has_aux_fan":false,"has_chamber_fan":false,"aux_fan_index":2,"chamber_fan_index":3},"material":{"name":"PLA","t_glass_c":60,"t_slump_c":165,"tau_cool_s":12,"t_ambient_c":40,"default_nozzle_temp_c":215,"default_bed_temp_c":60,"max_fan_speed_pct":100,"layer0_fan_speed_pct":0,"thermal_conductivity_w_mk":0.15,"h_nat_w_m2k":18,"h_forced_w_m2k":55},"printhead":{"tip_radius":0.5,"cone_angle_deg":42,"shroud_clearance_z":2.6,"shroud_radius":22,"gantry_clearance_z":18},"exclusion_zones":[{"name":"filament_cutter_corner","polygon_xy":[[-90,-90],[-78,-90],[-78,-78],[-90,-78]]}],"park_position":[-75,75],"purge_position":[75,75],"extruder":{"max_retract_distance":2.5,"min_nozzle_temp":160,"max_nozzle_temp":300,"max_bed_temp":120,"min_line_width_ratio":0.6,"max_line_width_ratio":2.2,"min_layer_height_ratio":0.15,"max_layer_height_ratio":0.85,"max_flow_slew_rate":80,"min_width_to_height_ratio":1.05,"pressure_advance":0.02},"start_gcode":"; Bambu Lab A1 mini start G-code\nM140 S{bed_temp} ; start bed heating\nM104 S{nozzle_temp} ; start nozzle heating\nG28 ; home all axes\nM190 S{bed_temp} ; wait for bed temp\nM109 S{nozzle_temp} ; wait for nozzle temp","end_gcode":"; Bambu Lab A1 mini end G-code\nG1 E-2.0 F1800 ; retract filament\nG91 ; relative positioning\nG1 Z10 F600 ; lift nozzle\nG90 ; absolute positioning\nG0 X15 Y165 F6000 ; park head and present bed\nM106 P1 S0 ; part cooling fan off\nM104 S0 ; nozzle heater off\nM140 S0 ; bed heater off\nM84 ; disable steppers"},"p1s":{"name":"Bambu Lab P1S 0.4 nozzle","firmware":"bambu","bed_size":[256,256],"printable_height":256,"origin":[128,128],"bed_slinger_y":false,"nozzle_diameter":0.4,"filament_diameter":1.75,"max_velocity":500,"max_z_velocity":20,"max_accel":10000,"max_jerk":60000,"max_z_accel":600,"square_corner_velocity":9,"max_volumetric_flow":21,"max_retract_speed":50,"max_tilt_deg":0,"min_layer_time":6,"min_print_speed":10,"fan_spinup_time":1.2,"fans":{"has_aux_fan":true,"has_chamber_fan":true,"aux_fan_index":2,"chamber_fan_index":3},"material":{"name":"PLA","t_glass_c":60,"t_slump_c":165,"tau_cool_s":12,"t_ambient_c":40,"default_nozzle_temp_c":215,"default_bed_temp_c":60,"max_fan_speed_pct":100,"layer0_fan_speed_pct":0,"thermal_conductivity_w_mk":0.15,"h_nat_w_m2k":18,"h_forced_w_m2k":55},"printhead":{"tip_radius":0.5,"cone_angle_deg":42,"shroud_clearance_z":2.8,"shroud_radius":25,"gantry_clearance_z":18},"exclusion_zones":[{"name":"filament_cutter_corner","polygon_xy":[[-128,-128],[-110,-128],[-110,-110],[-128,-110]]}],"park_position":[-110,110],"purge_position":[110,110],"extruder":{"max_retract_distance":2.5,"min_nozzle_temp":160,"max_nozzle_temp":300,"max_bed_temp":120,"min_line_width_ratio":0.6,"max_line_width_ratio":2.2,"min_layer_height_ratio":0.15,"max_layer_height_ratio":0.85,"max_flow_slew_rate":80,"min_width_to_height_ratio":1.05,"pressure_advance":0.02},"start_gcode":"; Bambu Lab P1S start G-code\nM140 S{bed_temp} ; start bed heating\nM104 S{nozzle_temp} ; start nozzle heating\nG28 ; home all axes\nM190 S{bed_temp} ; wait for bed temp\nM109 S{nozzle_temp} ; wait for nozzle temp","end_gcode":"; Bambu Lab P1S end G-code\nG1 E-2.0 F1800 ; retract filament\nG91 ; relative positioning\nG1 Z10 F600 ; lift nozzle\nG90 ; absolute positioning\nG0 X18 Y238 F6000 ; park head safely\nM106 P1 S0 ; part cooling fan off\nM104 S0 ; nozzle heater off\nM140 S0 ; bed heater off\nM84 ; disable steppers"},"prusa-mk4":{"name":"Prusa MK4 0.4 nozzle","firmware":"marlin","bed_size":[250,210],"printable_height":220,"origin":[125,105],"bed_slinger_y":true,"nozzle_diameter":0.4,"filament_diameter":1.75,"max_velocity":400,"max_z_velocity":12,"max_accel":12000,"max_jerk":50000,"max_z_accel":400,"square_corner_velocity":8,"max_volumetric_flow":24,"max_retract_speed":50,"max_tilt_deg":0,"min_layer_time":6,"min_print_speed":10,"fan_spinup_time":1.2,"fans":{"has_aux_fan":false,"has_chamber_fan":false,"aux_fan_index":2,"chamber_fan_index":3},"material":{"name":"PLA","t_glass_c":60,"t_slump_c":165,"tau_cool_s":12,"t_ambient_c":40,"default_nozzle_temp_c":215,"default_bed_temp_c":60,"max_fan_speed_pct":100,"layer0_fan_speed_pct":0,"thermal_conductivity_w_mk":0.15,"h_nat_w_m2k":18,"h_forced_w_m2k":55},"printhead":{"tip_radius":0.5,"cone_angle_deg":42,"shroud_clearance_z":2.8,"shroud_radius":24,"gantry_clearance_z":18},"exclusion_zones":[],"park_position":[-115,95],"purge_position":[115,95],"extruder":{"max_retract_distance":2.5,"min_nozzle_temp":160,"max_nozzle_temp":300,"max_bed_temp":120,"min_line_width_ratio":0.6,"max_line_width_ratio":2.2,"min_layer_height_ratio":0.15,"max_layer_height_ratio":0.85,"max_flow_slew_rate":80,"min_width_to_height_ratio":1.05,"pressure_advance":0.02},"start_gcode":"; Prusa MK4 start G-code\nM140 S{bed_temp} ; start bed heating\nM104 S{nozzle_temp} ; start nozzle heating\nG28 ; home all axes\nM190 S{bed_temp} ; wait for bed temp\nM109 S{nozzle_temp} ; wait for nozzle temp","end_gcode":"; Prusa MK4 end G-code\nG1 E-2.0 F1800 ; retract filament\nG91 ; relative positioning\nG1 Z10 F600 ; lift nozzle\nG90 ; absolute positioning\nG0 X10 Y200 F6000 ; present print\nM107 ; part cooling fan off\nM104 S0 ; nozzle heater off\nM140 S0 ; bed heater off\nM84 ; disable steppers"}};
const exact = { "bambu-a1-mini": "a1-mini", "bambu-p1s": "p1s", "prusa-mk4": "prusa-mk4" };
const klipper = /k1|k2-plus|neptune-4|centauri|hi$|cr10-se|ender3-v3$|ender3-v3-ke|kobra-3|kobra-s1|sovol-sv07|sovol-sv08|qidi|flashforge/;
const corexy = /p1s|p1p|p2s|x1|h2|core-one|k1|k2-plus|centauri|prusa-xl|sovol-sv08|qidi|flashforge|ender5|kobra-s1|ultimaker/;

export function buildVergeProfiles(printers = PRINTERS) {
  return printers.map((p) => {
    const preset = exact[p.id] || null;
    const profile = structuredClone(PRESETS[preset || "prusa-mk4"]);
    const knownBuild = Array.isArray(p.build) && p.build.length === 3;
    const build = knownBuild ? p.build : [0, 0, 0];
    profile.bed_size = [build[0], build[1]];
    profile.printable_height = build[2];
    // verge's built-in presets place the origin at the centre of the bed.
    profile.origin = [build[0] / 2, build[1] / 2];
    if (!preset) {
      delete profile.start_gcode;
      delete profile.end_gcode;
      profile.name = printerLabel(p);
      profile.firmware = p.brand === "Bambu Lab" ? "bambu" : klipper.test(p.id) ? "klipper" : "marlin";
      profile.bed_slinger_y = p.kind === "fdm" && !corexy.test(p.id);
      profile.nozzle_diameter = p.kind === "resin" ? 0 : 0.4;
      profile.filament_diameter = p.kind === "resin" ? 0 : p.brand === "UltiMaker" ? 2.85 : 1.75;
      profile.max_velocity = 150;
      profile.max_z_velocity = 10;
      profile.max_accel = 1000;
      profile.max_volumetric_flow = 10;
      profile.park_position = [0, 0];
      profile.purge_position = [0, 0];
    }
    const unsupported = p.kind === "resin" || !knownBuild;
    const verified = knownBuild && p.verified ? ["bed_size", "printable_height"] : [];
    const notes = [];
    if (!knownBuild) notes.push("Build dimensions are unknown. Zero dimensions are placeholders; do not use this profile to check a print.");
    if (p.kind === "resin") notes.push("Resin printer: verge checks filament toolpaths and does not support resin printing. The required firmware field is an unusable placeholder.");
    if (!preset && !unsupported) notes.push("Firmware family and motion are inferred; nozzle and filament diameters are assumptions. Speed and flow are generic defaults. Park and purge positions are placeholders.");
    if (preset) notes.push("Based on the corresponding verge built-in preset; these additional values have not been independently verified by EmitRun.");
    notes.push("Confirm the installed nozzle, firmware and clearance with the maker before showing a green light.");
    return {
      ...profile,
      emitrun: {
        printer_id: p.id,
        kind: p.kind,
        verge_supported: !unsupported,
        build_dimensions_verified: Boolean(knownBuild && p.verified),
        ready_for_green_light: false,
        source_preset: preset,
        verified_fields: verified,
        unverified_fields: Object.keys(profile).filter((k) => k !== "name" && !verified.includes(k)),
        notes
      }
    };
  });
}

export function writeVergeProfiles() {
  mkdirSync(out, { recursive: true });
  const entries = buildVergeProfiles();
  for (const e of entries) {
    // Top-level JSON is directly readable with verge --machine; verge ignores the extra emitrun metadata.
    writeFileSync(new URL(e.emitrun.printer_id + ".json", out), JSON.stringify(e, null, 2) + "\n");
  }
  const index = {
    verge_version: "0.5.5",
    verge_commit: "323ea79",
    count: entries.length,
    supported: entries.filter((e) => e.emitrun.verge_supported).length,
    profiles: entries.map((e) => ({
      id: e.emitrun.printer_id,
      file: e.emitrun.printer_id + ".json",
      name: e.name,
      kind: e.emitrun.kind,
      verge_supported: e.emitrun.verge_supported,
      build_dimensions_verified: e.emitrun.build_dimensions_verified,
      ready_for_green_light: false
    }))
  };
  writeFileSync(new URL("index.json", out), JSON.stringify(index, null, 2) + "\n");
  return index;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const index = writeVergeProfiles();
  console.log("built", index.count, "verge profiles;", index.supported, "supported filament printers");
}
