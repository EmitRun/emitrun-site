-- Per-printer fit calibration and job compensation.
-- Additive only. Do not apply to production until the owner asks.
-- Numbered 0021 so it does not collide with open snap-carousel migration 0020.
-- If these columns are missing, printer cards keep working and calibration UI stays hidden.

ALTER TABLE maker_printers ADD COLUMN slide_clearance_mm REAL;
ALTER TABLE maker_printers ADD COLUMN press_clearance_mm REAL;
ALTER TABLE maker_printers ADD COLUMN calibrated_at TEXT;
ALTER TABLE maker_printers ADD COLUMN coupon_version TEXT;
ALTER TABLE maker_printers ADD COLUMN calibration_material TEXT;

ALTER TABLE fulfilment_jobs ADD COLUMN fit_class TEXT;
ALTER TABLE fulfilment_jobs ADD COLUMN compensation_mm REAL;
ALTER TABLE fulfilment_jobs ADD COLUMN compensation_note TEXT;
