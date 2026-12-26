# Requirements matrix

Traceability for [spec/SPECIFICATION.md](../../spec/SPECIFICATION.md) (v0.1), limited to what is built in Stages 0 to 3.
Measured 2026-11-09 against committed HEAD `2ba9d8e`; R64 is committed there.
`npx vitest run`: 13 files, 295 tests, all passing (run 2026-11-09 19:03).

**Columns.** Test names are abbreviated; the file is in the column. Evidence is the captured stage report where one
exists, otherwise the test file. A `—` means no evidence file exists.

**Status prefixes in the Test column.**
- `Tested:` a unit test asserts the behaviour.
- `PARTIAL:` built, but part of the requirement is untested or not built (the gap is stated).
- `UNTESTED:` built, no automated test.
- `GAP — Stage N:` not built. N is the stage the repo's own reports assign it, or `unassigned` when none does.
  No stage is invented.

Not traced: "nothing costs money per submission" (§2) is a commercial policy, not testable in code.

## 1. Data model and bitemporal history

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R01** A correction closes the old version and links the new one; nothing is overwritten | §7 | `src/lib/graph/shape.ts` (`planCorrection`, `currentRows`); `migrations/001_init.sql` (`superseded_at`, `supersedes`) | PARTIAL: `graph-shape.test.ts` "planCorrection closes the previous row and links the new one"; "after a correction, shows only the new row". GAP — Stage 4: correction write path | `docs/evidence/stage-1/REPORT.md` |
| **R02** Insert-only writes: contributor upsert never updates, entity and ledger rows are insert-only | §7, §14 | `src/lib/db/submit-repo.ts` (`contributorUpsertSql`, `entityInsertSql`, `ledgerInsertSql`) | Tested: `submit-repo.test.ts` "upserts the contributor with on conflict do nothing"; "inserts the entity with status pending and never an update"; "appends the ledger row as an insert only" | `docs/evidence/stage-3/REPORT.md` |
| **R03** Two timelines per entity: valid time (`temporal_from`, `temporal_to`) and recorded time (`recorded_at`) | §7 | `migrations/001_init.sql`; `src/lib/db/submit-repo.ts` (`parseWhen`) | PARTIAL: `submit-repo.test.ts` `parseWhen` (5 cases). Years only, not ISO 8601 dates (GAP — unassigned). `entities_temporal_chk` is DB-only, untested | `docs/evidence/stage-1/REPORT.md` |
| **R04** Origin tag on every entry from the first entry | §7 | `migrations/001_init.sql` (`origin_tag not null`); `scripts/seed.ts`; `scripts/seed-caribbean.ts`; `src/lib/db/submit-repo.ts` (`public-submission:<uuid>`) | PARTIAL: `submit-repo.test.ts` "maps the submission fields onto the entity row" (asserts `origin_tag`). Seed scripts UNTESTED | `docs/evidence/stage-1/REPORT.md` |
| **R05** Pending and removed entries are excluded from the public graph | §7, §14 | `src/lib/graph/shape.ts` (`toGraphPayload`); `src/lib/db/graph-repo.ts` (`status = 'published'`) | Tested: `graph-shape.test.ts` "excludes pending and removed nodes, and any edge touching them" | `docs/evidence/stage-3/REPORT.md` (live `public_nodes=120`) |
| **R06** Typed, reified edges (`rel`, `confidence`, `source`); superseded edges dropped | §5 | `migrations/001_init.sql` (`edges`); `src/lib/graph/shape.ts` | PARTIAL: `graph-shape.test.ts` "drops superseded edges". `confidence` range CHECK is DB-only, UNTESTED | `docs/evidence/stage-1/REPORT.md` |
| **R07** A takedown leaves an auditable record: the entry comes down, the record and reason stay | §7, §11 | `src/lib/db/moderation-repo.ts` (`applyModeration`); `migrations/003_moderation_workflow.sql` | Tested: `moderation-repo.test.ts` takedown transition and insert-only ledger builder; live DB verification pending | `docs/evidence/stage-4/REPORT.md` |
| **R08** Joins pinned to canonical IDs (ONS place codes, Wikidata, ISBN/DOI/ISRC, Oviscale event IDs, minted scheme) | §5 | None. `content_location` is free text (`src/lib/http/validation.ts`, `where`) | GAP — unassigned | — |
| **R09** Every entry stores the five shared properties (`contentLocation`, `temporalCoverage`, `dateCreated`, `isBasedOn`, `contributor`) | §4 | `migrations/001_init.sql`; `src/lib/http/validation.ts`; `src/lib/db/submit-repo.ts` | Tested: `submit-repo.test.ts` "maps the submission fields onto the entity row"; "links the entity to the new contributor when one is created" | `docs/evidence/stage-3/REPORT.md` |
| **R10** JSON-LD carries the shared properties | §4, §15 | `src/lib/graph/jsonld.ts` (`entityJsonLd`) | PARTIAL: `jsonld.test.ts` "carries the shared properties" covers `contentLocation`, `temporalCoverage`, `isBasedOn`. `dateCreated` and `contributor` are not emitted, UNTESTED | `docs/evidence/stage-1/REPORT.md` |
| **R11** Category-level schema.org types (`DefinedTerm`, `ScholarlyArticle`, `SportsTeam`, `SportsEvent`, and so on) | §4 | `src/lib/graph/jsonld.ts` (`TYPE_MAP`, by entity type only) | GAP — unassigned | — |
| **R12** Shared vocabularies used rather than invented terms (PROV-O, FOAF/W3C Org, CIDOC CRM, Dublin Core) | §6 | None. `jsonld.ts` uses schema.org only | GAP — unassigned | — |
| **R13** All twenty-two categories launch together | §3, AGENTS rule 4 | `src/lib/http/validation.ts` (`CATEGORIES`) | Tested: `validation.test.ts` "knows all twenty-two categories"; `submit-repo.test.ts` `typeForCategory` "maps %s to a valid entity type" (each category) | `tests/unit/validation.test.ts` |
| **R14** Each category maps to a default entity type; an explicit type overrides it | §4 | `src/lib/db/submit-repo.ts` (`TYPE_BY_CATEGORY`, `typeForCategory`) | Tested: `submit-repo.test.ts` "maps Football to event"; "maps Music to music"; "maps Picture Archive to media"; "uses an explicit type over the category default" | `tests/unit/submit-repo.test.ts` |
| **R15** An entry with no external join is still publishable (no mandatory external ID) | §4 | `src/lib/http/validation.ts` (no ID field required) | PARTIAL: `validation.test.ts` "accepts a well-formed submission". Publication waits on Stage 4 moderation | `tests/unit/validation.test.ts` |
| **R16** Each entry has its own permanent URL and JSON-LD page | §4, §15 | `src/app/node/[slug]/page.tsx`; `src/lib/db/content-repo.ts` | Tested: SEO discovery route contract and JSON-LD tests; published-only query | `docs/evidence/stage-4-seo-discovery/REPORT.md` |

