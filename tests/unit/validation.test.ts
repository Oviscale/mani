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

  it("knows all twenty categories", () => {
    expect(CATEGORIES).toHaveLength(20);
    expect(submissionSchema.safeParse({ ...good, category: "Owt Else" }).success).toBe(true);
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
    expect(r.success && r.data.type).toBeFalsy();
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
});
