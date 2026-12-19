import test from 'node:test';
import assert from 'node:assert/strict';
import { tenantD1 } from './helpers/tenant-d1.mjs';
import { onRequestPost as challengesPost } from '../functions/api/native-auth/challenges.js';
import { onRequestPost as verifyPost } from '../functions/api/native-auth/challenges/[challengeId]/verify.js';
import { onRequestPost as tokenPost } from '../functions/api/native-auth/token.js';
import { onRequestPost as logoutPost } from '../functions/api/native-auth/logout.js';
import { verifyBearerToken } from '../functions/lib/native-auth.mjs';

const b64u = bytes => Buffer.from(bytes).toString('base64url');
const ORIGIN = 'aegis-native://app';
const RP = 'aegis.example';

// Convert WebCrypto raw r||s into the DER form real authenticators emit.
function rawToDer(raw) {
  const enc = part => {
    let i = 0; while (i < 31 && part[i] === 0) i += 1;
    let v = part.slice(i);
    if (v[0] & 0x80) v = Uint8Array.from([0, ...v]);
    return [0x02, v.length, ...v];
  };
  const body = [...enc(raw.slice(0, 32)), ...enc(raw.slice(32))];
  return Uint8Array.from([0x30, body.length, ...body]);
}

async function setup(signCount = 5) {
  const db = tenantD1({ extra: [['native-auth']] });
  const sqlite = db.sqlite;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  sqlite.prepare("INSERT INTO native_passkey_credentials (id, principal_id, public_key, sign_count, label, created_at) VALUES ('cred-1','owner',?,?,'Laptop','2026-01-01T00:00:00.000Z')").run(b64u(spki), signCount);
  const env = { AEGIS_DB: db, AEGIS_WEBAUTHN_RP_ID: RP, AEGIS_WEBAUTHN_ORIGINS: ORIGIN };
  return { sqlite, env, pair };
}

async function assertion(pair, challenge, { counter = 6, flags = 0x05, rp = RP, origin = ORIGIN, type = 'webauthn.get', corrupt = false } = {}) {
  const clientDataJSON = new TextEncoder().encode(JSON.stringify({ type, challenge, origin }));
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rp)));
  const authData = new Uint8Array(37);
  authData.set(rpHash); authData[32] = flags; new DataView(authData.buffer).setUint32(33, counter);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON));
  const signed = new Uint8Array([...authData, ...hash]);
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, signed));
  if (corrupt) raw[10] ^= 0xff;
  return {
    challenge, clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authData), signature: b64u(rawToDer(raw)),
  };
}

const post = (body, headers = {}) => new Request('https://x/api', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});

async function newChallenge(env) {
  return (await (await challengesPost({ request: post({}), env })).json());
}
const verify = (env, id, body) => verifyPost({ request: post(body), env, params: { challengeId: id } });

test('verify -> token -> logout full flow', async () => {
  const { env, sqlite, pair } = await setup();
  const ch = await newChallenge(env);
  const res = await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge) });
  assert.equal(res.status, 200);
  const { code } = await res.json();
  assert.equal(sqlite.prepare('SELECT sign_count FROM native_passkey_credentials').get().sign_count, 6);

  const tokenRes = await tokenPost({ request: post({ code }), env });
  assert.equal(tokenRes.status, 200);
  const tok = await tokenRes.json();
  assert.match(tok.accessToken, /^aegis_nat_/);
  assert.equal(tok.expiresIn, 600);
  assert.equal(tokenRes.headers.get('Set-Cookie'), null);
  assert.equal((await verifyBearerToken(env.AEGIS_DB, tok.accessToken)).principalId, 'owner');

  const out = await logoutPost({ request: new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer ' + tok.accessToken } }), env });
  assert.equal(out.status, 204);
  assert.equal(out.headers.get('Set-Cookie'), null);
  assert.equal(await verifyBearerToken(env.AEGIS_DB, tok.accessToken), null);
  const again = await logoutPost({ request: new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer ' + tok.accessToken } }), env });
  assert.equal(again.status, 204);
});

test('replayed, unknown and cross-challenge verification is rejected', async () => {
  const { env, pair } = await setup();
  const ch = await newChallenge(env);
  const good = await assertion(pair, ch.challenge);
  assert.equal((await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: good })).status, 200);
  assert.equal((await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: good })).status, 401);
  assert.equal((await verify(env, 'nope', { credentialId: 'cred-1', assertion: good })).status, 401);
  const other = await newChallenge(env);
  assert.equal((await verify(env, other.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge, { counter: 7 }) })).status, 401);
});

test('bad signature, counter, flags, rp and origin are rejected and burn the challenge', async () => {
  const cases = [{ corrupt: true }, { counter: 5 }, { counter: 1 }, { flags: 0x01 }, { rp: 'evil.example' }, { origin: 'https://evil.example' }, { type: 'webauthn.create' }];
  for (const opts of cases) {
    const { env, pair, sqlite } = await setup();
    const ch = await newChallenge(env);
    const res = await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge, opts) });
    assert.equal(res.status, 401, JSON.stringify(opts));
    assert.equal(sqlite.prepare('SELECT count(*) c FROM native_auth_codes').get().c, 0);
    assert.equal(sqlite.prepare('SELECT sign_count FROM native_passkey_credentials').get().sign_count, 5);
    assert.equal((await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge) })).status, 401);
  }
});

