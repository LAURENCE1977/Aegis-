import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ROOT_PRINCIPAL_ID, ROOT_TENANT_ID, createRevocableSessionToken } from '../../functions/lib/auth.mjs';

const root = new URL('../../migrations/', import.meta.url);

function apply(sqlite, directory, only) {
  const dir = new URL(directory + '/', root);
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.sql') || (only && !only.includes(file))) continue;
    sqlite.exec(readFileSync(new URL(file, dir), 'utf8'));
  }
}

// In-memory D1 stand-in with the real production schema, which seeds the root principal,
// the root tenant and an active owner membership.
export function tenantD1({ extra = [] } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  apply(sqlite, 'production');
  for (const [directory, files] of extra) apply(sqlite, directory, files);
  const statement = sql => ({
    values: [],
    bind(...values) { this.values = values; return this; },
    async run() {
      const result = sqlite.prepare(sql).run(...this.values);
      return { meta: { changes: Number(result.changes) } };
    },
    async first() { return sqlite.prepare(sql).get(...this.values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...this.values) }; },
  });
  return {
    sqlite,
    prepare: statement,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const item of statements) out.push(await item.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

// Creates a real, revocable D1 session row for the root owner and returns its Cookie header value.
export async function sessionCookie(db, secret, { principalId = ROOT_PRINCIPAL_ID, tenantId = ROOT_TENANT_ID, role = 'owner' } = {}) {
  const { token, sessionId, expiresAt } = await createRevocableSessionToken(secret);
  db.sqlite.prepare(
    'INSERT INTO auth_sessions (session_id, created_at, expires_at, revoked_at, principal_id, tenant_id, roles_json) VALUES (?, ?, ?, NULL, ?, ?, ?)'
  ).run(sessionId, new Date().toISOString(), expiresAt, principalId, tenantId, JSON.stringify([role]));
  return '__Host-aegis_session=' + token;
}
