# Manchester Mark Two — Phase 2 build specification

**Status:** staged for review; implementation starts only after the phase gate is approved.

This document is the public Mani handoff for Phase 2. Mani remains the
Manchester knowledge product. Shared execution controls, web access, model
providers, audit records, and capability policy are supplied by the central
Oviscale Layer 0 platform; they are not reimplemented or bypassed here.

## Outcomes

Phase 2 will make the graph easier to explore, easier to contribute to, and
safer to extend with reviewed research. It will add stable content routes,
progressive disclosure, stronger accessibility and SEO, moderation workflows,
and a governed research-agent integration.

## Ownership boundary

### Mani owns

- Manchester-specific categories, node and edge schemas, citations, authorship,
  moderation decisions, graph presentation, public content, and research jobs.
- Research workflows such as “books by Manchester authors on history” and
  “iconic political events in Manchester and Greater Manchester over the last
  200 years”.
- The final review decision for whether a candidate belongs in the Mani graph.

### Oviscale Layer 0 owns

- Approved web-fetching, browser, model, MCP, API, and CLI capabilities.
- Allowlists, rate limits, redirect and SSRF controls, MIME/size limits,
  prompt-injection isolation, secrets, queues, cancellation, retries, cost
  limits, and operational telemetry.
- Evidence envelopes, source hashes, provider policy, capability tokens, and
  approval records.

Mani research agents and their specialist subagents must use Layer 0 contracts.
They may not use arbitrary network access, direct credentials, autonomous
publication, or direct graph/database mutation.

## Phase 2 work packages

### P2.1 Stable content and discovery routes

- Add permanent node, category, search, contributor, and submission-review
  routes under the Next.js App Router.
- Keep the accessible list representation as the crawlable fallback for the
  WebGL graph.
- Emit canonical URLs, breadcrumbs, `Dataset`/entity JSON-LD, sitemap, robots,
  Open Graph metadata, and machine-readable content representations.
- Preserve bitemporal and append-only semantics; a correction closes and links
  the old version.

**Acceptance:** every published node has a stable route, metadata, citation
links, a screen-reader list representation, and a passing route/link test.

### P2.2 Centred, layered frontend

- Use a centred responsive shell with a clear header, search, category filter,
  result count, graph/list toggle, and contribution action.
- Present node summary first, then relationships, evidence, authorship, media,
  and history as separate disclosure groups.
- Keep the basic contribution form short; put Markdown, media, and bulk upload
  behind an advanced route with clear quarantine status.
- Test true 390, 768, and 1440 CSS-pixel viewports, keyboard focus, reduced
  motion, error/empty/loading states, and no horizontal overflow.

**Acceptance:** an independent reviewer can navigate the main routes with a
keyboard and screen reader, and the same content is usable in graph and list
views.

### P2.3 Moderation and authorship

- Add a reviewer queue for pending submissions and injection-flagged content.
- Store actor, timestamp, reason, policy revision, evidence IDs, and append-only
  decision ledger records for every transition.
- Keep anonymous submissions attributed to the dedicated anonymous principal;
  do not allow public names to impersonate curators.
- Keep the agent write path disabled until the owner explicitly enables it.

**Acceptance:** no public path can approve content; approval and rejection are
authenticated, audited, tested, and reversible through a new append-only event.

### P2.4 Governed research agent integration

Mani defines research jobs and candidate schemas; Layer 0 performs the bounded
capability execution.

Example job:

```json
{
  "jobId": "mani-research-books-history-001",
  "goal": "Find candidate books about history by authors connected to Manchester",
  "scope": {"region": "Greater Manchester", "period": "any", "category": "Books"},
  "capabilities": ["web.fetch", "source.extract", "deduplicate"],
  "maxSources": 40,
  "requiresReview": true,
  "publish": false
}
```

The agent may delegate bounded subagents for catalogue discovery, archive
verification, entity resolution, timeline extraction, citation checking, and
duplicate detection. Each child inherits a signed task envelope and receives a
smaller capability set; fan-out, depth, time, retry, and cost are bounded.

The output is a quarantined candidate, never an automatic graph write:

```ts
type ResearchCandidate = {
  candidateId: string;
  jobId: string;
  title: string;
  kind: "book" | "person" | "event" | "organisation" | "place";
  claims: Array<{ text: string; sourceEvidenceIds: string[]; confidence: number }>;
  sources: Array<{ url: string; retrievedAt: string; sha256: string; licence?: string }>;
  status: "quarantined" | "needs-review" | "accepted" | "rejected";
};
```

**Acceptance:** test fixtures prove source provenance, schema validation,
deduplication, abstention when evidence is weak, prompt-injection isolation,
rate-limit enforcement, cancellation, and human approval before ingestion.

### P2.5 Media and bulk intake

- Accept Markdown, CSV, JSON, image, audio, and video metadata through a
  quarantine boundary.
- Compare declared and detected MIME type, enforce size/archive limits, hash
  content, scan it, and keep it unparsed until approved.
- Store transcripts, captions, alt text, rights, attribution, and evidence
  references separately from the binary object.

**Acceptance:** unsafe, mismatched, oversized, or unlicensed fixtures remain
  quarantined and are never executed or published.

## Required tests

Run the repository checks plus the following Phase 2 suites:

- Unit/property: IDs, bitemporal correction, schema, JSON-LD, slugs, chunking,
  redaction, confidence, deduplication, and state transitions.
- Contract: Layer 0 API/MCP/CLI envelope, capability inheritance, approval,
  idempotency, cancellation, retry caps, and evidence hashes.
- Integration: routes, search, graph/list parity, moderation, authorship,
  quarantine, storage/indexing, and rollback.
- Browser/accessibility: true responsive widths, keyboard/focus, landmarks,
  dialog semantics, reduced motion, link navigation, screenshots, and layout.
- Security: prompt injection, SSRF, traversal, redirects, MIME confusion,
  archive bombs, XSS/SVG, secrets, authz, rate limits, egress, dependencies,
  and source licence handling.
- Agent evaluation: citation precision/recall, abstention, entity resolution,
  unsafe-content recall, tool choice, cancellation, latency, and cost.

The producer must provide test output and an evidence manifest. An independent
reviewer repeats selected checks. An independent LLM judge receives only the
bounded diff, rubric, evidence IDs/hashes, and test summaries. A disagreement
or insufficient evidence stops the phase.

## Phase gate

Implementation may commence after:

1. The Layer 0 contract revision is identified and approved for Mani use.
2. The public Mani threat model and architecture-initial record are reviewed.
3. P2.1 failing fixtures exist before implementation.
4. Security, accessibility, provenance, and licence checks have owners.
5. Independent QA and human release ownership are named.
6. The current operational control evidence is passing or an explicit owner
   decision records why the phase is not yet a release.

## Explicit non-goals

- No unrestricted crawler, arbitrary browser agent, or direct provider key in
  Mani.
- No LLM-only fact approval or hidden AI-generated content.
- No autonomous PR, publication, database write, or deployment.
- No immediate Rust rewrite or new graph database before measured need.
- No copying of third-party catalogue content without provenance and licence
  review.

## Related public records

- [Project specification](../../spec/SPECIFICATION.md)
- [Requirements matrix](../audit/requirements-matrix.md)
- [Decision log](../DECISIONS.md)
- [Design handoff](../design/PHASE-2-DESIGN-GUIDE.md)
