// A line that carries a citation marker but no prose - a bare "[1]" on its own
// line - stripped to the empty string and was still sent to the judge as a
// claim. Measured on 1 January 2027 against the real ferranti-mark-1 body: 25
// such lines, and in the matching run 21 of 68 recorded refusals were empty
// items. Refusals count against the one-third share guard in prune-judged.mjs,
// so empty claims could hold an entry whose prose was never in question.
//
// Offline: no model is called, and the passage builder here is a stub.
import { describe, expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import path from "node:path";

const load = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", file)).href)) as T;

type Deps = {
  sentencesOf: (body: string) => string[];
  markersIn: (sentence: string) => number[];
  stripMarkers: (sentence: string) => string;
};
type Items = {
  MIN_CLAIM: number;
  itemsFor: (
    entry: { body: string; sourceText?: string[] },
    deps: Deps,
    passagesFor: (source: string, sentence: string) => string,
  ) => { items: Array<{ sentence: string; markers: number[] }>;
         skipped: { noMarker: number; noSource: number; noClaim: number } };
};

const deps = await load<Deps>("validate-prose.mjs");
const { itemsFor, MIN_CLAIM } = await load<Items>("judge-items.mjs");

// Shaped like the real defect: prose lines, bare-marker lines, and a line with
// no marker at all.
const BODY = [
  "The Ferranti Mark 1 was the world's first commercially available computer.[1]",
  "[1]",
  "It was delivered to the University of Manchester in February 1951.[1]",
  "[1]",
  "",
  "## Design",
  "",
  "The machine used Williams tubes for storage.[2]",
  "[2]",
  "A sentence with no citation at all.",
].join("\n");

const entry = { body: BODY, sourceText: ["page one", "page two"] };
const passages = (source: string) => (source ? source : "");

describe("a marker without prose is not a claim", () => {
  const { items, skipped } = itemsFor(entry, deps, passages);

  it("sends no empty claim to the judge", () => {
    for (const it_ of items) expect(it_.sentence.trim().length).toBeGreaterThanOrEqual(MIN_CLAIM);
  });

  it("sends the three real sentences", () => {
    expect(items).toHaveLength(3);
    expect(items.map((i) => i.sentence)).toEqual([
      "The Ferranti Mark 1 was the world's first commercially available computer.",
      "It was delivered to the University of Manchester in February 1951.",
      "The machine used Williams tubes for storage.",
    ]);
  });

  it("counts what it left out, rather than dropping it silently", () => {
    expect(skipped.noClaim).toBe(3);
    expect(skipped.noMarker).toBeGreaterThan(0);
  });

  // POSITIVE CONTROL. This is the selection as judge-prose.mjs ran it before the
  // guard: identical but for the claim-length test. It must produce the empty
  // items, or the test above is proving nothing.
  it("CONTROL: the unguarded selection does send empty claims", () => {
    const unguarded: string[] = [];
    for (const sentence of deps.sentencesOf(BODY)) {
      if (deps.markersIn(sentence).length === 0) continue;
      unguarded.push(deps.stripMarkers(sentence).replace(/\s{2,}/g, " ").trim());
    }
    expect(unguarded.filter((s) => s.length === 0)).toHaveLength(3);
    expect(unguarded).toHaveLength(6);
  });

  it("CONTROL: the fixture really contains bare-marker lines", () => {
    expect(BODY.split("\n").filter((l) => /^\[\d+\]$/.test(l.trim()))).toHaveLength(3);
  });
});

describe("judge-prose.mjs uses this module, not its own copy of the loop", () => {
  it("imports itemsFor and no longer builds items inline", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(path.join("scripts", "hydrate", "judge-prose.mjs"), "utf8");
    expect(src).toContain('import { itemsFor } from "./judge-items.mjs";');
    expect(src).toContain("const { items, skipped } = itemsFor(entry,");
    expect(src).not.toContain("items.push({ sentence: stripMarkers(sentence)");
  });
});

// The four boundaries the first fixture did not reach. Each was found by a
// surviving mutant: lowering MIN_CLAIM to 2, relaxing < to <=, dropping the
// `continue` after a missing source, and zeroing the noSource counter all left
// the pin green.
describe("the boundaries of the claim floor and the source test", () => {
  // Marker 3 has no page behind it: sourceText has two entries.
  const EDGE = [
    "Ok.[1]",
    "Ab[1]",
    "A claim whose page was never fetched.[3]",
    "An ordinary supported sentence about the machine.[2]",
  ].join("\n");
  const edge = { body: EDGE, sourceText: ["page one", "page two"] };
  const { items, skipped } = itemsFor(edge, deps, passages);
  const claims = items.map((i) => i.sentence);

  it("keeps a claim of exactly MIN_CLAIM characters", () => {
    expect(MIN_CLAIM).toBe(3);
    expect("Ok.".length).toBe(3);
    expect(claims).toContain("Ok.");
  });

  it("drops a claim one character below the floor", () => {
    expect("Ab".length).toBe(MIN_CLAIM - 1);
    expect(claims).not.toContain("Ab");
  });

  it("does not send a claim whose cited page is missing", () => {
    expect(claims).not.toContain("A claim whose page was never fetched.");
    expect(claims).toEqual(["Ok.", "An ordinary supported sentence about the machine."]);
  });

  it("counts the claim held back for having no source", () => {
    expect(skipped.noSource).toBe(1);
    expect(skipped.noClaim).toBe(1);
  });

  it("CONTROL: marker 3 really has no page, and markers 1 and 2 do", () => {
    expect(edge.sourceText).toHaveLength(2);
    expect(deps.markersIn("A claim whose page was never fetched.[3]")).toEqual([3]);
  });
});
