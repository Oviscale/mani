# Phase 2 release checklist

This is the release-candidate evidence index. Values and credentials are intentionally omitted.

Implemented slices: P2.1 discovery/SEO, P2.2 accessibility/responsive behavior, graph query filtering, and P2.3 moderation/authorship transitions.

Validation commands run against the release candidate:

- `npm.cmd run typecheck` — pass
- `npm.cmd run lint` — pass
- `npm.cmd test` — pass (318 tests across 20 files)
- `npm.cmd run test:integration` — pass (1 test)
- `npm.cmd run build` — pass
- `npm.cmd audit --audit-level=high` — pass (0 vulnerabilities)
- `npm.cmd run test:e2e` — pass (22 tests across desktop/mobile discovery, graph modes, media/evidence, accessibility, reduced-motion, keyboard, and 390px, 768px, 1440px viewport scenarios)

Latest canonical-branch verification: `2579b6d` / GitHub Actions run `45875620979` passed. The run also passed the production build, integration test, high-severity dependency audit, machine-path scan, and secret scan.

Release mutations remain separate from this evidence file: commit, push, migration, Vercel deployment, and live verification must be recorded with the exact resulting revisions and approved by the owner.
