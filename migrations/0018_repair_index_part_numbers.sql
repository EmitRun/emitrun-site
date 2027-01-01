-- 0018: Repair Index part numbers and designer material hints. Additive only.
-- INDEX, DON'T WAREHOUSE: still no copies of third-party model files.
-- Do not apply this migration to production until the owner asks.
-- Apply after 0017_repair_index.sql.

ALTER TABLE repair_parts ADD COLUMN part_numbers_json TEXT;
ALTER TABLE repair_printable_files ADD COLUMN file_material_hint TEXT;
