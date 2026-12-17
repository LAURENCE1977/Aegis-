import test from 'node:test';
import assert from 'node:assert/strict';
import { tenantD1, sessionCookie } from './helpers/tenant-d1.mjs';
import { authorizeOwner, authorizePrincipal, isOwnerWriteRequest, nativePrincipalFor } from '../functions/lib/owner-api.mjs';
import { isAuthorized } from '../functions/lib/auth.mjs';
import { createChallenge, consumeChallenge, issueOneTimeCode, exchangeCodeForToken, revokeSession, ACCESS_TOKEN_TTL_MS } from '../functions/lib/native-auth.mjs';
import { onRequestPost as regChallengePost } from '../functions/api/native-auth/passkeys/challenges.js';
import { onRequestPost as regPost } from '../functions/api/native-auth/passkeys.js';
import { onRequestPost as verifyPost } from '../functions/api/native-auth/challenges/[challengeId]/verify.js';
import { onRequestPost as grantsPost } from '../functions/api/grants.js';

const b64u = bytes => Buffer.from(bytes).toString('base64url');
const ORIGIN = 'aegis-native://app';
const RP = 'aegis.example';
const SECRET = 's'.repeat(40);

const db = () => tenantD1({ extra: [['native-auth']] });

async function bearerFor(d) {
  d.sqlite.exec("INSERT OR IGNORE INTO native_passkey_credentials (id, principal_id, public_key, label, created_at) VALUES ('cred-1','owner','pk','L','2026-01-01T00:00:00.000Z')");
  const ch = await createChallenge(d);
  await consumeChallenge(d, ch.challengeId);
  const { code } = await issueOneTimeCode(d, { challengeId: ch.challengeId, credentialId: 'cred-1', principalId: 'owner' });
  return exchangeCodeForToken(d, code);
}

const envFor = d => ({ AEGIS_DB: d, AEGIS_PASSWORD: 'p'.repeat(14), AEGIS_SESSION_SECRET: SECRET, AEGIS_WEBAUTHN_RP_ID: RP, AEGIS_WEBAUTHN_ORIGINS: ORIGIN });
const req = (headers = {}, method = 'POST') => new Request('https://aegis.test/api/x', { method, headers });

test('valid bearer is authorised with a server-derived principal; no CSRF origin needed', async () => {
  const d = db();
  const { accessToken } = await bearerFor(d);
  const request = req({ Authorization: 'Bearer ' + accessToken });
  assert.equal(await authorizeOwner(request, envFor(d)), null);
  assert.equal(nativePrincipalFor(request), 'usr-root');
  assert.equal(isOwnerWriteRequest(request), true);
  assert.equal(isOwnerWriteRequest(req()), false);
});

test('revoked, expired, unknown and malformed bearers get 401 even with a valid cookie', async () => {
  const d = db();
  const env = envFor(d);
  const cookie = await sessionCookie(d, SECRET);
  const { accessToken } = await bearerFor(d);
  await revokeSession(d, accessToken);
  for (const token of [accessToken, 'aegis_nat_' + 'Z'.repeat(43)]) {
    const res = await authorizeOwner(req({ Authorization: 'Bearer ' + token, Cookie: cookie }), env);
    assert.equal(res.status, 401);
  }
  const fresh = (await bearerFor(d)).accessToken;
  d.sqlite.exec("UPDATE native_auth_sessions SET expires_at = '2000-01-01T00:00:00.000Z'");
  assert.equal((await authorizeOwner(req({ Authorization: 'Bearer ' + fresh }), env)).status, 401);
  assert.ok(ACCESS_TOKEN_TTL_MS <= 600000);
});

test('cookie auth still works and rejects bearer tokens placed in the cookie', async () => {
  const d = db();
  const env = envFor(d);
  const cookie = await sessionCookie(d, SECRET);
  assert.equal(await authorizeOwner(req({ Cookie: cookie }), env), null);
  assert.equal(nativePrincipalFor(req({ Cookie: cookie })), null);
  const { accessToken } = await bearerFor(d);
  assert.equal(await isAuthorized(req({ Cookie: '__Host-aegis_session=' + accessToken }), env), false);
  assert.equal((await authorizeOwner(req({ Cookie: '__Host-aegis_session=' + accessToken }), env)).status, 401);
});

