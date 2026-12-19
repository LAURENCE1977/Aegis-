import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../functions/lib/memory-substrate.mjs';

test('export rejects invalid memory and event limits before preparing a read', async () => {
  const scope = { ownerId: 'owner-1', principalId: 'principal-1', tenantId: 'tenant-1' };
  const repository = createMemoryRepository({
    prepare() { assert.fail('Invalid limits must prevent storage access'); },
  });
  for (const [field, max] of [['memoryLimit', 1000], ['eventLimit', 5000]]) {
    for (const value of [0, -1, 1.5, '1', max + 1]) {
      await assert.rejects(
        repository.exportAll({ ...scope, [field]: value }),
        { name: 'TypeError', message: 'Invalid memory export limits' },
        field + '=' + value,
      );
    }
  }
});
