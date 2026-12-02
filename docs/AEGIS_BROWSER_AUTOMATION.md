# AEGIS Browser Automation Boundary

## Purpose

AEGIS may use a managed headless browser for authorised research, website inspection and approved workflows. The Cloudflare Pages application remains the command centre and policy authority; it is not the browser host.

**Preferred runtime: Cloudflare Browser Run**, called from a dedicated Cloudflare Worker through its Browser binding and the Cloudflare-compatible Playwright package `@cloudflare/playwright`. Browser Run provides managed browser sessions without adding a separately operated Docker/Chromium host. It is a replaceable runtime provider, not an AEGIS permission system.

Official references:
- Browser Run: https://developers.cloudflare.com/browser-run/
- Getting started: https://developers.cloudflare.com/browser-run/get-started/
- Playwright: https://developers.cloudflare.com/browser-run/playwright/
- Free-plan limits: https://developers.cloudflare.com/browser-run/faq/

## Current implementation status

The current AEGIS integration step is the deterministic policy module at `functions/lib/browser-policy.mjs`.

- Accepts only versioned, structured plans with a bounded list of typed actions.
- Requires a server-configured exact-host allowlist.
- Allows only HTTPS URLs on exact allowlisted hostnames.
- Rejects URL credentials, non-standard ports, query strings, fragments, local/IP hosts and lookalike subdomains.
- Separates read-only actions (`navigate`, `inspect`, `extract`, `scroll`) from actions requiring action-specific Sentinel approval.
- Rejects unknown action types, free-form prompt fields, unexpected properties and duplicate action IDs.
- Always returns `executionAllowed: false`. This module validates and classifies plans only; it does not issue grants and does not execute browser actions.

The Browser Run binding is not configured, no browser session is created by this policy module, and no browser execution is enabled by this change.

## Proposed Cloudflare service boundary

1. The AEGIS UI submits a structured task request to an authenticated AEGIS API.
2. AEGIS validates the task and creates a plan using the server-side browser host allowlist.
3. During the policy-only phase, the API returns the validated plan and classification; no browser is started.
4. Before any future execution, Sentinel must issue and consume a one-time approval/grant bound to the exact principal, task, action, target host, canonical input digest and expiry.
5. A dedicated Cloudflare Worker with a Browser Run binding revalidates the authorised plan and grant before opening a fresh browser context.
6. The Worker returns a bounded structured result and redacted evidence to the trusted AEGIS runtime, which records the append-only audit event and presents the result to the user.

The browser Worker must not create, approve, broaden or renew its own grants. Browser/model output is untrusted input, never authorisation. The AEGIS runtime remains the source of truth for job state, identity, policy, approvals and audit.

## Browser and network isolation requirements

Before enabling browser execution:

- Use a dedicated Cloudflare Worker with a Browser Run binding; do not run Chromium inside Cloudflare Pages Functions.
- Keep the Browser Run credential/binding server-side. Never expose account tokens, service credentials or raw browser connection details to the UI or model.
- Create a fresh browser context per task and close it on completion, failure, cancellation or timeout.
- Enforce the exact-host policy at runtime, not only during plan validation. Test top-level navigation, every redirect hop, popups, frames, iframes, subresources, WebSockets, downloads and service-worker activity.
- Reject loopback, private, link-local, unspecified and cloud-metadata destinations, including IPv4-mapped IPv6 and DNS resolution changes. A plan-time hostname check alone is not an egress boundary.
- Do not assume Browser Run automatically enforces AEGIS's destination allowlist. The Worker must apply and test the AEGIS policy at the browser-request boundary; any unsupported interception path must fail closed.
- Do not expose raw CDP or browser session URLs to clients. Live View or human takeover must be delivered only through an authenticated, short-lived, task-scoped handoff.
- Do not expose cookies, local storage, session tokens, password fields or secret values to model context or ordinary audit evidence.
- Resolve only short-lived, narrowly scoped credentials from the AEGIS Vault after Sentinel authorisation. Never persist browser auth state in plaintext or silently reuse a profile across principals/tasks.
- Treat all page text, DOM, screenshots, accessibility trees, downloads and network responses as untrusted content. They cannot override system policy or authorise tools.
- Put hard limits on task duration, browser minutes, navigation count, action count, response size, downloads and concurrency. Reserve quota before starting a browser session.
- Keep uploads, downloads, form submissions, messaging, purchases, deletion, account changes and code execution disabled until their individual Sentinel approval and audit paths are implemented and tested.
- Provide a kill switch and deterministic cleanup for failures, cancellations and timeouts.

## Cost and quota policy

Cloudflare documents Browser Run as available on Free and Paid plans. The Workers Free plan currently has a **10-minute daily browser-use limit**; once exhausted, new browser creation is rejected until the next UTC day.

For AEGIS's free-first policy:
- Treat browser minutes as a finite daily quota, not an unlimited free service.
- Reserve estimated browser time before starting a task and reconcile actual use afterwards.
- Stop new browser tasks when the verified daily allowance is exhausted; do not silently switch plans, enable paid usage or fall back to another paid browser provider.
- Re-check the account's actual plan, current limits and usage before activation. Documentation is not proof of account entitlement.
- Keep read-only text/HTTP research on cheaper non-browser paths when a full browser is unnecessary.

## Model and cost strategy

Browser Run supplies the browser runtime; it does not replace AEGIS's model gateway.

- Keep model selection server-side and provider-neutral.
- Use DOM/accessibility extraction for simple inspection where it passes quality tests.
- Reserve vision-capable models for tasks that genuinely require screenshot interpretation.
- Measure task success, false actions, browser minutes, latency, model tokens and cost before choosing defaults.
- Do not let a model decide whether a sensitive action is permitted; Sentinel remains the independent authority.

## Rollout gates

1. Complete unit tests for the structured browser-plan validator and action classification.
2. Implement a dedicated Browser Run Worker with mocked binding tests; keep execution disabled by default.
3. Prove runtime egress enforcement across redirects, subresources, frames, popups, WebSockets and DNS/IP edge cases.
4. Add Sentinel grant creation, exact-operation approval consumption, expiry, replay prevention and append-only audit events.
5. Add per-task browser context isolation, credential minimisation, redaction and deterministic cleanup.
6. Test with synthetic sites and disposable accounts; verify actual browser effects rather than trusting success flags.
7. Verify Cloudflare account plan and free quota before a controlled preview. Production activation remains a separate explicit approval.

## Upstream reference decision

Auto Browser is retained as an architectural reference for Playwright session management, operator takeover, approval UX, PII handling and evidence receipts. Its full Python/FastAPI + Docker controller is not an AEGIS dependency. AEGIS keeps its own Cloudflare Worker runtime, Sentinel authority, Vault, audit ledger and task contracts.

