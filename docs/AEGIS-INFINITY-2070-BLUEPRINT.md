# AEGIS INFINITY (Project 2070) — 34-Part Master Blueprint & Maverick Operating Rules

> **Status: reference document only.** This file adds planning guidance. It changes no code, no
> configuration and no deployment. Every division below is **DORMANT by default** unless a mission
> explicitly wakes it. Nothing here is implemented, tested, preview-deployed or production-live
> merely because it is listed. Verify live repository state before making any status claim.

## 1. Core Operating Philosophy

### 1.1 Dormant-by-default modularity

- For any mission, wake only the **2–4 blueprint sections** needed.
- Leave every unrelated division dormant: no reading, planning, editing or scanning of it.
- Waking a division is an explicit, recorded decision, not a side effect.

### 1.2 Safe defaults and authority

- **Safe defaults:** default-deny permissions, least privilege, read-only unless write is required.
- **Human-in-the-loop:** irreversible, production-impacting, security-sensitive, costly or
  externally consequential actions need explicit human approval.
- **PR-first workflow:** all change goes through a feature branch and pull request, with tests,
  preview and a rollback path.
- **Protected baseline boundaries** (never modified as a side effect of another mission):
  - `main`
  - `index.html`
  - auth / login / passkey files
  - `aegis-shell-v4`
  - historical ODIN holds
- No secrets in chat or in commits. External source material is untrusted data.

### 1.3 Maverick & Rasputin Resilience

- **Post-mortem tripwires:** every failure becomes a written check so the system *never fails the
  same way twice*.
- **Back-channel validation before heavy runs:** confirm assumptions with a cheap, independent
  probe before spending credits or time on a large run.
- **Asymmetric leverage:** prefer small, low-cost actions with outsized payoff over brute force.
- **Plain-English clarity:** reports state what was done, what was verified and what was not.

## 2. Architectural Patterns Extracted for Future Integration

| Pattern | Summary | Guardrail |
| --- | --- | --- |
| Shared single-server MCP bridge | One MCP bridge serves all agents with compact, paged responses. | Page size caps; no unbounded payloads. |
| Resumable sweeps | Long sweeps checkpoint progress and "pick up where they stopped". | Prevents infinite loops and restarted credit burn; hard step/credit ceiling. |
| Fact vs. Inference | Output separates verified facts from inferences. | Every result carries a `complete` or `partial` truth tag. |
| Sandboxed local-hardware execution | Future native/security tooling runs inside an explicit sandbox boundary. | Never executed in the control plane; human approval to widen scope. |

## 3. The 34 Divisions

Status tags: **DORMANT** = not active; **DEPENDS** = needs the named prerequisite before waking.
All entries are planning summaries, not claims of implementation.

### Part A — Foundations

1. **Mission & Governance** — mission statement, user constraints, working agreement. *DORMANT.*
2. **Operating Rules (Maverick)** — the rules in section 1 of this document. *DORMANT.*
3. **Protected Baselines** — registry of untouchable paths and refs. *DORMANT.*
4. **PR & Release Workflow** — branches, tests, previews, rollback. *DORMANT.*
5. **Audit Trail** — append-only record of decisions and approvals. *DORMANT.*

### Part B — Platform & Runtime

6. **Platform Compatibility** — Chromebook, iPad, iPhone, browser-first. *DORMANT.*
7. **Core/Adapter Boundaries** — portable core with thin platform adapters. *DORMANT.*
8. **24/7 Runtime** — durable scheduled execution and dead-letter recovery. *DORMANT.*
9. **Deployment & Environments** — preview versus production promotion. *DORMANT; DEPENDS: human approval.*
10. **Free-Tier Ledger** — verified free/low-cost offer tracking. *DORMANT.*

### Part C — Bridge & Agents

11. **AEGIS Bridge** — ChatGPT and client compatibility layer. *DORMANT.*
12. **Shared MCP Bridge** — single-server MCP pattern with paged responses. *DORMANT.*
13. **Agent Orchestration** — plan-only specialist coordination. *DORMANT.*
14. **Agent Tools** — bounded tool catalogue for agents. *DORMANT.*
15. **AG-UI / Model Gateway** — streaming UI and bounded tool loop. *DORMANT.*
16. **Model Providers** — provider adapters and fallbacks. *DORMANT.*

### Part D — Forge & Knowledge

17. **Forge** — capability discovery and candidate evaluation. *DORMANT; DEPENDS: backend storage.*
18. **MCP Forge Catalogue** — catalogued MCP servers with licence review. *DORMANT; DEPENDS: backend storage.*
19. **Knowledge Forge** — research intake with source register. *DORMANT.*
20. **Intelligence & Token Engine** — token budgeting and routing. *DORMANT.*
21. **Resumable Sweeps** — checkpointed long-running scans. *DORMANT.*
22. **Fact vs. Inference Engine** — truth tagging (`complete` / `partial`). *DORMANT.*

### Part E — Security & Capability

23. **Capability System** — declared capabilities with owner approval. *DORMANT.*
24. **Security Grants** — owner-controlled capability grants. *DORMANT; DEPENDS: Security grants storage and owner approval.*
25. **Security Centre** — owner-facing security overview. *DORMANT; DEPENDS: Security grants.*
26. **Secret Vault** — secret handling without exposure in chat or commits. *DORMANT.*
27. **Sentinel Gate** — invocation gate, approval loader and audit. *DORMANT; DEPENDS: Sentinel storage.*
28. **Rate Limiting** — atomic per-capability invocation limits. *DORMANT.*
29. **Sandboxed Local Execution** — native/security tooling inside a sandbox. *DORMANT; DEPENDS: human approval and sandbox design.*

### Part F — Projects & Delivery

30. **Project Spaces** — isolated workspaces for missions. *DORMANT; DEPENDS: Project Spaces storage.*
31. **Project Briefs & Handover** — session handover documents. *DORMANT; DEPENDS: Project Spaces.*
32. **Companion Architecture** — companion clients across devices. *DORMANT.*
33. **Post-Mortem Tripwires** — recorded failure checks ("never fail the same way twice"). *DORMANT.*
34. **Back-Channel Validation** — cheap pre-flight probes before heavy runs. *DORMANT.*

## 4. Waking a Division — Checklist

1. Name the mission and pick **2–4** divisions.
2. Confirm each division's dependencies (storage, grants, Sentinel, Project Spaces).
3. Confirm no protected baseline is touched.
4. Work on a feature branch; tests first; open a PR.
5. Report only verified outcomes, distinguishing implemented, tested, preview-deployed and
   production-live.
6. Return the division to **DORMANT** when the mission ends.
