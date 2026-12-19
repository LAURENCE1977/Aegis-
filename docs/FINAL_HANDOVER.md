# Project 2070 engineering handover

**Release status — blocked.** Local engineering evidence only. Real authentication, external execution, deployment and billing changes are not authorized by this document. The owner requested read-only discovery and offline progress. No new release, licence, device, financial or budget approval has been recorded.

## Verified revisions

- Web base `efe3511fc2045d999304f31aa8546105851ede15` on `feature/production-migrations`. GitHub reported successful [Node and local D1](https://github.com/LAURENCE1977/Aegis-/actions/runs/50516381562/job/155871728358), [OSV](https://github.com/LAURENCE1977/Aegis-/actions/runs/50516381892/job/155871729334) and [Pages](https://github.com/LAURENCE1977/Aegis-/runs/155871808318) checks. None of these checks cover the local branch.
- Local web code `ea5ef2c646637da23964588b382b95752fc71a7f` on `security/native-credential-binding`. This handover follows that revision. No remote CI was requested for the local commits.
- Sovereign Client upstream `44b58bd43cc15ba982ba213eb4d392f33b0bfe04` showed [three successful Dependabot checks](https://github.com/LAURENCE1977/aegis-sovereign-client/commit/44b58bd43cc15ba982ba213eb4d392f33b0bfe04/checks). The client verification used local `1b5d0936087fcc7447eebce3ba67ae346db9017e` in a temporary archive with previously installed dependencies. The client working tree was unchanged. Do not infer that the remote client contains this fix.

## Local verification

| Check | Observed result |
| --- | --- |
| Node 24, `node --test tests/*.test.mjs` | 71 passed, 0 failed, 0 skipped as reported by the file-level runner |
| `node --test --test-isolation=none tests/{native-auth*,auth,identity,ask-security,security-*,capability*,sentinel*,secret-vault,membrane}.test.mjs` | 219 individual cases passed, 0 failed, 0 skipped |
| `node --test --test-isolation=none tests/native-auth*.test.mjs` | 31 passed after regression tests reproduced unintended acceptance and an unhandled storage error |
| `node tests/offline-boundaries.test.mjs` | 9 passed, 0 failed |
| Client `npm test` and `npm run build` | 26 passed, 0 failed. TypeScript and Vite succeeded |
| Changed JS syntax and whitespace | node --check and git diff --check passed. Limited key-pattern scan found no matches. No standalone web lint or type configuration found |
| Rollback rehearsal | Reversed the web diff in a temporary Git index. Tree matched the exact web base. No live database, queue, account or deployed artifact was changed |

Suites overlap. The browser and device checks exercise local logic only. Rust, native packages, handset, live browser isolation, deployed D1, production restore and billing controls remain unverified.

## Phase evidence and next actions

1. **Pending inventory.** [Reconciliation](RECONCILIATION_REPORT.md) preserves the original evidence from `f196fb61d605fe246c47827c7958f86b943b9a9e`. Cloudflare account discovery returned HTTP 403. Check the five resource bindings against a redacted export and compare with the December 16 PDF before certifying alignment.
2. **In development.** [Native boundary](NATIVE_CREDENTIAL_BOUNDARY.md) adds active-passkey checks at consumption, session creation and bearer validation. Browser signals prevent native exchange but cannot authenticate a native host. Bind challenges and codes to the intended client and purpose, verify OS custody and server revocation on hardware, and review the bootstrap schema path before sign-in. Keep the client disconnected.
3. **Locally tested.** Existing memory and project tests ran against local fixtures. Added principal and tenant filtering, unknown sensitivity rejection and escaped-text budget handling. Verify database isolation, append-only histories, deletion and restore on an authorized staging copy.
4. **In development.** `planFreeRoute` requires quota input and explicit zero prices. It is a planner only. It does not meter runtime requests. Verify quota freshness and atomic reservations before connecting any additional provider. Existing Workers AI, Anthropic and Qwen adapters were exercised with tests only. OpenAI-compatible, OpenRouter, Gemini and local adapters remain pending. Never infer free usage from missing prices.
5. **In development.** The web Sentinel paths use server-controlled `AEGIS_SENTINEL_STATE`. Unset uses IDLE with normal policy checks. ANALYZING, ALERT, LOCKDOWN and invalid values deny before consumption. Confirm worker composition, trusted state transitions and live audit delivery before enabling actions.
6. **Locally tested.** Runtime and agent group passed 53 cases using fixtures. Verify separate worker bindings, cron recovery, leases, duplicate delivery, approval fencing and dead-letter handling in an isolated account before promotion.
7. **In development.** The Forge review path holds known AGPL and named restricted sources for separate review. Name matching cannot establish licence rights. Require human provenance, dependency and branding review, including forks. No reference code was imported.
8. **Offline contracts.** Browser plans carry per-session partitions, a fixed destination policy, redacted event history and takeover. Inventory entries expire and can be revoked. They do not authenticate devices. Require a sandboxed worker, network egress enforcement and native proof of pairing before connecting anything.
9. **Offline contracts.** Synthetic voice planning defaults to text, declares AI identity and retains no history. Microphone access stays off. Real audio, accessibility and spatial device tests remain pending.
10. **Offline contracts.** Division plans require distinct consent and cannot execute. No health, home, financial or creative service is connected. Implement reviewed adapters and require separate human approval for each financial action.
11. **Offline contracts.** Foreground selection uses trusted observations under 30 seconds old, normal thermal state, at least 30 percent battery and 1024 MiB available memory. These provisional test thresholds need device calibration. No background wake or durable handover was performed.
12. **Offline contracts.** Local lifecycle tests cover job isolation, pause, resume and revision rollback. No Android build exists here. Verify an isolated network-free manifest, LiteRT-LM, SQLCipher and hardware Keystore on the target handset. Hybrid sync requires separate approval.
13. **Offline contracts.** The operations projection rejects stale or duplicate samples. It has no authority to execute. Connect trusted live evidence and verify the Control Centre and Operations Centre views before advertising availability.
14. **Blocked for release.** Run CI on the reviewed changes, complete dependency and secret scanning, native builds and live rollback rehearsals, and log owner decisions before promotion. The £0 production ceiling remains unverified. No paid provider calls, upgrades or spending changes were made.

## Custody and recovery

ODIN 0018 remains under Terminal Specification Hold and Zero-Execution Protocol. PRs 209 and 210 remain quarantined. Treat PR 211 as draft pending owner approval. Do not use these items for recovery. Preserve the original web and client snapshots. For a regression, isolate the affected entry point, revert only the reviewed code commits on a recovery branch, rerun the checks above and keep authentication disabled. A source rollback alone cannot restore credentials or external state.
