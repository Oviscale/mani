# Mani architecture — live release record

Status: prepared for deployment verification; not a claim that production has been promoted.

The release candidate contains the public discovery routes, accessible graph/list experience, parameterized graph search, and authenticated append-only moderation transitions. Production verification must bind this record to the deployed commit, Vercel deployment URL, migration result, health response, security headers, route checks, and rollback reference.

Required release evidence before declaring live:

- exact Git commit and Vercel deployment revision;
- `npm ci`, typecheck, lint, unit, integration, E2E, build, dependency, secret, and path scan output;
- authenticated preview and production route checks without exposing runtime values;
- Neon migration/checksum and rollback evidence;
- human release approval and independent QA disposition.
