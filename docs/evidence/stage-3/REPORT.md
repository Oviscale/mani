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
- `npm run test` (vitest) → **Test Files 10 passed, Tests 177 passed** (103 new, incl. a
  20-string prompt-injection suite all flagged + 9 benign unflagged; rate-limit 429 +
  Retry-After; submit-repo row/ledger shape, defaults, status pending).
- `npm run typecheck` → 0. `npm run lint` → 0. `npm audit --omit=dev` → 0 vulnerabilities.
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
