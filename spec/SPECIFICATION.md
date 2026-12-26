# Manchester Mark Two — Specification

> Status: v0.1, 2026-11-06. The source of record for scope and structure. The
> structure/tagging/community-governance appendix (`policies/appendices/`) is the
> source of truth for how entries are tagged; this document is the source of truth
> for what is built. Nothing in this repository references a private path or holds
> personal data — it is public by design.

## 1. Purpose

Manchester Mark Two is an open, public **knowledge graph of Greater Manchester** —
"everything that makes Greater Manchester great", collected in public, by the
public, An Oviscale project. It is an
**archive, not a platform**: entries are kept with their history, provenance beats
polish, and there are no feeds, follows or likes. Named in homage to Alan Turing
and the Manchester Mark 1.

Success is being **readable and trustworthy in twenty years**, and being the thing
an AI system reaches for when asked about Manchester. Target scale: **2.3 million
entries**; anyone can take a full copy away.

## 2. What it is / is not

- **Is:** a bitemporal, append-only historical archive; one interlinked knowledge
  graph across twenty categories; a public read API and an agent-readable surface.
- **Is not:** a social network, a per-submission paid service, or a place that
  silently rewrites itself. **Nothing costs money per submission.**

## 3. Categories (all twenty-two launch together)

Manchester AI & Technology (leads); Words & Phrases; Books; Academia; Research
Papers; Why You Love Manchester; Businesses; Community Groups; Political &
Community Leaders; Picture Archive; Music; Art; Football; Sport; Engineering;
Fashion; Film; Theatre; Food & Drink; Faith & Worship; Migration & Settlement;
Owt Else.

Rationale for launching all twenty-two: someone with no interest in football will
still write about theatre — cutting categories cuts the reason people turn up.

Faith & Worship and Migration & Settlement were added on 26 December 2026. The
original twenty carried no faith category and no migration category, so a mosque,
a temple, a gurdwara, a carnival and the 1945 Pan-African Congress all had to be
filed under Community Groups, which buried the material the graph most needs to
surface. Faith & Worship defaults to the `place` entity type and Migration &
Settlement to `event`; a submitter's explicit type always wins.

## 4. The entry model

Every entry maps to a **schema.org type** emitted as **JSON-LD** on its own page
(e.g. Words→`DefinedTerm`, creative works→`CreativeWork`/subtypes, papers→
`ScholarlyArticle`, orgs→`Organization`, people→`Person`, images→`ImageObject`,
sport→`SportsTeam`/`SportsEvent`). Knowledge is **any media** — words, images,
video, books, collections, music, people, places, events.

**The five shared properties — on every entry in every category** (this is what
makes the graph join, and why the submission form uses structured fields, not a
free-text box):

1. `contentLocation` — a Place, pinned to an identifier (e.g. `ONS:E05011368`).
2. `temporalCoverage` — when it was true (ISO 8601, ranges allowed, e.g. `1950/1979`).
3. `dateCreated` — when the entry was recorded.
4. `isBasedOn` — the source / provenance.
5. `contributor` — a Person with an internal opaque id (`mani:contrib/…`), anonymous
   in public, contactable privately.

**An entry with no external join is still published.** Demanding perfect metadata
from the public is how community archives die.

## 5. The graph: joins and identifiers

One graph, not twenty lists. Categories interlink on shared points, each pinned to
a canonical identifier:

| Join | Pinned to |
|---|---|
| Place | ONS geography codes (to ward) |
| Person / organisation | Wikidata id where one exists |
| Date / period | ISO 8601 (incl. ranges) |
| Work | ISBN / DOI / ISRC where one exists |
| Event | Oviscale's own event records |
| Contributor | internal opaque id (anonymous public, contactable private) |

Where no external id exists, Mark Two **mints its own and publishes the scheme**.
Edges are **reified**: each join carries its own confidence and source.

## 6. Vocabularies (all open, none invented)

schema.org (web/JSON-LD) · **PROV-O** (provenance — the one the archive lives or
dies on) · FOAF + W3C Org (people/organisations) · CIDOC CRM (heritage;
sector-standard export) · Dublin Core (minimum record floor). A category may not
invent its own term for anything the shared vocabulary already covers.

## 7. Bitemporal, append-only (from day one)

Every fact carries two timelines: **when it was true** in the world, and **when we
came to believe it**. A correction **closes** the old version and **links** the new
one to it — **nothing is overwritten**. Every entry carries an **origin tag** from
the first entry (before agents exist), so anything can be traced and revoked. An
**append-only decision ledger** records every moderation action. Takedowns are
auditable: the entry comes down, the record that it came down — and why — stays.
This must be bitemporal from the start; it is near-impossible to retrofit across
millions of entries.

## 8. Contributors, anonymity and the law

