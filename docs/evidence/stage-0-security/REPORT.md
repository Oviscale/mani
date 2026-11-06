# Stage 0 — Security & testing evidence

Date: 2026-11-06. Added retroactively after the owner (correctly) noted security
and testing must be done **as we build and before we deploy**. From here these
checks are the pre-deploy gate (see `.github/workflows/ci.yml`).

## Automated tests — PASS

`npm run test` (Vitest) — **46 tests, 3 files, all passing**
(`docs/evidence/stage-0-security/tests-typecheck-lint.txt`).

Security controls now have regression tests:
- **Constant-time auth** (`checkBearer`, `constantTimeEqual`) — fails closed (503
  when unset), 401 on mismatch/missing/wrong-scheme, accepts correct secret.
- **Rate limiter** — allows up to limit, blocks +1 with `retry-after`, resets per
  window, tracks keys independently, bounds memory by eviction.
- **Security headers / CSP** — HSTS preload, nosniff, Referrer-Policy,
  Permissions-Policy, `X-Frame-Options: DENY`; CSP carries the nonce,
  `frame-ancestors 'none'`, `object-src 'none'`, and **no `unsafe-eval` in prod**.
- **Request-id sanitisation** — rejects spaces, over-length, and `<script>` payloads.
- **Checksum migrations** — refuses to run when an applied migration's checksum
  changed (tamper-evident) or a file is missing; plans only pending files.
- **Health route** — 200 + `status: ok`, never leaks the DB URL, `no-store`.

## Static / dependency / typing — PASS

- `npm run typecheck` (`tsc --noEmit`) — **0 errors**.
- `npm run lint` (eslint-config-next) — **0 problems**.
- `npm audit` — **0 vulnerabilities**.
- Trivy (deps + secrets + misconfig) — **clean, exit 0**.
- Bandit (Python SAST) — clean (n/a).

## Secret scanning — one real finding, caught and remediated

**Incident (recorded in full).** An interim commit accidentally included
`.gitleaks-report.json`, a scan artifact that **embedded a real secret**: the
`VERCEL_OIDC_TOKEN` JWT that `vercel link` had written into the (git-ignored)
`.env.local`. The first CI `secret-scan` job and the automated commit security
review **both flagged it** (CI exit 1; review HIGH). The gates worked.

**Remediation applied:**
- Removed `.gitleaks-report.json`; added `.gitleaks-report*.json` to `.gitignore`.
- Hardened the CI secret-scan: added a **JWT pattern** (`eyJ…\.eyJ…`), narrowed
  the exclusion to **only** `.env.example`, and added a step that **fails if any
  real `.env*` file is tracked**.
- Re-ran the scan → **clean**; only `.env.example` is tracked.

**Residual risk (disclosed):** the leaked value is a **short-lived Vercel OIDC
federation token** (audience-restricted to Vercel), in a **private** repo. It
remains in history at commit `fc7ecae` and cannot be force-purged without GitHub
Support (force-push is disallowed here). Risk is low and the token expires on its
own; flagged to the owner.

**Other secret coverage (clean):** Trivy secret scan (exit 0) and the git-tracked
scan (no matches). Note: the workspace `security-scan.mjs` gitleaks step is
environment-broken here (demands a baseline file) and its bundled ESLint step
can't spawn `npx`; the CI secret-scan + Trivy are the working gates.

## Hardening applied this pass

- JSON-LD injection safety: `<` escaped to `<` in the home page structured data.
- `.github/workflows/ci.yml`: typecheck · lint · test · `npm audit --audit-level=high`
  + a secret-scan job, on every push and PR — the **pre-deploy gate**.
- `package-lock.json` committed for reproducible `npm ci` in CI.

## Still outstanding (later stages, tracked in the plan)

Shared-store (global) rate limiting · prompt-injection test suite · upload
quarantine + malware scan (feature not built) · Playwright e2e · DB-integration
tests against a Neon branch · formal `security-review` skill + full Stage-7
pre-deploy audit · WAF/firewall · Doppler-canonical secrets. Vercel should be set
to require the CI check before promoting to production.
