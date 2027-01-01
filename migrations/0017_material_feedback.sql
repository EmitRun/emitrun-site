-- Maker or buyer material confirmations, used later to improve the context map.
-- Best effort: the claim flow still works if this table is missing.
CREATE TABLE IF NOT EXISTS material_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT,
  part_label TEXT,
  inferred_material TEXT,
  chosen_material TEXT,
  inference_source TEXT,
  actor TEXT,
  created_at TEXT
);
