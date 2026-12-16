import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createSessionToken } from '../functions/lib/auth.mjs';
import { onRequestPost } from '../functions/api/memories.js';
import { onRequestDelete, onRequestPatch } from '../functions/api/memories/[id].js';

const secret = 'memory-purge-test-session-secret-with-enough-entropy';
const env = { AEGIS_PASSWORD: 'test-password-long-enough', AEGIS_SESSION_SECRET: secret };

function d1() {
  const sqlite = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/memory/', import.meta.url);
  for (const f of readdirSync(dir).sort()) sqlite.exec(readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql) => ({
    values: [],
    bind(...v) { this.values = v; return this; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...this.values).changes) } }; },
    async first() { return sqlite.prepare(sql).get(...this.values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...this.values) }; },
  });
  return {
    sqlite,
    prepare: stmt,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

async function request(path, method, body) {
  const token = await createSessionToken(secret);
  return new Request('https://aegis.example' + path, {
    method,
    headers: {
      Cookie: '__Host-aegis_session=' + token,
      Origin: 'https://aegis.example',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

test('permanently deleting a global memory removes it and keeps its audit events', async () => {
  const db = d1();
  const created = await onRequestPost({
    request: await request('/api/memories', 'POST', {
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
    request: await request('/api/memories/' + memory.id, 'PATCH', { status: 'accepted', projectId: null }),
    env: { ...env, AEGIS_DB: db },
    params: { id: memory.id },
  });
  assert.equal(approved.status, 200);

  const deleted = await onRequestDelete({
    request: await request('/api/memories/' + memory.id, 'DELETE', { confirm: true, projectId: null }),
    env: { ...env, AEGIS_DB: db },
    params: { id: memory.id },
  });
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).purged, true);

  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM aegis_memories').get().c, 0);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM aegis_memory_events WHERE memory_id = ?').get(memory.id).c, 2);
  assert.throws(() => db.sqlite.exec('DELETE FROM aegis_memory_events'), /append-only/);
});
