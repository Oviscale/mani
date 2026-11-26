# Stage 4 moderation/authorship evidence

**Date:** 2026-11-26
**Scope:** minimum production-ready reviewer queue and approve/reject/takedown/appeal action paths.
**Status:** implementation checks passing; live Neon migration and independent release review remain required before release.

## Delivered

- `003_moderation_workflow.sql` adds the `rejected` state and moderation/appeal metadata without deleting historical rows.
- `GET /api/moderation/queue` exposes pending entries, contributor attribution, and injection-flagged triage data.
- `POST /api/moderation/[id]` supports approve, reject, takedown, and appeal decisions.
- Each action locks the current entity, validates its transition, updates current state, and appends exactly one `decision_ledger` row. The ledger is never updated or deleted.
- Reviewer and appeal credentials/actors are separate server-side environment values. Client-supplied actor fields are rejected; anonymous/public authorship remains unchanged.

## Deterministic checks

| Check | Result |
|---|---|
| `npm.cmd test` | PASS — 16 files, 308 tests |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS |
| `npm.cmd run build` | PASS — moderation routes compiled |
| path scan for local paths/credential patterns | PASS for scoped source; one harmless `package-lock.json` registry URL matched the broad `/home/` heuristic and was reviewed |
| `gitleaks detect --no-banner --redact` | PASS; no findings |

## Security/auth evidence

- Missing moderation secrets fail closed with 503.
- Wrong bearer tokens return 401.
- Appeal actions require `MODERATION_APPEAL_TOKEN` and `MODERATION_APPEAL_ACTOR`, distinct from the ordinary reviewer credential.
- Actor identity is never accepted from request JSON; it is selected from server configuration.
- Action payloads are strict Zod objects with bounded reasons.
- The database transaction uses `FOR UPDATE`, validates the current state, and appends the ledger event before commit.

## Explicit unresolved decisions and exclusions

The named Code of Conduct reporting contact, Online Safety Act 2023 applicability, hosted malware-scan provider, takedown complaint intake/48-hour scheduler, contributor notification, and monthly transparency statistics remain owner/control decisions or later scope. This slice does not implement SEO, accessibility, graph visualization, uploads, deployment, or the agent write path.

Live Neon migration application, live transition/takedown verification, independent QA, and human release approval are still required before production release. No deployment was performed.
