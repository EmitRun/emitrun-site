-- 0011: maker job-alert emails ("New job near you"), one-time claims and job-email opt-out.
-- job_offers: one row per job email offered to a maker. Stores only references, the UTC day and time. No email addresses.
-- job_claims: the first maker to claim a request. One row per request (primary key), so only one maker can win.
-- job_optout: makers who used "stop job emails". Stores only the maker reference and time.
-- job_mail_daily: job emails attempted per UTC day (global cap 20).
-- Also allows the status "claimed" in request_status.

CREATE TABLE IF NOT EXISTS job_offers (
  request_id TEXT NOT NULL,
  maker_id TEXT NOT NULL,
  day TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (request_id, maker_id)
);
CREATE INDEX IF NOT EXISTS idx_job_offers_maker_day ON job_offers (maker_id, day);
CREATE INDEX IF NOT EXISTS idx_job_offers_day ON job_offers (day);

CREATE TABLE IF NOT EXISTS job_claims (
  request_id TEXT PRIMARY KEY,
  maker_id TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_optout (
  maker_id TEXT PRIMARY KEY,
  opted_out_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_mail_daily (
  day TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 20)
);

CREATE TABLE IF NOT EXISTS request_status_0011 (
  reference TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'reviewing', 'maker_matched', 'claimed', 'quoted', 'closed')),
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO request_status_0011 (reference, status, updated_at) SELECT reference, status, updated_at FROM request_status;
DROP TABLE request_status;
ALTER TABLE request_status_0011 RENAME TO request_status;
