# Native credential boundary

The native token route rejects browser metadata, cookies and existing authorization before reading the code. Absence of these headers is not proof of native origin. A reviewed native broker and a code bound to its intended client and exchange purpose are still required before enabling real client login.

Both exchange paths check the active credential and native owner in the single-use update and again in the session insert. Revocation during exchange costs the code and issues no session. Subsequent bearer checks join the original credential. Existing browser cookie sessions retain their separate revocation lifecycle. These checks add no new service, schema, or paid provider. Database read cost at production scale is unverified.

Run `node --test --test-isolation=none tests/native-auth*.test.mjs` under Node 24. In-memory tests cover expiry, replay, revoked and rebound credentials, revocation during exchange, storage failure and browser isolation. Keep real authentication disabled. If rollback is needed, disable exchange traffic before restoring the previous build, invalidate issued sessions and verify revocation before reopening. Do not restore a stale credential database.
