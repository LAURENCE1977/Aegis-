import test from 'node:test';
import assert from 'node:assert/strict';
import { tenantD1, sessionCookie } from './helpers/tenant-d1.mjs';
import { onRequestPost } from '../functions/api/memories.js';
import { onRequestDelete, onRequestPatch } from '../functions/api/memories/[id].js';

const secret = 'memory-purge-test-session-secret-with-enough-entropy';
const env = { AEGIS_PASSWORD: 'test-password-long-enough', AEGIS_SESSION_SECRET: secret };

function d1() {
  return tenantD1({ extra: [['memory', ['0004_purge_keeps_audit.sql']]] });
}

async function request(db, path, method, body) {
  const cookie = await sessionCookie(db, secret);
  return new Request('https://aegis.example' + path, {
    method,
    headers: {
      Cookie: cookie,
      Origin: 'https://aegis.example',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

test('permanently deleting a global memory removes it and keeps its audit events', async () => {
  const db = d1();
  const created = await onRequestPost({
    request: await request(db, '/api/memories', 'POST', {
      kind: 'preference',
      content: 'Prefer concise storytelling.',
      source: { type: 'user-stated', url: 'https://aegis.example/c/1', attribution: 'Owner' },
      confidence: 1,
      sensitivity: 'private',
      tags: [],
    }),
    env: { ...env, AEGIS_DB: db },
  });
  assert.equal(created.status, 201);
  const { memory } = await created.json();

  // Same payloads the Memory tab sends: projectId is null for global memories.
  const approved = await onRequestPatch({
    request: await request(db, '/api/memories/' + memory.id, 'PATCH', { status: 'accepted', projectId: null }),
    env: { ...env, AEGIS_DB: db },
    params: { id: memory.id },
  });
  assert.equal(approved.status, 200);

  const deleted = await onRequestDelete({
    request: await request(db, '/api/memories/' + memory.id, 'DELETE', { confirm: true, projectId: null }),
    env: { ...env, AEGIS_DB: db },
    params: { id: memory.id },
  });
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).purged, true);

  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM aegis_memories').get().c, 0);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM aegis_memory_events WHERE memory_id = ?').get(memory.id).c, 2);
  assert.throws(() => db.sqlite.exec('DELETE FROM aegis_memory_events'), /append-only/);
});
