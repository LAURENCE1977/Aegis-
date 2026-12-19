import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  createChallenge, consumeChallenge, issueOneTimeCode, exchangeCodeForToken,
  verifyBearerToken, revokeSession, readBearerToken, sha256Hex,
  NATIVE_PRINCIPAL_ID, ACCESS_TOKEN_TTL_MS, CODE_TTL_MS, CHALLENGE_TTL_MS,
} from '../functions/lib/native-auth.mjs';
import { onRequestPost as challengesPost } from '../functions/api/native-auth/challenges.js';
import { isAuthorized } from '../functions/lib/auth.mjs';

function d1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const f of ['0001_native_auth.sql', '0002_challenge_purpose.sql']) sqlite.exec(readFileSync(new URL('../migrations/native-auth/' + f, import.meta.url), 'utf8'));
  sqlite.exec("INSERT INTO native_passkey_credentials (id, principal_id, public_key, label, created_at) VALUES ('cred-1','owner','pk','Laptop','2026-01-01T00:00:00.000Z'), ('cred-2','owner','pk','Old','2026-01-01T00:00:00.000Z')");
  sqlite.exec("UPDATE native_passkey_credentials SET revoked_at = '2026-01-02T00:00:00.000Z' WHERE id = 'cred-2'");
  return {
    sqlite,
    prepare(sql) {
      return {
        values: [],
        bind(...v) { this.values = v; return this; },
        async run() { sqlite.prepare(sql).run(...this.values); return {}; },
        async first() { return sqlite.prepare(sql).get(...this.values) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...this.values) }; },
      };
    },
  };
}

const now = 1_800_000_000_000;

test('challenge endpoint returns server-derived challenge and ignores client principal', async () => {
  const db = d1();
  const res = await challengesPost({
    request: new Request('https://x/api/native-auth/challenges', { method: 'POST', body: JSON.stringify({ principalId: 'attacker' }) }),
    env: { AEGIS_DB: db },
  });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(body.allowCredentials, ['cred-1']);
  const row = db.sqlite.prepare('SELECT * FROM native_auth_challenges WHERE id = ?').get(body.challengeId);
  assert.equal(row.principal_id, NATIVE_PRINCIPAL_ID);
  assert.equal(row.challenge_hash, await sha256Hex(body.challenge));
  assert.notEqual(row.challenge_hash, body.challenge);
});

test('challenge endpoint reports missing storage', async () => {
  const res = await challengesPost({ request: new Request('https://x', { method: 'POST' }), env: {} });
  assert.equal(res.status, 503);
});

test('challenges are single-use and expire', async () => {
  const db = d1();
  const a = await createChallenge(db, now);
  assert.ok(await consumeChallenge(db, a.challengeId, now + 1000));
  assert.equal(await consumeChallenge(db, a.challengeId, now + 2000), null);
  const b = await createChallenge(db, now);
  assert.equal(await consumeChallenge(db, b.challengeId, now + CHALLENGE_TTL_MS), null);
});

test('one-time code exchanges once for a short-lived hashed bearer session', async () => {
  const db = d1();
  const ch = await createChallenge(db, now);
  const row = await consumeChallenge(db, ch.challengeId, now);
  const { code } = await issueOneTimeCode(db, { challengeId: ch.challengeId, credentialId: 'cred-1', principalId: row.principal_id }, now);
  const session = await exchangeCodeForToken(db, code, now + 1000);
  assert.equal(session.expiresIn, ACCESS_TOKEN_TTL_MS / 1000);
  assert.ok(session.expiresIn >= 300 && session.expiresIn <= 600);
  assert.equal(await exchangeCodeForToken(db, code, now + 2000), null);
  const stored = db.sqlite.prepare('SELECT token_hash FROM native_auth_sessions').get();
  assert.notEqual(stored.token_hash, session.accessToken);
  const verified = await verifyBearerToken(db, session.accessToken, now + 5000);
  assert.equal(verified.principalId, 'owner');
  assert.equal(await verifyBearerToken(db, session.accessToken, now + 1000 + ACCESS_TOKEN_TTL_MS), null);
});

