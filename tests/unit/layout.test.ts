import { describe, expect, it } from "vitest";
import { typeColor, TYPE_COLORS, clusterCentroids, degreeMap, isHub } from "@/lib/graph/layout";

describe("typeColor", () => {
  it("maps known types to their brand colour", () => {
    expect(typeColor("place")).toBe(TYPE_COLORS.place);
    expect(typeColor("person")).toBe(TYPE_COLORS.person);
  });
  it("falls back for an unknown type", () => {
    expect(typeColor("weird")).toBe("#A77BE0");
  });
});

describe("clusterCentroids", () => {
  it("returns one centroid per community, within bounds, deterministically", () => {
    const a = clusterCentroids(["uom", "fac", "mcr"], 1000, 800);
    const b = clusterCentroids(["uom", "fac", "mcr"], 1000, 800);
    expect(Object.keys(a).sort()).toEqual(["fac", "mcr", "uom"]);
    expect(a).toEqual(b); // deterministic
    for (const c of Object.values(a)) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(1000);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThanOrEqual(800);
    }
  });
  it("does not divide by zero for an empty community list", () => {
    expect(clusterCentroids([], 100, 100)).toEqual({});
  });
});

describe("degreeMap", () => {
  it("counts incident edges per node", () => {
    const m = degreeMap([
      { src: 1, dst: 2 },
      { src: 1, dst: 3 },
      { src: 2, dst: 3 },
    ]);
    expect(m.get(1)).toBe(2);
    expect(m.get(2)).toBe(2);
    expect(m.get(3)).toBe(2);
  });
});

describe("isHub", () => {
  it("marks high-degree nodes as hubs and leaves small ones", () => {
    expect(isHub(10, 12)).toBe(true);
    expect(isHub(1, 12)).toBe(false);
  });
  it("is false when there are no edges", () => {
    expect(isHub(0, 0)).toBe(false);
  });
});
