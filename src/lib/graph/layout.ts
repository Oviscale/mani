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