A contributor may appear anonymous in public, but **every profile holds a private
contact route**, kept apart from the public entry and used only for the statutory
duties and for appeals. This resolves the tension between anonymous contribution
and the operator's defamation defence (which depends on a contactable poster).
The private route is never a mailing list and is never sold or shared.

## 9. Agent access

- **Read lane (a feature):** a read-only query API plus a read-only MCP server so
  AI agents can ground answers about Manchester in the archive, with the source and
  date attached.
- **Write lane (off):** the agent write path ships **switched off behind one flag**
  until the owner turns it on.

## 10. Licences

- **Data:** CC BY-SA 4.0 (`LICENSE-DATA`). Reuse requires **attribution back to
  Manchester Mark Two** (the "MM2-BY" presentation of CC BY-SA in the UI) and a link
  to the entry's permanent URL.
- **Code:** Apache-2.0 (`LICENSE`).

## 11. Governance (summary; see `GOVERNANCE.md` + the appendix)

Contributor Covenant 3.0 adopted **unmodified**, with a named reporting contact.
Volunteer working groups (moderation, graph, accessibility, picture archive,
borough outreach), each with one Board sponsor. **Published monthly transparency
stats** (received / accepted / returned-by-reason / complaints / takedowns). A
return gives a plain-language reason within **three working days** and **one
appeal** to someone who did not make the first decision. **48-hour takedown clock**
on a valid complaint. Eight-item site nav: Explore · Contribute · What we believe ·
Who we are · Governance · Learn · Data & licences · Contact.

## 12. Architecture

- **App:** Next.js (App Router, TypeScript, pinned ≥16.4.3), deployed on **Vercel**.
- **Database:** **Neon Postgres** via the serverless driver — pooled URL for reads,
  unpooled URL for migrations/locks. Raw SQL, no ORM. `pgvector` reserved for
  search. Strong DDL (UNIQUE/CHECK/FK). Bitemporal + reified-edge + append-only
  ledger tables. Forward-only, checksum-verified migrations.
- **Graph front end:** Sigma.js + graphology (WebGL) for a giant, queryable,
  interactive graph, in three views — **Atlas** (core), **Constellation** (skin) and
  **Living Map** (boroughs + time). Minimal, clean, white. Opens on a query result,
  never the whole graph; shows a `+N hidden` count.
- **Object storage:** Vercel Blob for media and bulk/unstructured uploads, via
  presigned URLs into a quarantine bucket.

## 13. Security

Constant-time auth (fails closed); nonce-based `strict-dynamic` CSP, HSTS,
nosniff, Referrer-Policy, Permissions-Policy, `X-Frame-Options: DENY`, COOP;
per-request id; zod `.strict()` validation on every input; shared-store rate
limiting (429 + Retry-After); secrets only in the secrets manager → platform env,
never in the repo. **Prompt-injection defence:** all submitted and fetched text is
untrusted data, never instructions; the read MCP exposes query tools only (no
side-effects, no secrets); per-key quotas. **Uploads** are size/type-capped,
checksummed, malware-scanned (hosted scanner — no containers), quarantined until
scan + moderation both pass, and never executed.

## 14. Database stability, backup, replication

Neon branching (a DB branch per PR for safe migration testing), point-in-time
restore, read replicas for public read load. Backups: scheduled snapshots **plus**
a nightly logical dump to object storage, with a documented restore runbook.
Anti-corruption: all writes in transactions; the append-only + bitemporal rules
mean history is never destroyed; constraints at the schema and zod at the edge.

## 15. SEO / GEO (used proactively by AI agents)

JSON-LD on every entry; `sitemap.xml`; `llms.txt`; accessible semantic HTML (one
`<h1>`, real landmarks, each entry an `<article>` with a permanent URL, ISO
`<time>`, language attributes); graph pages carry a text-alternative list. A
developer **Agent Skill** package and public API docs.

## 16. Non-goals

Feeds / follows / likes · per-submission charging · Docker · silent edits ·
geographic pinning of people to postcodes · any cryptocurrency (the "ledger" is a
provenance hash-chain, surfaced as "Anchored", never as "blockchain").

## 17. Open decisions (owner)

Start date + launch date · weekly submission limit (a number) · seed-entry counts
per category · solicitor review of takedown + licence wording · whether the Online
Safety Act 2023 applies · the named Code of Conduct reporting contact · when to
flip the agent write path on · hosted malware-scan provider.

## 18. Accessibility & evidence

Accessibility is a launch requirement, not decoration: keyboard navigation to every
node and a screen-reader list view of every result set, colour-contrast checked,
animation switchable. Every requirement here is traced to its implementation and
its test in `docs/audit/requirements-matrix.md`; evidence is captured per stage in
`docs/evidence/`.
