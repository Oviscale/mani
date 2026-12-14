# Production release evidence

## Current production (graph workspace redesign)

- Git branch: `main`
- Application revision: `f9a4552` ("Rebuild graph page as the 3-column graph workspace (design target)", PR #4)
- Production aliases (both verified serving this revision): https://mani-omega-nine.vercel.app and https://mani-2026oviscaleai.vercel.app
- Vercel deployment: https://mani-gdeoa0z6k-2026oviscaleai.vercel.app
- Deployed: 2026-11-27, via `vercel deploy --prod` (the project is NOT git-connected, so main does not auto-deploy; each release is a manual `vercel deploy --prod`).

### Verified
- `/` — HTTP 200; the 3-column graph workspace renders with 120 real entities / 142 relationships; seed node mint ring, ranked related rail, right detail panel, legend, mode toggles. Confirmed by browser screenshot on both production aliases.
- Evidence states derived from data (Evidenced when a node has a valid source URL, else Unverified); no invented data.

### Gates that ran for this release
- `tsc --noEmit`: 0 errors.
- `eslint src/app`: 0 errors.
- Unit tests (vitest): **336 passing**.
- Production build (`next build`): compiled successfully.
- CI on PR #4 (GitHub Actions): secret scan + `typecheck · lint · test · audit` — both green.
- Independent four-eyes review (reviewer ≠ producer) on the media-manifest validator in the preceding PR #3; design target built by Fable and integrated/gated here.

### Gates NOT run for this release (honest gaps)
- Playwright e2e / 16 accessibility+responsive browser tests: **not run** for f9a4552 (the deploy worktree has no DB/server; the earlier 816545d record below ran them). Live responsive/a11y QA at 390/768/1440 with Playwright is an open item.
- Graph-mode distinctness (Atlas/Constellation/Living Map) is coded-distinct in `layoutNodes` but not yet proven materially distinct with per-mode tests/screenshots.
- `/api/health`, `/api/mcp`, robots/llms/sitemap smokes not re-executed for this revision (unchanged from the prior release; re-verify as part of the next release gate).

The deployment uses the platform-configured runtime environment. No migration was applied (application-only release).

---

## Prior release (read-only agent surface + graph presentation modes)

- Git branch: `feat/discovery-graph-list`
- Application revision: `816545d`
- Production alias: https://mani-omega-nine.vercel.app
- Vercel deployment: https://mani-ollch66kh-2026oviscaleai.vercel.app
- Latest verified deployment: https://mani-1axl9bdfh-2026oviscaleai.vercel.app
- Vercel inspection: https://vercel.com/2026oviscaleai/mani/9Txqgrkv79ekp7JFiPGmVtk2cDX7

Verified without displaying secrets:

- `/` — HTTP 200; browser graph/list surface rendered with 120 results and no inline-style CSP errors after the CSP fix.
- `/api/health` — HTTP 200; `status: ok`, `service: mani`, `cache-control: no-store`.
- `/robots.txt`, `/llms.txt`, `/sitemap.xml` — HTTP 200.
- Production build completed successfully in Vercel.
- Release gates: 318 unit tests, integration tests, 16 Playwright accessibility/responsive tests, typecheck, lint, `npm audit --audit-level=high`, and gitleaks/path scans passed.
- `/api/mcp` production smoke: HTTP 200; tools limited to `search_graph` and `get_entry`; no write tool advertised.

---

## Feature-branch release record (`2579b6d`, from `feat/discovery-graph-list`)

Kept from the feature branch when `main` was merged into it. It records the release between the two above.

- Git branch: `main` (canonical release revision; local checkout retains its historical feature branch name)
- Application revision: `2579b6d` (graph/Vercel fixes and CI path-scan correction; includes discovery, moderation, accessibility, graph, media, SEO, and read-only agent work)
- Production alias: https://mani-omega-nine.vercel.app
- Ready Vercel deployment: https://mani-hwlr58zrm-2026oviscaleai.vercel.app
- Stable aliases observed on the ready deployment: https://mani-omega-nine.vercel.app and https://mani-2026oviscaleai.vercel.app
- A later deployment was observed as `BLOCKED` by Vercel Deployment Protection/SSO; it is not claimed as publicly accessible.

Verified without displaying secrets:

- `/` — HTTP 200; browser graph/list surface rendered with 120 results and no inline-style CSP errors after the CSP fix.
- `/api/health` — HTTP 200; `status: ok`, `service: mani`, `cache-control: no-store`.
- `/robots.txt`, `/llms.txt`, `/sitemap.xml` — HTTP 200.
- Production build completed successfully in Vercel.
- Latest release gates: 318 unit tests, 1 integration test, 22 Playwright tests, typecheck, lint, `npm audit --audit-level=high`, and gitleaks/path scans passed.
- `/api/mcp` production smoke: HTTP 200; tools are limited to `search_graph` and `get_entry`; no write tool is advertised.

The ready deployment returned HTTP 200 with security headers and the expected public routes. Database migration/rollback evidence remains an operational follow-up because no migration was applied during this application-only release. Deployment Protection must not be disabled without explicit owner approval.
