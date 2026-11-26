---
goal: Turn Mani from a graph proof-of-concept into a credible public Manchester knowledge product
version: v1
created: 2026-11-26
last_updated: 2026-11-26
owner: Mani maintainers
status: approved-for-build-by-user-request
tags: [mani, product-uplift, graph, provenance, design, content, auth, qa, production]
---

# Mani product uplift specification

**Status:** build specification and release plan. This document does not claim that
the work is complete or live.

## Outcome

Mani will open as a welcoming public landing page, lead visitors into a query-first
knowledge graph, support three visibly different exploration modes, and let every
node expand into a trustworthy evidence-led detail page. It will show a coherent
visual system, reviewed open-source media, a demonstrable profile/login MVP, and a
safe contribution path. The finished release will be proven through browser
journeys, accessibility checks, security scans, screenshots, and a public production
deployment whose commit and URL are recorded together.

## Current evidence and gap statement

- `REQ-UPLIFT-BASELINE`: the current branch has Sigma/graphology, a list fallback,
  contribution validation, moderation routes, SEO endpoints, JSON-LD, and media
  metadata fields. Existing evidence reports green local technical checks.
- `REQ-UPLIFT-GAP`: the home route is currently a graph-first surface; no polished
  landing route or profile/login UX exists; node evidence is shallow; media is not
  hydrated with reviewed public assets; graph mode differences are not proven as
  user-meaningful; and the stable Vercel alias has previously served an older
  renderer. These are product and release gaps, not reasons to mark the baseline
  complete.
- `CON-UPLIFT-RELEASE`: PR `Oviscale/mani#2` is open and requires human merge;
  Vercel preview protection is enabled and must not be disabled without owner
  approval.

## Observable product requirements

- `REQ-LAND-1`: `/` is a public landing page with a clear value proposition,
  featured stories, category entry points, trust/provenance explanation, calls to
  Explore and Contribute, and a responsive visual hierarchy.
- `REQ-LAND-2`: `/explore` is the graph application. It starts from a query or a
  curated result set, reports visible and hidden counts, and keeps a text list
  equivalent to the visual graph.
- `REQ-GRAPH-1`: Atlas, Constellation, and Living Map have distinct interaction
  models, legends, labels, filters, and deterministic layout contracts. Each mode
  has a browser test proving its visible behavior.
- `REQ-GRAPH-2`: selecting a node opens a rich inspector with summary, provenance,
  citation status, media status, related nodes, and an expand action. `+N more`
  reveals additional relationships without losing the current node.
- `REQ-NODE-1`: `/node/:slug` contains a readable narrative, facts, citation cards,
  provenance timeline, related entries, source quality/licence, and safe media when
  reviewed. Empty states explain exactly what is unknown.
- `REQ-NODE-2`: every citation and edge can be followed to its source or related
  permanent entry; external links are safe HTTP(S) links and internal links are
  canonical node URLs.
- `REQ-CONTENT-1`: launch seed content is sourced from approved open datasets and
  public-domain/compatible media only. Every imported item records source,
  retrieval date, licence, attribution, transformation, and human review state.
- `REQ-AUTH-1`: `/login`, `/profile`, and `/contribute` provide an MVP account
  experience. The UI must state whether authentication is connected, avoid fake
  identity claims, and keep private contact routes server-side.
- `REQ-AUTH-2`: authentication is provider-backed before production account data is
  accepted. Until then, profile is a clearly labelled preview and contribution uses
  the existing anonymous/public-safe flow.
- `REQ-DESIGN-1`: visual tokens, typography, spacing, cards, buttons, graph
  controls, evidence states, and mobile behavior are implemented from one design
  source in `src/app/globals.css` and reusable components.
- `REQ-RELEASE-1`: a production URL, exact GitHub commit, Vercel deployment, test
  evidence, and screenshot evidence are recorded together after human approval.

## Security, privacy, and licensing controls

- `SEC-UPLIFT-1`: submitted, imported, cited, and fetched text is untrusted data;
  it is never treated as instructions. Validate with strict schemas and escape all
  rendered text.
- `SEC-UPLIFT-2`: no credentials, private contributor contact routes, unpublished
  content, local paths, or raw environment values enter source, fixtures, screenshots,
  prompts, or delegated-model inputs.
- `SEC-UPLIFT-3`: media is quarantined until type/size/checksum, malware scan,
  licence, attribution, alt text, and moderation state are all present. No guessed
  image URL or citation is allowed.
- `SEC-UPLIFT-4`: profile/account work uses least privilege, constant-time auth,
  secure cookies, CSRF protection where applicable, rate limits, audit logging, and
  a separate private contact store. Agent write remains off.
- `SEC-UPLIFT-5`: open-source research records the URL, retrieval date, licence,
  scope, evidence, and human review decision. External model use receives only
  sanitized, bounded, non-confidential material.

## Constraints, assumptions, and approvals

- `CON-UPLIFT-1`: Next.js App Router, Neon/Postgres, Sigma.js/graphology, Vercel,
  raw SQL migrations, and current public-by-default repository rules remain in force.
