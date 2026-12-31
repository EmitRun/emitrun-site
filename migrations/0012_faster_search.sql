-- 0012: maker push subscriptions, online presence, widening search and early-start drafts.

-- Maker online switch. Auto-expires after 8 hours (online_until UTC ISO timestamp).
CREATE TABLE IF NOT EXISTS maker_presence (
  maker_id TEXT PRIMARY KEY,
  online_until TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maker_presence_until ON maker_presence (online_until);

-- Maker Web Push subscriptions (no login; managed via signed /maker link).
CREATE TABLE IF NOT EXISTS maker_push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  maker_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maker_push_subs_maker ON maker_push_subs (maker_id);

-- Push delivery caps: per maker per UTC day (max 15) and global per UTC day (max 200).
CREATE TABLE IF NOT EXISTS push_maker_daily (
  day TEXT NOT NULL,
  maker_id TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 15),
  PRIMARY KEY (day, maker_id)
);

CREATE TABLE IF NOT EXISTS push_global_daily (
  day TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 200)
);

-- Active widening searches and early-start drafts.
-- stage: 1 = same postal prefix (online), 2 = wider prefix/same country (online), 3 = whole country (incl. offline email), 4 = finished.
-- finalized_at IS NULL means early-start draft (auto-cancelled if not submitted within 10 minutes).
CREATE TABLE IF NOT EXISTS job_searches (
  request_id TEXT PRIMARY KEY,
  area TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  stage INTEGER NOT NULL DEFAULT 1 CHECK (stage IN (1, 2, 3, 4)),
  started_at TEXT NOT NULL,
  next_step_at TEXT,
  finalized_at TEXT,
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_job_searches_next ON job_searches (stage, next_step_at) WHERE cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_job_searches_draft ON job_searches (started_at) WHERE finalized_at IS NULL AND cancelled_at IS NULL;
