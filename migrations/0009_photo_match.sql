-- Homepage photo matcher caps. Counts only; photos are never stored.
CREATE TABLE IF NOT EXISTS photo_match_daily (
  day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL CHECK (calls >= 0 AND calls <= 300)
);

CREATE TABLE IF NOT EXISTS photo_match_visitor (
  day TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  calls INTEGER NOT NULL CHECK (calls >= 0 AND calls <= 10),
  PRIMARY KEY (day, visitor_hash)
);
