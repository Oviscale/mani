import { describe, expect, it } from "vitest";
import { UNDATED_LANE_Y, timelinePlacement, timelineSummary } from "@/lib/graph/layout";

const base = { groupNumber: 0, groupCount: 1, inGroup: 0 };

describe("timelinePlacement", () => {
  it("places a dated node from its own year", () => {
    const placed = timelinePlacement({ id: 1, temporalFrom: 1960, ...base });
    expect(placed.kind).toBe("dated");
    if (placed.kind !== "dated") throw new Error("unreachable");
    expect(placed.year).toBe(1960);
  });

  it("orders dated nodes by year on the vertical axis", () => {
    const older = timelinePlacement({ id: 1, temporalFrom: 1900, ...base });
    const newer = timelinePlacement({ id: 2, temporalFrom: 2000, ...base });
    expect(older.y).toBeLessThan(newer.y);
  });

  it("never invents a year for an undated node", () => {
    const placed = timelinePlacement({ id: 99, temporalFrom: null, ...base });
    expect(placed.kind).toBe("undated");
    expect(placed).not.toHaveProperty("year");
  });

  it("puts every undated node in a lane clear of every dated node", () => {
    // The widest real span the archive could hold, so the lanes cannot overlap
    // even at the extremes.
    const datedYs = [1000, 1500, 1900, 2000, 2100].map((year, index) =>
      timelinePlacement({ id: index, temporalFrom: year, groupNumber: 0, groupCount: 1, inGroup: index }).y,
    );
    const undatedYs = [0, 1, 2, 3, 4, 5, 6].map((index) =>
      timelinePlacement({ id: 100 + index, temporalFrom: null, groupNumber: 0, groupCount: 1, inGroup: index }).y,
    );
    expect(Math.min(...undatedYs)).toBeGreaterThan(Math.max(...datedYs));
    expect(Math.min(...undatedYs)).toBeGreaterThanOrEqual(UNDATED_LANE_Y);
  });

  it("CONTROL two undated nodes with different ids do not differ by year, only by stagger", () => {
    // The defect this replaces: the year came from a hash of the id, so two
    // undated nodes landed at different heights as if differently dated.
    const a = timelinePlacement({ id: 7, temporalFrom: null, ...base });
    const b = timelinePlacement({ id: 999999, temporalFrom: null, ...base });
    expect(a.y).toBe(b.y);
  });

  it("CONTROL a hash-derived year would place two undated nodes apart", () => {
    // Proves the test above can fail: the old formula really did separate them.
    const legacy = (id: number) => {
      const x = Math.sin(id * 12.9898) * 43758.5453;
      return 1900 + Math.round((x - Math.floor(x)) * 126);
    };
    expect(legacy(7)).not.toBe(legacy(999999));
  });

  it("separates groups horizontally and does not use the id for x", () => {
    const a = timelinePlacement({ id: 1, temporalFrom: 1990, groupNumber: 0, groupCount: 3, inGroup: 0 });
    const b = timelinePlacement({ id: 2, temporalFrom: 1990, groupNumber: 1, groupCount: 3, inGroup: 0 });
    const c = timelinePlacement({ id: 3, temporalFrom: 1990, groupNumber: 1, groupCount: 3, inGroup: 0 });
    expect(a.x).not.toBe(b.x);
    expect(b.x).toBe(c.x);
  });
});

describe("timelineSummary", () => {
  it("reports the real counts and span", () => {
    const s = timelineSummary([{ temporalFrom: 1900 }, { temporalFrom: 2000 }, { temporalFrom: null }]);
    expect(s).toEqual({ dated: 2, undated: 1, minYear: 1900, maxYear: 2000 });
  });

  it("reports no span when nothing is dated, rather than implying one", () => {
    const s = timelineSummary([{ temporalFrom: null }, { temporalFrom: null }]);
    expect(s).toEqual({ dated: 0, undated: 2, minYear: null, maxYear: null });
  });

  it("CONTROL the live graph today is entirely undated", () => {
    // 270 of 270 nodes return temporalFrom null, so the legend must say so.
    const s = timelineSummary(Array.from({ length: 270 }, () => ({ temporalFrom: null })));
    expect(s.dated).toBe(0);
    expect(s.minYear).toBeNull();
  });
});
