type Corpus = {
  sources: unknown;
  expanded: {
    nodes?: Record<string, { title?: string; linked?: string[]; files?: string[]; wikidata?: string | null }>;
    pages?: Record<string, { extract?: string }>;
    files?: Record<string, unknown>;
    properties?: Record<string, unknown>;
  };
};
export declare function mergeCorpora(base: Corpus, extra: Corpus): {
  sources: Record<string, unknown>[];
  expanded: {
    nodes: Record<string, { title?: string; linked: string[]; files: string[]; wikidata?: string | null }>;
    pages: Record<string, { extract?: string }>;
    files: Record<string, unknown>;
    properties: Record<string, unknown>;
  };
  report: { nodesAdded: number; nodesExtended: number; pagesAdded: number; sourcesAdded: number };
};
