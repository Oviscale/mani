# Production release evidence

- Git branch: `feat/discovery-graph-list`
- Application revision: `816545d` (read-only agent surface, graph presentation modes, and Webpack release build)
- Production alias: https://mani-omega-nine.vercel.app
- Vercel deployment: https://mani-ollch66kh-2026oviscaleai.vercel.app
- Latest verified deployment: https://mani-1axl9bdfh-2026oviscaleai.vercel.app
- Vercel inspection: https://vercel.com/2026oviscaleai/mani/9Txqgrkv79ekp7JFiPGmVtk2cDX7

Verified without displaying secrets:

- `/` — HTTP 200; browser graph/list surface rendered with 120 results and no inline-style CSP errors after the CSP fix.
- `/api/health` — HTTP 200; `status: ok`, `service: mani`, `cache-control: no-store`.
- `/robots.txt`, `/llms.txt`, `/sitemap.xml` — HTTP 200.
- Production build completed successfully in Vercel.
- Latest release gates: 318 unit tests, integration tests, 16 Playwright accessibility/responsive tests, typecheck, lint, `npm audit --audit-level=high`, and gitleaks/path scans passed.
- `/api/mcp` production smoke: HTTP 200; tools are limited to `search_graph` and `get_entry`; no write tool is advertised.

The production deployment uses the platform-configured runtime environment. Database migration/rollback evidence remains an operational follow-up because no migration was applied during this application-only release.
