-- 0007: manual status for requests, shown by GET /api/agent/request/{reference}.
-- Stores only the reference, a status word and a time. No contact details, no request contents.
-- Until applied, the status endpoint reports "received" for every saved request.

CREATE TABLE IF NOT EXISTS request_status (
  reference TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'reviewing', 'maker_matched', 'quoted', 'closed')),
  updated_at TEXT NOT NULL
);
