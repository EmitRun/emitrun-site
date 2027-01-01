-- 0016: maker capabilities, magic-link login, job dataset, part passports,
-- idempotency, request approvals, and ops rate limits.
-- Additive only. Existing intake, alerts and payments keep working if this
-- migration is not applied yet: new routes fail closed.

CREATE TABLE IF NOT EXISTS maker_profiles (
  maker_id TEXT PRIMARY KEY NOT NULL,
  node_id TEXT NOT NULL UNIQUE,
  handle TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  country TEXT NOT NULL,
  coarse_region TEXT NOT NULL,
  delivery_modes_json TEXT NOT NULL,
  printers_json TEXT NOT NULL,
  materials_json TEXT NOT NULL,
  tolerance_mm REAL NOT NULL,
  tolerance_verified INTEGER NOT NULL DEFAULT 0 CHECK (tolerance_verified IN (0, 1)),
  lead_time_days INTEGER NOT NULL,
  accepting_jobs INTEGER NOT NULL DEFAULT 1 CHECK (accepting_jobs IN (0, 1)),
  email_hash TEXT,
  capabilities_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maker_profiles_status ON maker_profiles (status, accepting_jobs);
CREATE INDEX IF NOT EXISTS idx_maker_profiles_region ON maker_profiles (country, coarse_region);
CREATE INDEX IF NOT EXISTS idx_maker_profiles_email ON maker_profiles (email_hash);

CREATE TABLE IF NOT EXISTS maker_magic_links (
  token_hash TEXT PRIMARY KEY NOT NULL,
  maker_id TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maker_magic_exp ON maker_magic_links (expires_at);

CREATE TABLE IF NOT EXISTS maker_sessions (
  session_hash TEXT PRIMARY KEY NOT NULL,
  maker_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maker_sessions_maker ON maker_sessions (maker_id);

CREATE TABLE IF NOT EXISTS maker_login_rate (
  bucket TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  window_start TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fulfilment_jobs (
  job_id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  design_sha256 TEXT,
  design_license TEXT,
  maker_node_id TEXT,
  maker_id TEXT,
  machine TEXT,
  material TEXT,
  colour TEXT,
  system_estimate_usd REAL,
  maker_estimate_usd REAL,
  final_price_usd REAL,
  requested_at TEXT NOT NULL,
  accepted_at TEXT,
  production_started_at TEXT,
  finished_at TEXT,
  delivered_at TEXT,
  inspection_json TEXT,
  measurements_json TEXT,
  buyer_fit_confirmed TEXT CHECK (buyer_fit_confirmed IS NULL OR buyer_fit_confirmed IN ('yes', 'no', 'reprint')),
  reprint_required INTEGER NOT NULL DEFAULT 0 CHECK (reprint_required IN (0, 1)),
  reprint_reason TEXT,
  reprint_job_id TEXT,
  repeat_buyer INTEGER NOT NULL DEFAULT 0 CHECK (repeat_buyer IN (0, 1)),
  buyer_email_hash TEXT,
  buyer_region TEXT,
  fit_critical INTEGER NOT NULL DEFAULT 0 CHECK (fit_critical IN (0, 1)),
  state TEXT NOT NULL DEFAULT 'requested',
  passport_id TEXT,
  demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0, 1)),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fulfilment_jobs_maker ON fulfilment_jobs (maker_id, state);
CREATE INDEX IF NOT EXISTS idx_fulfilment_jobs_region ON fulfilment_jobs (buyer_region);
CREATE INDEX IF NOT EXISTS idx_fulfilment_jobs_buyer ON fulfilment_jobs (buyer_email_hash);
CREATE INDEX IF NOT EXISTS idx_fulfilment_jobs_passport ON fulfilment_jobs (passport_id);

CREATE TABLE IF NOT EXISTS job_offers_dash (
  request_id TEXT NOT NULL,
  maker_id TEXT NOT NULL,
  offered_at TEXT NOT NULL,
  decision TEXT CHECK (decision IS NULL OR decision IN ('accepted', 'declined')),
  maker_estimate_usd REAL,
  decided_at TEXT,
  PRIMARY KEY (request_id, maker_id)
);

CREATE TABLE IF NOT EXISTS job_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('finished', 'caliper', 'reprint')),
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  content_type TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_evidence_job ON job_evidence (job_id);

CREATE TABLE IF NOT EXISTS part_passports (
  passport_id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL UNIQUE,
  public_json TEXT NOT NULL,
  fit_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  scope TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scope, idem_key)
);
CREATE INDEX IF NOT EXISTS idx_idempotency_created ON idempotency_keys (created_at);

CREATE TABLE IF NOT EXISTS request_approvals (
  approval_id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  request_id TEXT
);

CREATE TABLE IF NOT EXISTS ops_rate (
  bucket TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  window_start TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS passport_reads_daily (
  day TEXT PRIMARY KEY NOT NULL,
  reads INTEGER NOT NULL
);
