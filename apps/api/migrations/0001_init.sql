-- GraceLink OTA schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin','manager','viewer')),
  disabled INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,          -- sha256 of the session token; the token itself is only in the cookie
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS connectors (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('generic','builtin')),
  builtin TEXT,                      -- e.g. 'travelpayouts'
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  definition TEXT NOT NULL,          -- JSON (no secret values)
  version INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 50,
  postback_token TEXT NOT NULL,      -- random token in the postback URL
  health_status TEXT NOT NULL DEFAULT 'unknown',  -- unknown|healthy|degraded|down
  health_message TEXT,
  health_checked_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS connector_versions (
  connector_id TEXT NOT NULL REFERENCES connectors(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  definition TEXT NOT NULL,
  note TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (connector_id, version)
);

CREATE TABLE IF NOT EXISTS secrets (
  connector_id TEXT NOT NULL REFERENCES connectors(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ciphertext TEXT NOT NULL,          -- AES-256-GCM, "v1:<iv b64>:<ct b64>"
  hint TEXT NOT NULL,                -- masked, e.g. ••••abcd
  updated_by TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (connector_id, name)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  user_email TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details TEXT,                      -- JSON, secrets never included
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS searches (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  route TEXT,                        -- e.g. RUH-LHR or destination for hotels
  depart_date TEXT,
  params TEXT NOT NULL,
  result_count INTEGER NOT NULL DEFAULT 0,
  providers TEXT,                    -- JSON ProviderStatus[]
  duration_ms INTEGER,
  cached INTEGER NOT NULL DEFAULT 0,
  currency TEXT,
  locale TEXT,
  country TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_searches_created ON searches(created_at);
CREATE INDEX IF NOT EXISTS idx_searches_route ON searches(route);

CREATE TABLE IF NOT EXISTS search_results (
  search_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,             -- JSON offers + query (for redirects)
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS clicks (
  id TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL UNIQUE,
  search_id TEXT,
  connector_id TEXT NOT NULL,
  offer_id TEXT,
  category TEXT,
  route TEXT,
  price REAL,
  currency TEXT,
  display_price REAL,
  display_currency TEXT,
  target_host TEXT,
  status TEXT NOT NULL DEFAULT 'redirected', -- redirected|failed
  error TEXT,
  ip_hash TEXT,
  user_agent TEXT,
  country TEXT,
  locale TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clicks_created ON clicks(created_at);
CREATE INDEX IF NOT EXISTS idx_clicks_connector ON clicks(connector_id, created_at);

CREATE TABLE IF NOT EXISTS conversions (
  id TEXT PRIMARY KEY,
  connector_id TEXT NOT NULL,
  click_id TEXT,
  sub_id TEXT,
  external_id TEXT,
  amount REAL,
  commission REAL,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending|confirmed|cancelled
  raw TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (connector_id, external_id)
);
CREATE INDEX IF NOT EXISTS idx_conv_created ON conversions(created_at);

CREATE TABLE IF NOT EXISTS provider_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  connector_id TEXT NOT NULL,
  search_id TEXT,
  label TEXT,
  method TEXT,
  url TEXT,                          -- masked
  request_headers TEXT,              -- masked JSON
  request_body TEXT,                 -- masked, truncated
  status INTEGER,
  duration_ms INTEGER,
  response_bytes INTEGER,
  response_snippet TEXT,             -- masked, truncated
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plogs_connector ON provider_logs(connector_id, created_at);
CREATE INDEX IF NOT EXISTS idx_plogs_created ON provider_logs(created_at);

CREATE TABLE IF NOT EXISTS content (
  key TEXT NOT NULL,                 -- banners | deals | popular_routes | landing_pages | contacts | translations | widgets
  locale TEXT NOT NULL DEFAULT '*',
  value TEXT NOT NULL,               -- JSON
  updated_by TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (key, locale)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,               -- JSON
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_counters (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