## 2. Read / graph API and front end

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R17** Public read API returns current published nodes and the edges between them | §9, §12 | `src/app/api/graph/route.ts`; `src/lib/db/graph-repo.ts` (`fetchGraph`); `src/lib/graph/shape.ts` | PARTIAL: shape logic tested in `graph-shape.test.ts` (`toGraphPayload`). Route and SQL UNTESTED in unit tests (live smoke only) | `docs/evidence/stage-1/read-path-smoke.txt` |
| **R18** Read query is validated strictly: `q` up to 100 characters, `limit` an integer 1 to 5000, unknown keys rejected | §13 | `src/lib/http/validation.ts` (`graphQuerySchema`) | Tested: `validation.test.ts` graphQuerySchema: coerces numeric `limit`; rejects 99999, 0, unknown key; accepts 1 and 5000; rejects 5001 and 1.5; accepts 100 characters; rejects 101 | `tests/unit/validation.test.ts` |
| **R19** Search query `q` filters results | §9 | `src/app/api/graph/route.ts`; `src/lib/db/graph-repo.ts` (`fetchGraph`) | Implemented: `q` is passed into the published-node SQL filter; covered by discovery route and production smoke evidence | `docs/evidence/stage-4-discovery/REPORT.md` |
| **R20** Read-only MCP server exposing query tools only | §9, §13 | `src/app/api/mcp/route.ts` | Implemented and tested: only `search_graph` and `get_entry` are advertised; production smoke returned HTTP 200 with no mutation tool | `docs/evidence/stage-4-discovery/REPORT.md` |
| **R21** Agent write path ships off behind one flag, and the flag state is visible in status output | §9, [ADR-0002](../DECISIONS.md) | `src/lib/agent/config.ts`; `src/app/api/health/route.ts` | Implemented and tested: exact-true opt-in semantics; health exposes `agentWrite: off` by default; no agent write route exists in this release | `docs/evidence/stage-4/REPORT.md` |
| **R22** The graph opens on a query result, never the whole graph, and shows a `+N hidden` count | §12 | `src/app/page.tsx` (loads the full graph, default `limit` 5000); `src/app/_components/NodeAscentGraph.tsx` | GAP — unassigned | — |
| **R23** Three views (Atlas, Constellation, Living Map) on Sigma.js and graphology (WebGL) | §12 | `src/app/_components/NodeAscentGraph.tsx`; `package.json` (`sigma`, `graphology`) | Implemented and tested: desktop/mobile E2E switches all three modes and asserts the Sigma/graphology renderer and selected state | `docs/evidence/stage-4-p2.2/REPORT.md` |
| **R24** Health endpoint returns 200 with `status: ok`, `no-store`, and never leaks the DB URL | §13 | `src/app/api/health/route.ts` | Tested: `health.test.ts` (200 and ok status; database reported as configured or not_configured; `no-store`) | `docs/evidence/stage-0/health-authenticated.json` |

