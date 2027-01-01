// Which infobox vocabulary an entity takes is read from its own Wikidata P31,
// not from Mani's editorial category. These assert the three things that can go
// wrong: a missing or malformed P31, a secondary instance-of winning over the
// primary one, and an unknown kind of thing silently getting a vocabulary.
import { describe, expect, it } from "vitest";
import { entityTypeOf, instanceIds, TYPE_BY_P31 } from "../../../scripts/hydrate/entity-type.mjs";

const p31 = (...ids: string[]) => ({
  P31: ids.map((id) => ({ mainsnak: { datavalue: { value: { id } } } })),
});

describe("instanceIds", () => {
  it("reads the ids a claim set declares, in order", () => {
    expect(instanceIds(p31("Q5", "Q215627"))).toEqual(["Q5", "Q215627"]);
  });

  it("returns nothing when P31 is absent, null or not a list", () => {
    expect(instanceIds(undefined)).toEqual([]);
    expect(instanceIds({})).toEqual([]);
    expect(instanceIds({ P31: null })).toEqual([]);
    expect(instanceIds({ P31: "Q5" })).toEqual([]);
  });

  it("drops a snak with no value, and anything that is not a QID", () => {
    expect(instanceIds({ P31: [{ mainsnak: { snaktype: "novalue" } }, ...p31("Q5").P31] })).toEqual(["Q5"]);
    expect(instanceIds({ P31: [{ mainsnak: { datavalue: { value: { id: "P31" } } } }] })).toEqual([]);
    expect(instanceIds({ P31: [{ mainsnak: { datavalue: { value: { id: "Q0" } } } }] })).toEqual([]);
  });
});

describe("entityTypeOf", () => {
  it("calls a human a person", () => {
    expect(entityTypeOf(p31("Q5"))).toBe("person");
  });

  it("calls a city, a building and a park places", () => {
    expect(entityTypeOf(p31("Q515"))).toBe("place");
    expect(entityTypeOf(p31("Q41176"))).toBe("place");
    expect(entityTypeOf(p31("Q22698"))).toBe("place");
  });

  it("calls a football club, a university and a company orgs", () => {
    expect(entityTypeOf(p31("Q476028"))).toBe("org");
    expect(entityTypeOf(p31("Q3918"))).toBe("org");
    expect(entityTypeOf(p31("Q783794"))).toBe("org");
  });

  it("calls a riot an event", () => {
    expect(entityTypeOf(p31("Q124757"))).toBe("event");
  });

  // A person who is also "instance of: fictional character" must stay a person,
  // so the FIRST recognised id has to win, not the last one scanned.
  it("takes the first recognised id, not a later one", () => {
    expect(entityTypeOf(p31("Q5", "Q476028"))).toBe("person");
    expect(entityTypeOf(p31("Q476028", "Q5"))).toBe("org");
  });

  it("skips an unrecognised id and keeps looking", () => {
    expect(entityTypeOf(p31("Q99999999", "Q5"))).toBe("person");
  });

  // The safe answer for an unknown kind of thing is no facts at all: a wrong
  // vocabulary prints a birth date on a building.
  it("returns null when nothing in P31 is recognised", () => {
    expect(entityTypeOf(p31("Q99999999"))).toBeNull();
    expect(entityTypeOf({})).toBeNull();
    expect(entityTypeOf(undefined)).toBeNull();
  });

  // Manchester's own P31 list starts with "city status in the United Kingdom",
  // which is a status and not a kind of place, so the table leaves it out and
  // the second id, "unparished area", is what makes it a place.
  it("reads Manchester as a place through its unparished-area claim", () => {
    expect(entityTypeOf(p31("Q1867820", "Q7897276", "Q1115575"))).toBe("place");
    expect(TYPE_BY_P31.has("Q1867820")).toBe(false);
  });

  // A book takes none of the four vocabularies, so it gets no facts rather than
  // a person's or a place's.
  it("gives a literary work no vocabulary at all", () => {
    expect(entityTypeOf(p31("Q7725634"))).toBeNull();
  });

  it("only ever names the four vocabularies the fact builder knows", () => {
    expect([...new Set(TYPE_BY_P31.values())].sort()).toEqual(["event", "org", "person", "place"]);
  });
});
