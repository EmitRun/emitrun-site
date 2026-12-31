-- Raise per-maker push cap from 15 to 50 per UTC day; preserve existing counts.
CREATE TABLE push_maker_daily_new (
  day TEXT NOT NULL,
  maker_id TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 50),
  PRIMARY KEY (day, maker_id)
);
INSERT INTO push_maker_daily_new (day, maker_id, attempts)
  SELECT day, maker_id, attempts FROM push_maker_daily;
DROP TABLE push_maker_daily;
ALTER TABLE push_maker_daily_new RENAME TO push_maker_daily;

-- Count email and push allowances separately. Existing offers retain the conservative default.
ALTER TABLE job_offers ADD COLUMN channel TEXT NOT NULL DEFAULT 'email';