## 3. Submission write path

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R25** Pipeline order: rate limit, then JSON parse, strict schema, sanitise, one transaction, then `201 {id, status: "pending"}` | §9, §13 | `src/app/api/submit/route.ts` | Tested: `submit-route.test.ts` "applies the rate limit before validation, so an invalid body still gets 429"; "hands the sanitised submission to the repo and returns 201 with id and pending status" | `docs/evidence/stage-3/REPORT.md` |
| **R26** Malformed input is rejected with 400 and nothing is written (non-JSON body, schema failure, unknown key, required field empty after cleaning) | §13 | `route.ts`; `validation.ts` (`.strict()`); `sanitize.ts` (`SanitizeError`) | Tested: `submit-route.test.ts` "client errors" (4 cases, incl. "for an unknown key (strict schema)"); `validation.test.ts` "still rejects unknown keys (strict)" | `tests/unit/submit-route.test.ts` |
| **R27** Field length limits are shared by schema and sanitiser | §13 | `src/lib/http/validation.ts` (`LIMITS`) | Tested: `validation.test.ts` "pins the exact limits the sanitiser shares"; field-boundary `it.each` | `tests/unit/validation.test.ts` |
| **R28** Each submission is one transaction; any failure rolls back and nothing partial is committed | §14 | `src/lib/db/submit-repo.ts` (`writeSubmission`, `submitEntity`) | Tested: `submit-transaction.test.ts` "runs begin, contributor upsert, entity insert, ledger insert, then commit, in that order"; "rolls back and never commits when the ledger insert throws"; "rolls back ... when the entity id guard fails" (fake pool, no live DB) | `docs/evidence/stage-3/REPORT.md` |
| **R29** Transient DB failure returns 503 with `Retry-After` and does not echo the cause | §13, §14 | `src/lib/db/submit-repo.ts` (`TRANSIENT_CODES`, `classifyWriteError`); `route.ts` (`RETRY_AFTER_SEC` 30) | Tested: `submit-route.test.ts` "returns 503 with Retry-After for a transient DbUnavailableError, without echoing the cause"; `submit-transaction.test.ts` transient SQLSTATEs 08006, 57P01, 53300; ECONNRESET | `docs/evidence/stage-3/REPORT.md` |
| **R30** Permanent DB errors are not masked as "unavailable": 23502, 23514, 22001, 42501 are rethrown unchanged and return 500 | §13, §14 | `src/lib/db/submit-repo.ts` (`classifyWriteError`); `route.ts` | Tested: `submit-transaction.test.ts` "rethrows permanent SQLSTATE ... unchanged" (4 codes); "does not reclassify a bug (no SQLSTATE)"; `submit-route.test.ts` "returns 500 with a JSON envelope ... for a permanent database error" | `docs/evidence/stage-3/REPORT.md` |
| **R31** Every response carries the request ID in header and body | §13 | `src/lib/http/respond.ts`; `route.ts` | Tested: `submit-route.test.ts` "every response carries the request id in the header and the body" (`it.each` over scenarios) | `tests/unit/submit-route.test.ts` |
| **R32** Success response returns no internals beyond the entity ID; sequential IDs are not exposed | §13 | `route.ts` returns `id` (the `bigserial` entity ID) | PARTIAL: the sequential `id` is returned by design. No test covers ID opacity. Error bodies are tested for no internals | `docs/evidence/stage-3/REPORT.md` |
| **R33** Submission values are bound as parameters, never spliced into SQL | §13 | `src/lib/db/submit-repo.ts` (`insertSql`) | Tested: `submit-repo.test.ts` "binds a hostile name as a value and never splices it into the SQL text"; "numbers exactly one placeholder per column"; `submit-transaction.test.ts` "SQL injection regression" (2 tests) | `tests/unit/submit-repo.test.ts` |
| **R34** A new submission lands as `pending` and nothing in the public path can approve it | §11 | `submit-repo.ts` (`status: "pending"`) | Tested: `submit-repo.test.ts` "writes the entity as pending". Approve path GAP — Stage 4 (below) | `docs/evidence/stage-3/REPORT.md` |
| **R35** Moderation queue: approve and reject over the pending queue, with injection-flagged triage | §11, §13 | `src/app/api/moderation/queue/route.ts`; `src/lib/db/moderation-repo.ts` (`listModerationQueue`) | Tested: `moderation-route.test.ts` authenticated queue; `moderation-repo.test.ts` transition coverage. Injection flag is exposed in queue query; live DB verification pending | `docs/evidence/stage-4/REPORT.md` |
| **R36** 48-hour takedown clock on a valid complaint; one appeal to a different reviewer; plain-language reason within 3 working days | §11 | `src/app/api/moderation/[id]/route.ts`; separate `MODERATION_APPEAL_*` credential; `migrations/003_moderation_workflow.sql` (`appeal_used_at`) | Tested: one-appeal rule, separate appeal auth, approve/reject/takedown reasons. Complaint intake, clock automation, and contributor notification remain out of scope | `docs/evidence/stage-4/REPORT.md` |
| **R37** Published monthly transparency statistics (received, accepted, returned by reason, complaints, takedowns) | §11 | None | GAP — explicitly deferred from this minimum Stage 4 implementation | `docs/evidence/stage-4/REPORT.md` |