test('expired one-time codes are rejected', async () => {
  const db = d1();
  const ch = await createChallenge(db, now);
  const { code } = await issueOneTimeCode(db, { challengeId: ch.challengeId, credentialId: 'cred-1', principalId: 'owner' }, now);
  assert.equal(await exchangeCodeForToken(db, code, now + CODE_TTL_MS), null);
});

test('revocation invalidates the bearer token server-side', async () => {
  const db = d1();
  const ch = await createChallenge(db, now);
  const { code } = await issueOneTimeCode(db, { challengeId: ch.challengeId, credentialId: 'cred-1', principalId: 'owner' }, now);
  const { accessToken } = await exchangeCodeForToken(db, code, now);
  assert.equal(await revokeSession(db, accessToken, now + 10), true);
  assert.equal(await verifyBearerToken(db, accessToken, now + 20), null);
  assert.equal(await revokeSession(db, accessToken, now + 30), false);
});

test('bearer tokens are not accepted as browser sessions and parse strictly', async () => {
  const token = 'aegis_nat_' + 'A'.repeat(43);
  const request = new Request('https://x', { headers: { Authorization: 'Bearer ' + token, Cookie: '__Host-aegis_session=' + token } });
  assert.equal(readBearerToken(request), token);
  assert.equal(await isAuthorized(request, { AEGIS_PASSWORD: 'x'.repeat(12), AEGIS_SESSION_SECRET: 's'.repeat(32) }), false);
  assert.equal(readBearerToken(new Request('https://x', { headers: { Authorization: 'Bearer other' } })), null);
});

import { ensureNativeAuthSchema } from '../functions/lib/native-auth.mjs';

function rawD1(sqlite) {
  return {
    prepare(sql) {
      return {
        values: [],
        bind(...v) { this.values = v; return this; },
        async run() { sqlite.prepare(sql).run(...this.values); return {}; },
        async first() { return sqlite.prepare(sql).get(...this.values) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...this.values) }; },
      };
    },
  };
}

test('schema is created automatically on an empty database and matches the migrations', async () => {
  const fresh = new DatabaseSync(':memory:');
  const db = rawD1(fresh);
  const challenge = await createChallenge(db, now, 'register');
  assert.ok(await consumeChallenge(db, challenge.challengeId, now, 'register'));
  const migrated = new DatabaseSync(':memory:');
  for (const f of ['0001_native_auth.sql', '0002_challenge_purpose.sql']) migrated.exec(readFileSync(new URL('../migrations/native-auth/' + f, import.meta.url), 'utf8'));
  const cols = sqlite => sqlite.prepare("SELECT group_concat(name) c FROM pragma_table_info('native_auth_challenges')").get().c;
  assert.equal(cols(fresh), cols(migrated));
});

test('a database with only migration 0001 is upgraded in place and re-running is harmless', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/native-auth/0001_native_auth.sql', import.meta.url), 'utf8'));
  const db = rawD1(sqlite);
  await ensureNativeAuthSchema(db);
  await ensureNativeAuthSchema(db);
  assert.ok(sqlite.prepare("SELECT 1 FROM pragma_table_info('native_auth_challenges') WHERE name = 'purpose'").get());
});

test('bearer verification requires the original passkey to remain active and bound', async () => {
  for (const change of ["revoked_at = CURRENT_TIMESTAMP", "principal_id = 'other'"]) {
    const db = d1();
    const ch = await createChallenge(db, now);
    await consumeChallenge(db, ch.challengeId, now);
    const { code } = await issueOneTimeCode(db, {
      challengeId: ch.challengeId, credentialId: 'cred-1', principalId: 'owner',
    }, now);
    const { accessToken } = await exchangeCodeForToken(db, code, now);
    assert.ok(await verifyBearerToken(db, accessToken, now));
    db.sqlite.exec("UPDATE native_passkey_credentials SET " + change + " WHERE id = 'cred-1'");
    assert.equal(await verifyBearerToken(db, accessToken, now + 1), null);
  }
});
