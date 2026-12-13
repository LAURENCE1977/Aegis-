PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS native_passkey_credentials (
  id TEXT PRIMARY KEY NOT NULL,
  principal_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_native_passkey_credentials_principal
  ON native_passkey_credentials (principal_id, revoked_at);

CREATE TABLE IF NOT EXISTS native_auth_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  principal_id TEXT NOT NULL,
  challenge_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_native_auth_challenges_expiry
  ON native_auth_challenges (expires_at);

CREATE TABLE IF NOT EXISTS native_auth_codes (
  code_hash TEXT PRIMARY KEY NOT NULL,
  challenge_id TEXT NOT NULL REFERENCES native_auth_challenges (id),
  credential_id TEXT NOT NULL REFERENCES native_passkey_credentials (id),
  principal_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE TABLE IF NOT EXISTS native_auth_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  principal_id TEXT NOT NULL,
  credential_id TEXT NOT NULL REFERENCES native_passkey_credentials (id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_native_auth_sessions_principal
  ON native_auth_sessions (principal_id, revoked_at);
