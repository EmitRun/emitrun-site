-- 0003: hard R2 zero-cost guard. Required before binding FILES.
-- Tracks every reserved R2 write before the object is written.
-- Monthly and daily counts are never refunded, including failed writes.

CREATE TABLE IF NOT EXISTS intake_r2_live (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  stored_bytes INTEGER NOT NULL CHECK (stored_bytes >= 0 AND stored_bytes <= 8000000000)
);
INSERT OR IGNORE INTO intake_r2_live (id, stored_bytes) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS intake_r2_monthly (
  month TEXT PRIMARY KEY NOT NULL,
  uploads INTEGER NOT NULL CHECK (uploads >= 0 AND uploads <= 500000)
);

CREATE TABLE IF NOT EXISTS intake_r2_salts (
  day TEXT PRIMARY KEY NOT NULL,
  salt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intake_r2_objects (
  object_key TEXT PRIMARY KEY NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (typeof(size_bytes) = 'integer' AND size_bytes > 0 AND size_bytes <= 26214400),
  uploaded_at INTEGER NOT NULL,
  month TEXT NOT NULL,
  day TEXT NOT NULL,
  ip_hash TEXT,
  counted INTEGER NOT NULL DEFAULT 1 CHECK (counted IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_r2_objects_active ON intake_r2_objects (uploaded_at) WHERE counted = 1;
CREATE INDEX IF NOT EXISTS idx_r2_objects_released ON intake_r2_objects (uploaded_at) WHERE counted = 0;
CREATE INDEX IF NOT EXISTS idx_r2_objects_visitor ON intake_r2_objects (day, ip_hash) WHERE ip_hash IS NOT NULL;

CREATE TRIGGER IF NOT EXISTS intake_r2_guard_insert
BEFORE INSERT ON intake_r2_objects
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM intake_r2_live WHERE id = 1 AND stored_bytes + NEW.size_bytes <= 8000000000
  ) THEN RAISE(ABORT, 'r2 storage quota exceeded') END;
  SELECT CASE WHEN COALESCE((SELECT uploads FROM intake_r2_monthly WHERE month = NEW.month), 0) >= 500000
    THEN RAISE(ABORT, 'r2 monthly quota exceeded') END;
  SELECT CASE WHEN NEW.ip_hash IS NULL OR (
    SELECT COUNT(*) FROM intake_r2_objects
    WHERE ip_hash IS NOT NULL AND day = NEW.day AND ip_hash = NEW.ip_hash
  ) >= 10 THEN RAISE(ABORT, 'r2 visitor quota exceeded') END;
END;

CREATE TRIGGER IF NOT EXISTS intake_r2_after_insert
AFTER INSERT ON intake_r2_objects
BEGIN
  UPDATE intake_r2_live SET stored_bytes = stored_bytes + NEW.size_bytes WHERE id = 1;
  INSERT INTO intake_r2_monthly (month, uploads) VALUES (NEW.month, 1)
    ON CONFLICT(month) DO UPDATE SET uploads = uploads + 1;
END;

CREATE TRIGGER IF NOT EXISTS intake_r2_after_release
AFTER UPDATE OF counted ON intake_r2_objects
WHEN OLD.counted = 1 AND NEW.counted = 0
BEGIN
  UPDATE intake_r2_live SET stored_bytes = stored_bytes - OLD.size_bytes WHERE id = 1;
END;
