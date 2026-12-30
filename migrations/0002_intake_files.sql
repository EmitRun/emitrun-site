-- 0002: optional 3D file upload on buyer intake (R2 binding FILES).
-- Adds file fingerprint and storage columns to the existing submissions table.
-- Safe to skip: if these columns are missing, /api/intake still saves the same
-- details inside payload_json.file.

ALTER TABLE submissions ADD COLUMN file_sha256 TEXT;
ALTER TABLE submissions ADD COLUMN file_key TEXT;
ALTER TABLE submissions ADD COLUMN file_name TEXT;
ALTER TABLE submissions ADD COLUMN file_size_bytes INTEGER;
ALTER TABLE submissions ADD COLUMN file_format TEXT;
ALTER TABLE submissions ADD COLUMN file_stored TEXT;

CREATE INDEX IF NOT EXISTS idx_submissions_file_sha256 ON submissions (file_sha256);
