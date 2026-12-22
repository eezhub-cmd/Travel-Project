-- Global visa applications and general service requests share the visa_requests list.
ALTER TABLE visa_requests ADD COLUMN kind TEXT NOT NULL DEFAULT 'ksa';   -- ksa | global | general
ALTER TABLE visa_requests ADD COLUMN destination TEXT;                   -- ISO country code
ALTER TABLE visa_requests ADD COLUMN departure_date TEXT;
ALTER TABLE visa_requests ADD COLUMN email TEXT;
ALTER TABLE visa_requests ADD COLUMN travellers_count INTEGER;
ALTER TABLE visa_requests ADD COLUMN travellers_enc TEXT;                -- encrypted; erased some days after the trip
