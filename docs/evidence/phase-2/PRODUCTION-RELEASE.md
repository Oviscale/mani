# Production release evidence

- Git branch: `feat/discovery-graph-list`
- Deployed revision: `d426122` (CSP-compatible graph presentation)
- Production alias: https://mani-omega-nine.vercel.app
- Vercel deployment: https://mani-hkhm5651c-2026oviscaleai.vercel.app
- Vercel inspection: https://vercel.com/2026oviscaleai/mani/C1f1x6Xde1gkenqvUyvpdqQdcs8k

Verified without displaying secrets:

- `/` — HTTP 200; browser graph/list surface rendered with 120 results and no inline-style CSP errors after the CSP fix.
- `/api/health` — HTTP 200; `status: ok`, `service: mani`, `cache-control: no-store`.
- `/robots.txt`, `/llms.txt`, `/sitemap.xml` — HTTP 200.
- Production build completed successfully in Vercel.

The production deployment uses the platform-configured runtime environment. Database migration/rollback evidence remains an operational follow-up because no migration was applied during this application-only release.
