# Production release evidence

- Git branch: `feat/discovery-graph-list`
- Application revision: `9ad1fda` (production release evidence update)
- Production alias: https://mani-omega-nine.vercel.app
- Vercel deployment: https://mani-1qwb9zgf5-2026oviscaleai.vercel.app
- Vercel inspection: https://vercel.com/2026oviscaleai/mani/A3kxFAv2gL4a8XmUEjV18ifpaNrD

Verified without displaying secrets:

- `/` — HTTP 200; browser graph/list surface rendered with 120 results and no inline-style CSP errors after the CSP fix.
- `/api/health` — HTTP 200; `status: ok`, `service: mani`, `cache-control: no-store`.
- `/robots.txt`, `/llms.txt`, `/sitemap.xml` — HTTP 200.
- Production build completed successfully in Vercel.

The production deployment uses the platform-configured runtime environment. Database migration/rollback evidence remains an operational follow-up because no migration was applied during this application-only release.
