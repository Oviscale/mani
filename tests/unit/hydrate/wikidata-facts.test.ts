// The Wikidata-claims to infobox-rows mapper. Offline: every input is a literal.
import { describe, expect, it } from "vitest";
import { FACT_PROPERTIES, factsFor } from "../../../scripts/hydrate/wikidata-facts.mjs";
import { FACT_FIELDS_BY_TYPE, validateFacts } from "../../../src/lib/content/node-facts.ts";

const time = (t: string, precision: number) => ({ datatype: "time", datavalue: { type: "time", value: { time: t, precision } } });
const item = (id: string) => ({ datatype: "wikibase-item", datavalue: { type: "wikibase-entityid", value: { id } } });
const str = (value: string) => ({ datatype: "string", datavalue: { type: "string", value } });
const qty = (amount: string, unit = "1") => ({ datatype: "quantity", datavalue: { type: "quantity", value: { amount, unit } } });
const st = (mainsnak: object, extra: object = {}) => ({ mainsnak, rank: "normal", ...extra });
const url = (q: string) => `https://www.wikidata.org/wiki/${q}`;
const valueOf = (rows: { label: string; value: string }[], label: string) => rows.find((r) => r.label === label)?.value;

// Copied from the cached claims of George Best (Q164521) in expanded.json, trimmed
// to the mapped properties plus one external id; hashes and statement ids removed.
const club = (id: string) => st(item(id), { qualifiers: { P582: [time("+1980-01-01T00:00:00Z", 9)] } });
const GEORGE_BEST = {
  P569: [st(time("+1946-05-22T00:00:00Z", 11))],
  P570: [st(time("+2005-11-25T00:00:00Z", 11))],
  P19: [st(item("Q10686"))],
  P106: [st(item("Q937857")), st(item("Q2986228")), st(item("Q2066131"))],
  P54: [club("Q18656"), club("Q1156317"), club("Q2049635"), club("Q1156317")],
  P2031: [st(time("+1963-09-14T00:00:00Z", 11))],
  P2032: [st(time("+1984-02-11T00:00:00Z", 11))],
  P646: [st(str("/m/0272t9"))],
};
const BEST_LABELS = {
  Q10686: "Belfast",
  Q937857: "association football player",
  Q2986228: "sports commentator",
  Q18656: "Manchester United F.C.",
  Q1156317: "Stockport County F.C.",
};

// Copied from the cached claims of Moss Side (Q2240567).
const MOSS_SIDE = {
  P1082: [st(qty("+20745"))],
  P131: [st(item("Q21525592"))],
  P613: [st(str("SJ835955"))],
  P625: [st({ datatype: "globe-coordinate", datavalue: { type: "globecoordinate", value: { latitude: 53.456, longitude: -2.24 } } })],
};

describe("factsFor on real cached claims", () => {
  it("produces exactly these rows for George Best", () => {
    const source_url = url("Q164521");
    expect(factsFor(GEORGE_BEST, BEST_LABELS, "person", "Q164521")).toEqual([
      { label: "Born", value: "22 May 1946", as_of: null, source_url },
      { label: "Died", value: "25 November 2005", as_of: null, source_url },
      { label: "Birthplace", value: "Belfast", as_of: null, source_url },
      { label: "Occupation", value: "association football player, sports commentator", as_of: null, source_url },
      { label: "Active", value: "1963 to 1984", as_of: null, source_url },
      { label: "Affiliation", value: "Manchester United F.C., Stockport County F.C.", as_of: null, source_url },
    ]);
  });

  it("produces exactly these rows for Moss Side", () => {
    const source_url = url("Q2240567");
    expect(factsFor(MOSS_SIDE, { Q21525592: "Manchester" }, "place", "Q2240567")).toEqual([
      { label: "Population", value: "20,745", as_of: null, source_url },
      { label: "Local authority", value: "Manchester", as_of: null, source_url },
      { label: "Grid reference", value: "SJ835955", as_of: null, source_url },
    ]);
  });
});

describe("time precision", () => {
  const born = (t: string, precision: number) => valueOf(factsFor({ P569: [st(time(t, precision))] }, {}, "person", "Q1"), "Born");

  it.each([
    [9, "+1830-01-01T00:00:00Z", "1830"],
    [10, "+1830-03-00T00:00:00Z", "March 1830"],
    [11, "+1830-03-07T00:00:00Z", "7 March 1830"],
  ])("precision %i renders no more than was given", (precision, t, expected) => {
    expect(born(t, precision)).toBe(expected);
  });

  it.each([8, 7, 6])("skips precision %i", (precision) => {
    expect(born("+1800-00-00T00:00:00Z", precision)).toBeUndefined();
  });

  it.each([
    [11, "+1830-02-30T00:00:00Z"],
    [10, "+1830-00-00T00:00:00Z"],
    [9, "-0044-01-01T00:00:00Z"],
  ])("skips an impossible or BCE date at precision %i", (precision, t) => {
    expect(born(t, precision)).toBeUndefined();
  });

  it("skips a date marked as approximate", () => {
    const claims = { P569: [st(time("+1830-01-01T00:00:00Z", 9), { qualifiers: { P1480: [item("Q5727902")] } })] };
    expect(factsFor(claims, {}, "person", "Q1")).toEqual([]);
  });
});