test('revoked credential, client principal and missing config are rejected', async () => {
  const { env, pair, sqlite } = await setup();
  let ch = await newChallenge(env);
  assert.equal((await verify(env, ch.challengeId, { credentialId: 'cred-1', principalId: 'attacker', assertion: await assertion(pair, ch.challenge) })).status, 400);
  sqlite.exec("UPDATE native_passkey_credentials SET revoked_at = '2026-01-02T00:00:00.000Z'");
  ch = await newChallenge(env);
  assert.equal((await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge) })).status, 401);
  assert.equal((await verify({ AEGIS_DB: env.AEGIS_DB }, ch.challengeId, { credentialId: 'cred-1', assertion: {} })).status, 503);
  assert.equal((await tokenPost({ request: post({ code: 'x'.repeat(20), principalId: 'a' }), env })).status, 400);
});

test('token endpoint rejects replayed, invalid and malformed codes; logout ignores garbage', async () => {
  const { env, pair } = await setup();
  const ch = await newChallenge(env);
  const { code } = await (await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge) })).json();
  assert.equal((await tokenPost({ request: post({ code }), env })).status, 200);
  assert.equal((await tokenPost({ request: post({ code }), env })).status, 401);
  assert.equal((await tokenPost({ request: post({ code: 'short' }), env })).status, 401);
  assert.equal((await tokenPost({ request: post({}), env })).status, 401);
  assert.equal((await logoutPost({ request: new Request('https://x', { method: 'POST' }), env })).status, 204);
});

import { onRequestPost as browserSessionPost } from '../functions/api/native-auth/browser-session.js';

test('browser-session trades a verified one-time code for a cookie once, same-origin only', async () => {
  const { env, pair } = await setup();
  env.AEGIS_PASSWORD = 'p'.repeat(14); env.AEGIS_SESSION_SECRET = 's'.repeat(40);
  const ch = await newChallenge(env);
  const { code } = await (await verify(env, ch.challengeId, { credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge) })).json();
  const call = (c, origin = 'https://x') => browserSessionPost({ request: post({ code: c }, origin ? { Origin: origin } : {}), env });
  assert.equal((await call(code, 'https://evil')).status, 403);
  const ok = await call(code);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('Set-Cookie'), /^__Host-aegis_session=/);
  assert.equal((await ok.json()).tenantId, 'org-root');
  assert.equal(env.AEGIS_DB.sqlite.prepare('SELECT principal_id, tenant_id FROM auth_sessions').get().principal_id, 'usr-root');
  assert.equal((await call(code)).status, 401);
});

async function verifiedCode(env, pair) {
  const ch = await newChallenge(env);
  const response = await verify(env, ch.challengeId, {
    credentialId: 'cred-1', assertion: await assertion(pair, ch.challenge),
  });
  assert.equal(response.status, 200);
  return (await response.json()).code;
}

test('native exchange rejects browser and mixed credentials before consuming the code', async () => {
  const { env, pair } = await setup();
  const code = await verifiedCode(env, pair);
  for (const headers of [
    { Origin: 'https://x' }, { Origin: 'null' }, { 'Sec-Fetch-Mode': 'cors' },
    { Cookie: 'example=1' }, { Authorization: 'Bearer invalid' },
  ]) {
    const response = await tokenPost({ request: post({ code }, headers), env });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.has('Set-Cookie'), false);
    assert.deepEqual(await response.json(), { error: 'Native exchange unavailable.' });
  }
  assert.equal((await tokenPost({ request: post({ code }), env })).status, 200);
});

test('revocation between verification and exchange blocks bearer and browser sessions', async () => {
  const { env, pair } = await setup();
  const code = await verifiedCode(env, pair);
  env.AEGIS_DB.sqlite.exec("UPDATE native_passkey_credentials SET revoked_at = CURRENT_TIMESTAMP");
  env.AEGIS_PASSWORD = 'p'.repeat(14);
  env.AEGIS_SESSION_SECRET = 's'.repeat(40);
  const browser = await browserSessionPost({ request: post({ code }, { Origin: 'https://x' }), env });
  assert.equal(browser.status, 401);
  assert.equal(browser.headers.has('Set-Cookie'), false);
  assert.equal((await tokenPost({ request: post({ code }), env })).status, 401);
  assert.equal(env.AEGIS_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM native_auth_sessions').get().n, 0);
});

for (const browser of [false, true]) {
  test('revocation during code consumption blocks ' + (browser ? 'cookie' : 'bearer') + ' creation', async () => {
    const { env, pair } = await setup();
    const code = await verifiedCode(env, pair);
    const { sqlite } = env.AEGIS_DB;
    sqlite.exec(`CREATE TRIGGER revoke_after_exchange AFTER UPDATE OF consumed_at ON native_auth_codes
      BEGIN UPDATE native_passkey_credentials SET revoked_at = CURRENT_TIMESTAMP WHERE id = NEW.credential_id; END`);
    env.AEGIS_PASSWORD = 'p'.repeat(14);
    env.AEGIS_SESSION_SECRET = 's'.repeat(40);
    const result = browser
      ? await browserSessionPost({ request: post({ code }, { Origin: 'https://x' }), env })
      : await tokenPost({ request: post({ code }), env });
    assert.equal(result.status, 401);
    assert.equal(result.headers.has('Set-Cookie'), false);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM native_auth_sessions').get().n, 0);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM auth_sessions').get().n, 0);
  });
}

test('native exchange returns a generic failure when storage is unavailable', async () => {
  const env = { AEGIS_DB: { prepare() { throw new Error('internal storage detail'); } } };
  const response = await tokenPost({ request: post({ code: 'x'.repeat(32) }), env });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Native exchange unavailable.' });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
