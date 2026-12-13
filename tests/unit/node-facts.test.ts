import { describe, expect, it } from "vitest";
import { parseFacts, FACT_FIELDS_BY_TYPE } from "@/lib/content/node-facts";

describe("parseFacts", () => {
  it("returns an empty list for anything that is not an array", () => {
    for (const input of [null, undefined, {}, "facts", 7, true]) {
      expect(parseFacts(input as never)).toEqual([]);
    }
  });

  it("keeps a well-formed fact with a label and a value", () => {
    expect(parseFacts([{ label: "Founded", value: "AD 79" }])).toEqual([
      { label: "Founded", value: "AD 79", asOf: null, sourceUrl: null },
    ]);
  });

  it("drops a fact with no label or no value", () => {
    expect(parseFacts([{ label: "", value: "x" }, { label: "y", value: "" }, { value: "z" }, { label: "w" }])).toEqual([]);
  });

  it("keeps an as-of date only when it is a real YYYY-MM-DD", () => {
    const facts = parseFacts([
      { label: "Population", value: "552,000", as_of: "2023-06-30" },
      { label: "GVA", value: "GBP 21bn", as_of: "2023-13-40" },
      { label: "Jobs", value: "400,000", as_of: "last year" },
    ]);
    expect(facts.map((f) => f.asOf)).toEqual(["2023-06-30", null, null]);
  });

  it("keeps a source URL only when it is http or https and carries no credentials", () => {
    const facts = parseFacts([
      { label: "A", value: "1", source_url: "https://example.org/a" },
      { label: "B", value: "2", source_url: "javascript:alert(1)" },
      { label: "C", value: "3", source_url: "https://user:pw@example.org/c" },
      { label: "D", value: "4", source_url: "not a url" },
    ]);
    expect(facts.map((f) => f.sourceUrl)).toEqual(["https://example.org/a", null, null, null]);
  });

  it("rejects a label or value containing angle brackets, so no markup can reach the page", () => {
    expect(parseFacts([{ label: "<b>X</b>", value: "1" }, { label: "X", value: "<img onerror=1>" }])).toEqual([]);
  });

  it("trims whitespace on label and value", () => {
    expect(parseFacts([{ label: "  Founded  ", value: "  AD 79  " }])[0]!).toMatchObject({ label: "Founded", value: "AD 79" });
  });

  it("keeps document order and caps a pathological list", () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ label: `L${i}`, value: `${i}` }));
    const facts = parseFacts(many);
    expect(facts.length).toBeLessThanOrEqual(40);
    expect(facts[0]!.label).toBe("L0");
  });

  it("drops a duplicate label, keeping the first", () => {
    const facts = parseFacts([{ label: "Founded", value: "AD 79" }, { label: "Founded", value: "1853" }]);
    expect(facts).toHaveLength(1);
    expect(facts[0]!.value).toBe("AD 79");
  });
});

describe("FACT_FIELDS_BY_TYPE", () => {
  it("names a field set for every entity type the schema allows", () => {
    for (const type of ["place", "person", "org", "music", "work", "event", "media"]) {
      expect(FACT_FIELDS_BY_TYPE[type], `missing field set for ${type}`).toBeDefined();
      expect(FACT_FIELDS_BY_TYPE[type]!.length).toBeGreaterThan(0);
    }
  });

  it("CONTROL an unknown type has no field set, so nothing is invented for it", () => {
    expect(FACT_FIELDS_BY_TYPE["spaceship"]).toBeUndefined();
  });

  it("uses distinct field names within each type", () => {
    for (const [type, fields] of Object.entries(FACT_FIELDS_BY_TYPE)) {
      expect(new Set(fields).size, `duplicate field in ${type}`).toBe(fields.length);
    }
  });
});

describe("MUTATION GAPS - rules a mutation run found unguarded", () => {
  it("drops a label or value longer than 200 characters, and keeps one of exactly 200", () => {
    const facts = parseFacts([
      { label: "L".repeat(201), value: "ok" },
      { label: "Too long value", value: "v".repeat(201) },
      { label: "Edge", value: "v".repeat(200) },
    ]);
    expect(facts.map((f) => f.label)).toEqual(["Edge"]);
  });

  it("treats labels that differ only by case as duplicates", () => {
    const facts = parseFacts([{ label: "Founded", value: "AD 79" }, { label: "FOUNDED", value: "1853" }]);
    expect(facts).toHaveLength(1);
    expect(facts[0]!.value).toBe("AD 79");
  });

  it("refuses an as-of date that is a real day but not zero-padded YYYY-MM-DD", () => {
    const facts = parseFacts([{ label: "Population", value: "552,000", as_of: "2023-6-5" }]);
    expect(facts[0]!.asOf).toBeNull();
  });
});
