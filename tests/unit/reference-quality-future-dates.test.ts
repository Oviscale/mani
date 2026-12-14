// One definition of a usable `accessed` date across the script and the library.
//
// 14 December 2026. `scripts/hydrate.ts` rejected an empty string and a future
// date; `src/lib/content/reference-quality.ts` accepted both. The same reference
// was therefore storable or not depending on which code looked at it. Settled in
// favour of the stricter reading, because a date in the future is always a data
// error, and in favour of treating empty as absent, because that is what the
// optional-date rule already means everywhere else.
//
// No clock is injected: the fixtures are far enough from today that the year
// alone decides, so the tests cannot drift or flake.

import { describe, expect, it } from "vitest";
import { countDistinctSources, isWellFormedReference, referenceProblem } from "@/lib/content/reference-quality";
import type { WikiReference } from "@/lib/graph/shape";

function ref(over: Partial<WikiReference> = {}): WikiReference {
  return { kind: "web", title: "A source", url: "https://example.org/a", publisher: "example.org", ...over } as WikiReference;
}

describe("a future accessed date", () => {
  it.each([["2999-01-01"], ["2100-06-30"]])("is refused (%s)", (accessed) => {
    const r = ref({ accessed } as Partial<WikiReference>);
    expect(referenceProblem(r)).toContain("accessed");
    expect(isWellFormedReference(r)).toBe(false);
    expect(countDistinctSources([r])).toEqual({ distinct: 0, duplicates: 0, malformed: 1 });
  });

  it("CONTROL a past date is accepted", () => {
    expect(referenceProblem(ref({ accessed: "2020-01-01" } as Partial<WikiReference>))).toBeNull();
  });

  it("CONTROL an absent date is still accepted", () => {
    expect(referenceProblem(ref())).toBeNull();
    expect(referenceProblem(ref({ accessed: null } as Partial<WikiReference>))).toBeNull();
  });

  // The message must say WHY, or a hydration log reading "accessed is not a real
  // YYYY-MM-DD date" against a perfectly well-formed 2999-01-01 is a dead end.
  it("says the date is in the future rather than malformed", () => {
    expect(referenceProblem(ref({ accessed: "2999-01-01" } as Partial<WikiReference>))).toContain("future");
    expect(referenceProblem(ref({ accessed: "not a date" } as Partial<WikiReference>))).not.toContain("future");
  });
});
