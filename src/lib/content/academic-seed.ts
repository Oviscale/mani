/**
 * Turns a researched roster of Manchester academics into entity rows.
 *
 * Academia held 49 published rows on 2 January 2027. Every one was a school, a
 * building, or a physicist of the Rutherford generation; no living academic in
 * sociology, law, music, architecture, education or the environment appeared at
 * all, and not a single entry named a published work. The roster this module
 * consumes was compiled from Crossref records and university staff pages, and
 * each work carries the URL that proves it exists.
 *
 * Two rules are enforced here rather than left to the seeder:
 *
 *   - An academic with no proved work is not added. The point of the row is the
 *     work; a name with nothing attached is the gap being fixed, not a fix.
 *   - The slug drops a middle name or initial, because the graph already holds
 *     "alan-turing" and "konstantin-novoselov". Slugifying the full name as the
 *     roster spells it would have inserted a second Turing beside the first.
 */

export interface AcademicWork {
  title: string;
  year: number;
  venue: string;
  doi_or_url: string;
  established: string;
  proof_quote?: string;
  proof_url: string;
}

export interface Academic {
  name: string;
  institution: string;
  department?: string;
  discipline: string;
  status?: string;
  affiliation_evidence?: string;
  works: readonly AcademicWork[];
}

export interface SeedReference {
  kind: "web";
  title: string;
  url: string;
  note: string;
}

export interface AcademicRow {
  slug: string;
  label: string;
  type: "person";
  category: "Academia";
  summary: string;
  references: SeedReference[];
  edges: { rel: string; dstSlug: string }[];
}

const slugify = (s: string): string =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * First name, last name. A middle name or initial is dropped, because that is
 * how the graph already spells the people it holds.
 */
export function academicSlug(name: string): string {
  const parts = name.trim().split(/\s+/).filter((p) => p.length > 0);
  const picked = parts.length <= 2 ? parts : [parts[0] ?? "", parts[parts.length - 1] ?? ""];
  return slugify(picked.join(" "));
}

/**
 * Slugs the graph already uses for a person the roster spells differently. Both
 * were found by a dry run against the live graph before anything was written:
 * each looked like a new academic and is in fact a row that exists.
 */
const PERSON_ALIASES: Record<string, string> = {
  "kostya-novoselov": "konstantin-novoselov",
};

/**
 * The institution node as the GRAPH spells it, which is not always the
 * institution's current name. Bolton renamed itself the University of Greater
 * Manchester; the node is still "university-of-bolton", and an edge to a slug no
 * row carries is simply never made - silently, because the insert is a select.
 */
const INSTITUTION_ALIASES: Record<string, string> = {
  "university-of-greater-manchester": "university-of-bolton",
};

/** The institution's node slug, current name resolved to the node that exists. */
const institutionSlug = (institution: string): string => {
  const base = slugify(institution.replace(/\s*\((?:formerly|previously)[^)]*\)\s*/i, " ").trim());
  return INSTITUTION_ALIASES[base] ?? base;
};

const isHttp = (u: unknown): u is string =>
  typeof u === "string" && /^https?:\/\/\S+$/i.test(u.trim());

/** Title Case for a roster title shouted in capitals by a Crossref record. */
const readableTitle = (t: string): string =>
  t === t.toUpperCase() && /[A-Z]{4}/.test(t)
    ? t.toLowerCase().replace(/(^|[\s(:—-])([a-z])/g, (_m, b: string, c: string) => b + c.toUpperCase())
    : t;

function summarise(a: Academic, works: readonly AcademicWork[]): string {
  const tense = a.status === "historical" ? "worked" : "works";
  const lead = `${a.name} ${tense} in ${a.discipline.toLowerCase()} at the ${a.institution.replace(/^the\s+/i, "")}.`;
  const listed = works
    .map((w) => `${readableTitle(w.title)} (${w.venue}, ${w.year}) ${w.established.replace(/\.$/, "")}.`)
    .join(" ");
  return `${lead} Key published work: ${listed}`.replace(/\s+/g, " ").trim();
}

export function academicSeedRows(
  roster: readonly Academic[],
  existingSlugs: ReadonlySet<string>,
): AcademicRow[] {
  const rows: AcademicRow[] = [];
  for (const a of roster) {
    const slug = academicSlug(a.name);
    const alias = PERSON_ALIASES[slug];
    if (existingSlugs.has(slug) || existingSlugs.has(slugify(a.name))) continue;
    if (alias !== undefined && existingSlugs.has(alias)) continue;

    // Every work must be provable. One unprovable work disqualifies the row
    // rather than being quietly dropped, because a partial list presented as
    // "key published works" is the same overclaim in a smaller size.
    const works = a.works ?? [];
    if (works.length === 0) continue;
    if (works.some((w) => !isHttp(w.doi_or_url) && !isHttp(w.proof_url))) continue;

    const references: SeedReference[] = [];
    if (isHttp(a.affiliation_evidence)) {
      references.push({
        kind: "web",
        title: `${a.name} — ${a.institution}`,
        url: a.affiliation_evidence.trim(),
        note: "evidence for the institutional affiliation",
      });
    }
    for (const w of works) {
      if (isHttp(w.doi_or_url)) {
        references.push({ kind: "web", title: readableTitle(w.title), url: w.doi_or_url.trim(), note: `published in ${w.venue}, ${w.year}` });
      }
      if (isHttp(w.proof_url) && w.proof_url.trim() !== w.doi_or_url.trim()) {
        references.push({ kind: "web", title: `Record for ${readableTitle(w.title)}`, url: w.proof_url.trim(), note: "catalogue record proving the work exists" });
      }
    }

    rows.push({
      slug,
      label: a.name,
      type: "person",
      category: "Academia",
      summary: summarise(a, works),
      references,
      edges: [{ rel: a.status === "historical" ? "worked at" : "works at", dstSlug: institutionSlug(a.institution) }],
    });
  }
  return rows;
}
