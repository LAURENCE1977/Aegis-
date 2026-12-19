import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../functions/lib/memory-substrate.mjs';

function searchFixture() {
  const reads = [];
  const repository = createMemoryRepository({
    prepare() {
      return {
        bind(...values) {
          reads.push(values);
          return { async all() { return { results: [] }; } };
        },
      };
    },
  });
  const search = query => repository.search({
    ownerId: 'owner-1', principalId: 'principal-1', tenantId: 'tenant-1', query,
  });
  return { reads, search };
}

test('memory repository skips blank and punctuation-only searches without reading records', async () => {
  const { reads, search } = searchFixture();
  for (const query of ['', '  ', '...?!']) {
    assert.deepEqual(await search(query), []);
  }
  assert.equal(reads.length, 0);
});

test('memory repository accepts 200 characters and skips the read at 201', async () => {
  const { reads, search } = searchFixture();
  const term = 'a'.repeat(200);
  await search(term);
  assert.equal(reads.length, 1);
  assert.ok(reads[0].includes('%' + term + '%'));
  assert.deepEqual(await search(term + 'b'), []);
  assert.equal(reads.length, 1);
});

test('memory repository binds repeated mixed-case terms only once', async () => {
  const { reads, search } = searchFixture();
  await search('Ocean, OCEAN! reef-42 reef');
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0].filter(value => String(value).startsWith('%')).sort(),
    ['%42%', '%ocean%', '%reef%']);
});
