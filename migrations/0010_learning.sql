-- 0010: self-learning photo matcher and the public "Wanted parts" board.
-- photo_misses: anonymous counts of photo checks with no match above the threshold.
--   Stores only a short normalized label built from the AI keywords (max 48 chars), a count and first/last seen (UTC).
--   No photos, IP addresses, emails or visitor data. At most 2,000 distinct labels (enforced by the writer).
-- learned_vectors: the picture fingerprint (768 numbers, Int16 base64) of a photo whose owner confirmed a part
--   with "Make this part" and sent the request. The photo itself is not stored here. Kept 30 days, then removed.
CREATE TABLE IF NOT EXISTS photo_misses (
  label TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS learned_vectors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  part_slug TEXT NOT NULL,
  vector TEXT NOT NULL,
  created_at TEXT NOT NULL,
  source_request_id TEXT
);
CREATE INDEX IF NOT EXISTS learned_vectors_slug ON learned_vectors (part_slug);
CREATE INDEX IF NOT EXISTS learned_vectors_created ON learned_vectors (created_at);
