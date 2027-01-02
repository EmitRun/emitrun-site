-- Anonymous snap match events for training. No photo is stored unless the buyer ticks Help improve EmitRun.
-- Apply only when the owner asks. Until then the API skips logging and the snap flow still works.
-- Do not apply this migration to production from the carousel deploy.
CREATE TABLE IF NOT EXISTS snap_match_events (
  snap_id TEXT PRIMARY KEY,
  identified_type TEXT,
  confidence REAL,
  options_json TEXT,
  chosen TEXT,
  dwell_ms INTEGER,
  outcome TEXT,
  help_improve INTEGER NOT NULL DEFAULT 0,
  crop_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