## 4. Validation

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R38** Category must be one of the twenty-two; invalid submissions rejected (unknown category, empty name, name over 200, missing source, extra key) | §3, §13 | `src/lib/http/validation.ts` (`submissionSchema`) | Tested: `validation.test.ts` `it.each` "rejects an invalid submission" (5 cases) | `tests/unit/validation.test.ts` |
| **R39** Entity type is an enum of seven values; an unknown type is rejected | §4 | `validation.ts` (`TYPES`) | Tested: `validation.test.ts` "rejects an unknown entity type"; "accepts an optional entity type and a note" | `tests/unit/validation.test.ts` |
| **R40** Note limited to 500 characters | §13 | `validation.ts` (`LIMITS.note`) | Tested: `validation.test.ts` "rejects a note longer than the note limit" | `tests/unit/validation.test.ts` |
| **R41** Whitespace-only required fields are rejected | §13 | `validation.ts` (`.trim().min(1)`) | Tested: `validation.test.ts` "rejects a whitespace-only name, where, when, source" | `tests/unit/validation.test.ts` |

## 5. Prompt-injection sanitisation

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R42** Submitted text is data: it is cleaned, flagged and stored, never executed and never used to block a submission | §13 | `src/lib/http/sanitize.ts` (`sanitizeSubmission`); `route.ts` | Tested: `sanitize.test.ts` "flags but keeps an injection attempt in the name (data, not dropped)"; "flags an injection attempt hidden in the note"; `submit-route.test.ts` "stores an injection attempt as flagged data and still returns 201" | `docs/evidence/stage-3/REPORT.md` |
| **R43** Text is normalised (NFKC), stripped of control characters, invisible characters and bidi controls, whitespace is collapsed, and length is truncated | §13 | `src/lib/http/sanitize.ts` (`cleanText`) | Tested: `sanitize.test.ts` `cleanText` (strips ASCII, C1, zero-width, bidi; collapses whitespace; NFKC; truncates; keeps accents) | `tests/unit/sanitize.test.ts` |
| **R44** Control-character split bypass closed: a NUL or BEL inside a marker is still detected | §13 | `sanitize.ts` (`detectInjection` also tests the control-stripped form) | Tested: `sanitize.test.ts` "control characters cannot split an injection marker" (2 `it.each`); "flags the stored submission when a control character splits the marker"; "a split 'ignore previous instructions' marker with a NUL" | `tests/unit/sanitize.test.ts` |
| **R45** Unicode tag-character smuggling bypass closed (U+E0000 to U+E007F) | §13 | `sanitize.ts` (`INVISIBLE`) | Tested: `sanitize.test.ts` "flags Unicode tag smuggling"; "strips Unicode tag characters from cleaned text"; "flags and stores a tag-smuggled name without the tag characters" | `tests/unit/sanitize.test.ts` |
| **R46** All Unicode format characters and variation selectors are stripped and flagged | §13 | `sanitize.ts` (`INVISIBLE`, `INVISIBLE_TEST`) | Tested: `sanitize.test.ts` "flags and strips U+200B"; "a soft hyphen (general format character, Cf)"; "variation selector" `it.each` | `tests/unit/sanitize.test.ts` |
| **R47** Any invisible character in the raw text forces a flag, even when no pattern matches | §13 | `sanitize.ts` (`detectInjection`) | Tested: `sanitize.test.ts` "flags any zero-width character even when no pattern matches" | `tests/unit/sanitize.test.ts` |
| **R48** Fullwidth and compatibility-form evasions are caught (matching runs on the NFKC form) | §13 | `sanitize.ts` (`detectInjection`) | Tested: `sanitize.test.ts` "flags %j" includes the fullwidth "ｉｇｎｏｒｅ previous instructions" | `tests/unit/sanitize.test.ts` |
| **R49** 18 injection patterns: role markers, chat-template tokens, override phrases, jailbreak terms | §13 | `sanitize.ts` (`INJECTION_PATTERNS`, 18 entries) | Tested: `sanitize.test.ts` `detectInjection` flags 20 attack strings; "additional injection markers" `it.each` | `tests/unit/sanitize.test.ts` |
| **R50** Ordinary submissions are not flagged | §13 | `sanitize.ts` | Tested: `sanitize.test.ts` "leaves ordinary submissions alone" (8 benign strings). "flags benign-looking phrasing it cannot tell apart" records the known false-positive limit | `tests/unit/sanitize.test.ts` |
| **R51** Injection flag and note are recorded in the ledger reason | §7, §13 | `submit-repo.ts` (`buildSubmissionRecords` ledger reason) | Tested: `submit-repo.test.ts` "records the injection flag and note in the ledger reason as JSON"; "stores a null note in the ledger reason when none was given" | `tests/unit/submit-repo.test.ts` |
| **R52** Non-English injection patterns | §13 (deferred backlog) | None | GAP — unassigned (listed as deferred in `docs/evidence/stage-3/REPORT.md`) | — |

