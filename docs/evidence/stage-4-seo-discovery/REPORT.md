# Stage 4 SEO and discovery slice evidence

Date: 2026-11-26
Scope: public read-only SEO and machine-readable discovery surfaces.

## Delivered

- Stable published entity pages at `/node/[slug]`, with citation, permanent
  URL, semantic article markup, canonical metadata, and entity JSON-LD.
- Shared absolute public URL and product metadata helpers.
- Dynamic `sitemap.xml` sourced only from current published entities.
- `robots.txt` allowing public discovery while disallowing `/api/`.
- Plain-text `llms.txt` with public read links and CC BY-SA attribution.
- Requirements matrix entries for R16, R106, R107, and R109 updated.

The slice does not change moderation, uploads, agent/MCP integration, deployment
configuration, migrations, or unrelated UI. The sitemap is explicitly dynamic
so a build never needs database credentials.

## Deterministic checks

```text
npm ci                         PASS — 383 packages, 0 vulnerabilities
npm test -- tests/unit/seo-discovery.test.ts tests/unit/jsonld.test.ts
                               PASS — 2 files, 8 tests
npm run test                   PASS — 14 files, 299 tests
npm run typecheck              PASS
npm run lint                   PASS
npm run build                  PASS — /llms.txt, /node/[slug], /robots.txt, /sitemap.xml present
npm audit --omit=dev           PASS — 0 vulnerabilities
git diff --check               PASS
secret/path scan               PASS — no sensitive path or secret patterns found
```

## Review notes and limits

- The canonical host defaults to `https://mani.manchesteraiguild.com` and can
  be supplied at runtime with `NEXT_PUBLIC_SITE_URL`; owner confirmation of the
  production host remains required before publication.
- Database-backed routes were build-validated without a database by keeping the
  sitemap dynamic. Live route, crawl, accessibility, and preview deployment
  verification remain release-stage checks.
- `npm run test:integration` remains unavailable because this repository has no
  `tests/integration` fixtures; no database integration claim is made here.
- No push or deployment was performed.
