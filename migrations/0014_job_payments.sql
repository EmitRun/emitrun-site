-- Direct payment details a maker confirms when claiming a job.
-- EmitRun never holds money. The handle is shown only to the buyer of that request.
CREATE TABLE IF NOT EXISTS job_payments (
  request_id TEXT PRIMARY KEY,
  maker_id TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  methods TEXT NOT NULL,
  handle TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
