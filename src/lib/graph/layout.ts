// Pure, testable graph presentation logic (colours, cluster centroids, degree).
// The force relaxation and canvas drawing live in the client component; this
// module holds only the deterministic pieces so they can be unit-tested.

export const TYPE_COLORS: Record<string, string> = {
  place: "#22D3AA",
  person: "#F2B705",
  org: "#5B8DEF",
  music: "#E0559B",
  work: "#A77BE0",
  event: "#F2714B",
  media: "#F49AC2",
};

export function typeColor(type: string): string {
  return TYPE_COLORS[type] ?? "#A77BE0";
}

/** Deterministic community centroids: communities placed on a ring around centre. */
export function clusterCentroids(
  communities: string[],
  w: number,
  h: number,
): Record<string, { x: number; y: number }> {
  const cx = w / 2;
  const cy = h / 2;
  const out: Record<string, { x: number; y: number }> = {};
  const n = Math.max(1, communities.length);
  communities.forEach((c, i) => {
    const a = (i / n) * Math.PI * 2 - 1.2;
    out[c] = { x: cx + Math.cos(a) * w * 0.3, y: cy + Math.sin(a) * h * 0.3 };
  });
  return out;
}

export function degreeMap(edges: { src: number; dst: number }[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const e of edges) {
    m.set(e.src, (m.get(e.src) ?? 0) + 1);
    m.set(e.dst, (m.get(e.dst) ?? 0) + 1);
  }
  return m;
}

/** A node is drawn as a glowing hub when its degree is in the top tier. */
export function isHub(degree: number, maxDegree: number): boolean {
  return maxDegree > 0 && degree >= Math.max(5, maxDegree * 0.45);
}

/**
 * Timeline placement.
 *
 * An undated entry is a distinct state, not a year to guess. The formula this
 * replaces read `node.temporalFrom ?? 1900 + Math.round(hashNumber(node.id) * 126)`,
 * so every undated entry was placed at a height derived from a hash of its id,
 * under a legend reading "older -> recent". The live graph returns
 * temporalFrom null for 270 of 270 entries, so every position on that axis was
 * fabricated. A discriminated union makes that unwriteable rather than merely
 * discouraged: there is no year to read on an undated placement.
 */
export type TimelinePlacement =
  | { kind: "dated"; year: number; x: number; y: number }
  | { kind: "undated"; x: number; y: number };

/** Undated entries sit in their own lane below every possible dated year. */
export const UNDATED_LANE_Y = 1200;

const YEAR_PIXELS = 3;
const YEAR_ORIGIN = 1960;
const STAGGER_LANES = 7;
const STAGGER_PIXELS = 38;

export function timelinePlacement(input: {
  id: number;
  temporalFrom: number | null;
  groupNumber: number;
  groupCount: number;
  inGroup: number;
}): TimelinePlacement {
  const x = input.groupNumber * 250 - input.groupCount * 125;
  if (input.temporalFrom == null) {
    // No per-node stagger from the id: two undated entries must not read as
    // differently dated. They stagger by position within the group only.
    return { kind: "undated", x, y: UNDATED_LANE_Y + (input.inGroup % STAGGER_LANES) * STAGGER_PIXELS };
  }
  return {
    kind: "dated",
    year: input.temporalFrom,
    x,
    y: (input.temporalFrom - YEAR_ORIGIN) * YEAR_PIXELS + (input.inGroup % STAGGER_LANES) * STAGGER_PIXELS,
  };
}

/** What the legend is allowed to claim: the real counts and the real span. */
export function timelineSummary(nodes: readonly { temporalFrom: number | null }[]): {
  dated: number;
  undated: number;
  minYear: number | null;
  maxYear: number | null;
} {
  const years = nodes.flatMap((node) => (node.temporalFrom == null ? [] : [node.temporalFrom]));
  return {
    dated: years.length,
    undated: nodes.length - years.length,
    minYear: years.length === 0 ? null : Math.min(...years),
    maxYear: years.length === 0 ? null : Math.max(...years),
  };
}