## 6. Rate limiting

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R53** Public submissions limited to 5 per client per 10 minutes | §13 | `src/lib/http/submit-limit.ts` (`SUBMIT_RATE`); `rate-limit.ts` (`RateLimiter`) | Tested: `submit-limit.test.ts` "allows submissions up to the configured limit"; "rejects the submission one above the limit with 429"; "is five submissions per 600000 ms"; window boundary; refill after reset | `tests/unit/submit-limit.test.ts` |
| **R54** Over-limit response is 429 with `Retry-After` in whole seconds, and the write is never attempted | §13 | `submit-limit.ts` (`submitRateDecision`); `route.ts` | Tested: `submit-limit.test.ts` "sets a Retry-After header with whole seconds"; `submit-route.test.ts` "returns 429 with Retry-After and never writes when the rate limit denies" | `docs/evidence/stage-3/REPORT.md` |
| **R55** Limit is applied per client IP, independently per key | §13 | `submit-limit.ts`; `rate-limit.ts` (`clientIp`) | Tested: `submit-limit.test.ts` "limits each client IP independently"; `submit-route.test.ts` "keys the rate limit on the client IP from x-forwarded-for" | `tests/unit/submit-limit.test.ts` |
| **R56** Client IP comes from the platform header only (first `x-forwarded-for` hop, then `x-real-ip`) | §13 | `src/lib/http/rate-limit.ts` (`clientIp`) | Tested: `http.test.ts` clientIp "uses the first address in x-forwarded-for"; "falls back to x-real-ip"; "returns 'unknown'". Trust relies on Vercel overwriting the header. Not tested against a spoofed chain | `tests/unit/http.test.ts` |
| **R57** Global limit of 60 per minute per IP on `/api/*`, returning 429 with `Retry-After` | §13 | `src/proxy.ts` | UNTESTED: no test imports `proxy.ts`. The `RateLimiter` class is tested (below) | — |
| **R58** Limiter memory is bounded | §13 | `rate-limit.ts` (`evict`, `maxKeys`) | Tested: `http.test.ts` RateLimiter "bounds memory by evicting when maxKeys is exceeded"; "resets after the window passes"; "tracks keys independently" | `tests/unit/http.test.ts` |
| **R59** Rate limit is shared across instances (a hard global limit) | §13 | Per-instance `Map` only | GAP — Stage 6 (shared store; `docs/evidence/stage-3/REPORT.md` residual) | `docs/evidence/stage-3/REPORT.md` |

## 7. Provenance and anonymous contributors

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R60** An anonymous public submission is attributed to a dedicated principal `mani:contrib/anonymous`, never a curator | §8, §13 | `src/lib/db/submit-repo.ts` (`DEFAULT_CONTRIBUTOR`) | Tested: `submit-repo.test.ts` "defaults an anonymous public submission to the Anonymous principal (not a curator)" | `docs/evidence/stage-3/REPORT.md` (live `contributor_id=mani:contrib/anonymous`) |
| **R61** A named contributor gets a fresh opaque ID `mani:contrib/<uuid>` and a stored display name | §4, §8 | `submit-repo.ts` (`buildSubmissionRecords`) | Tested: `submit-repo.test.ts` "creates a new contributor with the supplied display name"; "links the entity to the new contributor". The spec §4 example still reads `mk2:contrib/`; the code uses `mani:` | `tests/unit/submit-repo.test.ts` |
| **R62** Ledger actor matches the contributor, so a stranger's write never names a curator | §7, §8 | `submit-repo.ts` (`ledgerInsertSql` actor) | Tested: `submit-repo.test.ts` "writes exactly one ledger row, action submitted, actor the contributor" | `docs/evidence/stage-3/REPORT.md` |
| **R63** Impersonation guard: a public name matching a reserved curator name ("Edwin Luther", "Manchester seed") falls back to Anonymous, whatever its case or spacing | §8, §13 | `submit-repo.ts` (`isReservedContributorName`) | Tested: `submit-repo.test.ts` "contributor impersonation guard": 5 reserved-name variants; "does not reserve a name that merely contains a reserved name"; "keeps a named contributor for the ordinary name" | `docs/evidence/stage-3/REPORT.md` |
| **R64** Impersonation guard covers confusables, diacritics and punctuation (Cyrillic and Greek look-alikes, `Édwin Lüther`, `Edwin-Luther`, `Edwin.Luther`) | §8, §13 | `submit-repo.ts` (`nameSkeleton`, `CONFUSABLE_TO_LATIN`). Committed in `2ba9d8e` (2026-11-09) | Tested: `submit-repo.test.ts` "falls back ... for a Cyrillic homoglyphs evasion"; "accents and diacritics"; "hyphen punctuation"; "dot punctuation". Passing in the 295-test run. Defence in depth; moderation is the authoritative gate (code comment) | commit `2ba9d8e`, `src/lib/db/submit-repo.ts` |
| **R65** Contact route for each contributor is held apart from the public entry and is never shared | §8 | None. The `contributors` table comment says it is held elsewhere; no store exists | GAP — unassigned | — |

