# Mani architecture — living

Status: implementation baseline after the Phase 2 discovery, accessibility, and moderation slices.

The public Next.js application serves published graph content through the App Router. Reads use the pooled Neon runtime connection; migrations and authenticated moderation writes use the direct connection. Public submissions enter `pending` state. Reviewer transitions update the current entity state and append an immutable decision-ledger event.

Trust boundaries:

- Public browser: published content and pending submission intake only.
- Reviewer boundary: bearer-protected moderation queue and transition routes; actor identity comes from server-side environment configuration.
- Database boundary: published/current filters on reads; forward-only migrations; ledger mutation triggers.
- Platform boundary: Vercel runtime secrets and deployment controls; no secret values are stored in the repository.

Evidence: `docs/evidence/stage-4-seo-discovery/REPORT.md`, `docs/evidence/stage-4-p2.2/REPORT.md`, and `docs/evidence/stage-4/REPORT.md`.

Open architecture work remains explicitly tracked: shared distributed rate limiting, least-privilege database role, Layer 0 governed agent/MCP contract, and quarantined media scanning provider approval.
