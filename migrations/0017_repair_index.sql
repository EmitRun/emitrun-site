-- 0017: Repair Index v1. Additive only.
-- INDEX, DON'T WAREHOUSE: links, licence, short metadata and file sha256 only.
-- Never store copies of third-party model files in D1 or R2.
-- Numbered 0017 so it does not collide with open PR #21 (0016_fulfilment.sql).
-- Do not apply this migration to production until the owner asks.

CREATE TABLE IF NOT EXISTS repair_products (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  category TEXT NOT NULL,
  annex_ii INTEGER NOT NULL DEFAULT 1,
  sources_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repair_parts (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  compatible_products_json TEXT NOT NULL,
  name TEXT NOT NULL,
  part_type TEXT NOT NULL,
  material_hint TEXT,
  safety_class TEXT NOT NULL CHECK (safety_class IN ('printable', 'caution', 'not_printable')),
  safety_reason TEXT NOT NULL,
  sources_json TEXT NOT NULL,
  route TEXT NOT NULL CHECK (route IN ('printable_file_found', 'buy_off_the_shelf', 'needs_designer', 'not_printable')),
  FOREIGN KEY (product_id) REFERENCES repair_products(id)
);

CREATE TABLE IF NOT EXISTS repair_availability (
  part_id TEXT PRIMARY KEY,
  oem_sells INTEGER,
  oem_price REAL,
  oem_currency TEXT,
  oem_url TEXT,
  availability_obligation_years INTEGER,
  availability_legal_basis TEXT,
  checked_at TEXT NOT NULL,
  FOREIGN KEY (part_id) REFERENCES repair_parts(id)
);

CREATE TABLE IF NOT EXISTS repair_printable_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  part_id TEXT NOT NULL,
  url TEXT NOT NULL,
  host TEXT NOT NULL,
  title TEXT,
  designer TEXT,
  licence TEXT NOT NULL,
  commercial_ok INTEGER NOT NULL,
  sha256 TEXT,
  checked_at TEXT NOT NULL,
  FOREIGN KEY (part_id) REFERENCES repair_parts(id)
);

CREATE TABLE IF NOT EXISTS repair_proofs (
  part_id TEXT PRIMARY KEY,
  part_passport_ids_json TEXT NOT NULL DEFAULT '[]',
  fit_confirmed_count INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (part_id) REFERENCES repair_parts(id)
);

CREATE INDEX IF NOT EXISTS idx_repair_parts_product ON repair_parts(product_id);
CREATE INDEX IF NOT EXISTS idx_repair_parts_route ON repair_parts(route);
CREATE INDEX IF NOT EXISTS idx_repair_parts_safety ON repair_parts(safety_class);
CREATE INDEX IF NOT EXISTS idx_repair_files_part ON repair_printable_files(part_id);
CREATE INDEX IF NOT EXISTS idx_repair_products_category ON repair_products(category);
