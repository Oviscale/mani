// A skipped row is not a written row.
//
// build-prose.mjs resumes by slug: `have` held every slug in the output file and
// the candidate list dropped anything already in it. A row written as
// `{ slug, skipped: "the fetched article is about a different subject" }` is in
// that file, so it was never looked at again - not when the subject guard
// changed, and not when the source fetch resolved a better article.
//
// Measured on 1 January 2027 by an adversarial review of the ceiling figure: 63
// rows in b2-fixed4.json carry a skip, and 37 of them are recoverable. The b2 row
// for `hulme` records `resolvedTitle: "Moss Side"`; sources.json now resolves it
// to "Hulme". Twenty-nine of the 55 "different subject" skips pass the CURRENT
// subjectMatches against the CURRENT sources.json. They were frozen by the resume
// set, not refused by the guard.
//
// The decision lives in its own module because the alternative - driving the real
// build-prose.mjs over fixtures, as dedupe-prose.test.ts does - would call a
// provider, which suite-is-offline.test.ts forbids.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { writtenSlugs, upsertResult } from "../../../scripts/hydrate/resume-set.mjs";

// The fixtures are deliberately partial rows - that is the point of the
// predicate - so they are typed as the writer's row shape rather than inferred,
// which under `strict` makes `rows[0].body` an error on a literal that has no
// body and `rows[0]` possibly undefined on an index signature.
type Row = { slug: string; body?: unknown; skipped?: string; error?: string; provider?: string; resolvedTitle?: string };

describe("writtenSlugs", () => {
  it("counts a row that has a body", () => {
    expect([...writtenSlugs([{ slug: "castlefield", body: "Castlefield is an inner-city conservation area [1]." }])])
      .toEqual(["castlefield"]);
  });

  // The defect. Before the fix this returned ["hulme"] and the writer skipped it
  // for ever.
  it("does NOT count a row that was skipped for a different subject", () => {
    const rows = [{ slug: "hulme", skipped: "the fetched article is about a different subject", resolvedTitle: "Moss Side" }];
    expect([...writtenSlugs(rows)]).toEqual([]);
  });

  it("does NOT count a row skipped for too few readable sources", () => {
    expect([...writtenSlugs([{ slug: "george-best", skipped: "only 3 readable sources" }])]).toEqual([]);
  });

  // etihad-stadium was skipped on a transient Mistral HTTP 429. A provider fault
  // is the clearest case of all: nothing about the subject was ever decided.
  it("does NOT count a row that failed on a provider error", () => {
    expect([...writtenSlugs([{ slug: "etihad-stadium", error: "mistral HTTP 429" }])]).toEqual([]);
  });

  // A body must be a body. An empty string is falsy in JavaScript and a
  // whitespace-only body is not, so the second case is the one a length check
  // written as `r.body` alone lets through.
  it("does NOT count a row whose body is empty or whitespace", () => {
    expect([...writtenSlugs([{ slug: "a", body: "" }, { slug: "b", body: "   \n  " }])]).toEqual([]);
  });

  // Found by the mutation round on 1 January 2027, not by design. groq proposed
  // `if (!row?.slug) continue;` -> `return;` and it SURVIVED all nine pins, because
  // none of them put a slug-less row in the file. That mutation does two wrong
  // things at once: it abandons every later row, and it returns `undefined`, so
  // build-prose.mjs's `have.has(...)` throws on a file the writer itself can
  // produce. A row with no slug is skipped, not fatal.
  it("skips a slug-less row and keeps scanning the ones after it", () => {
    const rows: Row[] = [
      {} as Row,
      { slug: "castlefield", body: "A sentence [1]." },
    ];
    expect([...writtenSlugs(rows)]).toEqual(["castlefield"]);
  });

  it("returns an empty Set, never undefined, for a file of slug-less rows", () => {
    const written = writtenSlugs([{} as Row, { body: "orphan" } as Row]);
    expect(written).toBeInstanceOf(Set);
    expect(written.size).toBe(0);
  });

  // Control: a mixed file returns only the bodies. If this ever returns all three
  // the predicate has stopped discriminating and every test above passes for the
  // wrong reason.
  it("returns only the bodied rows from a mixed file", () => {
    const rows = [
      { slug: "castlefield", body: "A sentence [1]." },
      { slug: "hulme", skipped: "the fetched article is about a different subject" },
      { slug: "salford", body: "Another sentence [2]." },
    ];
    expect([...writtenSlugs(rows)].sort()).toEqual(["castlefield", "salford"]);
  });
});