test('a bearer-authorised owner route works without Origin, but a forged header does not bypass CSRF', async () => {
  const d = db();
  const env = envFor(d);
  const forged = await grantsPost({ request: new Request('https://aegis.test/api/grants', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer aegis_nat_' + 'Z'.repeat(43) }, body: '{}' }), env });
  assert.equal(forged.status, 401);
  const noOriginCookie = await grantsPost({ request: new Request('https://aegis.test/api/grants', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: await sessionCookie(d, SECRET) }, body: '{}' }), env });
  assert.equal(noOriginCookie.status, 403);
});

async function keypair() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pair, spki: b64u(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))) };
}
async function proof(pair, challenge, counter = 1) {
  const cd = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN }));
  const rp = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(RP)));
  const ad = new Uint8Array(37); ad.set(rp); ad[32] = 0x05; new DataView(ad.buffer).setUint32(33, counter);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', cd));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new Uint8Array([...ad, ...h])));
  return { challenge, clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig) };
}
const jsonReq = (body, headers) => new Request('https://aegis.test/api/native-auth/passkeys', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('passkey registration needs a cookie session + origin, then the registered key can authenticate', async () => {
  const d = db();
  const env = envFor(d);
  const cookie = { Cookie: await sessionCookie(d, SECRET), Origin: 'https://aegis.test' };
  const { accessToken } = await bearerFor(d);

  assert.equal((await regChallengePost({ request: req({ Origin: 'https://aegis.test' }), env })).status, 401);
  assert.equal((await regChallengePost({ request: req({ Cookie: cookie.Cookie }), env })).status, 403);
  assert.equal((await regChallengePost({ request: req({ Authorization: 'Bearer ' + accessToken, Origin: 'https://aegis.test' }), env })).status, 401);

  const ch = await (await regChallengePost({ request: req(cookie), env })).json();
  const { pair, spki } = await keypair();
  const body = { challengeId: ch.challengeId, credentialId: 'new-credential-id-0001', publicKey: spki, label: 'Desktop', assertion: await proof(pair, ch.challenge) };

  assert.equal((await regPost({ request: jsonReq({ ...body, principalId: 'x' }, cookie), env })).status, 400);
  assert.equal((await regPost({ request: jsonReq(body, { Origin: 'https://aegis.test' }), env })).status, 401);
  const wrong = await keypair();
  assert.equal((await regPost({ request: jsonReq({ ...body, publicKey: wrong.spki }, cookie), env })).status, 401); // burns challenge

  const ch2 = await (await regChallengePost({ request: req(cookie), env })).json();
  const ok = { ...body, challengeId: ch2.challengeId, assertion: await proof(pair, ch2.challenge) };
  assert.equal((await regPost({ request: jsonReq(ok, cookie), env })).status, 201);
  assert.equal((await regPost({ request: jsonReq(ok, cookie), env })).status, 401); // replay
  const stored = d.sqlite.prepare("SELECT principal_id, sign_count FROM native_passkey_credentials WHERE id = 'new-credential-id-0001'").get();
  assert.deepEqual({ ...stored }, { principal_id: 'owner', sign_count: 1 });

  // registration challenges cannot be used for login, and the new key can log in
  const reg3 = await (await regChallengePost({ request: req(cookie), env })).json();
  const asLogin = await verifyPost({ request: jsonReq({ credentialId: 'new-credential-id-0001', assertion: await proof(pair, reg3.challenge, 2) }, {}), env, params: { challengeId: reg3.challengeId } });
  assert.equal(asLogin.status, 401);
  const login = await createChallenge(d);
  const res = await verifyPost({ request: jsonReq({ credentialId: 'new-credential-id-0001', assertion: await proof(pair, login.challenge, 2) }, {}), env, params: { challengeId: login.challengeId } });
  assert.equal(res.status, 200);
});

test('registration enforces the credential limit and rejects duplicate ids', async () => {
  const d = db();
  const env = envFor(d);
  const cookie = { Cookie: await sessionCookie(d, SECRET), Origin: 'https://aegis.test' };
  const register = async id => {
    const ch = await (await regChallengePost({ request: req(cookie), env })).json();
    const { pair, spki } = await keypair();
    return (await regPost({ request: jsonReq({ challengeId: ch.challengeId, credentialId: id, publicKey: spki, label: 'k', assertion: await proof(pair, ch.challenge) }, cookie), env })).status;
  };
  assert.equal(await register('dup-credential-id-0001'), 201);
  assert.equal(await register('dup-credential-id-0001'), 409);
  for (let i = 2; i <= 5; i += 1) assert.equal(await register('credential-id-number-000' + i), 201);
  assert.equal(await register('credential-id-number-0006'), 409);
});

import { onRequestGet as memoryGet, onRequestPost as memoryPost } from '../functions/api/memory.js';
import { onRequestGet as skillsGet } from '../functions/api/skills.js';
import { onRequestPost as askPost } from '../functions/api/ask.js';

class KV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async delete(key) { this.map.delete(key); }
}

