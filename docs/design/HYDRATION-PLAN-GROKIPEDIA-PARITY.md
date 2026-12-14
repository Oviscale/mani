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
- Paragraphs are separated by a blank line. Line endings are normalised first, so
  a CRLF or bare-CR body parses exactly as an LF one, and a line holding only
  spaces or tabs is a blank line.
- Every section has an id that no other section on the page holds, so each
  table-of-contents link lands on its own heading. Letters and digits of any
  script are kept in the id, so non-Latin headings stay distinguishable.
- A body may hold at most 120 sections. Past that, every further heading and all
  the text beneath it is dropped, never filed under the last kept heading, and
  the parser reports `truncated`. `scripts/hydrate.ts` warns and names the entry.
- `[n]` anywhere in a paragraph cites `references_json[n-1]`, one-based. A marker
  with no matching reference is never linked. It is kept as literal text, because
  deleting it would also delete a bracketed year the author wrote on purpose, and
  it is counted so `scripts/hydrate.ts` warns before the entry is stored.
- Nothing else is interpreted. No raw HTML, no images in the body, no links: a
  link belongs in `references_json` so it can be cited and counted.

The parser is pure and lives in `src/lib/content/node-body.ts`, so it is unit
tested without a database, like `src/lib/graph/shape.ts`.

### 4.1 Infobox rows

An infobox row (G4) is `label`, `value`, and optionally `as_of` and
`source_url`. A row that fails any rule is rejected whole: it is never shown or
stored with its bad field blanked, because a figure shown without the date or
source it was given reads as better evidenced than it is. The rules, in
`src/lib/content/node-facts.ts`: label and value are non-empty, at most 200
characters, and hold no angle bracket, line break, control character or Unicode
direction-override or invisible character; `as_of`, when present, is a real
`YYYY-MM-DD` day; `source_url`, when present, is an http(s) link with no
credentials; a label appears once; at most 40 rows. `scripts/hydrate.ts` reports
each rejected row with its label and the reason, and skips the entry until the
row is fixed.

## 5. The reference standard

Every reference carries, at minimum, `kind`, `title` and `url`. A hydrated
reference also carries `publisher` (the domain or the publishing body) and
`accessed` (the date the page was actually read, `YYYY-MM-DD`). Grokipedia shows
neither; both are the difference between a citation and a bare link.

A reference is only counted as supporting a claim if an `[n]` marker in the body
points at it. The page states the count of references and the count that are
actually cited, so a padded reference list cannot read as evidence.

A reference **entry** is not a source. What is counted, everywhere a number is
shown or graded, is **distinct, well-formed sources**
(`src/lib/content/reference-quality.ts`):

- **Well-formed** means a non-empty `title`, plus a way for a reader to reach
  the source: either a `url` that is a valid http(s) link, or — when no url is
  stated at all — an `author` or a `publisher`. A title on its own counts toward
  nothing.
- **A url that IS stated must be usable.** `javascript:`, `ftp:`, a credentialed
  URL and anything that does not parse make the reference malformed outright;
  they never fall through to the author test. Only a genuinely absent url does.
