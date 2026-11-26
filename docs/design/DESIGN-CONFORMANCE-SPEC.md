---
title: Mani design conformance spec
version: v1
created: 2026-11-26
owner: Manchester AI Guild / Oviscale delivery
status: review-baseline
purpose: >
  Consolidate the previously-scattered design references into ONE enforceable target so the
  live app can be held to them. The root problem this fixes: the references below exist but the
  live app reflects almost none of them.
---

# Mani design conformance spec

## Inferred brief (design gate)
- **Key task:** a visitor explores Greater Manchester as one connected, provenance-first archive — finds an entry, sees how it links to others, reads the evidence, and keeps exploring.
- **Audience:** the public (all ages, non-technical), plus AI agents reading the same data; must survive twenty years.
- **Quality bar:** the Connected Papers-class graph workspace in the reference below, calm and editorial, WCAG AA, honest about provenance. The live app is currently a thin shell of this.

## Approved references (annotated board)
| Reference | Location | TAKE | LEAVE | A11y note |
|---|---|---|---|---|
| Oviscale Research Graph mockup | `Oviscale/research-graph-app/mockup.html` + `mockup-render.jpg` + `SPEC-research-graph-connectedpapers-style.md` | 3-column workspace, ranked seed+related left rail, rich right detail panel (actions + summary), time axis, "ask the graph", mode toggle | its "papers/arXiv" content model | dark theme must keep body text at AA; mint is a FILL not text colour |
| Visual target (this delivery) | `docs/design/mani-graph-workspace-target.html` (built by Fable to the reference, Mani content + tokens) | the exact layout, spacing, node/edge treatment, panel structure | nothing — this is the build target | built to AA + 390/768/1440 + reduced-motion |
| Phase-2 design guide | `docs/design/PHASE-2-DESIGN-GUIDE.md` | editorial-archive direction, landmark rules, above/below-fold node layout, visual QA matrix | — | semantic landmarks, graph↔list equivalence |
| Oviscale brand tokens | `Oviscale/research-graph-app/oviscale-brand-tokens.md` | the token sets below | placeholder Arial wordmark | verify `--accent` small-text contrast |
| Engineering standards | `Oviscale/workspace/apps/engineering-standards-control/consumers/mani.md` + `governance/final-design-qa.md` | the final-design-QA gate (live-site evidence, reviewer≠producer) | do not copy Mani code INTO that repo | the gate IS the a11y/responsive enforcement |

## Tokens (authoritative — Oviscale brand)
Dark (default): `--bg #0b1017 · --surface #141e2c · --panel #101828 · --line #243049 · --ink #e7edf0 · --muted #8c9bb0 · --accent #17a888 · --accent-2 #3ee3bd · --seed #22D3AA`
Light: `--bg #ffffff · --surface #f4f8f7 · --panel #ffffff · --line #e4e8e9 · --ink #101828 · --muted #5e6b72 · --accent #0b7d63 · --accent-2 #22D3AA · --seed #22D3AA`
Category node colours (fill/border), all distinct from the mint accent: People `#d9a53c/#b07d1f` · Places `#49b87a/#2f8f5b` · Culture `#dd7a5f/#c2573c` · Tech/retrieval `#5a97d8/#2f6fb0` (extend to 20 categories, keep each distinct and AA against node labels).
Brand mark: ring of 8 ink dots + one highlighted mint dot = the seed/active node. Fonts: Inter (body) + Space Grotesk (display) pending a confirmed brand face (open decision for Edwin).

## The gap — live app vs target (the enforceable checklist)
Live audited 2026-11-26 at `https://mani-2026oviscaleai.vercel.app` (public, 120 results). Each row is a conformance check for review.

| # | Area | Target (reference) | Live now | Verdict |
|---|---|---|---|---|
| C1 | Graph workspace shell | 3-column: ranked left rail + graph centre + rich right detail panel, persistent top bar + context row | single graph canvas with a mode toggle; no seed+ranked rail, no rich detail panel | **MISSING** |
| C2 | Seed / node treatment | seed node = mint ring; neighbour edges mint & thicker; nodes sized by relationship count, coloured by category; year labels | flat nodes, hover labels, `typeColor`/`isHub` only | **PARTIAL** |
| C3 | Three graph modes | Atlas (geographic clusters), Constellation (force graph), Living Map (time-ordered) — *materially distinct* layouts + per-mode legend | one `layoutNodes(view)` switch; distinctness unverified | **VERIFY → likely weak** |
| C4 | Node deep-dive | citation cards (primary/secondary/community), provenance timeline, source quality/licence/retrieval, expandable related `+N more`, "continue exploring" | node page has evidence/provenance block + relationships; no citation cards, no source-quality, no expansion | **PARTIAL** (Phase 3 / Codex lane) |
| C5 | Landing + nav | editorial landing that explains the archive + routes into search/graph/categories; real nav system | thin hero; nav minimal | **MISSING** (Codex lane) |
| C6 | Login / profile MVP | account/session MVP, clearly labelled if auth not yet wired; public opaque contributor id | `login/` + `profile/` routes being scaffolded now | **IN PROGRESS** (Codex lane) |
| C7 | Real content + media | real, attributable, licence-safe entries and images; editorial image cards; never stock-as-evidence | 120 seed entries, no vetted media manifest | **MISSING** → see `src/lib/content/media-manifest.ts` (this delivery) + 6 verified Commons records pending import |
| C8 | Brand + tokens | Oviscale ink+mint, dark default, category colours, brand mark | not applied to the live theme | **MISSING** |
| C9 | "Ask the graph" | inline question field scoped to the entries in view | absent | **MISSING** |
| C10 | Responsive + a11y | 390/768/1440, landmarks, focus-visible, reduced-motion, graph↔list equivalence, AA contrast | list fallback exists; full matrix unproven on live | **VERIFY under final-design-QA** |

## Conformance gate (every slice, before "done")
Run the `final-design-qa` gate (`engineering-standards-control/governance/final-design-qa.md`) against the **live deployed URL** (not a fixture): functionality, visual accuracy vs this target, build, content, 390/768/1440, accessibility (keyboard/focus/contrast/semantics/reduced-motion), navigation/deep-links, performance, links, screenshots with SHA-256 + timestamps, and an **independent reviewer who is not the producer**. Offline fixtures may only pass as `offline-fixture`, never as live-site.

## Delegation (what Codex skipped — now corrected)
- **Design elevation → Fable** produced `mani-graph-workspace-target.html` (this delivery). Codex implements the live app to it.
- **Engineering standards repo** (`engineering-standards-control`) is the source for build/QA governance — adopt by explicit versioned reference per `consumers/mani.md`; never copy Mani code into it.
- **Research repo** (`Oviscale/research-graph-app`) is the source for further graph/interaction references.
- **Producer ≠ reviewer** throughout. Content/media stays metadata-first; no invented citations, image URLs, or DB backfill.

## Build order (agree each before the next)
1. Apply tokens + brand mark + dark default (C8) — small, unblocks everything visually.
2. Graph-workspace shell: left ranked rail + right detail panel (C1), to the target file.
3. Node/edge treatment + category colours + seed ring (C2); make the three modes provably distinct (C3).
4. Node deep-dive: citation cards + provenance + expansion (C4) — Codex is in this lane.
5. Hydrate real content + media from the vetted manifest (C7).
6. Landing/nav (C5) and login/profile MVP labelling (C6) — Codex lane.
7. Final-design-QA on live at 390/768/1440 with independent review (C10), per slice.
