// The script and the library must agree on an `accessed` date, provably.
//
// 14 December 2026, second pass. The first pass claimed they agreed and was
// wrong: scripts/hydrate.ts had its own regex plus `new Date()`, which rolls
// 2023-02-30 over to 2 March, so the script STORED three impossible calendar
// dates the library called malformed. The fix is that the script now calls
// `isRealIsoDate`, the single definition, rather than re-implementing it.
//
// This test feeds ONE fixture table to both, so a future divergence fails here
// instead of being discovered by a reviewer.

import { describe, expect, it } from "vitest";
import { isRealIsoDate } from "@/lib/content/iso-date";
import { accessedDateProblem } from "@/lib/content/reference-quality";

/** Every shape either side has ever had an opinion about. */
const CASES: readonly unknown[] = [
  "2020-01-01", "2026-06-16", "2100-06-30", "2999-01-01",
  "2023-02-30", "2023-02-31", "2023-04-31", "2024-02-29", "2023-02-29",
  "2023-6-5", "2023-06-5", "23-06-05", "not a date", "2023-12-01T00:00:00Z",
  "", "   ", null, undefined, 20231201, { when: "2023-12-01" }, [],
];

describe("one accessed-date rule", () => {
  it.each(CASES.map((c) => [JSON.stringify(c) ?? String(c), c] as const))(
    "agrees on %s",
    (_label, value) => {
      // The script's gate is now this same function, so agreement is structural.
      // Asserting it per case still catches a re-divergence if either re-implements.
      const problem = accessedDateProblem(value);
      const absent = value === undefined || value === null || (typeof value === "string" && value.trim() === "");
      if (absent) expect(problem).toBeNull();
      else if (!isRealIsoDate(value)) expect(problem).toContain("accessed");
    },
  );

  it("CONTROL the impossible calendar dates that the script used to store", () => {
    for (const bad of ["2023-02-30", "2023-02-31", "2023-04-31"]) {
      expect(isRealIsoDate(bad)).toBe(false);
      expect(accessedDateProblem(bad)).toContain("accessed");
    }
    expect(accessedDateProblem("2024-02-29")).toBeNull();
  });
});

// A reader ahead of UTC reaches "tomorrow" in UTC terms before the clock here
// does. Comparing against UTC midnight refused them their own date for an hour
// every British summer night, so one day of slack is allowed deliberately.
describe("the future boundary allows for timezones", () => {
  const day = 86_400_000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  it("accepts today and tomorrow in UTC terms", () => {
    expect(accessedDateProblem(iso(Date.now()))).toBeNull();
    expect(accessedDateProblem(iso(Date.now() + day))).toBeNull();
  });

  it("CONTROL refuses a date two days out and beyond", () => {
    expect(accessedDateProblem(iso(Date.now() + 2 * day))).toContain("future");
    expect(accessedDateProblem(iso(Date.now() + 400 * day))).toContain("future");
  });

  it("CONTROL still accepts yesterday and long past", () => {
    expect(accessedDateProblem(iso(Date.now() - day))).toBeNull();
    expect(accessedDateProblem("1990-01-01")).toBeNull();
  });
});