- **Offline sources count** (owner's decision, 14 December 2026). All 26 url-less
  references in `data/manifests` are `kind: "book"`; every one carries an
  `author` and not one carries a `publisher`, which is why the rule reads
  author-or-publisher. "Alan Kidd, *Manchester: A History* (2006)" can be checked
  in a library, so calling it malformed understated `/node/manchester`. `note` is
  deliberately excluded: it is free text holding anything from a publisher to a
  page range. Such a source is identified by its attribution plus its title,
  under an `offline:` key that cannot collide with a host.
- **A page's evidence link must use `firstLinkableReference`**, not
  `firstWellFormedReference`. A well-formed reference need not carry a url now,
  so an offline book listed first would otherwise empty the link.
- **`accessed` is optional, and validated only when present.** A stated date
  that is not a real zero-padded `YYYY-MM-DD` day, **or one in the future**, is a
  defect and makes the reference malformed; an absent, null or empty date does
  not. `scripts/hydrate.ts` **calls `accessedDateProblem` rather than carrying its
  own rule**, so agreement on the date is structural, not a coincidence to be
  re-checked. An earlier attempt on 14 December 2026 duplicated the logic and
  claimed they agreed; they did not. The script's own regex plus `new Date()`
  rolled `2023-02-30` over to 2 March, so it STORED three impossible calendar
  dates this file called malformed. `tests/unit/accessed-date-agreement.test.ts`
  feeds one fixture table to both.
- **"Not in the future" allows one day of slack.** A reader at UTC+13 reaches
  their own tomorrow in UTC terms while it is still today here; comparing against
  UTC midnight refused a British contributor their own date for an hour every
  summer night. Two days out is still refused.
- **`scripts/hydrate.ts` applies this same rule.** `checkEntry` calls
  `referenceProblem`, so title, a stated url, an offline source's attribution and
  the accessed date are judged once. It keeps exactly two checks of its own, both
  genuinely its: `kind` must be in `REF_KINDS`, because the database column is an
  enum the library never reads, and a PRESENT `publisher` must be a usable string,
  because a stored empty one renders as a stray separator.
  `tests/unit/reference-gate-agreement.test.ts` runs 13 references through the
  real script entry point and through the library and asserts the same verdict.
  Verified on the real corpus: 325 of 325 entries writable, zero warnings.
- **The failure MODE differs on purpose.** The script is an import gate and
  blocks the whole entry; the library skips the one bad reference and renders the
  page. Which entries a run may write is `selectWritable`
  (`src/lib/content/hydrate-gate.ts`), a tested function rather than a `continue`
  in an untested loop — deleting that guard used to pass the whole suite.
- **A title made only of invisible characters is empty.** Zero-width space,
  joiner, non-joiner, word joiner, BOM and the direction overrides are stripped
  before the emptiness test, so `"\u200B"` no longer passes as a title. Accented
  and non-Latin letters are untouched.
- **An offline source's key names the field it used**, `author:` or `publisher:`,
  so a book AUTHORED by Carnegie and one PUBLISHED by Carnegie with the same title
  stay two sources. Revised
  14 December 2026: `accessed` was briefly required for a reference to count,
  which disqualified 389 of the 476 references in `data/manifests`. On that
  measurement 319 of the 325 reference-bearing manifest rows, which are 270
  distinct slugs, counted zero distinct sources while still listing real,
  titled, linked references below. **That figure is manifest rows, not pages a
  reader saw:** the node page counts `entity.references_json` from the database,
  which does not match the manifests, and how long the strict rule was deployed
  was never established. A reader can open a titled http(s) link without knowing
  when someone last did.
- **The date is still required for layer 2 attribution** (section 6.1,
  `citationsFullyAttributed`), together with `publisher`. That floor claims a
  reader can see who published a source and when it was seen, so an undated
  entry reaches layer 1 and stops there. This is the one place the date
  changes a grade.
- **Distinct** means one count per normalised host plus normalised title. The
  host is lower-cased with a leading `www.` removed; the title is lower-cased
  with its spacing collapsed. Twenty entries for one page are one source.

This applies to the layer floors in section 6.1, to the source count in the node
page's rail, and to the reference half of the "Evidenced" chip.

Known consequence, measured on 14 December 2026 across the 325 entries in
`data/manifests/wiki-batch-*.json`: of 476 references, 389 carry no `accessed`
date and 26 (the books) carry no `url`. Those references are still listed on the
page, but they count as zero sources until they are re-read and dated. No entry
changed layer because of this rule: the corpus graded 319 at layer 0 and 6 at
layer 1 both before and after it.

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

### 6.1 The floors the grader enforces

This table is the standard. `LAYER_FLOORS` in
`src/lib/content/hydration-grade.ts` restates it for the machine, and
`tests/unit/hydration-grade-floors.test.ts` reads this table and fails if the
two disagree. Change a number here and there together, or not at all.

An entry is at a layer only when it meets every floor in that column, and layer
2 also requires every layer 1 floor. A floor that is not met is always named in
the grade's `missing` (layer 1) or `missingLayer2` (layer 2) list, so a report
never shows an entry held back with nothing listed as wrong.

| Floor | Layer 1 | Layer 2 | Why |
| --- | --- | --- | --- |
| Lead | required | required | Text before the first heading is what a reader and a search snippet see first; an entry that opens on a heading has no summary of its subject. |
| Sections | 4 | 6 | Four is the owner's Layer 1 target above and the fewest that makes a table of contents worth having. Six is half as many again, and matches the six H2s the Manchester page had at Layer 0 in section 1, three of which were page chrome: six real sections is the first point clearly deeper than where the work started. |
| Distinct cited sources | 12 | 20 | Twelve is the owner's Layer 1 target above; across four sections it is three sources a section, so no section stands on one source. Twenty holds that density, a little over three a section, across six sections. Counted as distinct, well-formed sources (section 5), never as entries. |
| Reviewed images | 1 | 3 | One is the owner's Layer 1 target above. Layer 2 is defined above as the images layer, so it must ask for more than Layer 1: three is the lead image plus two more, the fewest that gives the page a gallery and not a repeat of the lead. |
| Body words | 250 | 900 | Without a word floor four one-line stubs pass as four sections. 250 is a lead and four sections at about fifty words each, roughly three sentences a block. 900 is a lead and six sections at about 130 words each. For scale, the Manchester page measured 622 words at Layer 0 in section 1, so Layer 1 can be met below that and Layer 2 cannot. |
| Infobox rows | 0 | 4 | Zero at Layer 1 because the `facts` column (migration 007) is not yet applied, so a row cannot be demanded of an entry that has nowhere to store one. Four at Layer 2 because the shortest per-type checklist in `node-facts.ts` has six fields, and four is two thirds of it. |
| Publisher AND access date on every cited source | not required | required | A counted source already has a title and a working link (section 5), but neither says who published it or when it was seen. Those two are what separates a citation from a bare link, so Layer 2 requires both on every cited reference, and none may be malformed. A reader can usually infer the publisher from the link at Layer 1, which is why the floor sits at Layer 2 rather than Layer 1. Revised 14 December 2026: the access date moved here from section 5's well-formedness test, so this is now the only floor it changes. |

Where the numbers came from. The Layer 1 sections, sources and image floors are
the owner's targets stated above. The Layer 1 word floor and every Layer 2
number were first written in code on 13 December 2026 with no line in this plan
behind them; that was a defect, and they were adopted here on 14 December 2026.
They are judgement calls with the reasoning shown, not measurements, and they
are the owner's to move.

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
