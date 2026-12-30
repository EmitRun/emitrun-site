-- Hard $0 email caps. Every attempted send counts, including failures. UTC periods only.
CREATE TABLE IF NOT EXISTS mail_daily (
  day TEXT PRIMARY KEY,
  month TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts >= 0 AND attempts <= 90)
);

CREATE TABLE IF NOT EXISTS mail_monthly (
  month TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL CHECK (attempts >= 0 AND attempts <= 2900)
);

CREATE TRIGGER IF NOT EXISTS mail_daily_insert AFTER INSERT ON mail_daily
BEGIN
  INSERT INTO mail_monthly (month, attempts) VALUES (NEW.month, NEW.attempts)
  ON CONFLICT(month) DO UPDATE SET attempts = attempts + NEW.attempts;
END;

CREATE TRIGGER IF NOT EXISTS mail_daily_update AFTER UPDATE OF attempts ON mail_daily
BEGIN
  INSERT INTO mail_monthly (month, attempts) VALUES (NEW.month, NEW.attempts - OLD.attempts)
  ON CONFLICT(month) DO UPDATE SET attempts = attempts + (NEW.attempts - OLD.attempts);
END;
