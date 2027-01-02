-- Optional phrase-to-term columns on the snap training log.
-- Additive only. Do not apply to production until the owner asks.
-- Until then, phrase matches still log into 0020 columns: identified_type, confidence, options_json, outcome.
ALTER TABLE snap_match_events ADD COLUMN phrase TEXT;
ALTER TABLE snap_match_events ADD COLUMN term_id TEXT;
ALTER TABLE snap_match_events ADD COLUMN language TEXT;
ALTER TABLE snap_match_events ADD COLUMN term_confidence REAL;
