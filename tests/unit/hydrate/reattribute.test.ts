// A judge refusal usually means the marker names the wrong page, not that the
// claim is unsupported. Measured on 1 January 2027 over the 397 refusals gemini
// recorded across the first nine entries of the 64-entry run: EVERY ONE of the
// 397 claims is stated somewhere in that entry's own fetched sources, and none
// is absent from all of them. Narrowing to castlefield and abigail-irozuru and
// searching for the smallest grounding set: 66 of 73 refused sentences are
// grounded by a SINGLE source and the other 7 by two. None needs three.
//
// fix-citations.mjs cannot repair these because it only acts on sentences its
// own lexical check already calls ungrounded. These sentences pass that check
// against the page they name - the proper nouns and years happen to appear
// there - while the page does not state the claim. The judge knows something
// the lexical check does not, so the judge's refusals are what must drive the
// repair.
//
// Offline: no model is called.
import { describe, expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import path from "node:path";

const load = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", file)).href)) as T;

type Deps = {
  sentencesOf: (body: string) => string[];
  markersIn: (sentence: string) => number[];
  groundSentence: (sentence: string, texts: string[]) => { missing: string[]; missingYears?: string[] };
};
type Mod = {
  MAX_SET: number;
  reattribute: (
    entry: { body: string; sourceText?: string[] },
    refused: Array<{ sentence: string }>,
    deps: Deps,
  ) => { body: string; changed: number; unresolved: number; log: Array<Record<string, unknown>> };
};

const deps = async (): Promise<Deps> => {
  const V = await load<Deps>("validate-prose.mjs");
  return { sentencesOf: V.sentencesOf, markersIn: V.markersIn, groundSentence: V.groundSentence };
};

// Three sources. The claim about the Rochdale Canal is stated only by source 3,
// but the body cites source 1 for it.
const SOURCES = [
  "Castlefield is an inner-city conservation area in Manchester. It was the site of the Roman fort of Mamucium.",
  "The Bridgewater Canal was the world's first industrial canal. Manchester grew around it.",
  "The Rochdale Canal met the Bridgewater Canal at Castlefield in 1805, beside Lock 92 in Manchester.",
];
const WRONG = "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805 [1].";
const entry = () => ({
  body: `## History\n\nCastlefield is in Manchester [1]. ${WRONG}`,
  sourceText: SOURCES,
});
// The judge records the claim with its markers stripped, which leaves a space
// before the full stop. The matcher has to be insensitive to that.
const refusal = [{ sentence: "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805 ." }];

describe("re-attributing a refused sentence", () => {
  it("moves the marker to the page that states the claim", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const out = reattribute(entry(), refusal, await deps());
    expect(out.changed).toBe(1);
    expect(out.unresolved).toBe(0);
    expect(out.body).toContain("beside Lock 92 in 1805 [3].");
    expect(out.body).not.toContain("Lock 92 in 1805 [1].");
  });

  it("leaves every other sentence exactly as it was", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const out = reattribute(entry(), refusal, await deps());
    expect(out.body).toContain("## History");
    expect(out.body).toContain("Castlefield is in Manchester [1].");
  });

  // The repaired marker must never be the set that was just refused, or the
  // entry goes back to the judge carrying the same citation and the loop never
  // terminates.
  it("never hands back the set the judge just refused", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const out = reattribute(entry(), refusal, await deps());
    const line = out.body.split("\n").find((l) => l.includes("Lock 92"))!;
    const V = await load<Deps>("validate-prose.mjs");
    expect(V.markersIn(line.slice(line.indexOf("The Rochdale")))).not.toEqual([1]);
  });

  // A page the judge refused may still state PART of a claim that spans two
  // pages, so it is allowed into a larger set. Measured on 1 January 2027: of
  // the 201 refusals no set could repair while the refused page was excluded
  // outright, 194 are grounded by a different pair that includes it, and only
  // 7 by nothing at all. Excluding it stranded 39 per cent of the work.
  it("lets the refused page join a larger set when it carries part of the claim", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const sources = [
      "The Rochdale Canal met the Bridgewater Canal at Castlefield in 1805.",
      "Lock 92 is a lock in Manchester.",
    ];
    const e = {
      body: "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805 [1].",
      sourceText: sources,
    };
    const out = reattribute(
      e,
      [{ sentence: "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805 ." }],
      await deps(),
    );
    expect(out.changed).toBe(1);
    expect(out.unresolved).toBe(0);
    expect(out.body).toContain("in 1805 [1, 2].");
  });

  // The guard itself, isolated: with ONE source, the refused set is the only
  // set there is, so the entry must come back unresolved rather than carrying
  // the citation the judge has already rejected.
  it("leaves a claim unresolved rather than offering the refused set again", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = {
      body: "Gamma and Delta stood in Salford [1].",
      sourceText: ["Gamma and Delta stood in Salford beside the river."],
    };
    const out = reattribute(e, [{ sentence: "Gamma and Delta stood in Salford ." }], await deps());
    expect(out.changed).toBe(0);
    expect(out.unresolved).toBe(1);
    expect(out.body).toBe("Gamma and Delta stood in Salford [1].");
  });

  // ORDER at size two, where it can actually differ: both a clean pair and a
  // pair reusing the refused page ground the claim, and the clean one wins.
  it("picks the pair that avoids the refused page over one that reuses it", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = {
      body: "Alpha met Beta in Stockport [1].",
      sourceText: [
        "Alpha was a works in Stockport.",
        "Beta was a works in Stockport.",
        "Alpha is recorded in the Stockport register.",
      ],
    };
    const out = reattribute(e, [{ sentence: "Alpha met Beta in Stockport ." }], await deps());
    expect(out.changed).toBe(1);
    expect(out.body).toContain("[2, 3].");
  });

  // ORDER: a page the judge has not refused is preferred, so the refused one is
  // only brought back when nothing else grounds the claim on its own.
  it("prefers a page the judge has not refused over one it has", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const out = reattribute(entry(), refusal, await deps());
    expect(out.body).toContain("in 1805 [3].");
  });

  // NEGATIVE CONTROL: a claim no page states must be left alone, not given a
  // marker. Attaching one would launder it.
  it("leaves a claim no page states untouched and counts it unresolved", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = {
      body: "Castlefield was twinned with Reykjavik by Alderman Gormley in 1911 [1].",
      sourceText: SOURCES,
    };
    const out = reattribute(
      e,
      [{ sentence: "Castlefield was twinned with Reykjavik by Alderman Gormley in 1911 ." }],
      await deps(),
    );
    expect(out.changed).toBe(0);
    expect(out.unresolved).toBe(1);
    expect(out.body).toBe(e.body);
  });

  it("does nothing at all when there are no refusals", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = entry();
    const out = reattribute(e, [], await deps());
    expect(out.body).toBe(e.body);
    expect(out.changed).toBe(0);
  });

  it("uses a pair only when no single page carries the claim", async () => {
    const { reattribute, MAX_SET } = await load<Mod>("reattribute.mjs");
    expect(MAX_SET).toBe(2);
    // The claim needs a name from source 1 AND a year from source 2; the page
    // it cites, source 3, carries neither and is excluded as already refused.
    const sources = [
      "Mamucium was a Roman fort in Manchester.",
      "The Bridgewater Canal opened in 1764.",
      "Castlefield hosts an annual carnival.",
    ];
    const e = {
      body: "Mamucium was a Roman fort and the Bridgewater Canal opened in 1764 [3].",
      sourceText: sources,
    };
    const out = reattribute(
      e,
      [{ sentence: "Mamucium was a Roman fort and the Bridgewater Canal opened in 1764 ." }],
      await deps(),
    );
    expect(out.changed).toBe(1);
    expect(out.body).toContain("[1, 2].");
  });

  it("records what it moved and why", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const out = reattribute(entry(), refusal, await deps());
    expect(out.log).toHaveLength(1);
    expect(out.log[0]).toMatchObject({ from: [1], to: [3] });
  });

  it("does not touch a refusal it cannot find in the body", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = entry();
    const out = reattribute(e, [{ sentence: "A sentence this body does not contain ." }], await deps());
    expect(out.body).toBe(e.body);
    expect(out.changed).toBe(0);
  });

  it("handles an entry with no sources without throwing", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = { body: "A claim [1].", sourceText: [] };
    const out = reattribute(e, [{ sentence: "A claim ." }], await deps());
    expect(out.changed).toBe(0);
    expect(out.body).toBe(e.body);
  });

  // A claim with no proper noun and no year grounds against ANY text, an empty
  // one included. An entry with no sources must therefore still attach nothing:
  // standing in an empty string for the missing source list would hand this
  // claim a marker it has no page for.
  it("never invents a marker for a claim with nothing to check", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const e = { body: "It was later rebuilt and extended [1].", sourceText: [] };
    const out = reattribute(e, [{ sentence: "It was later rebuilt and extended ." }], await deps());
    expect(out.changed).toBe(0);
    expect(out.unresolved).toBe(1);
    expect(out.body).toBe("It was later rebuilt and extended [1].");
  });

  // Defence in depth on the same point: even a refusal carrying NO marker of
  // its own, so nothing is excluded from the pool, must get nothing when the
  // entry has no sources.
  it("attaches nothing when there is no source list to attach to", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    // sourceText is OMITTED, not empty: ?? only fires on a missing value, so a
    // fixture passing [] cannot tell the two fallbacks apart.
    const e = { body: "It was later rebuilt and extended." };
    const out = reattribute(e, [{ sentence: "It was later rebuilt and extended." }], await deps());
    expect(out.changed).toBe(0);
    expect(out.unresolved).toBe(1);
    expect(out.body).toBe("It was later rebuilt and extended.");
  });

  it("keeps the sentence's own end punctuation when it rewrites the marker", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    // No trailing stop at all: the rewrite must not invent one that is not a
    // full stop.
    const e = {
      body: "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805 [1]",
      sourceText: SOURCES,
    };
    const out = reattribute(
      e,
      [{ sentence: "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805" }],
      await deps(),
    );
    expect(out.changed).toBe(1);
    expect(out.body).toContain("in 1805 [3].");
    expect(out.body).not.toContain("!");
  });

  it("logs the claim without clipping a sentence of ordinary length", async () => {
    const { reattribute } = await load<Mod>("reattribute.mjs");
    const long =
      "The Rochdale Canal met the Bridgewater Canal at Castlefield beside Lock 92 in 1805, a junction in Manchester that joined the two waterways together";
    expect(long.length).toBeGreaterThan(100);
    expect(long.length).toBeLessThan(180);
    const e = { body: `${long} [1].`, sourceText: SOURCES };
    const out = reattribute(e, [{ sentence: `${long} .` }], await deps());
    expect(out.changed).toBe(1);
    expect(String(out.log[0]?.sentence)).toHaveLength(long.length + 1);
  });
});
