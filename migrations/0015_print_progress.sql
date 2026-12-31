-- 0015: camera-free print progress on the maker's claimed job.
-- The server also adds missing columns automatically.
ALTER TABLE job_claims ADD COLUMN started_at TEXT;
ALTER TABLE job_claims ADD COLUMN print_duration_minutes INTEGER;
ALTER TABLE job_claims ADD COLUMN done_at TEXT;
ALTER TABLE job_claims ADD COLUMN print_adjusted_at TEXT;
ALTER TABLE job_claims ADD COLUMN print_adjusted_percent REAL;
ALTER TABLE job_claims ADD COLUMN print_adjusted_minutes INTEGER;
CREATE TABLE IF NOT EXISTS print_model_reads (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL);