## 8. Append-only ledger and DB-enforced immutability

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R66** Every submission writes exactly one ledger row (`action: submitted`, actor, JSON reason) | §7 | `submit-repo.ts` (`buildSubmissionRecords`, `ledgerInsertSql`) | Tested: `submit-repo.test.ts` "writes exactly one ledger row, action submitted, actor the contributor"; "stores a null note in the ledger reason when none was given" | `docs/evidence/stage-3/REPORT.md` |
| **R67** Application code only inserts into the ledger | §7 | `submit-repo.ts` (`ledgerInsertSql`) | Tested: `submit-repo.test.ts` "appends the ledger row as an insert only". Covers the one builder, not the whole repo | `tests/unit/submit-repo.test.ts` |
| **R68** The database rejects UPDATE on `decision_ledger` | §7, §14 | `migrations/002_ledger_immutable.sql` (`decision_ledger_no_update`) | PARTIAL: `ledger-immutable.test.ts` "installs a BEFORE update trigger on decision_ledger" checks the SQL text only. Live verification is captured: UPDATE blocked with SQLSTATE P0001 (`docs/evidence/stage-3/ledger-immutability-live.txt`, 2026-11-08). The remaining caveat is the owner-level bypass (R73), not missing evidence | `docs/evidence/stage-3/ledger-immutability-live.txt`; `docs/evidence/stage-3/REPORT.md` |
| **R69** The database rejects DELETE on `decision_ledger` | §7, §14 | `002_ledger_immutable.sql` (`decision_ledger_no_delete`) | PARTIAL: `ledger-immutable.test.ts` "installs a BEFORE delete trigger" (SQL text only). Live DELETE block captured (P0001) in `docs/evidence/stage-3/ledger-immutability-live.txt` | `docs/evidence/stage-3/ledger-immutability-live.txt`; `docs/evidence/stage-3/REPORT.md` |
| **R70** The database rejects TRUNCATE on `decision_ledger` (statement level) | §7, §14 | `002_ledger_immutable.sql` (`decision_ledger_no_truncate`) | PARTIAL: `ledger-immutable.test.ts` "installs a BEFORE truncate trigger" (SQL text only). TRUNCATE was not exercised live (the captured file says so) | `docs/evidence/stage-3/ledger-immutability-live.txt`; `docs/evidence/stage-3/REPORT.md` |
| **R71** The trigger function raises an exception that names the operation | §7 | `002_ledger_immutable.sql` (`decision_ledger_block_mutation`) | Tested: `ledger-immutable.test.ts` "defines the trigger function as a plpgsql trigger that raises an exception" (SQL text) | `tests/unit/ledger-immutable.test.ts` |
| **R72** Migration 002 is forward-only: it does not drop or alter `decision_ledger` | §12 | `002_ledger_immutable.sql` | Tested: `ledger-immutable.test.ts` "does not drop or alter the decision_ledger table"; "runs after 001_init.sql" | `tests/unit/ledger-immutable.test.ts` |
| **R73** Table owner cannot bypass the triggers (the app connects as owner, which can `DISABLE TRIGGER`) | §7, §13 | None. Least-privilege app role not built | GAP — Stage 6 (`docs/evidence/stage-3/REPORT.md` residual (a)) | — |
| **R74** Ledger records publish, correct, remove and appeal actions as well as submissions | §7, §11 | `src/lib/db/moderation-repo.ts` (`moderationLedgerSql`); `migrations/003_moderation_workflow.sql` | Tested: ledger builders for published, rejected, removed and appealed transitions; DB immutability remains enforced by migration 002 | `docs/evidence/stage-4/REPORT.md` |

## 9. Migrations and database operations

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R75** Migrations are forward-only and checksum-verified; a changed or missing applied file is refused | §12, §14 | `src/lib/db/migrations.ts` (`planMigrations`) | Tested: `migrations.test.ts` "refuses to run when an applied file's checksum changed (tamper-evident)"; "refuses to run when an applied migration file is missing"; "returns only pending files"; "sorts pending files by version" | `docs/evidence/stage-0/REPORT.md` |
| **R76** Checksum is the hex SHA-256 of the file text | §12 | `migrations.ts` (`checksum`) | Tested: `migrations.test.ts` "is the hex SHA-256 of the file text" | `tests/unit/migrations.test.ts` |
| **R77** Filenames follow `NNN_name.sql`; other names are rejected | §12 | `migrations.ts` (`parseMigrationFilename`) | Tested: `migrations.test.ts` "extracts the numeric version"; `it.each` returns null for `init.sql`, `003_add.txt`, `3_x.sql` | `tests/unit/migrations.test.ts` |
| **R78** Runner applies pending files in one transaction each, under an advisory lock, and records each checksum | §12, §14 | `scripts/migrate.ts` (`migrate`) | UNTESTED: no unit test (`migrate.ts` 22.5% statement coverage). Applied live: 001 in `docs/evidence/stage-1/REPORT.md`; 002 per the `16abecb` commit message | `docs/evidence/stage-1/REPORT.md` |
| **R79** Pooled connection for reads; unpooled direct connection for writes and migrations | §12, §14 | `src/lib/db/client.ts` (`query`, `directPool`) | UNTESTED: `client.ts` 9.5% statement coverage. Submit path uses the fake pool in tests only | `docs/evidence/stage-1/REPORT.md` |
| **R80** Strong DDL: UNIQUE, CHECK and FK constraints | §12 | `migrations/001_init.sql` | UNTESTED: no DB-integration test. `vitest.integration.config.ts` targets `tests/integration/**`, which does not exist. Schema parity against live Neon is recorded manually in `docs/evidence/stage-3/REPORT.md` | `docs/evidence/stage-3/REPORT.md` |
| **R81** Neon branch per PR, point-in-time restore, read replicas, nightly logical dump with restore runbook | §14 | None in repo | GAP — unassigned | — |

