import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  countDistinctSources,
  firstWellFormedReference,
  isWellFormedReference,
  referenceHost,
  referenceProblem,
  sourceKey,
} from "@/lib/content/reference-quality";
import { isRealIsoDate } from "@/lib/content/iso-date";
import type { WikiReference } from "@/lib/graph/shape";

function ref(over: Partial<WikiReference> = {}): WikiReference {
  return { kind: "web", title: "A source", url: "https://example.org/a", publisher: "example.org", accessed: "2026-12-01", ...over };
}

describe("isRealIsoDate", () => {
  it("accepts a real zero-padded day and refuses everything else", () => {
    expect(isRealIsoDate("2024-02-29")).toBe(true);
    for (const bad of ["2023-02-29", "2023-02-30", "2023-13-01", "2023-6-5", "not a date", "", null, undefined, 20230605, "2023-06-05T00:00:00Z"]) {
      expect(isRealIsoDate(bad)).toBe(false);
    }
  });
});

describe("referenceProblem", () => {
  it("CONTROL passes a reference with a title, an http(s) link and a real access date", () => {
    expect(referenceProblem(ref())).toBeNull();
    expect(isWellFormedReference(ref({ url: "http://example.org/a" }))).toBe(true);
  });

  it("names the field at fault", () => {
    expect(referenceProblem(ref({ title: "  " }))).toContain("title");
    // CHANGED 2026-12-14: the fixture carries a publisher, so no url alone is no
    // longer a fault. Stripping the publisher and author restores the fault.
    expect(referenceProblem(ref({ url: null }))).toBeNull();
    expect(referenceProblem(ref({ url: null, publisher: null, author: null }))).toContain("url");
    expect(referenceProblem(ref({ url: "ftp://example.org/a" }))).toContain("url");
    expect(referenceProblem(ref({ url: "https://user:pw@example.org/a" }))).toContain("url");
    // CHANGED 2026-12-14: an ABSENT date is no longer a fault, a stated bad one is.
    expect(referenceProblem(ref({ accessed: null }))).toBeNull();
    expect(referenceProblem(ref({ accessed: "2023-02-30" }))).toContain("accessed");
    expect(referenceProblem(null)).toContain("not an object");
  });

  it("does not require a publisher: that is the layer 2 attribution floor, not well-formedness", () => {
    expect(isWellFormedReference(ref({ publisher: null }))).toBe(true);
  });
});

describe("sourceKey and referenceHost", () => {
  it("normalises host case, a www prefix and a trailing dot", () => {
    expect(referenceHost("https://WWW.Example.ORG./x")).toBe("example.org");
    expect(referenceHost("javascript:alert(1)")).toBeNull();
    expect(referenceHost("not a url")).toBeNull();
  });

  it("ignores path, query and scheme, and title case and spacing", () => {
    expect(sourceKey(ref({ title: " A   SOURCE ", url: "http://www.example.org/b?x=1" }))).toBe(sourceKey(ref()));
  });

  it("CONTROL does not strip a subdomain other than www", () => {
    expect(sourceKey(ref({ url: "https://news.example.org/a" }))).not.toBe(sourceKey(ref()));
  });

  it("has no key for a reference that is not well-formed", () => {
    expect(sourceKey(ref({ accessed: "not a date" }))).toBeNull();
  });
});

describe("countDistinctSources", () => {
  it("counts every input entry exactly once, as distinct, duplicate or malformed", () => {
    // CHANGED 2026-12-14: `ref({ url: null })` keeps the fixture's publisher, so
    // it is now a third DISTINCT source (an offline one) rather than malformed.
    const list = [ref(), ref(), ref({ title: "Another" }), ref({ url: null }), ref({ title: "" }), null];
    const count = countDistinctSources(list);
    expect(count).toEqual({ distinct: 3, duplicates: 1, malformed: 2 });
    expect(count.distinct + count.duplicates + count.malformed).toBe(list.length);
  });

  it("CONTROL twenty copies of one reference are one source", () => {
    expect(countDistinctSources(Array.from({ length: 20 }, () => ref())).distinct).toBe(1);
  });

  it("returns zeros for anything that is not a list", () => {
    expect(countDistinctSources(null)).toEqual({ distinct: 0, duplicates: 0, malformed: 0 });
    expect(countDistinctSources(undefined)).toEqual({ distinct: 0, duplicates: 0, malformed: 0 });
  });
});

describe("firstWellFormedReference", () => {
  it("skips malformed entries and returns the first that can be checked", () => {
    const good = ref({ title: "Good" });
    // CHANGED 2026-12-14: the undated entry is well-formed now, so it is returned
    // first. A bad URL still skips, and a stated bad date still skips.
    const undated = ref({ accessed: null });
    expect(firstWellFormedReference([ref({ url: "javascript:alert(1)" }), undated, good])).toBe(undated);
    expect(firstWellFormedReference([ref({ accessed: "not a date" }), good])).toBe(good);
    // CHANGED 2026-12-14: with a publisher and no url this is a well-formed
    // OFFLINE source, so it is returned. Nothing naming the source is still null.
    expect(firstWellFormedReference([ref({ url: null })])).not.toBeNull();
    expect(firstWellFormedReference([ref({ url: null, publisher: null, author: null })])).toBeNull();
    expect(firstWellFormedReference(null)).toBeNull();
  });
});

// The node page is a server component with no unit harness, so its wiring is
// pinned at the source: the rail headline and the Evidenced chip must be driven
// by the distinct, well-formed count and never by the raw list.
describe("node page wiring", () => {
  const page = readFileSync(path.resolve(import.meta.dirname, "../../src/app/node/[slug]/page.tsx"), "utf8");

  it("counts sources through countDistinctSources", () => {
    expect(page).toContain("const sources = countDistinctSources(refs);");
  });

  it("CONTROL the rail headline shows the distinct count, not stats.total", () => {
    const rail = page.slice(page.indexOf('<dl className="nd-big">'), page.indexOf('<h2 className="nd-eyebrow">Key facts</h2>'));
    expect(rail.length).toBeGreaterThan(50);
    expect(rail).toContain("sources.distinct");
    expect(rail).not.toContain("stats.total");
    expect(rail).not.toContain("refs.length");
  });

  it("CONTROL the Evidenced chip is not lit by a bare reference URL", () => {
    expect(page).toContain("const evidenced = source != null || sources.distinct > 0;");
    expect(page).not.toContain("refs.map((r) => safeSource(r.url))");
  });
});
