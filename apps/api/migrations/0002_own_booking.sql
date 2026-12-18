-- GraceLink's own bookings: requests handed to the team over WhatsApp are logged as clicks
ALTER TABLE clicks ADD COLUMN channel TEXT NOT NULL DEFAULT 'partner';   -- partner | whatsapp
ALTER TABLE clicks ADD COLUMN details TEXT;                              -- JSON flight summary for the team
ALTER TABLE clicks ADD COLUMN lead_status TEXT;                          -- new | contacted | issued | cancelled
ALTER TABLE clicks ADD COLUMN lead_note TEXT;
ALTER TABLE clicks ADD COLUMN lead_updated_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_clicks_channel ON clicks(channel, created_at);
