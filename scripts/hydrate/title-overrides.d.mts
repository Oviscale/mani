export declare function applyTitleOverrides<T extends { slug: string; title?: string | null }>(
  worklist: readonly T[],
  overrides: readonly { slug: string; title: string }[],
): {
  worklist: T[];
  applied: { slug: string; was: string | null; now: string }[];
  missing: (string | undefined)[];
  unchanged: string[];
  refused: string[];
};
