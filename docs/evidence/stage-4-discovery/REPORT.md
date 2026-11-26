# Stage 4 discovery routes evidence

Date: 2026-11-26
Scope: public read-only node, category, and search discovery routes.

## Changes

- Added published-entity read queries in `src/lib/db/content-repo.ts`.
- Added route and pagination helpers in `src/lib/content/routes.ts`.
- Added `/node/[slug]`, `/category/[slug]`, and `/search` App Router pages.
- Added canonical metadata, breadcrumbs, JSON-LD for node pages, stable links,
  category pagination, and bounded search input.
- Added a keyboard-reachable Graph/List toggle. Both views consume the same
  graph payload; list entries link to node and category routes, and selected
  graph relationships link to node routes.
- Agent write access, migrations, deployment, and external repository mutation
  were not changed.

## Deterministic checks

Run from the repository root:

```text
npm.cmd test       PASS — 14 files, 298 tests
npm.cmd run typecheck  PASS
npm.cmd run lint       PASS
npm.cmd run build      PASS
```

Browser validation:

```text
npm.cmd run test:e2e   PASS — 6 tests across desktop Chrome and a true 390px viewport
```

The browser suite covers the Graph/List toggle, the search route, and baseline
`X-Content-Type-Options` / `X-Frame-Options` headers. The harness owns a fresh
Next development server for each run so the two viewport projects cannot race
an already-running server.

The frontend slice was verified by the same four commands after the Graph/List
toggle was added.

The build route inventory included:

- `/node/[slug]`
- `/category/[slug]`
- `/search`

## Limitations

The integration command remains an evidence gap: `npm.cmd run test:integration`
currently exits with code 1 because no `tests/integration/**/*.int.test.ts`
fixtures exist. This report does not claim database or moderation coverage.

This is local evidence for the uncommitted working tree. Live database,
browser, accessibility, deployment, and crawl verification remain required
against an approved preview deployment with non-production data.
