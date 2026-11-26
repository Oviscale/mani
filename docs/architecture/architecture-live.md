# Mani architecture — live release record

Status: application release verified on GitHub `main` at `2579b6d`; the ready deployment and its aliases are recorded in the production evidence. This does not waive the separate deployment-protection and database-operations gates.

The release candidate contains the public discovery routes, accessible graph/list experience, parameterized graph search, and authenticated append-only moderation transitions. Production verification must bind this record to the deployed commit, Vercel deployment URL, migration result, health response, security headers, route checks, and rollback reference.

Release evidence recorded:

- exact Git commit and ready Vercel deployment URL;
- `npm ci`, typecheck, lint, 318 unit tests, 1 integration test, 22 E2E tests, build, dependency, secret, and path scan output;
- production route and security-header checks without exposing runtime values;
- independent QA disposition from the discovery/accessibility/moderation/deployment review sessions.

Still required before declaring the entire platform complete:

- Neon migration/checksum and rollback evidence for the production database;
- human release approval for the protected deployment state;
- the remaining requirements and owner decisions listed in `docs/audit/requirements-matrix.md`.
