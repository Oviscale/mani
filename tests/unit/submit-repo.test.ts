import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTRIBUTOR,
  buildSubmissionRecords,
  contributorUpsertSql,
  entityInsertSql,
  ledgerInsertSql,
  parseWhen,
  slugFor,
  typeForCategory,
} from "@/lib/db/submit-repo";
import { CATEGORIES, TYPES } from "@/lib/http/validation";
import type { SanitizedSubmission } from "@/lib/http/sanitize";

const base: SanitizedSubmission = {
  category: "Music",
  name: "The Haçienda",
  where: "Whitworth Street",
  when: "1982/1997",
  source: "Factory Records catalogue FAC 51",
  injectionFlagged: false,
};

const opts = { newContributorId: "mani:contrib/abc123", slugSuffix: "f00d", originTag: "public-submission:1" };

describe("typeForCategory", () => {
  it.each(CATEGORIES)("maps %s to a valid entity type", (category) => {
    expect(TYPES).toContain(typeForCategory(category));
  });

  it("maps Football to event", () => {
    expect(typeForCategory("Football")).toBe("event");
  });

  it("maps Music to music", () => {
    expect(typeForCategory("Music")).toBe("music");
  });

  it("maps Picture Archive to media", () => {
    expect(typeForCategory("Picture Archive")).toBe("media");
  });
});

describe("parseWhen", () => {
  it("reads a from/to range", () => {
    expect(parseWhen("1982/1997")).toEqual({ from: 1982, to: 1997 });
  });

  it("reads a single year as from only", () => {
    expect(parseWhen("1982")).toEqual({ from: 1982, to: null });
  });

  it("finds a year inside free text", () => {
    expect(parseWhen("early 1900s")).toEqual({ from: 1900, to: null });
  });

  it("returns nulls when there is no year", () => {
    expect(parseWhen("sometime in the 80s")).toEqual({ from: null, to: null });
  });

  it("returns nulls for a reversed range rather than guessing", () => {
    expect(parseWhen("1997/1982")).toEqual({ from: null, to: null });
  });

  it("accepts a range where both years are equal", () => {
    expect(parseWhen("1982/1982")).toEqual({ from: 1982, to: 1982 });
  });
});

describe("slugFor", () => {
  it("lowercases, strips diacritics and joins words with hyphens, then appends the suffix", () => {
    expect(slugFor("The Haçienda!", "f00d")).toBe("the-hacienda-f00d");
  });

  it("falls back to a generic base when the label has no letters", () => {
    expect(slugFor("!!!", "f00d")).toBe("submission-f00d");
  });

  it("caps the base length", () => {
    expect(slugFor("a".repeat(300), "f00d").length).toBeLessThanOrEqual(60 + 1 + 4);
  });
});

describe("buildSubmissionRecords", () => {
  it("defaults an anonymous public submission to the Anonymous principal (not a curator)", () => {
    const r = buildSubmissionRecords(base, opts);
    expect(r.contributor).toEqual(DEFAULT_CONTRIBUTOR);
    expect(DEFAULT_CONTRIBUTOR.id).toBe("mani:contrib/anonymous");
    expect(DEFAULT_CONTRIBUTOR.displayName).toBe("Anonymous");
  });

  it("creates a new contributor with the supplied display name", () => {
    const r = buildSubmissionRecords({ ...base, contributorName: "Ada Lovelace" }, opts);
    expect(r.contributor).toEqual({ id: "mani:contrib/abc123", displayName: "Ada Lovelace" });
  });

  it("writes the entity as pending", () => {
    expect(buildSubmissionRecords(base, opts).entity.status).toBe("pending");
  });

  it("maps the submission fields onto the entity row", () => {
    const e = buildSubmissionRecords(base, opts).entity;
    expect(e).toMatchObject({
      label: "The Haçienda",
      category: "Music",
      type: "music",
      content_location: "Whitworth Street",
      source: "Factory Records catalogue FAC 51",
      temporal_from: 1982,
      temporal_to: 1997,
      origin_tag: "public-submission:1",
      supersedes: null,
      superseded_at: null,
      contributor_id: "mani:contrib/anonymous",
    });
    expect(e.slug).toBe("the-hacienda-f00d");
  });

  it("uses an explicit type over the category default", () => {
    expect(buildSubmissionRecords({ ...base, type: "person" }, opts).entity.type).toBe("person");
  });

  it("links the entity to the new contributor when one is created", () => {
    const r = buildSubmissionRecords({ ...base, contributorName: "Ada" }, opts);
    expect(r.entity.contributor_id).toBe("mani:contrib/abc123");
  });

  it("writes exactly one ledger row, action submitted, actor the contributor", () => {
    const r = buildSubmissionRecords(base, opts);
    expect(r.ledger.action).toBe("submitted");
    expect(r.ledger.actor).toBe("mani:contrib/anonymous");
  });

  it("records the injection flag and note in the ledger reason as JSON", () => {
    const r = buildSubmissionRecords({ ...base, injectionFlagged: true, note: "Check the date" }, opts);
    expect(JSON.parse(r.ledger.reason)).toEqual({
      injectionFlagged: true,
      note: "Check the date",
      when: "1982/1997",
    });
  });

  it("stores a null note in the ledger reason when none was given", () => {
    const r = buildSubmissionRecords(base, opts);
    expect(JSON.parse(r.ledger.reason)).toMatchObject({ injectionFlagged: false, note: null });
  });
});

