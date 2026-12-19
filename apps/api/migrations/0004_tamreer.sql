-- Tamreer (Muqeem Visa Validity Portal) visa checks.

-- Platform-wide secrets that do not belong to a connector (Tamreer App ID and App Key).
-- AES-256-GCM like connector secrets; only the masked hint is ever returned.
CREATE TABLE IF NOT EXISTS app_secrets (
  name TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  hint TEXT NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);

-- One row per check. No names, passports, birth dates or full numbers: only the last 4 digits.
CREATE TABLE IF NOT EXISTS visa_checks (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,              -- site | staff
  user_id TEXT,
  kind TEXT NOT NULL,                -- er | visit
  base TEXT NOT NULL,                -- iqamaNumber | visaNumber | borderID
  number_masked TEXT NOT NULL,
  cross_check_by TEXT,
  environment TEXT NOT NULL,         -- test | production
  http_status INTEGER,
  found INTEGER,
  permitted INTEGER,
  status_code TEXT,
  status_en TEXT,
  error TEXT,
  transaction_id TEXT,
  duration_ms INTEGER,
  ip_hash TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visa_checks_created ON visa_checks(created_at);
