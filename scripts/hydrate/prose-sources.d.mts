// Types for prose-sources.mjs, following judge-items.d.mts.
export type ProseSource = {
  kind: string; title: string; url: string; publisher: string; accessed: string; text: string;
};
export type SourceNode = {
  slug: string; resolvedTitle: string; articleUrl: string; extract: string; publisher?: string;
};
export type SourceState = {
  nodes?: Record<string, { linked?: string[] } | undefined>;
  pages?: Record<string, { title: string; url: string; extract?: string; publisher?: string } | undefined>;
};
export function buildSources(node: SourceNode, state: SourceState, today: string): ProseSource[];