- `CON-UPLIFT-2`: GitHub pushes and production publication are explicitly in scope
  for this request, but PR merge remains a human action under workspace policy.
- `CON-UPLIFT-3`: the stable canonical host is the approved runtime value of
  `NEXT_PUBLIC_SITE_URL`; no Guild-owned hostname is invented.
- `ASSUMPTION-UPLIFT-1`: the owner will choose an authentication provider, seed
  categories/counts, named reporting contact, upload scanner, and legal wording
  before real accounts or public uploads are enabled.
- `GATE-UPLIFT-1`: no production account, upload, or imported dataset is enabled
  until the owner decisions above and the applicable engineering/research-control
  records are attached to the release evidence.
- `GATE-UPLIFT-2`: no claim of “complete” is made until all required journeys pass
  on the promoted production URL, not only in a local build.

## Source of truth and generated files

- `FILE-UPLIFT-SOURCE`: product copy, route composition, components, tokens, graph
  contracts, migrations, tests, and research manifests are editable sources.
- `FILE-UPLIFT-GENERATED`: `.next/`, Playwright `test-results/`, screenshots created
  during QA, lockfile changes from approved dependency updates, and deployment
  metadata are derived outputs. They are never hand-edited or treated as source.
- `FILE-UPLIFT-DATA`: imported seed records are generated from a versioned manifest
  and importer. The manifest and provenance records are the source of truth; the
  database is a deployable projection.

## Phased implementation plan

### Phase 0 — baseline, research, and design contract

Goal: remove ambiguity before broad implementation.

- `TASK-0-1`: reconcile all Mani session findings, current branch/PR/Vercel state,
  existing plans, requirements matrix, and evidence into this specification.
- `TASK-0-2`: read the active engineering standards and applicable provenance,
  licence, security, accessibility, and authentication records; attach source URLs,
  retrieval dates, and approval state to the research register.
- `TASK-0-3`: create a compact design contract covering colors, typography, grid,
  card anatomy, map legends, evidence states, imagery treatment, and mobile breakpoints.
- `TEST-0-1`: plan validator confirms every requirement maps to a task and test;
  all referenced existing files resolve; no unsupported placeholder remains.

### Phase 1 — public landing and navigation shell

Goal: a first-time visitor understands Mani and can reach Explore, Learn, Contribute,
Governance, Data, and Profile.

- `TASK-1-1`: split the graph explorer from the home marketing surface; add `/explore`.
- `TASK-1-2`: build hero, featured entries, category rail, “how the archive works”,
  provenance trust panel, contribution CTA, and footer navigation.
- `TASK-1-3`: add `/login` and `/profile` MVP preview surfaces with explicit connected/
  not-connected states and no fabricated account data.
- `TASK-1-4`: implement shared responsive shell and design tokens in
  `src/app/_components/` and `src/app/globals.css`.
- `TEST-1-1`: Playwright click-through at 390, 768, and 1440 CSS pixels reaches
  every public route; screenshot review confirms hierarchy, contrast, focus, and no
  horizontal overflow.

### Phase 2 — graph modes rebuilt as product features

Goal: mode selection changes what the visitor can understand and do.

- `TASK-2-1`: replace broad initial loading with query-result-first state and a
  curated empty/featured state; show visible/hidden counts.
- `TASK-2-2`: Atlas emphasizes category neighborhoods and supports category filters.
- `TASK-2-3`: Constellation emphasizes relationship paths, focus node, degree/edge
  legend, and neighbor expansion.
- `TASK-2-4`: Living Map uses borough/place facets and time controls with a clear
  geographic/time legend. It must not pretend that unlocated entries have a map
  position.
- `TASK-2-5`: add deterministic fixtures and interaction telemetry-free browser
  assertions for each mode; preserve list fallback and reduced-motion behavior.
- `TEST-2-1`: each mode has different DOM markers, legends, control labels, layout
  coordinates, and click-through behavior. A screenshot set is retained as evidence.

### Phase 3 — deep node, citations, and expandable graph context

Goal: a node visit becomes a useful research session rather than a label and list.

- `TASK-3-1`: extend the public read model for summary, facts, edge provenance,
  citation type, source quality, retrieval date, licence, and confidence.
- `TASK-3-2`: implement citation cards and a provenance timeline on
  `src/app/node/[slug]/page.tsx`; distinguish primary, secondary, and community
  sources without inventing authority.
- `TASK-3-3`: add server-backed related-node pagination/expansion and `+N more`
  controls in the inspector and node page.
- `TASK-3-4`: add “continue exploring” journeys by category, place, time, and
  relationship; every result has a permanent URL.
- `TEST-3-1`: fixture with >10 relations proves first render, expansion, safe links,
  citation state, keyboard operation, and back/forward navigation.

### Phase 4 — real open content and visual hydration

Goal: the product feels alive because content is real, attributable, and reviewed.

- `TASK-4-1`: create a source manifest and importer for approved open sources,
  beginning with a small representative set across all twenty categories.
