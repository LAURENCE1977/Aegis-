import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../functions/lib/memory-substrate.mjs';

const timestamp = '2025-01-01T00:00:00.000Z';
const memory = {
  owner_id: 'owner-1', principal_id: 'principal-1', tenant_id: 'tenant-1', project_id: null,
  kind: 'fact', content: 'Sample record', tags_json: '[]', confidence: 1,
  sensitivity: 'private', status: 'accepted', expires_at: null,
  source_type: 'user-stated', source_url: 'https://example.org/record',
  source_attribution: 'Test', source_observed_at: timestamp,
  created_at: timestamp, updated_at: timestamp,
};

test('export reports overflow in either collection and omits the extra row', async () => {
  for (const [memoryCount, eventCount, truncated] of [[1, 2, false], [2, 2, true], [1, 3, true]]) {
    const repository = createMemoryRepository({
      prepare(sql) {
        const events = sql.includes('FROM aegis_memory_events');
        const count = events ? eventCount : memoryCount;
        return {
          bind(...values) {
            const length = Math.min(count, values.at(-1));
            const results = Array.from({ length }, (_, i) => events
              ? { id: 'event-' + i, memory_id: 'memory-0' }
              : { ...memory, id: 'memory-' + i });
            return { async all() { return { results }; } };
          },
        };
      },
    });
    const result = await repository.exportAll({
      ownerId: 'owner-1', principalId: 'principal-1', tenantId: 'tenant-1',
      memoryLimit: 1, eventLimit: 2,
    });
    assert.equal(result.truncated, truncated);
    assert.deepEqual(result.memories.map(row => row.id), ['memory-0']);
    assert.deepEqual(result.events.map(row => row.id), ['event-0', 'event-1']);
  }
});
