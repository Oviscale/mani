// What a hydration run is allowed to write.
//
// The rule was a `continue` in an untested loop, so deleting it — and writing
// every entry including the broken ones — passed the whole suite. It is a
// tested function now.

import { describe, expect, it } from "vitest";
import { selectWritable } from "@/lib/content/hydrate-gate";

const ok = (slug: string) => ({ entry: { slug }, problems: [] as string[], payload: slug.toUpperCase() });
const bad = (slug: string, ...problems: string[]) => ({ entry: { slug }, problems });

describe("selectWritable", () => {
  it("writes only the entries with no problems, and skips the rest", () => {
    const { writable, skipped } = selectWritable([ok("a"), bad("b", "bad reference"), ok("c")]);
    expect(writable.map((w) => w.entry.slug)).toEqual(["a", "c"]);
    expect(skipped.map((s) => s.entry.slug)).toEqual(["b"]);
  });

  it("CONTROL a single problem is enough to block an entry", () => {
    expect(selectWritable([bad("b", "summary too short")]).writable).toEqual([]);
  });

  it("CONTROL accounts for every entry exactly once", () => {
    const all = [ok("a"), bad("b", "x"), ok("c"), bad("d", "y", "z")];
    const { writable, skipped } = selectWritable(all);
    expect(writable.length + skipped.length).toBe(all.length);
  });

  it("keeps the row's other fields, which the caller needs to do the write", () => {
    expect(selectWritable([ok("a")]).writable[0]?.payload).toBe("A");
  });

  it("CONTROL an empty run writes nothing and skips nothing", () => {
    expect(selectWritable([])).toEqual({ writable: [], skipped: [] });
  });
});
