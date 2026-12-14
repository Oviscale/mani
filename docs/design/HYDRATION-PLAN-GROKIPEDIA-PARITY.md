# Hydration plan: Grokipedia-level parity for Mani nodes

Owner: Edwin Luther. Drafted 2026-12-13. Status: Layer 0 in build.

Direction: close the six measured gaps, start Layer 0, and hydrate towards
Grokipedia's level of information points, detail, images, pages and - above all -
references. Then use the links inside the source wikis to build out Mani's own
links and connections.

## 1. The measured gap

Taken in real Chrome on 13 December 2026, same subject on both sites.

| Measure | grokipedia.com/page/Manchester | Mani /node/manchester |
| --- | --- | --- |
| Body words | 17,559 | 622 |
| H2 sections | 15 | 6, of which 3 are page chrome |
| H3 subsections | 40 | 0 |
| Reference entries | 397 | 0 numbered, 2 external links |
| Inline citation marks | 449 | 0 |
| Data tables | 3 | 0 |
| Images | 0 on that page | 1, with licence and credit |
| Last updated, shown | yes, ISO dateModified | no |

Grokipedia is not uniform. Its Lionel Messi article carries a 25-field infobox,
15 captioned images, 13,568 words, 366 references and 1,162 inline marks; its
Manchester article carries no infobox and no images at all. So this plan sets a
floor per data point, not a page to copy.

## 2. The six gaps, and what closes each

| # | Gap | Closed by |
| --- | --- | --- |
| G1 | No H2/H3 section tree; the summary is flat prose | A restricted markdown body format parsed into sections, with a table of contents |
| G2 | No inline citations; references anchor to nothing | `[n]` markers in the body resolved against `references_json`, rendered as numbered superscripts with a back-link from each reference |
| G3 | `hydrated_at` stored, never rendered | A Last updated line in Provenance, and `dateModified` in JSON-LD |
| G4 | No typed infobox per entity type | A new `facts jsonb` column: an ordered list of label/value, each with an optional as-of date and source URL |
| G5 | Edge direction, confidence and source dropped by the relation query | Select them, render inbound and outbound distinctly, and show the edge's own source |
| G6 | Gallery `source_url`, `sha1`, `retrieval_date` held and hidden | Link each gallery caption back to its source page; carry `accessed` on references |

Two honesty defects found alongside them, fixed in the same pass: the licence
`CC BY-SA 4.0` was hardcoded in the Provenance list and the footer instead of
read from `media_license`, and `content_location` fell back to "Greater
Manchester" in a way that read identically to a recorded value.

## 3. What needs a schema change, and what does not

Only one column is new. The rest is format and rendering, which keeps Layer 0
shippable without a data migration.

- `summary text` already holds the body. Sections and inline citation markers are
  a **format** inside it, not new columns. The format is defined in section 4.
- `references_json jsonb` has no sub-field constraint, so `publisher` and
  `accessed` are added to the TypeScript type alone.
- `edges` already carries `rel`, `confidence` and `source`. G5 is a query and a
  render change.
- `facts jsonb` is new: **migration 007**.

## 4. The body format

A hydrated body is a restricted markdown subset, stored in `summary`:

- `## Heading` opens a section, `### Heading` a subsection. Text before the first
  heading is the lead. A heading is the first line of a block; further lines in
  the same block are that section's first paragraph.
- Paragraphs are separated by a blank line.
- `[n]` anywhere in a paragraph cites `references_json[n-1]`, one-based. A marker
  with no matching reference is never linked. It is kept as literal text, because
  deleting it would also delete a bracketed year the author wrote on purpose, and
  it is counted so `scripts/hydrate.ts` warns before the entry is stored.
- Nothing else is interpreted. No raw HTML, no images in the body, no links: a
  link belongs in `references_json` so it can be cited and counted.

The parser is pure and lives in `src/lib/content/node-body.ts`, so it is unit
tested without a database, like `src/lib/graph/shape.ts`.

## 5. The reference standard

Every reference carries, at minimum, `kind`, `title` and `url`. A hydrated
reference also carries `publisher` (the domain or the publishing body) and
`accessed` (the date the page was actually read, `YYYY-MM-DD`). Grokipedia shows
neither; both are the difference between a citation and a bare link.

A reference is only counted as supporting a claim if an `[n]` marker in the body
points at it. The page states the count of references and the count that are
actually cited, so a padded reference list cannot read as evidence.

## 6. Layers

**Layer 0 - render what is already stored, plus the format.** Sections, a table
of contents, numbered inline citations, reference back-links, publisher and
accessed, Last updated, a typed infobox, edge direction and edge source, gallery
source links, the real licence, and an inferred-location marker. No content
research. This is the layer in build.

**Layer 1 - depth.** Rewrite each node body to the sectioned format with a
citation on every substantive claim. Target floor per node: a lead plus at least
four sections, at least twelve cited references, and at least one reviewed image.
Done in batches, grounded, never invented.

**Layer 2 - images and pages.** Raise reviewed-image coverage, and add the
per-type data tables that a subject genuinely has.

**Layer 3 - links from the wikis.** Harvest the internal links inside each source
wiki page, keep those whose target already exists in Mani as an entity, and
propose them as edges with `source` set to the page the link was read from and a
confidence below 1.0 until reviewed. This is how the connection graph grows
without hand-authoring every edge.

## 7. Rules this plan keeps

- Nothing is invented. A fact with no source is left out, and an empty state says
  so plainly.
- A reviewer is never the producer. Grokipedia's own line is "approved by Grok"
  on Grok-written content; Mani keeps an independent reviewer in that seat.
- Absolute dates, never relative-only ones, in anything stored.
- Image licence and attribution stay visible. Grokipedia shows neither and that
  is not a saving to copy.
