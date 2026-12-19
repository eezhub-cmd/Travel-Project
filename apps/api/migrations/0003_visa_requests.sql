-- KSA visa service requests sent to the GraceLink team on WhatsApp.
-- Only the last 4 digits of an iqama number are kept; the full number goes in the traveller's own WhatsApp message.
CREATE TABLE IF NOT EXISTS visa_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  service_id TEXT NOT NULL,
  service_name TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  iqama_masked TEXT,
  nationality TEXT,
  duration_months INTEGER,
  travel_date TEXT,
  notes TEXT,
  locale TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'new',           -- new | contacted | in_progress | done | cancelled
  team_note TEXT,
  ip_hash TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_visa_requests_created ON visa_requests(created_at);
CREATE INDEX IF NOT EXISTS idx_visa_requests_status ON visa_requests(status, created_at);
