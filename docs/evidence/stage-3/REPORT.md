# Stage 3 — Write side: public submissions, moderation queue, append-only ledger

Date: 2026-11-08. Built test-first (delegated to a TDD subagent); reviewed, gated and
deployed by the orchestrator. Live-verified against production.

## What shipped
- **`POST /api/submit`** — public write endpoint. Pipeline: in-memory rate limit
  (429 + `Retry-After`) → `submissionSchema.strict()` (400) → `sanitizeSubmission` (400)
  → one transaction → `201 {id, status:"pending"}`; 503 on DB error. `no-store`,
  request-id, never echoes internals, `force-dynamic`.
- **`src/lib/http/sanitize.ts`** — submitted text is **data, never instructions**.
  NFKC-normalises, strips C0/C1 control + zero-width/bidi/invisible characters, collapses
  whitespace, truncates to `LIMITS`. `detectInjection` runs on the NFKC form (so a
  zero-width-split marker is still caught) against 12 prompt-injection patterns; any
  invisible character is itself a marker. Flagged submissions are **stored and flagged,
  never blocked or executed** (moderation decides).
- **`src/lib/db/submit-repo.ts`** — one transaction over the unpooled pool: upsert author,
  insert one `entities` row `status='pending'`, insert one append-only `decision_ledger`
  row (`action='submitted'`, reason = JSON `{injectionFlagged, note, when}`). Nothing is
  ever overwritten. Pure builders are unit-tested; only `submitEntity` touches the DB.
- **`src/app/_components/ContributePanel.tsx`** — accessible Contribute form on the graph
  page (aria-expanded/controls, focus management, Escape-to-close, `role=status` live
  region), dark Oviscale theme. Satisfies "people need to submit as well as search".
- **Rate limit** — `submit-limit.ts`: 5 submissions / 10 min / IP (plus the proxy's
  60/min on `/api/*`). In-memory per serverless instance = best-effort; a hard global
  limit needs a shared store (Stage 6 / KV).

## Security fix during review (automated review + orchestrator)
- **Provenance spoofing (MEDIUM), fixed.** Anonymous public submissions originally
  defaulted to the curator identity (`mani:contrib/edwin-luther`) as both author **and**
  append-only ledger actor — which would falsely record a named person as having performed
  a stranger's write. Changed to a dedicated principal **`mani:contrib/anonymous`**
  ("Anonymous"). Curated bulk additions keep `mani:contrib/edwin-luther` in the seed
  scripts. (Edwin's "default to me" directive applies to his own curation, not to the
  open public form.)
- Contributor ids normalised `mk2:` → `mani:` in the live DB (and seed scripts), removing
  the "Mark Two seed" identity; the public graph count was unchanged (120) throughout.

## Evidence (all captured, green)
- `npm run test` (vitest), first build only: **Test Files 10 passed, Tests 177 passed** (superseded by the 2026-11-09 re-run under Measured below) (103 new, incl. a
  20-string prompt-injection suite all flagged + 9 benign unflagged; rate-limit 429 +
  Retry-After; submit-repo row/ledger shape, defaults, status pending).
- `npm run typecheck` → 0. `npm run lint` → 0. `npm audit --omit=dev` → 0 vulnerabilities (first build; the 2026-11-09 re-run is under Measured below).
- `npm run build` → compiled; route `ƒ /api/submit` present.
- Secret scan (`git grep` JWT pattern) → clean.
- **Schema parity proven against live Neon:** `entities` columns and the `type` / `status`
  check-constraints match the insert exactly (the agent could not reach the DB — the
  orchestrator verified).
- **Live production end-to-end** (`vercel curl` POST to the deployed prod URL):
  returned `{"id":122,"status":"pending"}`; Neon confirmed `status=pending`,
  `contributor_id=mani:contrib/anonymous`, ledger `actor=mani:contrib/anonymous` with the
  injection flag recorded, and `public_nodes=120` (pending row correctly excluded from the
  graph). Test rows (121, 122) deleted after verification.
- CI (GitHub Actions) runs on each push as the standing pre-deploy gate.

## Residual / not done (honest)
- **Visual QA of the Contribute form** not done in a browser (site is SSO-gated; needs
  Deployment Protection off or a bypass). The form builds and is wired; its rendered
  behaviour is unverified by eye.
- **Moderation UI** (reviewing/publishing pending rows, surfacing injection-flagged ones)
  is **Stage 4**, not built here. Pending rows accumulate correctly but there is no
  approve/reject surface yet.
- **Uploads / quarantine / malware scan** (big & unstructured files) deferred — needs the
  object-store + hosted scan provider decision; not in this stage.
- Rate limit is best-effort per instance until a shared store lands (Stage 6).
- `source` is stored as free text, not validated as a URL (matches existing schema).

