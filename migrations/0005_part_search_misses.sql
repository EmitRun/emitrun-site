-- 0005: anonymous counts of part searches with no catalog match (demand data).
-- Stores only the UTC day, the cleaned search words (lowercase, max 80 chars,
-- emails, phone numbers, links and street addresses removed), the source
-- (web|agent) and a count. No IP addresses, cookies, visitor hashes or personal data.
-- At most 2,000 distinct rows per day (enforced by the writer).
-- Not applied yet. Until applied, miss logging silently does nothing and search pages still work.

CREATE TABLE IF NOT EXISTS part_search_misses (
  day TEXT NOT NULL,
  query TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('web', 'agent')),
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, query, source)
);
