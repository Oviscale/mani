import { describe, expect, it } from "vitest";
import * as nodeFacts from "@/lib/content/node-facts";
import { parseFacts } from "@/lib/content/node-facts";

type Rejection = { index: number; label: string; reason: string };
type Validated = { facts: ReturnType<typeof parseFacts>; rejected: Rejection[] };

/** Looked up at call time, so a missing export fails the one test, not the file. */
function validateFacts(raw: unknown): Validated {
  const fn = (nodeFacts as unknown as { validateFacts?: (raw: unknown) => Validated }).validateFacts;
  expect(fn, "node-facts must export validateFacts").toBeTypeOf("function");
  return fn!(raw);
}

describe("DEFECT 7 - an infobox row is rejected outright, never shown half-formed", () => {
  it("CONTROL a fully formed row is kept with its date and its source", () => {
    const row = { label: "Population", value: "552,000", as_of: "2023-06-30", source_url: "https://example.org/a" };
    expect(parseFacts([row])).toEqual([
      { label: "Population", value: "552,000", asOf: "2023-06-30", sourceUrl: "https://example.org/a" },
    ]);
  });

  const bad: [string, Record<string, unknown>][] = [
    ["an as-of day that does not exist", { label: "Population", value: "552,000", as_of: "2023-02-30" }],
    ["an as-of month and day out of range", { label: "GVA", value: "GBP 21bn", as_of: "2023-13-40" }],
    ["an as-of that is words", { label: "Jobs", value: "400,000", as_of: "last year" }],
    ["an as-of that is not zero-padded", { label: "Area", value: "115 km2", as_of: "2023-6-5" }],
    ["an as-of that is not a string", { label: "Area", value: "115 km2", as_of: 20230605 }],
    ["an empty as-of", { label: "Area", value: "115 km2", as_of: "" }],
    ["a javascript: source", { label: "B", value: "2", source_url: "javascript:alert(1)" }],
    ["a source carrying credentials", { label: "C", value: "3", source_url: "https://user:pw@example.org/c" }],
    ["a source that does not parse", { label: "D", value: "4", source_url: "not a url" }],
    ["a data: source", { label: "E", value: "5", source_url: "data:text/html,x" }],
    ["a line break in the value", { label: "F", value: "one\ntwo" }],
    ["a carriage return in the label", { label: "G\rH", value: "6" }],
    ["a tab in the value", { label: "I", value: "one\ttwo" }],
    ["a line separator in the value", { label: "J", value: "one\u2028two" }],
    ["a right-to-left override in the value", { label: "K", value: "abc\u202etxt.exe" }],
    ["a direction isolate in the label", { label: "L\u2066M", value: "7" }],
    ["a left-to-right mark in the value", { label: "N", value: "8\u200e" }],
    ["a zero-width space in the label", { label: "O\u200bP", value: "9" }],
  ];

  it.each(bad)("rejects a row with %s", (_name, row) => {
    expect(parseFacts([row])).toEqual([]);
  });

  it.each(bad)("reports the rejection of a row with %s, with its label and a reason", (_name, row) => {
    const result = validateFacts([row]);
    expect(result.facts).toEqual([]);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]!.index).toBe(0);
    expect(result.rejected[0]!.reason.length).toBeGreaterThan(5);
    // The label is reported in a printable form: no control or direction characters.
    expect(result.rejected[0]!.label).not.toMatch(/[\u0000-\u001f\u007f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069]/);
    expect(result.rejected[0]!.label.length).toBeGreaterThan(0);
  });

  it("keeps the good rows around a rejected one, in order", () => {
    const result = validateFacts([
      { label: "Founded", value: "AD 79" },
      { label: "Population", value: "552,000", as_of: "2023-02-30" },
      { label: "Area", value: "115 km2", source_url: "https://example.org/a" },
    ]);
    expect(result.facts.map((f) => f.label)).toEqual(["Founded", "Area"]);
    expect(result.rejected).toEqual([
      { index: 1, label: "Population", reason: expect.stringContaining("as_of") as unknown as string },
    ]);
  });

  it("names the field at fault in the reason", () => {
    const reasons = validateFacts([
      { label: "A", value: "1", as_of: "2023-02-30" },
      { label: "B", value: "2", source_url: "javascript:alert(1)" },
      { label: "", value: "3" },
      { label: "D", value: "" },
      { label: "E", value: "<b>x</b>" },
      { label: "F", value: "one\ntwo" },
      { label: "G", value: "abc\u202edef" },
      "not an object",
    ]).rejected.map((r) => r.reason);
    expect(reasons[0]).toContain("as_of");
    expect(reasons[1]).toContain("source_url");
    expect(reasons[2]).toContain("label");
    expect(reasons[3]).toContain("value");
    expect(reasons[4]).toContain("value");
    expect(reasons[5]).toContain("value");
    expect(reasons[6]).toContain("value");
    expect(reasons[7]).toContain("not an object");
    expect(reasons).toHaveLength(8);
  });

  it("reports a duplicate label and rows past the cap, so no row vanishes unreported", () => {
    const dup = validateFacts([{ label: "Founded", value: "AD 79" }, { label: "FOUNDED", value: "1853" }]);
    expect(dup.facts).toHaveLength(1);
    expect(dup.rejected).toEqual([{ index: 1, label: "FOUNDED", reason: expect.stringContaining("duplicate") as unknown as string }]);

    const many = Array.from({ length: 45 }, (_, i) => ({ label: `L${i}`, value: `${i}` }));
    const capped = validateFacts(many);
    expect(capped.facts).toHaveLength(40);
    expect(capped.rejected).toHaveLength(5);
    expect(capped.rejected[0]).toMatchObject({ index: 40, label: "L40" });
    expect(capped.facts.length + capped.rejected.length).toBe(many.length);
  });

  it("CONTROL a null or absent as_of and source_url is not a rejection", () => {
    const result = validateFacts([
      { label: "A", value: "1", as_of: null, source_url: null },
      { label: "B", value: "2" },
    ]);
    expect(result.rejected).toEqual([]);
    expect(result.facts).toEqual([
      { label: "A", value: "1", asOf: null, sourceUrl: null },
      { label: "B", value: "2", asOf: null, sourceUrl: null },
    ]);
  });

  it("returns no facts and no rejections for anything that is not an array", () => {
    for (const raw of [null, undefined, {}, "facts", 7]) {
      expect(validateFacts(raw)).toEqual({ facts: [], rejected: [] });
    }
  });
});
