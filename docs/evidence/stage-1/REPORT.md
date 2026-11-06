# Stage 1 — Data model, migrations, seed, read API

Date: 2026-11-06. Built test-first; all checks green.

## Delivered
- **Schema** (`migrations/001_init.sql`): `entities` (typed, with the five shared
  properties, `community` for clustering, bitemporal `recorded_at`/`superseded_at`/
  `supersedes` = close-and-link, `origin_tag`, `status`), **typed reified `edges`**
  (`rel`, `confidence`, `source`), append-only `decision_ledger`, `contributors`
  (anonymous; private contact held elsewhere). CHECK/FK/UNIQUE constraints + indexes.
- **Applied to Neon** via the checksum-guarded runner: `applied: ["001_init.sql"]`.
- **Seed** (`scripts/seed.ts`, idempotent): a real Manchester graph —
  **78 entities, 83 typed edges, 13 communities** (University of Manchester,
  Factory Records, Madchester, Picture archive, …).
- **Read path**: `src/lib/db/graph-repo.ts` (`fetchGraph`) + `GET /api/graph`
  (zod-validated query, `no-store`, fails 503 not 500). Smoke test against the live
  seeded DB: `docs/evidence/stage-1/read-path-smoke.txt`.
- **Pure logic + tests** (CI): `src/lib/graph/shape.ts` (payload builder, bitemporal
  `currentRows`/`planCorrection`), `jsonld.ts` (schema.org + `<`-escape),
  `http/validation.ts` (submission + query zod).

## Evidence (all green)
- `npm run test` → **67 tests pass** (incl. bitemporal close-and-link, degree,
  pending/removed exclusion, JSON-LD escaping, submission/query validation).
- `npm run typecheck` → 0 errors. `npm run lint` → 0 problems.
- read-path smoke → 78 nodes / 83 typed edges / 13 communities, sample typed edges
  rendered (e.g. "Factory Records —founded→ Tony Wilson").

## Next (Stage 2)
Build Node Ascent on Sigma.js/graphology reading `/api/graph`; relationship-label
toggle; replace the landing; JSON-LD per entity + sitemap/llms.txt; then the write
side (submission → moderation queue) in Stage 3.
