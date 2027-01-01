// Types for resume-set.mjs, following the same pattern as judge-items.d.mts:
// the script stays plain JavaScript so it can be run with bare node, and the
// suite still typechecks under `strict`.
export type WriterRow = {
  slug: string;
  body?: unknown;
  skipped?: string;
  error?: string;
  provider?: string;
  label?: string;
  resolvedTitle?: string;
  references?: unknown;
  sourceText?: unknown;
};

export function writtenSlugs(results: readonly WriterRow[] | null | undefined): Set<string>;
export function upsertResult<T extends { slug: string }>(results: T[], row: T): T[];