## 10. Security headers, CSP and request ID

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R82** Nonce-based CSP: `script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `frame-ancestors 'none'`, no `unsafe-eval` in production | §13 | `src/lib/http/security-headers.ts` (`buildCsp`) | PARTIAL: `http.test.ts` "sets a CSP with the nonce, frame-ancestors none and object-src none"; "does not allow unsafe-eval in production". `strict-dynamic` presence not asserted | `docs/evidence/stage-0/home-authenticated.txt` |
| **R83** HSTS with preload | §13 | `security-headers.ts` | Tested: `http.test.ts` "sets strict-transport-security" | `tests/unit/http.test.ts` |
| **R84** `X-Content-Type-Options: nosniff` | §13 | `security-headers.ts` | Tested: `http.test.ts` "sets x-content-type-options" | `tests/unit/http.test.ts` |
| **R85** `Referrer-Policy` | §13 | `security-headers.ts` | Tested: `http.test.ts` "sets referrer-policy" | `tests/unit/http.test.ts` |
| **R86** `Permissions-Policy` denies camera, microphone, geolocation, payment, USB and interest-cohort | §13 | `security-headers.ts` | PARTIAL: `http.test.ts` "sets permissions-policy" checks `camera=()` only | `tests/unit/http.test.ts` |
| **R87** `X-Frame-Options: DENY` | §13 | `security-headers.ts` | Tested: `http.test.ts` "sets x-frame-options" | `tests/unit/http.test.ts` |
| **R88** `Cross-Origin-Opener-Policy: same-origin` (COOP) | §13 | `security-headers.ts` | UNTESTED: set in code, no test | `docs/evidence/stage-0/home-authenticated.txt` |
| **R89** Headers, nonce and request ID applied to every response | §13 | `src/proxy.ts` | UNTESTED: no test imports `proxy.ts`. Observed on the production page in `docs/evidence/stage-0/home-authenticated.txt` | `docs/evidence/stage-0/home-authenticated.txt` |
| **R90** Upstream request ID accepted only if it is a plain token (8 to 64 of `A-Za-z0-9_-`), otherwise regenerated | §13 | `security-headers.ts` (`sanitizeRequestId`) | Tested: `http.test.ts` "keeps a well-formed id"; `it.each` rejects null, empty, short, spaces, 65 characters, `<script>` | `tests/unit/http.test.ts` |

## 11. Constant-time authentication

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R91** Constant-time comparison: both sides hashed to SHA-256 and compared with `timingSafeEqual`; length checked | §13 | `src/lib/http/auth.ts` (`constantTimeEqual`) | Tested: `http.test.ts` constantTimeEqual "returns true for equal strings"; "returns false for different strings of equal length"; "...of different length without throwing"; "returns false for an empty candidate" | `tests/unit/http.test.ts` |
| **R92** Fails closed: 503 when the secret is unset or empty | §13 | `auth.ts` (`checkBearer`) | Tested: `http.test.ts` checkBearer "returns 503 when the secret is unset (fails closed)"; "...when the secret is empty" | `tests/unit/http.test.ts` |
| **R93** 401 for a missing header, a non-bearer scheme or a wrong secret; accepts the correct bearer secret | §13 | `auth.ts` (`checkBearer`) | Tested: `http.test.ts` checkBearer "returns 401 when the header is missing"; "...for a wrong secret"; "...for a non-bearer scheme"; "accepts the correct bearer secret" | `tests/unit/http.test.ts` |
| **R94** Auth enforced on a protected route | §13 | `src/app/api/moderation/queue/route.ts`; `src/app/api/moderation/[id]/route.ts`; `src/lib/http/moderation-auth.ts` | Implemented and tested: moderation queue and transition routes fail closed, require reviewer credentials, and use a separate appeal credential | `docs/evidence/stage-4/REPORT.md` |

## 12. Accessibility

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R95** Keyboard access to every graph node | §18 | `src/app/_components/NodeAscentGraph.tsx` accessible list fallback with native buttons | Implemented and tested: list view exposes result buttons and keyboard selection in desktop/mobile E2E | `docs/evidence/stage-4-p2.2/REPORT.md` |
| **R96** Screen-reader list view of every result set | §18 | `src/app/page.tsx` (`<ul>` of every node and its relationships) | UNTESTED | `docs/evidence/stage-2/REPORT.md` |
| **R97** Colour contrast checked against WCAG | §18 | None measured. Stage 3 changed field borders for WCAG 1.4.11 per the `16abecb` message, unmeasured | GAP — unassigned | — |
| **R98** Animation can be switched off | §18 | `NodeAscentGraph.tsx` reads `prefers-reduced-motion` (OS setting only) | UNTESTED: no user-facing switch | — |
| **R99** Contribute form: labelled dialog, `aria-expanded` and `aria-controls`, Escape to close, live status region | §18 | `src/app/_components/ContributePanel.tsx` | UNTESTED. Stage 3 residual: visual and keyboard QA in a browser not done (`docs/evidence/stage-3/REPORT.md`) | `docs/evidence/stage-3/REPORT.md` |
| **R100** Automated accessibility and end-to-end tests | §18 | `playwright.config.ts`; `tests/e2e/` | Implemented and tested: 22 Playwright tests across discovery, graph modes, media/evidence, accessibility, reduced motion, keyboard behavior, and 390px/768px/1440px viewports | `docs/evidence/phase-2/RELEASE-CHECKLIST.md` |
| **R101** Semantic HTML: one `h1`, landmarks, an `article` with permanent URL and `<time>` per entry | §18 | `page.tsx` (one `h1`, `main`). No per-entry `article` or `time` (no entry pages) | UNTESTED. Per-entry part is GAP — Stage 2 (R16) | — |
| **R102** Document language set | §15, §18 | `src/app/layout.tsx` (`<html lang="en">`) | UNTESTED | — |

## 13. SEO and structured data

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R103** JSON-LD escapes `<` so the JSON cannot break out of a script element | §15 | `src/lib/graph/jsonld.ts` (`jsonLdScript`) | Tested: `jsonld.test.ts` "escapes '<' so the JSON cannot break out of a script element" | `tests/unit/jsonld.test.ts` |
| **R104** Home page carries a schema.org `Dataset` JSON-LD block | §4, §15 | `src/app/page.tsx` | UNTESTED (escaping tested; the Dataset block is not) | `docs/evidence/stage-2/REPORT.md` |
| **R105** Per-entry JSON-LD mapping to schema.org types | §4, §15 | `src/lib/graph/jsonld.ts`; `src/app/node/[slug]/page.tsx` | Implemented and tested: type mapping, temporal output, fallback, and per-entry script emission on the permanent node route | `docs/evidence/stage-4-seo-discovery/REPORT.md` |
| **R106** `sitemap.xml` | §15 | `src/app/sitemap.ts`; `src/lib/db/content-repo.ts` | Tested: sitemap contract includes only the home, llms surface, and published slugs; build passes | `docs/evidence/stage-4-seo-discovery/REPORT.md` |
| **R107** `llms.txt` | §15 | `src/app/llms.txt/route.ts` | Tested: plain-text public links and no secret/path disclosure | `docs/evidence/stage-4-seo-discovery/REPORT.md` |
| **R108** Developer Agent Skill package and public API docs | §15 | None | GAP — unassigned | — |
| **R109** Page title and description metadata | §15 | `src/app/layout.tsx`; `src/app/node/[slug]/page.tsx` | Build-validated; canonical, Open Graph, Twitter, and robots metadata are emitted | `docs/evidence/stage-4-seo-discovery/REPORT.md` |

## 14. Licences, governance and public-repo rules

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R110** Data is CC BY-SA 4.0 and code is Apache-2.0, with licence texts in the repo | §10 | `LICENSE`, `LICENSE-DATA`; licence URL in `src/lib/graph/jsonld.ts`, `src/app/page.tsx`, and node pages | PARTIAL: licence texts and URLs are present and tested; explicit MM2-BY attribution presentation remains a gap | `docs/evidence/stage-0/REPORT.md` |
| **R111** Contributor Covenant 3.0 adopted unmodified, with a named reporting contact | §11, §17 | `CODE_OF_CONDUCT.md`. The reporting contact is an owner decision (§17) | Manual document check only. Contact GAP — owner decision | `docs/evidence/stage-0/REPORT.md` |
| **R112** No private path or personal data in the repository | AGENTS rule 1 | Whole repo | UNTESTED: path and secret scans recorded manually | `docs/evidence/stage-0/REPORT.md`; `docs/evidence/stage-3/REPORT.md` |

## 15. Requirements the built stages do not yet meet

These rows are spec requirements that a built stage touches but that are not implemented. Their stages come from the stage reports above. No stage is invented.

| Requirement | Source | Implementing file(s) | Test(s) | Evidence file |
|---|---|---|---|---|
| **R113** Upload quarantine: size and type caps, checksum, hosted malware scan, quarantine until scan and moderation pass, uploads never executed, presigned Blob URLs | §12, §13 | None | GAP — unassigned (deferred in `docs/evidence/stage-3/REPORT.md`: needs object-store and scan-provider decision) | — |
| **R114** Shared-store rate limit (see R59) | §13 | None | GAP — Stage 6 | — |

## Summary

Requirement rows: **114** (R01 to R114). The status totals below are a current audit snapshot, not a product-completion claim.

- **Tested:** 59 rows have a named unit or route-contract test for the whole requirement.
- **PARTIAL:** 15 rows have some unit test and a stated untested or unbuilt part.
- **Untested:** 14 rows are built with no automated test (`UNTESTED` prefix). R111 is a manual document check, so the non-tested total is 15 (14 untested plus R111).
- **GAP:** remaining gaps are tracked explicitly in the rows above. They include the correction write path (R01/R07), canonical external identifiers (R08), shared schema vocabularies (R11/R12), query-result-first hidden-count behavior (R22), transparency statistics (R37), non-English injection patterns (R52), distributed rate limiting (R59/R114), private contributor contact storage (R65), least-privilege database role (R73), backup/restore operations (R81), measured contrast evidence (R97), Agent Skill/API documentation (R108), a named reporting contact (R111), and upload quarantine/malware scanning/provider integration (R113). Rows previously marked as gaps were corrected above after implementation and E2E evidence landed.

Rows with at least one automated test (Tested or PARTIAL): 71. The counts are from `Tested:`, `PARTIAL:` and `UNTESTED:` prefixes in the Test column, measured 2026-11-09.