describe("entity references", () => {
  it("skips a QID that has no label and never emits it raw", () => {
    const claims = { P19: [st(item("Q12345"))], P106: [st(item("Q12345")), st(item("Q2"))] };
    const rows = factsFor(claims, { Q2: "poet" }, "person", "Q1");
    expect(rows.map((r) => [r.label, r.value])).toEqual([["Occupation", "poet"]]);
    expect(JSON.stringify(rows.map((r) => r.value))).not.toContain("Q12345");
  });

  it.each([["Q12345"], [""], ["bad\u202Elabel"]])("skips the unusable label %j", (label) => {
    expect(factsFor({ P19: [st(item("Q5"))] }, { Q5: label }, "person", "Q1")).toEqual([]);
  });

  it("keeps whole names only when a list would pass 200 characters", () => {
    const ids = ["Q1", "Q2", "Q3", "Q4"];
    const labels = Object.fromEntries(ids.map((id) => [id, id.slice(1).repeat(70)]));
    const rows = factsFor({ P106: ids.map((id) => st(item(id))) }, labels, "person", "Q9");
    expect(valueOf(rows, "Occupation")).toBe(`${"1".repeat(70)}, ${"2".repeat(70)}`);
  });
});

describe("rank and conflicts", () => {
  const born = (claims: unknown[]) => valueOf(factsFor({ P569: claims }, {}, "person", "Q1"), "Born");
  const y1900 = time("+1900-01-01T00:00:00Z", 9);
  const y1901 = time("+1901-01-01T00:00:00Z", 9);

  it("ignores a deprecated statement", () => {
    expect(born([st(y1900, { rank: "deprecated" }), st(y1901)])).toBe("1901");
  });
  it("takes the preferred statement over a normal one", () => {
    expect(born([st(y1900), st(y1901, { rank: "preferred" })])).toBe("1901");
  });
  it("skips a single-valued field whose statements disagree", () => {
    expect(born([st(y1900), st(y1901)])).toBeUndefined();
  });
});

describe("quantities and dated figures", () => {
  const place = (claims: Record<string, unknown>, labels = {}) => factsFor(claims, labels, "place", "Q1");
  const dated = (amount: string, t: string, precision: number) => st(qty(amount), { qualifiers: { P585: [time(t, precision)] } });

  it("takes the latest population and dates it from P585", () => {
    const rows = place({ P1082: [dated("+100", "+2001-04-29T00:00:00Z", 11), dated("+1234567", "+2021-03-21T00:00:00Z", 11)] });
    expect(rows).toMatchObject([{ value: "1,234,567", as_of: "2021-03-21" }]);
  });

  it("leaves as_of null when P585 gives only a year", () => {
    expect(place({ P1082: [dated("+100", "+2011-00-00T00:00:00Z", 9)] })).toMatchObject([{ value: "100", as_of: null }]);
  });

  const unit = "http://www.wikidata.org/entity/Q712226";
  it("appends a unit it can resolve", () => {
    expect(valueOf(place({ P2046: [st(qty("+1.85", unit))] }, { Q712226: "square kilometre" }), "Area")).toBe("1.85 square kilometre");
  });
  it("skips an area whose unit has no label, since a bare number is not an area", () => {
    expect(place({ P2046: [st(qty("+1.85", unit))] })).toEqual([]);
  });

  it("reduces a postcode to its district", () => {
    expect(valueOf(place({ P281: [st(str("M2 9PD"))] }), "Postcode district")).toBe("M2");
    expect(place({ P281: [st(str("M"))] })).toEqual([]);
  });

  it("skips a containing area that is not a Greater Manchester authority", () => {
    expect(place({ P131: [st(item("Q5"))] }, { Q5: "Hulme" })).toEqual([]);
  });
});

describe("controls", () => {
  it("POSITIVE - rich claims give four or more facts", () => {
    expect(factsFor(GEORGE_BEST, BEST_LABELS, "person", "Q164521").length).toBeGreaterThanOrEqual(4);
  });
  it("NEGATIVE - thin claims give fewer than four", () => {
    const rows = factsFor(GEORGE_BEST, {}, "person", "Q164521");
    expect(rows.map((r) => r.label)).toEqual(["Born", "Died", "Active"]);
  });
});

describe("output contract", () => {
  // One claim of a usable shape on every mapped property, for every type.
  const shapes: Record<string, object> = {
    P1082: qty("+5"), P2046: qty("+5", "http://www.wikidata.org/entity/Q1"), P1120: qty("+5"), P1339: qty("+5"),
    P281: str("M1 1AA"), P613: str("SJ835955"), P217: str("1978.12"),
  };
  for (const p of ["P571", "P576", "P569", "P570", "P577", "P585", "P580", "P582", "P2031", "P2032"]) {
    shapes[p] = time("+1900-01-01T00:00:00Z", 9);
  }
  const everyPid = [...new Set(Object.values(FACT_PROPERTIES).flatMap((fields) => Object.values(fields).flat()))];
  const everything = Object.fromEntries(everyPid.map((p) => [p, [st(shapes[p] ?? item("Q1"))]]));

  it("maps only labels from the vocabulary of each type", () => {
    for (const [type, fields] of Object.entries(FACT_PROPERTIES)) {
      for (const label of Object.keys(fields)) expect(FACT_FIELDS_BY_TYPE[type]).toContain(label);
    }
  });

  it.each(Object.keys(FACT_FIELDS_BY_TYPE))("every %s row passes validateFacts, in vocabulary order", (type) => {
    const rows = factsFor(everything, { Q1: "Manchester" }, type, "Q7");
    const order = FACT_FIELDS_BY_TYPE[type]!;
    const positions = rows.map((r) => order.indexOf(r.label));
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(validateFacts(rows).rejected).toEqual([]);
  });

  it.each(["constructor", "nonsense"])("emits nothing for the unknown type %s", (type) => {
    expect(factsFor(everything, { Q1: "Manchester" }, type, "Q7")).toEqual([]);
  });

  it("emits nothing without a well-formed QID to cite", () => {
    expect(factsFor(GEORGE_BEST, BEST_LABELS, "person", "not-a-qid")).toEqual([]);
  });
});
