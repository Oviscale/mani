// A citation marker written AFTER the full stop it belongs to silently detaches
// the marker from its own sentence. sentencesOf splits on /(?<=[.!?])(\s+)/, so
// "Queen Elizabeth II handed over the Royal Charter . [1] A multistorey tower"
// is two sentences: the first carries NO marker and is reported uncited,
// ungrounded and year-inventing, while the second is credited with a source for
// a claim it does not make.
//
// Measured on 1 January 2027 across the 208 bodies in b2-pruned-or22.json: 703
// occurrences in 29 entries. The seven entries blocked from publication after
// the judge pass carried 60 to 122 each, and in university-of-salford all five
// reported faults were one sentence shape repeated - every example ends
// "... Royal Charter ." with the marker on the far side of the stop.
//
// Offline: no model and no network.
import { describe, expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";

const load = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", file)).href)) as T;

type Mod = {
  ABBREVIATIONS: string[];
  rejoinTrailingMarkers: (body: string) => { body: string; moved: number };
};
type Validate = { sentencesOf: (body: string) => string[]; markersIn: (s: string) => number[] };

const REAL =
  "The Royal College of Advanced Technology became the University of Salford on 10 February 1967, when Queen Elizabeth II handed over the institution's Royal Charter . [1] A multistorey chemistry tower was built in the 1960s.";

describe("a marker written after the sentence terminator", () => {
  it("moves back in front of the stop, so the sentence it supports carries it", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const out = rejoinTrailingMarkers(REAL);
    expect(out.moved).toBe(1);
    expect(out.body).toContain("Royal Charter [1]. A multistorey");
    expect(out.body).not.toContain("Charter . [1]");
  });

  it("is why the check fired: before the move the first sentence has no marker", async () => {
    const V = await load<Validate>("validate-prose.mjs");
    const before = V.sentencesOf(REAL);
    const first = before.find((s) => s.includes("Royal Charter"))!;
    expect(V.markersIn(first)).toEqual([]);

    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const after = V.sentencesOf(rejoinTrailingMarkers(REAL).body);
    const fixed = after.find((s) => s.includes("Royal Charter"))!;
    expect(V.markersIn(fixed)).toEqual([1]);
  });

  it("leaves no sentence opening with somebody else's marker", async () => {
    const V = await load<Validate>("validate-prose.mjs");
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const opens = (b: string) => V.sentencesOf(b).filter((s) => /^\s*\[\d/.test(s));
    expect(opens(REAL).length).toBe(1);
    const after = rejoinTrailingMarkers(REAL).body;
    expect(opens(after).length).toBe(0);
    // the sentence count does not change - the marker moves, the prose does not
    expect(V.sentencesOf(after).length).toBe(V.sentencesOf(REAL).length);
  });

  it("closes the gap when no space was left at all", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const out = rejoinTrailingMarkers("He signed in 2003.[4] He left later.");
    expect(out.moved).toBe(1);
    expect(out.body).toBe("He signed in 2003 [4]. He left later.");
  });

  it("carries a run of markers across together", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const out = rejoinTrailingMarkers("The club moved in 2003. [4] [7] The ground was sold.");
    expect(out.moved).toBe(1);
    expect(out.body).toBe("The club moved in 2003 [4] [7]. The ground was sold.");
  });

  it("carries a comma list across as one marker", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const out = rejoinTrailingMarkers("It opened in 1896. [1, 2] It closed in 1950 [3].");
    expect(out.moved).toBe(1);
    expect(out.body).toBe("It opened in 1896 [1, 2]. It closed in 1950 [3].");
  });

  it("moves a question mark and an exclamation mark too", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    expect(rejoinTrailingMarkers("Who owns it? [2] Nobody knows.").body).toBe(
      "Who owns it [2]? Nobody knows.",
    );
    expect(rejoinTrailingMarkers("It burned down! [5] It was rebuilt.").body).toBe(
      "It burned down [5]! It was rebuilt.",
    );
  });

  // NEGATIVE CONTROL - the house form must come out byte-identical, or the
  // normaliser is rewriting prose that was already correct.
  it("leaves a body already in house form untouched", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const house = "It opened in 1896 [1]. It closed in 1950 [2]. The site is now flats [3].";
    const out = rejoinTrailingMarkers(house);
    expect(out.body).toBe(house);
    expect(out.moved).toBe(0);
  });

  // A marker that OPENS a line is the writer's own paragraph marker, not a
  // trailing one: pulling it onto the line above would move text between
  // paragraphs.
  it("never pulls a marker across a line break", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const two = "The mill closed in 1959.\n[1] It reopened as a museum.";
    expect(rejoinTrailingMarkers(two).body).toBe(two);
    expect(rejoinTrailingMarkers(two).moved).toBe(0);
  });

  it("leaves a decimal number alone", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const dec = "The site covers 3.14 [1] hectares.";
    expect(rejoinTrailingMarkers(dec).body).toBe(dec);
    expect(rejoinTrailingMarkers(dec).moved).toBe(0);
  });

  it("leaves an abbreviation's own full stop in place", async () => {
    const { rejoinTrailingMarkers, ABBREVIATIONS } = await load<Mod>("marker-position.mjs");
    expect(ABBREVIATIONS).toContain("Ltd");
    const abbr = "It was run by Ferranti Ltd. [1] of Hollinwood.";
    expect(rejoinTrailingMarkers(abbr).body).toBe(abbr);
    expect(rejoinTrailingMarkers(abbr).moved).toBe(0);
  });

  it("counts every move it made", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const out = rejoinTrailingMarkers("A. [1] B. [2] C [3]. D. [4]");
    expect(out.moved).toBe(3);
  });

  it("handles an empty body without throwing", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    expect(rejoinTrailingMarkers("")).toEqual({ body: "", moved: 0 });
  });

  // An entry whose body is absent must come back empty, never the four letters
  // "null" or the nine letters "undefined" written into the prose.
  it("turns an absent body into the empty string, not its own name", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    expect(rejoinTrailingMarkers(undefined as unknown as string).body).toBe("");
    expect(rejoinTrailingMarkers(null as unknown as string).body).toBe("");
  });

  it("collapses a double space inside a comma list to one", async () => {
    const { rejoinTrailingMarkers } = await load<Mod>("marker-position.mjs");
    const out = rejoinTrailingMarkers("It opened in 1896. [1,  2] It closed in 1950.");
    expect(out.moved).toBe(1);
    expect(out.body).toBe("It opened in 1896 [1, 2]. It closed in 1950.");
  });
});

describe("the correction step applies it", () => {
  const src = () =>
    readFileSync(path.join(process.cwd(), "scripts", "hydrate", "fix-citations.mjs"), "utf8");

  it("fix-citations.mjs imports marker-position.mjs", () => {
    expect(src()).toContain("marker-position.mjs");
  });

  // Bound in ONE match on the stripped source: the call has to sit before the
  // per-sentence loop, or the markers are still detached when grounding runs.
  it("calls rejoinTrailingMarkers before it walks the sentences", () => {
    const stripped = src()
      .split("\n")
      .filter((l) => !l.trim().startsWith("//"))
      .join("\n");
    const call = stripped.indexOf("rejoinTrailingMarkers(");
    const walk = stripped.indexOf("sentencesOf(");
    expect(call).toBeGreaterThan(-1);
    expect(walk).toBeGreaterThan(-1);
    expect(call).toBeLessThan(walk);
  });
});