describe("upsertResult", () => {
  // Without this, re-running the writer over a file that already holds a skip for
  // the same slug appends a second row, and every downstream consumer that builds
  // a Map by slug silently takes whichever it reads last.
  it("replaces an existing row for the same slug instead of appending", () => {
    const rows: Row[] = [{ slug: "hulme", skipped: "the fetched article is about a different subject" }];
    upsertResult(rows, { slug: "hulme", body: "Hulme is an inner-city area of Manchester [1].", provider: "openrouter" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.body).toContain("inner-city area");
    expect(rows[0]?.skipped).toBeUndefined();
  });

  it("appends when the slug is new", () => {
    const rows: Row[] = [{ slug: "hulme", body: "x [1]." }];
    upsertResult(rows, { slug: "salford", body: "y [1]." });
    expect(rows.map((r) => r.slug)).toEqual(["hulme", "salford"]);
  });

  // Also from the mutation round: `row = {}` as a default parameter survived,
  // which turns "called with nothing" from a throw into a silent append of an
  // empty row. A row with no slug cannot be matched or looked up later, so it is
  // an error, not a record.
  it("refuses a row with no slug rather than appending an empty one", () => {
    const rows: Row[] = [{ slug: "hulme", body: "x [1]." }];
    expect(() => upsertResult(rows, undefined as unknown as Row)).toThrow();
    expect(rows).toHaveLength(1);
  });

  it("replaces the right row when several are present", () => {
    const rows: Row[] = [{ slug: "a", body: "1" }, { slug: "b", skipped: "s" }, { slug: "c", body: "3" }];
    upsertResult(rows, { slug: "b", body: "2" });
    expect(rows.map((r) => r.slug)).toEqual(["a", "b", "c"]);
    expect(rows[1]?.body).toBe("2");
  });
});

// A comment is not a control. These assert against the LIVE source text, with
// comments stripped, so that reverting the wiring in build-prose.mjs fails here
// even though the explanation above would still read correctly.
describe("build-prose.mjs is wired to it", () => {
  const SOURCE = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "build-prose.mjs"), "utf8");
  const code = SOURCE.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

  it("imports writtenSlugs and upsertResult from resume-set.mjs", () => {
    expect(code).toMatch(/import\s*\{[^}]*writtenSlugs[^}]*\}\s*from\s*["']\.\/resume-set\.mjs["']/);
    expect(code).toMatch(/upsertResult/);
  });

  it("no longer builds the resume set from every row", () => {
    expect(code).not.toMatch(/new Set\(\s*results\.map\(/);
  });

  // Bound in one match: the resume set must be built BY the predicate, not merely
  // near it. A separate `expect(code).toMatch(/writtenSlugs/)` passes on an unused
  // import.
  it("assigns have from writtenSlugs(results)", () => {
    expect(code).toMatch(/have\s*=\s*writtenSlugs\(\s*results\s*\)/);
  });

  it("records a skip through upsertResult, not results.push", () => {
    expect(code).not.toMatch(/results\.push\(\s*\{\s*slug:\s*node\.slug,\s*skipped:/);
    expect(code).toMatch(/upsertResult\(\s*results\s*,\s*\{\s*slug:\s*node\.slug,\s*skipped:/);
  });
});
