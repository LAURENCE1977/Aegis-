# Memory repository search terms

For a valid search scope, `createMemoryRepository().search()` handles the query before it reads candidate records.

| Query | Repository behavior |
| --- | --- |
| Empty, whitespace only, or `...?!` | Returns an empty list without a database read. |
| 200 ASCII letters | Searches for the full term. |
| 201 ASCII letters | Returns an empty list without truncating the query or reading records. |
| `Ocean, OCEAN! reef-42 reef` | Searches once using three distinct terms, `ocean`, `reef`, and `42`. |

The length check uses JavaScript string length before tokenization. The HTTP endpoint handles its own input validation.

Run `node --test tests/memory-search-terms.test.mjs` to check these cases with an in-memory database stub.