describe("SQL statement builders", () => {
  const records = buildSubmissionRecords(base, opts);

  it("upserts the contributor with on conflict do nothing (never overwrites)", () => {
    const s = contributorUpsertSql(records.contributor);
    expect(s.text).toMatch(/insert into contributors/i);
    expect(s.text).toMatch(/on conflict \(id\) do nothing/i);
    expect(s.values).toEqual([records.contributor.id, records.contributor.displayName]);
  });

  it("inserts the entity with status pending and never an update", () => {
    const s = entityInsertSql(records.entity);
    expect(s.text).toMatch(/^insert into entities/i);
    expect(s.text).not.toMatch(/update|on conflict/i);
    expect(s.values[s.columns.indexOf("status")]).toBe("pending");
  });

  it("keeps every column and value aligned one-to-one", () => {
    const s = entityInsertSql(records.entity);
    expect(s.values).toHaveLength(s.columns.length);
    expect(s.columns[s.values.indexOf("The Haçienda")]).toBe("label");
  });

  it("appends the ledger row as an insert only", () => {
    const s = ledgerInsertSql(records.ledger, 42);
    expect(s.text).toMatch(/^insert into decision_ledger/i);
    expect(s.text).not.toMatch(/update|delete/i);
    expect(s.values).toContain(42);
    expect(s.values).toContain("submitted");
  });

  it("binds a hostile name as a value and never splices it into the SQL text", () => {
    const hostile = "x'); drop table entities; --";
    const s = entityInsertSql(buildSubmissionRecords({ ...base, name: hostile }, opts).entity);
    expect(s.values).toContain(hostile);
    expect(s.text).not.toContain("drop table");
    expect(s.text).not.toContain("x'");
  });

  it("numbers exactly one placeholder per column for a hostile name", () => {
    const s = entityInsertSql(buildSubmissionRecords({ ...base, name: "x'); drop table entities; --" }, opts).entity);
    const placeholders = s.text.match(/\$\d+/g) ?? [];
    expect(placeholders).toHaveLength(s.columns.length);
    expect(s.values).toHaveLength(s.columns.length);
  });
});

describe("contributor impersonation guard", () => {
  it.each(["Edwin Luther", "  edwin   luther ", "EDWIN LUTHER", "Manchester seed", "manchester SEED"])(
    "falls back to the Anonymous principal for reserved name %j",
    (name) => {
      const r = buildSubmissionRecords({ ...base, contributorName: name }, opts);
      expect(r.contributor).toEqual(DEFAULT_CONTRIBUTOR);
      expect(r.entity.contributor_id).toBe(DEFAULT_CONTRIBUTOR.id);
    },
  );

  it("does not reserve a name that merely contains a reserved name", () => {
    const r = buildSubmissionRecords({ ...base, contributorName: "Edwin Luther Fan Club" }, opts);
    expect(r.contributor).toEqual({ id: "mani:contrib/abc123", displayName: "Edwin Luther Fan Club" });
  });

  it.each([
    ["Cyrillic homoglyphs", "Еdwin Luthеr"],
    ["accents and diacritics", "Édwin Lüther"],
    ["hyphen punctuation", "Edwin-Luther"],
    ["dot punctuation", "Edwin.Luther"],
  ])("falls back to the Anonymous principal for a %s evasion of the reserved name", (_label, name) => {
    const r = buildSubmissionRecords({ ...base, contributorName: name }, opts);
    expect(r.contributor).toEqual(DEFAULT_CONTRIBUTOR);
    expect(r.entity.contributor_id).toBe(DEFAULT_CONTRIBUTOR.id);
  });

  it.each(["Edwina Luthers", "Ed"])("keeps a named contributor for the ordinary name %j", (name) => {
    const r = buildSubmissionRecords({ ...base, contributorName: name }, opts);
    expect(r.contributor).toEqual({ id: "mani:contrib/abc123", displayName: name });
  });
});
