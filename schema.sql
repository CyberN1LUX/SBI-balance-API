CREATE TABLE IF NOT EXISTS sbi_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  recipient TEXT,
  sender TEXT,
  trigger TEXT NOT NULL,
  account TEXT,
  balance TEXT,
  currency TEXT,
  transactions TEXT,
  message TEXT,
  statement TEXT,
  raw_messages TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sbi_records_type ON sbi_records(type, id DESC);
