# Production release evidence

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