## Next (Stage 4)
Moderation + governance: an approve/reject surface over the pending queue (close-and-link,
never delete), injection-flagged triage, the 48h takedown + appeal clock, transparency
stats — all reading the append-only ledger this stage writes.

## QA & remediation round (2026-11-08/09)

**Reviews run.** 8 independent review agents plus the automated security-review plugin: oviscale-reviewer (completion QA), silent-failure-hunter, pr-test-analyzer (test quality), type-design-analyzer, code-reviewer, Fable design review, oviscale-research (live production security tests), and a free-tier Groq council (cloud-direct). The review agents' output is not stored in the repo, so the findings below are the orchestrator's account. Each fix is traceable to commit `16abecb`, to commit `2ba9d8e`, or to a named test.

**Fixes landed.**
- **Two sanitiser injection bypasses closed** (`src/lib/http/sanitize.ts`). Detection now also runs on
  the control-stripped form, so a NUL or BEL inside a marker no longer hides it. The invisible-character
  set covers all Unicode format characters, tag characters U+E0000 to U+E007F and variation selectors.
  Tests: `sanitize.test.ts` "control characters cannot split an injection marker" and "unicode format
  characters are stripped and flagged".
- **DB error classification** (`src/lib/db/submit-repo.ts`). Only transient SQLSTATEs (08006, 57P01,
  53300) and socket codes become `DbUnavailableError` (503 with `Retry-After`). Permanent errors (23502,
  23514, 22001, 42501) are rethrown unchanged and return 500. Tests: `submit-transaction.test.ts` "error
  classification"; `submit-route.test.ts` "write failures".
- **Impersonation guard** (`submit-repo.ts`). Public names matching a reserved curator name fall back to
  the Anonymous principal. Tests: `submit-repo.test.ts` "contributor impersonation guard". **Confusable folding is committed in `2ba9d8e` (2026-11-09).** The Cyrillic and Greek look-alike map, accent stripping and punctuation stripping, with their own tests. It was uncommitted in the working tree at the first QA measurement.
- **DB-enforced ledger immutability** (`migrations/002_ledger_immutable.sql`). BEFORE UPDATE, DELETE and
  TRUNCATE triggers on `decision_ledger`. The live check that returned P0001 is captured in `docs/evidence/stage-3/ledger-immutability-live.txt` (2026-11-08). `tests/unit/ledger-immutable.test.ts` checks the SQL text only.
- **Design and accessibility fixes** (`ContributePanel.tsx`, `globals.css`). Field borders for WCAG 1.4.11,
  dark `color-scheme`, a success state that replaces the form, the public sequential-id display removed,
  ARIA on the dialog and live region. No automated test covers these. Browser visual QA is not recorded.

**Measured 2026-11-09** (`npx vitest run`, then `--coverage` with the v8 provider):
- Tests: 13 files, **295 passed** (re-run 2026-11-09 19:03 with `npm run test`). The first-build figure was 177 and the `16abecb` commit message says 289. The 295 includes the confusable cases now committed in `2ba9d8e`.
- Gates (re-run 2026-11-09 19:03): `npm run typecheck` 0 errors; `npm run lint` 0 problems; `npm audit --omit=dev` 0 vulnerabilities.
- Coverage: statements 80.78%, branches 76.21%, functions 84.88%, lines 81.99%. The "80.5%" in the
  commit message does not match this run.
- Stage-3 files: `sanitize.ts` 100% statements, `submit-repo.ts` 98.61%, `rate-limit.ts` 92.85%. The
  "95 to 100%" range in the commit message does not hold for `rate-limit.ts`.

**Residual caveats (honest).**
- **(a) Ledger bypass by owner.** The app connects as the table owner. An owner-level
  `ALTER TABLE decision_ledger DISABLE TRIGGER` bypasses immutability until a least-privilege app role
  exists (Stage 6).
- **(b) Rate limit is best-effort.** The limiter is in memory per serverless instance, for both the
  submit limit and the proxy's 60 per minute. It is not a global limit until a shared store (Stage 6).
- **(c) Deferred backlog.** Branded types, idempotency keys, the Neon HTTP driver for writes, splitting
  zod out of the client bundle, and non-English injection patterns.
- **Corrections to this report.** The 12 injection patterns quoted above were the pre-QA count. The
  current source has 18.
- **Found while building `docs/audit/requirements-matrix.md`.** The ledger tests are static SQL checks,
  and no `tests/integration` files exist. `src/proxy.ts` has no test. `scripts/migrate.ts` (22.5%) and
  `src/lib/db/client.ts` (9.5%) are not unit-tested. `/api/graph` accepts `q` and ignores it. Nothing
  calls `checkBearer`. `sitemap.xml` and `llms.txt` are not built. Playwright targets `tests/e2e`, which
  does not exist.

Full traceability: `docs/audit/requirements-matrix.md` (114 rows: 56 tested, 15 partial, 14 untested,
28 gaps).
