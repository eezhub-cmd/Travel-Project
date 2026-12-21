-- Direct selling: GraceLink sells tickets itself (issued through a booking supplier such as Duffel,
-- paid by card on gracelinktravel.com), with invoices and double-entry accounting.
-- All money columns are integer minor units (pence, cents).

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,            -- customer-facing reference, e.g. GL7K2Q9X
  status TEXT NOT NULL CHECK (status IN ('awaiting_payment','authorized','booking','confirmed','failed','expired','cancelled','needs_attention')),
  category TEXT NOT NULL DEFAULT 'flights',
  connector_id TEXT NOT NULL,
  supplier TEXT NOT NULL,              -- duffel | amadeus | sabre | ...
  test_mode INTEGER NOT NULL DEFAULT 0,
  search_id TEXT,
  offer_id TEXT,
  supplier_offer_id TEXT NOT NULL,
  supplier_order_id TEXT UNIQUE,
  supplier_ref TEXT,                   -- airline booking reference (PNR)
  offer TEXT NOT NULL,                 -- JSON: the offer as the customer saw it (no supplier cost)
  summary TEXT NOT NULL,               -- e.g. "LHR → JED · 10 Mar 2027 · 2 passengers"
  passengers_enc TEXT,                 -- AES-256-GCM JSON (names, birth dates, passports); NULL once purged
  passenger_count INTEGER NOT NULL,
  lead_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  currency TEXT NOT NULL,
  sell_minor INTEGER NOT NULL,
  supplier_minor INTEGER NOT NULL,
  supplier_currency TEXT NOT NULL,
  markup_minor INTEGER NOT NULL,
  vat_minor INTEGER NOT NULL DEFAULT 0,
  fee_minor INTEGER,                   -- card processing fee, once known
  rule_id TEXT,
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent TEXT,
  access_hash TEXT NOT NULL,           -- sha256 of the manage-booking token sent to the customer
  tickets TEXT,                        -- JSON [{ number, passenger }]
  conditions TEXT,                     -- JSON refund / change conditions from the supplier
  error TEXT,
  first_departure TEXT,
  last_departure TEXT,
  pii_purged_at INTEGER,
  expires_at INTEGER NOT NULL,         -- unpaid checkouts expire with the offer
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  cancelled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_created ON bookings(created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_email ON bookings(email);

CREATE TABLE IF NOT EXISTS booking_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,                 -- system | customer | <admin email>
  type TEXT NOT NULL,                  -- status | payment | supplier | invoice | email | note
  message TEXT NOT NULL,
  data TEXT                            -- JSON, never personal data
);
CREATE INDEX IF NOT EXISTS idx_booking_events ON booking_events(booking_id, at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,              -- stripe
  kind TEXT NOT NULL CHECK (kind IN ('charge','refund')),
  status TEXT NOT NULL,                -- authorized | captured | released | succeeded | pending | failed
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  provider_ref TEXT,                   -- PaymentIntent or Refund id
  fee_minor INTEGER,
  reason TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at);

-- Webhook deliveries already handled (Stripe retries; each event is processed once).
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,                 -- "<provider>:<event id>"
  type TEXT NOT NULL,
  received_at INTEGER NOT NULL
);

-- Gap-free sequences (invoice numbers per prefix and year).
CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('invoice','credit_note')),
  booking_id TEXT REFERENCES bookings(id),
  credits_id TEXT REFERENCES invoices(id),
  issued_on TEXT NOT NULL,
  currency TEXT NOT NULL,
  total_minor INTEGER NOT NULL,
  vat_minor INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  doc TEXT NOT NULL,                   -- frozen JSON copy; never edited (corrections are credit notes)
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invoices_issued ON invoices(issued_on);
CREATE INDEX IF NOT EXISTS idx_invoices_booking ON invoices(booking_id);
-- one invoice per booking (credit notes are separate rows)
CREATE UNIQUE INDEX IF NOT EXISTS ux_invoices_one_per_booking ON invoices(booking_id) WHERE kind = 'invoice';

CREATE TABLE IF NOT EXISTS accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  system INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO accounts(code,name,type,system,created_at) VALUES
  ('1100','Card payments clearing (Stripe)','asset',1,0),
  ('1200','Bank account','asset',1,0),
  ('1300','Supplier balances (prepaid, e.g. Duffel)','asset',1,0),
  ('2100','Customer refunds payable','liability',1,0),
  ('2200','VAT payable','liability',1,0),
  ('2300','Suppliers payable','liability',1,0),
  ('3000','Owner''s equity','equity',1,0),
  ('4000','Sales: travel (supplier price passed through)','income',1,0),
  ('4100','Sales: GraceLink margin and fees (net of VAT)','income',1,0),
  ('4900','Sales refunds','income',1,0),
  ('5000','Cost of travel sold','expense',1,0),
  ('5100','Card processing fees','expense',1,0),
  ('6000','Overheads','expense',0,0);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,                  -- YYYY-MM-DD
  kind TEXT NOT NULL CHECK (kind IN ('sale','cost','fee','refund','supplier_refund','manual')),
  memo TEXT NOT NULL,
  booking_id TEXT,
  invoice_id TEXT,
  source_key TEXT UNIQUE,              -- makes automatic entries idempotent, e.g. "sale:<booking id>"
  reverses TEXT REFERENCES journal_entries(id),
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_journal_date ON journal_entries(date);
CREATE INDEX IF NOT EXISTS idx_journal_booking ON journal_entries(booking_id);

CREATE TABLE IF NOT EXISTS journal_lines (
  entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  line INTEGER NOT NULL,
  account TEXT NOT NULL REFERENCES accounts(code),
  debit INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit INTEGER NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency TEXT NOT NULL,
  memo TEXT,
  date TEXT NOT NULL,                  -- copy of the entry date, for reports
  PRIMARY KEY (entry_id, line)
);
CREATE INDEX IF NOT EXISTS idx_jlines_date ON journal_lines(date);
CREATE INDEX IF NOT EXISTS idx_jlines_account ON journal_lines(account, date);
