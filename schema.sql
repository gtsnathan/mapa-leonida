-- Banco D1 do Mapa de Leonida
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  paid INTEGER NOT NULL DEFAULT 0,
  payment_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,           -- id do pagamento no Mercado Pago
  email TEXT NOT NULL,
  status TEXT NOT NULL,
  amount REAL NOT NULL,
  claim_hash TEXT NOT NULL,      -- liga o pagamento ao aparelho que gerou o Pix
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_email ON sessions(email);
CREATE TABLE IF NOT EXISTS codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT,
  expires_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS device_changes (
  email TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS device_changes_email ON device_changes(email, at);
