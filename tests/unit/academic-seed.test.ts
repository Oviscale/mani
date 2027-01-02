// Academia held 49 rows on 2 January 2027 and every one was a school, a building
// or a physicist who died before 1980. No living academic across the other
// disciplines appeared, and not one entry named a published work. These rows fix
// the first half of that: the academic, the institution, the discipline, and the
// works themselves as cited references.
import { describe, expect, it } from "vitest";
import { academicSeedRows, academicSlug } from "@/lib/content/academic-seed";

const TURING = {
  name: "Alan Mathison Turing",
  institution: "University of Manchester",
  department: "Department not confirmed on the pages read",
  discipline: "Computer science and AI",
  status: "historical",
  affiliation_evidence: "https://api.crossref.org/works/10.1098/rstb.1952.0012",
  works: [
    {
      title: "COMPUTING MACHINERY AND INTELLIGENCE",
      year: 1950,
      venue: "Mind",
      doi_or_url: "https://doi.org/10.1093/mind/lix.236.433",
      established: "Asked whether machines can think and proposed the imitation game.",
      proof_quote: '"title":["I.—COMPUTING MACHINERY AND INTELLIGENCE"]',
      proof_url: "https://api.crossref.org/works/10.1093/mind/LIX.236.433",
    },
  ],
} as const;

describe("academicSlug", () => {
  it("matches the slug the graph already uses for a name with a middle name", () => {
    // The graph holds "alan-turing", not "alan-mathison-turing": a seeder that
    // slugified the full name inserted a DUPLICATE of a person already present.
    expect(academicSlug("Alan Mathison Turing")).toBe("alan-turing");
    expect(academicSlug("David W. Denning")).toBe("david-denning");
    expect(academicSlug("Barbara L. Kelly")).toBe("barbara-kelly");
  });

  it("leaves a two-part name alone", () => {
    expect(academicSlug("Carol Ann Duffy")).toBe("carol-duffy");
    expect(academicSlug("Trevor Cox")).toBe("trevor-cox");
  });
});

describe("academicSeedRows", () => {
  it("skips an academic the graph already holds, under either spelling", () => {
    const rows = academicSeedRows([TURING], new Set(["alan-turing"]));
    expect(rows).toEqual([]);
  });

  it("builds one person row in Academia for a new academic", () => {
    const [row] = academicSeedRows([TURING], new Set());
    expect(row?.slug).toBe("alan-turing");
    expect(row?.label).toBe("Alan Mathison Turing");
    expect(row?.type).toBe("person");
    expect(row?.category).toBe("Academia");
  });

  it("names the institution, the discipline and every work in the summary", () => {
    const [row] = academicSeedRows([TURING], new Set());
    expect(row?.summary).toMatch(/University of Manchester/);
    expect(row?.summary).toMatch(/Computer science and AI/i);
    expect(row?.summary).toMatch(/Computing Machinery and Intelligence/i);
    expect(row?.summary).toMatch(/1950/);
    expect(row?.summary).toMatch(/Mind/);
  });

  it("carries each work and its proof as a reference", () => {
    const [row] = academicSeedRows([TURING], new Set());
    const urls = (row?.references ?? []).map((r) => r.url);
    expect(urls).toContain("https://doi.org/10.1093/mind/lix.236.433");
    expect(urls).toContain("https://api.crossref.org/works/10.1093/mind/LIX.236.433");
    expect(urls).toContain("https://api.crossref.org/works/10.1098/rstb.1952.0012");
  });

  it("links the academic to their institution", () => {
    const [row] = academicSeedRows([TURING], new Set());
    expect(row?.edges).toContainEqual({ rel: "worked at", dstSlug: "university-of-manchester" });
  });

  // The controls. An academic with no work proved is not a featured academic,
  // and a row with no institution cannot be linked to one.
  it("refuses an academic with no works", () => {
    const rows = academicSeedRows([{ ...TURING, works: [] }], new Set());
    expect(rows).toEqual([]);
  });

  it("refuses a work with neither a doi nor a proof url", () => {
    const bare = { ...TURING.works[0], doi_or_url: "", proof_url: "" };
    const rows = academicSeedRows([{ ...TURING, works: [bare] }], new Set());
    expect(rows).toEqual([]);
  });

  it("never invents a department that the research did not confirm", () => {
    const [row] = academicSeedRows([TURING], new Set());
    expect(row?.summary).not.toMatch(/not confirmed/i);
    expect(row?.summary).not.toMatch(/Department of /);
  });
});

// Two collisions found by a dry run against the live graph on 2 January 2027,
// before anything was written. Both would have inserted a row that looked new
// and was not.
describe("names the graph already spells differently", () => {
  const NOVOSELOV = { ...TURING, name: "Kostya Novoselov", institution: "University of Manchester" };
  const BOLTON = { ...TURING, name: "Richard Horrocks", institution: "University of Greater Manchester (formerly University of Bolton)" };

  it("skips Novoselov, whom the graph holds as konstantin-novoselov", () => {
    // academicSlug gives "kostya-novoselov"; the live row is "konstantin-novoselov",
    // so a plain slug comparison reported him as missing and would have made a
    // second Novoselov beside the first.
    expect(academicSeedRows([NOVOSELOV], new Set(["konstantin-novoselov"]))).toEqual([]);
  });

  it("links Bolton's academics to the node that exists, university-of-bolton", () => {
    // The university renamed itself; the graph node did not. An edge to
    // "university-of-greater-manchester" matches no row and is silently not made.
    const [row] = academicSeedRows([BOLTON], new Set());
    expect(row?.edges).toContainEqual({ rel: "worked at", dstSlug: "university-of-bolton" });
  });

  it("still inserts Novoselov when the graph holds neither spelling", () => {
    expect(academicSeedRows([NOVOSELOV], new Set())).toHaveLength(1);
  });
});
