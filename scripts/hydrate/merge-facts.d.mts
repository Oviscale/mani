export declare function mergeFacts(input: { manifest: { slug: string }[]; expanded: unknown; labels: unknown }): {
  manifest: Record<string, unknown>[];
  report: { slug: string; qid: string | null; type: string | null; facts: number }[];
};
