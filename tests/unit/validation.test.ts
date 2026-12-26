import { describe, expect, it } from "vitest";
import { submissionSchema, graphQuerySchema, CATEGORIES, LIMITS } from "@/lib/http/validation";

const good = {
  category: "Music",
  name: "The Haçienda",
  where: "Whitworth Street",
  when: "1982/1997",
  source: "Factory Records catalogue FAC 51",
};

describe("submissionSchema", () => {
  it("accepts a well-formed submission", () => {
    expect(submissionSchema.safeParse(good).success).toBe(true);
  });

  it("knows all twenty-two categories", () => {
    expect(CATEGORIES).toHaveLength(22);
    expect(submissionSchema.safeParse({ ...good, category: "Owt Else" }).success).toBe(true);
  });

  it("accepts Faith & Worship and Migration & Settlement", () => {
    expect(submissionSchema.safeParse({ ...good, category: "Faith & Worship" }).success).toBe(true);
    expect(submissionSchema.safeParse({ ...good, category: "Migration & Settlement" }).success).toBe(true);
  });

  it("CONTROL a category that was never added is still rejected", () => {
    expect(submissionSchema.safeParse({ ...good, category: "Faith and Worship" }).success).toBe(false);
    expect(submissionSchema.safeParse({ ...good, category: "Black History" }).success).toBe(false);
  });

  it("Owt Else stays the last category so it reads as the catch-all", () => {
    expect(CATEGORIES[CATEGORIES.length - 1]).toBe("Owt Else");
  });

  it.each([
    { ...good, category: "Nonsense" },
    { ...good, name: "" },
    { ...good, name: "x".repeat(300) },
    { ...good, source: undefined },
    { ...good, extra: "nope" },
  ])("rejects an invalid submission %#", (payload) => {
    expect(submissionSchema.safeParse(payload).success).toBe(false);
  });
});

describe("submissionSchema optional type and note", () => {
  it("accepts an optional entity type and a note", () => {
    expect(submissionSchema.safeParse({ ...good, type: "org", note: "Founded 1977" }).success).toBe(true);
  });

  it("accepts a submission without type or note", () => {
    const r = submissionSchema.safeParse(good);
    expect(r.success).toBe(true);
    expect(r.data?.type).toBeUndefined();
  });

  it("rejects an unknown entity type", () => {
    expect(submissionSchema.safeParse({ ...good, type: "planet" }).success).toBe(false);
  });

  it("rejects a note longer than the note limit", () => {
    expect(submissionSchema.safeParse({ ...good, note: "x".repeat(LIMITS.note + 1) }).success).toBe(false);
  });

  it("still rejects unknown keys (strict)", () => {
    expect(submissionSchema.safeParse({ ...good, admin: true }).success).toBe(false);
  });
});

describe("graphQuerySchema", () => {
  it("coerces a numeric string limit", () => {
    const r = graphQuerySchema.safeParse({ limit: "500" });
    expect(r.success && r.data.limit).toBe(500);
  });

  it.each([{ limit: 99999 }, { limit: 0 }, { nope: 1 }])("rejects %j", (q) => {
    expect(graphQuerySchema.safeParse(q).success).toBe(false);
  });

  it.each([1, 5000])("accepts the limit boundary %i", (limit) => {
    expect(graphQuerySchema.safeParse({ limit }).success).toBe(true);
  });

  it.each([5001, 1.5])("rejects limit %p (above the maximum or not an integer)", (limit) => {
    expect(graphQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it("accepts a query string of exactly 100 characters", () => {
    expect(graphQuerySchema.safeParse({ q: "x".repeat(100) }).success).toBe(true);
  });

  it("rejects a query string of 101 characters", () => {
    expect(graphQuerySchema.safeParse({ q: "x".repeat(101) }).success).toBe(false);
  });
});

describe("submissionSchema field boundaries", () => {
  it.each([
    ["name", LIMITS.name],
    ["where", LIMITS.where],
    ["when", LIMITS.when],
    ["source", LIMITS.source],
    ["contributorName", LIMITS.contributorName],
  ])("accepts %s at exactly its limit", (field, max) => {
    expect(submissionSchema.safeParse({ ...good, [field]: "x".repeat(max) }).success).toBe(true);
  });

  it.each([
    ["name", LIMITS.name],
    ["where", LIMITS.where],
    ["when", LIMITS.when],
    ["source", LIMITS.source],
    ["contributorName", LIMITS.contributorName],
  ])("rejects %s one character over its limit", (field, max) => {
    expect(submissionSchema.safeParse({ ...good, [field]: "x".repeat(max + 1) }).success).toBe(false);
  });

  it.each(["name", "where", "when", "source"])("rejects a whitespace-only %s", (field) => {
    expect(submissionSchema.safeParse({ ...good, [field]: "   \t  " }).success).toBe(false);
  });

  it("pins the exact limits the sanitiser shares", () => {
    expect(LIMITS).toEqual({ name: 200, where: 200, when: 40, source: 500, contributorName: 120, note: 500 });
  });
});
