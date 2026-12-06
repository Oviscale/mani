# Programme build record: academia expansion and media hydration (2026-12-06)

Status: shipped to `main`
Owner: Edwin Luther
Author of record: Edwin Luther (commits)
Reviewer: independent gate run (tests, typecheck, lint, build, live real-Chrome sweep)

## Read-before-build gate

Built after reading the Oviscale core engineering standards on GitHub `main`:
`Oviscale/oviscale-engineering-standards` ->
`standards/core-engineering-standards.md` (status active, effective 2026-11-25).
The standard is the engineering-rule authority; this file is a downstream build
record, not a parallel status register. No upstream project, package, model or
template was installed, vendored, executed or deployed: catalogue or research
inclusion is not permission to use (core rule 8).

## 1. Purpose, scope, inputs, outputs (core rule 1)

Purpose: complete the Academia section of the Manchester Mark Two knowledge
graph and raise reviewed-image coverage without fabricating content or sources.

Scope delivered:
- S4: seven Greater Manchester institutions and ten academics added as published
  nodes, each with a written summary, a cited reference and, where a free image
  exists, a reviewed lead image.
- S2: reviewed Commons images added to nodes that were hydrated but imageless,
  where a free, attributable, subject-correct image exists.

Exclusions (left honest-empty by design, no fabrication): local community
groups and leaders with no free image, Mancunian dialect-word entries, abstract
event nodes, and any subject whose only available image is non-free or a logo.

Inputs:
- Node metadata (slug, label, type, category, source): authored from encyclopedic
  fact.
- Summaries: drafted by a grounded model call (Groq `gpt-oss-120b`, cloud free
  tier) constrained to a supplied fact brief, then verified against the brief and
  passed through an en/em-dash guard before write.
- Images: resolved deterministically from each subject's own Wikipedia lead image
  (`pageimages`), then provenance read from Wikimedia Commons `imageinfo`
  (canonical URL, sha1, licence, artist). Nothing fabricated; a wrong guess misses
  and the node stays honest-empty rather than taking a wrong-subject image.

Outputs: `data/seed/expansion-academia-s4.json`, `data/manifests/wiki-batch-21.json`,
`data/manifests/images-batch-08..10.json`, applied to the published graph.

## 2. Fail closed (core rule 2)

- The media-manifest validator approves an image only with a free licence, a
  trusted host, a canonical URL, a well-formed checksum, real (non-placeholder,
  HTML-free) attribution for attribution licences, alt text and a past retrieval
  date. Anything failing is quarantined, never published.
- Summaries under 40 characters or with a malformed reference are skipped, not
  written.
- No auto-publish: images and summaries are reviewed before any DB write.

## 3. Least privilege and human approval (core rule 3)

- Writes use the direct (unpooled) connection for seed/hydrate only; reads are
  force-dynamic. No destructive operation.
- Deployment of application code remains gated: the Vercel project is not
  git-connected, so a push does not auto-deploy. Data-only changes are live via
  force-dynamic reads. Authorising the Vercel GitHub App is an owner action.

## 4. Data flow and egress (core rule 4)

- Only public subject facts and public Commons/Wikipedia metadata leave the
  machine, to the Wikimedia APIs, with a descriptive User-Agent and one request
  per host spaced ~1.2s with 429 backoff.
- No secret, private source, or personal/sensitive data is sent to any model or
  put in this record.

## 5. Provenance (core rule 5)

Every published image carries its Commons source URL, sha1 checksum, licence and
attribution. Every node carries its cited source. Every write is appended to the
append-only `decision_ledger`.

## 6. Tests and evidence (core rule 6)

- Unit: 357 passing (`vitest run`), including the media-manifest validator's
  known-bad battery (non-free licence, placeholder author, missing
  alt/checksum/retrieval-date, http/javascript/data URLs, untrusted host,
  tracking query, bad checksum length, HTML attribution, future date).
- Typecheck (`tsc --noEmit`) and lint (`eslint .`): clean.
- Build (`next build`): clean.
- End-to-end: 38 passing against the live deployment in real Google Chrome
  (`channel: "chrome"`, desktop 1280 and mobile 390), including breadcrumb
  navigation, honest-empty media state, and baseline security headers.
- Live real-Chrome visual check: academic portrait (Geim), institution building
  (Jodrell Bank / Lovell Telescope), football ground (Bury FC / Gigg Lane),
  player portrait (David Silva), and honest-empty (James Chadwick, whose only
  Commons portrait is non-free). Zero console errors.

Note: the Playwright `webServer` starts `next start` without a database
connection, so the local run renders empty pages; validate against the live
deployment with `E2E_BASE_URL=<live>` to exercise the shipped site.

## 7. Architecture evidence (core rule 7)

The build adds data, not architecture. The existing node page, validator and
hydrate path are unchanged. The honest-empty media contract is preserved and
tested.

## Rollback / quarantine

The graph is bitemporal and append-only. A correction closes the current row and
links a replacement; an image can be withdrawn by setting the media state away
from approved. No history is overwritten.

## Commits

- `342272a` S4 academia: 7 institutions + 10 academics (summaries + 15 images)
- `0b7868f` S2 images: 14 reviewed Commons images

## Still owner-gated

- Vercel GitHub App authorisation for auto-deploy on push.
- Living-person governance (consent, objection, takedown) before any public
  promotion of living people.
- Custom domain `mani.manchesteraiguild.com` DNS (currently not resolving; the
  live host is the Vercel deployment URL).
