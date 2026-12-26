CREATE TABLE IF NOT EXISTS auth_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id);

CREATE TABLE IF NOT EXISTS sbi_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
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
CREATE INDEX IF NOT EXISTS idx_sbi_records_user ON sbi_records(user_id, id DESC);