test('legacy direct-auth routes accept a native bearer without cookie or Origin, and reject bad tokens', async () => {
  const d = db();
  const env = { ...envFor(d), MEMORY: new KV() };
  const { accessToken } = await bearerFor(d);
  const auth = { Authorization: 'Bearer ' + accessToken };

  assert.equal((await skillsGet({ request: req(auth, 'GET'), env })).status, 200);
  const write = await memoryPost({ request: new Request('https://aegis.test/api/memory', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'hi' }) }), env });
  assert.notEqual(write.status, 401);
  assert.notEqual(write.status, 403);
  const ask = await askPost({ request: new Request('https://aegis.test/api/ask', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}' }), env });
  assert.notEqual(ask.status, 401);
  assert.notEqual(ask.status, 403);

  await revokeSession(d, accessToken);
  for (const route of [
    () => skillsGet({ request: req(auth, 'GET'), env }),
    () => memoryGet({ request: req(auth, 'GET'), env }),
    () => askPost({ request: new Request('https://aegis.test/api/ask', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}' }), env }),
  ]) assert.equal((await route()).status, 401);
  assert.equal((await skillsGet({ request: req({ Authorization: 'Bearer aegis_nat_' + 'Q'.repeat(43) }, 'GET'), env })).status, 401);
});

test('cookie sessions still need same-origin on writes and cannot be replaced by a forged bearer header', async () => {
  const d = db();
  const env = { ...envFor(d), MEMORY: new KV() };
  const cookie = { Cookie: await sessionCookie(d, SECRET) };
  const noOrigin = await memoryPost({ request: new Request('https://aegis.test/api/memory', { method: 'POST', headers: { ...cookie, 'Content-Type': 'application/json' }, body: '{"note":"x"}' }), env });
  assert.equal(noOrigin.status, 403);
  const forged = await memoryPost({ request: new Request('https://aegis.test/api/memory', { method: 'POST', headers: { ...cookie, Authorization: 'Bearer aegis_nat_' + 'Q'.repeat(43), 'Content-Type': 'application/json' }, body: '{"note":"x"}' }), env });
  assert.equal(forged.status, 401);
});

const addTenant = (d, id, status = 'active') => {
  d.sqlite.prepare("INSERT INTO aegis_tenants (id, name, status, created_at) VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z')").run(id, id, status);
  d.sqlite.prepare("INSERT INTO aegis_tenant_memberships (principal_id, tenant_id, role, status, created_at, updated_at) VALUES ('usr-root', ?, 'member', 'active', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')").run(id);
};

test('bearer principal carries a server-resolved tenant and role, never client supplied identity', async () => {
  const d = db();
  const { accessToken } = await bearerFor(d);
  const auth = await authorizePrincipal(req({ Authorization: 'Bearer ' + accessToken, 'X-Aegis-Principal': 'attacker' }), envFor(d));
  assert.equal(auth.response, undefined);
  assert.equal(auth.principal.principalId, 'usr-root');
  assert.equal(auth.principal.tenantId, 'org-root');
  assert.deepEqual([...auth.principal.roles], ['owner']);
});

test('bearer requests fail closed when the tenant is ambiguous, unknown or inactive', async () => {
  const d = db();
  const env = envFor(d);
  const { accessToken } = await bearerFor(d);
  const headers = extra => ({ Authorization: 'Bearer ' + accessToken, ...extra });
  addTenant(d, 'org-second');
  assert.equal((await authorizeOwner(req(headers()), env)).status, 401);
  assert.equal(await authorizeOwner(req(headers({ 'X-Aegis-Tenant': 'org-second' })), env), null);
  assert.equal((await authorizePrincipal(req(headers({ 'X-Aegis-Tenant': 'org-second' })), env)).principal.tenantId, 'org-second');
  assert.equal((await authorizeOwner(req(headers({ 'X-Aegis-Tenant': 'org-unknown' })), env)).status, 401);
  d.sqlite.exec("UPDATE aegis_tenants SET status = 'suspended' WHERE id = 'org-second'");
  assert.equal((await authorizeOwner(req(headers({ 'X-Aegis-Tenant': 'org-second' })), env)).status, 401);
  assert.equal(await authorizeOwner(req(headers()), env), null);
  d.sqlite.exec("UPDATE aegis_tenant_memberships SET status = 'suspended'");
  assert.equal((await authorizeOwner(req(headers()), env)).status, 401);
});
