# Stage 2 — Node Ascent front end + Caribbean community data

Date: 2026-11-08. Built test-first; CI green before deploy.

## Front end
- `src/app/_components/NodeAscentGraph.tsx` — client Canvas graph (dark Oviscale
  theme, teal accent, category-coloured flower-burst clusters, glowing hubs, typed
  relationship labels with a **hover / always** toggle, pan/zoom/hover, node panel,
  search) reading data from the server.
- `src/app/page.tsx` — server component: fetches the live graph, renders the graph,
  the Oviscale brand + footer, a **JSON-LD Dataset**, and an **accessible / crawlable
  text list** of every node and its relationships (the screen-reader + SEO fallback).
- `src/lib/graph/layout.ts` — pure, unit-tested presentation logic (type colours,
  deterministic cluster centroids, degree, hub detection). Self-hosted fonts via
  `next/font` (CSP-safe).

## Data — Caribbean / African-Caribbean & Pan-African Manchester
`scripts/seed-caribbean.ts` (idempotent): **42 entities + 59 typed edges**, every one
sourced, authored by **Edwin Luther** (default contributor), community
`caribbean-manchester`. Includes the Kath Locke Centre, Kath Locke, Elouise Edwards,
Abasindi Co-operative, West Indian Sports & Social Club, Windrush Millennium Centre,
the Ahmed Iqbal Ullah RACE Centre, Nigerian Community Greater Manchester, Niamos,
the **1945 Fifth Pan-African Congress** (Chorlton-on-Medlock Town Hall; Nkrumah,
Kenyatta, Padmore, Makonnen, Milliard, Len Johnson), the Manchester Caribbean
Carnival, the 1981 Moss Side riot, historian Shirin Hirsch, and SuAndi.

Graph totals after seeding: **120 nodes, 142 edges, 14 communities**.

## Evidence (all green)
- `npm run test` → **74 tests pass**. `npm run typecheck` → 0. `npm run lint` → 0.
- `npm run build` (next build) → compiled; routes `/`, `/api/graph`, `/api/health`.
- CI (GitHub Actions) on the Stage-2 commit → **success** (typecheck · lint · test ·
  audit · secret-scan) before deploy.

## Flagged defect (research tooling)
Two research agents independently found that `workspace/scripts/web-fetch.mjs`
returns the **wrong page content** when several URLs are fetched in one batched shell
command (it prints "ok" regardless). Single-run fetches are correct; the agents
verified every source with single runs, so the seeded data is sound. The script
should be fixed before batch use. (Workspace tool — tracked separately, not in this
repo.)

## Next (Stage 3)
Write side: the Contribute submission → moderation queue + the append-only ledger;
then uploads with quarantine/scan; shared-store rate limiting; prompt-injection tests.