- `TASK-4-2`: add an image manifest containing URL/checksum, rights, licence,
  attribution, alt text, caption, retrieval date, and review state.
- `TASK-4-3`: import only records that pass schema, provenance, licensing, and
  moderation checks; retain rejected records in a non-public quarantine report.
- `TASK-4-4`: use image treatment and editorial cards that complement the graph;
  never use stock imagery as if it were Manchester evidence.
- `TEST-4-1`: every seeded record resolves to its source and licence; automated
  privacy/licence/path scans pass; human content review signs the manifest.

### Phase 5 — contribution, profile, and governance MVP

Goal: visitors can understand and safely begin contributing.

- `TASK-5-1`: select and configure the approved auth provider; add account/session
  tests without exposing credentials or personal data.
- `TASK-5-2`: connect profile identity to private contact route storage with a public
  opaque contributor id; add export/delete/appeal semantics required by policy.
- `TASK-5-3`: improve contribution form with draft validation, source guidance,
  media rights fields, preview, and submission status.
- `TASK-5-4`: finish moderation, corrections, takedown, appeal, transparency, and
  Code of Conduct contact surfaces after owner/legal decisions.
- `TEST-5-1`: unauthenticated, authenticated, reviewer, and appeal journeys prove
  authorization boundaries, append-only events, rate limits, and safe failure.

### Phase 6 — production hardening and release

Goal: the promoted site is reproducible, observable, accessible, and honest.

- `TASK-6-1`: run unit, integration, typecheck, lint, build, dependency, secret,
  path, migration, API contract, and accessibility checks.
- `TASK-6-2`: run browser journeys on preview and production at 390/768/1440,
  including landing, graph modes, node expansion, citations, media, profile, login,
  contribution, keyboard, reduced motion, and error states.
- `TASK-6-3`: verify GitHub commit, Vercel deployment, aliases, runtime config,
  headers, sitemap, robots, llms, and no deployment drift.
- `TASK-6-4`: capture release evidence and ask for human merge/promotion approval.
- `TEST-6-1`: release checklist has zero unexplained failures and contains URLs,
  commit SHA, deployment id, screenshots, logs, test counts, and rollback commit.

## Delegated research and implementation policy

`TASK-AI-1`: Claude, Fable, Gwen, or other approved agents may be assigned isolated
sanitized tasks such as design critique, source discovery, copy alternatives, or
test-case generation. Their outputs are advisory. The producer never performs final
review; a separate reviewer verifies against local source, licence, security, and
deterministic tests. No evidence will claim a model was used unless the provider,
purpose, bounded input class, output, and review are recorded.

## Acceptance matrix

| Area | Pass condition | Evidence |
|---|---|---|
| Landing | visitor reaches Explore/Contribute/Profile and understands trust model | browser transcript + screenshots |
| Graph modes | all three modes are visually and behaviorally distinct | fixtures + Playwright + screenshots |
| Node depth | citations, provenance, related expansion, and media state are usable | route tests + browser transcript |
| Content | every imported item has provenance/licence/review state | versioned source/media manifests |
| Account MVP | login/profile states are honest and authorization is enforced | auth route tests + browser journey |
| Accessibility | keyboard, reduced motion, text alternative, contrast, no overflow | automated a11y + manual review |
| Security | scans clean, private data excluded, headers/rate limits verified | CI output + release checklist |
| Production | promoted URL serves the exact reviewed commit | GitHub/Vercel evidence |

## Risks and stopping conditions

- `RISK-1`: unavailable standards/research or legal decisions stop external content,
  auth, uploads, and production publication; continue only with local UI work.
- `RISK-2`: a protected or stale Vercel alias stops release claims; verify deployment
  identity before reporting live.
- `RISK-3`: weak source licences or guessed imagery stop import; quarantine the item.
- `RISK-4`: graph performance or WebGL failure stops visual-only acceptance; retain
  the list view and ship no inaccessible graph claim.
- `RISK-5`: auth/provider secrets or private data stop the auth phase; keep the
  preview UI disconnected and clearly labelled.

## Immediate build order

1. Implement Phase 1 landing/navigation/profile preview.
2. Implement Phase 3 node depth and relation expansion contract.
3. Rebuild Phase 2 mode semantics against deterministic fixtures.
4. Hydrate Phase 4 only after the source/licence manifest is approved.
5. Complete Phase 5 auth/contribution after provider and governance decisions.
6. Run Phase 6 and stop for human merge/promotion where required.

## Related records

- [Project specification](../spec/SPECIFICATION.md)
- [P2.1 SEO/discovery plan](./P2.1-seo-discovery-slice-v1.md)
- [P2.2 visual/content plan](./P2.2-visual-content-completion-v1.md)
- [Requirements matrix](../docs/audit/requirements-matrix.md)
- [Phase 2 design guide](../docs/design/PHASE-2-DESIGN-GUIDE.md)
- [Production release evidence](../docs/evidence/phase-2/PRODUCTION-RELEASE.md)
