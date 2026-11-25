# Mani cleanup actions

Date: 2026-11-25

## Canonical source

`main` in the Oviscale Mani repository is the canonical source. The phase-2
planning material was brought onto `main` from `stage/phase-2-build-spec` in
commit `96fc601`.

## Actions completed

- Preserved the audit dossier as `docs/audit/Mani-Audit-Dossier.pdf`.
- Removed two byte-identical root-level scratchpad artifacts that were not
  repository content and were named like local temporary files.
- Preserved the phase-2 build specification and design guide in the canonical
  branch.
- Kept `.env.local` ignored and out of Git.

## Validation requirements

Before publication, the canonical branch must pass typecheck, lint, unit tests,
dependency audit, tracked-secret scanning, and the repository path scan.

## Validation recorded on 2026-11-25

- `npm.cmd run typecheck`: passed.
- `npm.cmd run lint`: passed.
- `npm.cmd run test`: passed; 13 files and 295 tests.
- `npm.cmd audit --audit-level=high`: exited successfully, with 8 moderate
  advisories reported in transitive `minimatch` and `next` dependencies. No
  high-severity advisory was reported. Automatic dependency changes were not
  applied as part of this cleanup.
- Tracked secret-pattern scan: passed.
- Tracked local-path scan: passed.
- Tracked real-environment-file scan: passed.

## Branch policy

After the canonical commit is published, the duplicate development pointer,
phase-2 staging pointer, and obsolete master pointer are to be removed from the
remote. Local duplicate worktrees and their corresponding local branch refs are
to be removed only after their contents are represented on `main`.

## Product status

This cleanup does not claim that Mani is feature-complete. The requirements
matrix remains the source of truth for unfinished moderation, entry-route,
MCP, accessibility, rate-limit, upload, recovery, and governance work.
