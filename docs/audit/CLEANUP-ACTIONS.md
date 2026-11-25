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
- Published `main` and removed the obsolete remote `dev/stability-discoverability`
  and `stage/phase-2-build-spec` branches. `origin/master` was already absent
  when the cleanup push was performed and was pruned locally.
- Removed the redundant phase-2 checkout and pruned its worktree metadata.
- The former linked dev checkout could not be fully removed because Windows
  denied access to one remaining Git object after the worktree content was
  removed. Its worktree registration and branch refs were removed; the
  remaining path is an OS-level cleanup limitation, not an active source.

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

Only `main` is retained as the live Mani branch. Duplicate development and
phase-2 pointers, plus the obsolete master pointer, are not retained remotely.
The canonical repository is the only active source; any remaining OS-locked
metadata outside it is not an active checkout or branch.

## Product status

This cleanup does not claim that Mani is feature-complete. The requirements
matrix remains the source of truth for unfinished moderation, entry-route,
MCP, accessibility, rate-limit, upload, recovery, and governance work.

## Follow-up verification (2026-11-25)

- Removed the empty residual `.git` metadata directory from the former linked
  dev checkout. The parent `mani` directory is no longer a checkout.
- Updated `next` from `16.4.3` to `16.4.6` in `package.json` and the lockfile;
  `npm.cmd ci --ignore-scripts` completed successfully.
- Re-ran `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test`, and
  `npm.cmd audit --audit-level=high`. Typecheck, lint, and 295 tests passed;
  audit exited successfully with 7 moderate transitive `minimatch` advisories.
- Reproducible tracked-content checks for local-path and credential patterns
  returned no tracked matches. The only tracked environment file is
  `.env.example`; `.env.local` remains ignored and was not inspected. The scan
  patterns are retained in the operator execution record, not copied into this
  public repository document.
- `git ls-remote --heads origin` returned only `main`. No remote ref changes
  were made during this verification.
- Phase-2 implementation remains gated pending the approvals listed in the
  phase-2 build specification; no implementation was started.

## Dependency remediation (2026-11-25)

- Aligned `eslint-config-next` with the installed Next.js `16.4.6` release.
- Refreshed the transitive `typescript-eslint` toolchain from `8.72.1` to
  `8.74.0`; its nested `minimatch` moved from `10.2.6` to `11.0.9`.
- `npm.cmd ci --ignore-scripts` completed successfully after the lockfile
  update.
- Final validation passed: typecheck, lint, build, 13 test files / 295 tests,
  and `npm.cmd audit --audit-level=moderate` with zero vulnerabilities.
- The finding was development-tooling only; `npm.cmd audit --omit=dev` was
  clean before remediation. No direct `minimatch` dependency or override was
  added.
