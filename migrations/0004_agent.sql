-- 0004: AI-assistant agent requests and AI referral counter.
-- Adds small counter tables only. Does not change the submissions table or any R2 limit.
-- Until this migration is applied, POST /api/agent/request fails closed (HTTP 503)
-- and the AI referral counter silently does nothing.

-- Daily random salts for hashing the visitor address. Old salts are deleted,
-- so hashes cannot be linked across days. Raw IP addresses are never stored.
CREATE TABLE IF NOT EXISTS agent_salts (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);

-- Agent requests per salted visitor hash per UTC day (limit 5).
CREATE TABLE IF NOT EXISTS agent_request_visitors (
  day TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, visitor_hash)
);

-- All agent requests per UTC day (limit 500).
CREATE TABLE IF NOT EXISTS agent_request_daily (
  day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0
);

-- Visits per UTC day that came from an AI assistant (referrer host or utm_source only).
CREATE TABLE IF NOT EXISTS ai_referral_daily (
  day TEXT NOT NULL,
  source TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, source)
);
