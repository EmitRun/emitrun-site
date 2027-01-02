-- Per-printer cards, filament slots, and maker-declared status.
-- Additive only. Do not apply to production until the owner asks.
-- If these tables are missing, /maker still loads and routing falls back to the existing printer picker.

CREATE TABLE IF NOT EXISTS maker_printers (
  printer_id TEXT PRIMARY KEY NOT NULL,
  maker_id TEXT NOT NULL,
  catalog_id TEXT NOT NULL,
  name TEXT NOT NULL,
  nozzle_mm REAL NOT NULL,
  nozzle_type TEXT NOT NULL CHECK (nozzle_type IN ('brass', 'hardened')),
  enclosed INTEGER NOT NULL CHECK (enclosed IN (0, 1)),
  build_x REAL NOT NULL,
  build_y REAL NOT NULL,
  build_z REAL NOT NULL,
  feeder TEXT NOT NULL CHECK (feeder IN ('AMS', 'CFS', 'MMU', 'single')),
  can_load_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'printing', 'paused', 'offline')),
  job_name TEXT,
  progress_pct REAL,
  minutes_left INTEGER,
  ready_at TEXT,
  layer_current INTEGER,
  layer_total INTEGER,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maker_printers_maker ON maker_printers (maker_id);

CREATE TABLE IF NOT EXISTS printer_slots (
  slot_id TEXT PRIMARY KEY NOT NULL,
  printer_id TEXT NOT NULL,
  maker_id TEXT NOT NULL,
  slot_index INTEGER NOT NULL,
  material TEXT,
  colour TEXT,
  colour_hex TEXT,
  grams_left REAL,
  humidity_pct REAL,
  can_load INTEGER NOT NULL DEFAULT 0 CHECK (can_load IN (0, 1)),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_printer_slots_printer ON printer_slots (printer_id, slot_index);
CREATE INDEX IF NOT EXISTS idx_printer_slots_maker ON printer_slots (maker_id);
