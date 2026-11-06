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

## Secret scanning — PASS (committed repo)

- **git-tracked secret scan** — grep over all tracked files for DB passwords,
  `postgres://…:…@`, private keys, tokens → **no matches**. `.env.local` is **not
  tracked** (only `.env.example` with empty placeholders).
- The DB credential lives only in Vercel env (encrypted) and the local
  `.env.local`; it is never committed.

### Broken gates found and handled (verify-the-gate)
- The workspace `security-scan.mjs` **gitleaks** step aborts in this environment
  (demands a `.gitleaks-baseline.json`; earlier, a missing `.gitleaks.toml`). Its
  bundled **ESLint** step fails to spawn `npx` here. Both are wrapper/environment
  faults, **not findings**. Secret coverage is provided instead by Trivy (clean),
  the git-tracked scan (clean), and the license-free CI secret-scan job. A
  `.gitleaks.toml` is committed so gitleaks runs correctly where its binary works.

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
