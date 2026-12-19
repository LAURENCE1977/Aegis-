// Native (desktop client) auth service. Bearer tokens are opaque, stored only as
// SHA-256 hashes, and are deliberately independent of the browser cookie session.
export const NATIVE_PRINCIPAL_ID = "owner";
export const CHALLENGE_TTL_MS = 2 * 60 * 1000;
export const CODE_TTL_MS = 60 * 1000;
export const ACCESS_TOKEN_TTL_MS = 10 * 60 * 1000;
export const BEARER_PREFIX = "aegis_nat_";

const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function randomToken(byteLength = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function sha256Hex(value) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}


// Mirrors migrations/native-auth/0001 + 0002 so the deployment works without a manual
// `wrangler d1 migrations apply`. Idempotent; checked once per D1 binding per isolate.
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS native_passkey_credentials (
    id TEXT PRIMARY KEY NOT NULL,
    principal_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    sign_count INTEGER NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
    label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 100),
    created_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_native_passkey_credentials_principal ON native_passkey_credentials (principal_id, revoked_at)`,
  `CREATE TABLE IF NOT EXISTS native_auth_challenges (
    id TEXT PRIMARY KEY NOT NULL,
    principal_id TEXT NOT NULL,
    challenge_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    purpose TEXT NOT NULL DEFAULT 'authenticate' CHECK (purpose IN ('authenticate', 'register'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_native_auth_challenges_expiry ON native_auth_challenges (expires_at)`,
  `CREATE TABLE IF NOT EXISTS native_auth_codes (
    code_hash TEXT PRIMARY KEY NOT NULL,
    challenge_id TEXT NOT NULL REFERENCES native_auth_challenges (id),
    credential_id TEXT NOT NULL REFERENCES native_passkey_credentials (id),
    principal_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS native_auth_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    principal_id TEXT NOT NULL,
    credential_id TEXT NOT NULL REFERENCES native_passkey_credentials (id),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_native_auth_sessions_principal ON native_auth_sessions (principal_id, revoked_at)`,
];

const readySchemas = new WeakSet();

export async function ensureNativeAuthSchema(db) {
  if (readySchemas.has(db)) return;
  for (const statement of SCHEMA_STATEMENTS) await db.prepare(statement).run();
  // Databases created by 0001 alone lack the 0002 column.
  const { results } = await db.prepare("PRAGMA table_info(native_auth_challenges)").all();
  if (!results.some(column => column.name === "purpose")) {
    await db.prepare(
      "ALTER TABLE native_auth_challenges ADD COLUMN purpose TEXT NOT NULL DEFAULT 'authenticate' CHECK (purpose IN ('authenticate', 'register'))"
    ).run();
  }
  readySchemas.add(db);
}

const iso = ms => new Date(ms).toISOString();

// Principal is always server-derived; callers cannot supply it.
export async function createChallenge(db, now = Date.now(), purpose = "authenticate") {
  await ensureNativeAuthSchema(db);
  const id = crypto.randomUUID();
  const challenge = randomToken(32);
  await db.prepare(
    "INSERT INTO native_auth_challenges (id, principal_id, challenge_hash, created_at, expires_at, purpose) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, NATIVE_PRINCIPAL_ID, await sha256Hex(challenge), iso(now), iso(now + CHALLENGE_TTL_MS), purpose).run();

  const { results } = await db.prepare(
    "SELECT id FROM native_passkey_credentials WHERE principal_id = ? AND revoked_at IS NULL ORDER BY created_at"
  ).bind(NATIVE_PRINCIPAL_ID).all();

  return {
    challengeId: id,
    challenge,
    expiresAt: iso(now + CHALLENGE_TTL_MS),
    allowCredentials: results.map(row => row.id),
  };
}

// Atomically burns a live challenge; returns its row or null.
export async function consumeChallenge(db, challengeId, now = Date.now(), purpose = "authenticate") {
  await ensureNativeAuthSchema(db);
  if (typeof challengeId !== "string" || challengeId.length > 128) return null;
  return db.prepare(
    "UPDATE native_auth_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND purpose = ? RETURNING id, principal_id, challenge_hash"
  ).bind(iso(now), challengeId, iso(now), purpose).first();
}

// Called only after passkey assertion verification succeeds (Milestone 2).
export async function issueOneTimeCode(db, { challengeId, credentialId, principalId }, now = Date.now()) {
  await ensureNativeAuthSchema(db);
  const code = randomToken(32);
  await db.prepare(
    "INSERT INTO native_auth_codes (code_hash, challenge_id, credential_id, principal_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(await sha256Hex(code), challengeId, credentialId, principalId, iso(now), iso(now + CODE_TTL_MS)).run();
  return { code, expiresAt: iso(now + CODE_TTL_MS) };
}

export async function exchangeCodeForToken(db, code, now = Date.now()) {
  const row = await consumeOneTimeCode(db, code, now);
  if (!row) return null;

  const token = BEARER_PREFIX + randomToken(32);
  const id = crypto.randomUUID();
  // A revocation can race code consumption. Check again in the insert itself.
  const inserted = await db.prepare(
    `INSERT INTO native_auth_sessions (id, token_hash, principal_id, credential_id, created_at, expires_at)
     SELECT ?, ?, principal_id, id, ?, ? FROM native_passkey_credentials
     WHERE id = ? AND principal_id = ? AND revoked_at IS NULL RETURNING id`
  ).bind(id, await sha256Hex(token), iso(now), iso(now + ACCESS_TOKEN_TTL_MS), row.credential_id, row.principal_id).first();
  if (!inserted) return null;
  return { accessToken: token, tokenType: "Bearer", expiresIn: ACCESS_TOKEN_TTL_MS / 1000, sessionId: id };
}

export function readBearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer (aegis_nat_[A-Za-z0-9_-]{20,128})$/.exec(header);
  return match ? match[1] : null;
}

export async function verifyBearerToken(db, token, now = Date.now()) {
  await ensureNativeAuthSchema(db);
  if (typeof token !== "string") return null;
  const row = await db.prepare(
    `SELECT s.id, s.principal_id, s.credential_id, s.expires_at FROM native_auth_sessions AS s
     JOIN native_passkey_credentials AS c ON c.id = s.credential_id AND c.principal_id = s.principal_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
       AND c.revoked_at IS NULL AND s.principal_id = ?`
  ).bind(await sha256Hex(token), iso(now), NATIVE_PRINCIPAL_ID).first();
  return row ? { sessionId: row.id, principalId: row.principal_id, credentialId: row.credential_id, expiresAt: row.expires_at } : null;
}

export async function revokeSession(db, token, now = Date.now()) {
  await ensureNativeAuthSchema(db);
  const row = await db.prepare(
    "UPDATE native_auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL RETURNING id"
  ).bind(iso(now), await sha256Hex(token)).first();
  return Boolean(row);
}

export async function loadActiveCredential(db, credentialId, principalId) {
  await ensureNativeAuthSchema(db);
  if (typeof credentialId !== "string" || credentialId.length > 256) return null;
  return db.prepare(
    "SELECT id, principal_id, public_key, sign_count FROM native_passkey_credentials WHERE id = ? AND principal_id = ? AND revoked_at IS NULL"
  ).bind(credentialId, principalId).first();
}

// Compare-and-set so a replayed assertion with the same counter cannot win twice.
export async function advanceSignCount(db, credentialId, previous, next) {
  await ensureNativeAuthSchema(db);
  const row = await db.prepare(
    "UPDATE native_passkey_credentials SET sign_count = ? WHERE id = ? AND sign_count = ? AND revoked_at IS NULL RETURNING id"
  ).bind(next, credentialId, previous).first();
  return Boolean(row);
}

export const MAX_ACTIVE_CREDENTIALS = 5;

export async function registerCredential(db, { credentialId, publicKey, label, signCount }, now = Date.now()) {
  await ensureNativeAuthSchema(db);
  const { results } = await db.prepare(
    "SELECT id FROM native_passkey_credentials WHERE principal_id = ? AND revoked_at IS NULL"
  ).bind(NATIVE_PRINCIPAL_ID).all();
  if (results.length >= MAX_ACTIVE_CREDENTIALS) return { ok: false, reason: "limit" };
  try {
    await db.prepare(
      "INSERT INTO native_passkey_credentials (id, principal_id, public_key, sign_count, label, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(credentialId, NATIVE_PRINCIPAL_ID, publicKey, signCount, label, iso(now)).run();
  } catch {
    return { ok: false, reason: "duplicate" };
  }
  return { ok: true };
}

// Both exchange paths must consume the same single-use code atomically.
export async function consumeOneTimeCode(db, code, now = Date.now()) {
  if (typeof code !== "string" || code.length < 16 || code.length > 256) return null;
  await ensureNativeAuthSchema(db);
  return db.prepare(
    `UPDATE native_auth_codes SET consumed_at = ?
     WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ? AND principal_id = ?
       AND EXISTS (SELECT 1 FROM native_passkey_credentials AS c
                   WHERE c.id = native_auth_codes.credential_id
                     AND c.principal_id = native_auth_codes.principal_id AND c.revoked_at IS NULL)
     RETURNING principal_id, credential_id`
  ).bind(iso(now), await sha256Hex(code), iso(now), NATIVE_PRINCIPAL_ID).first();
}
