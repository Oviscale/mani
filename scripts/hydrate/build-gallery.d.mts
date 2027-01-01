export type Candidate = { file: string; route: string };
export type GalleryEntry = {
  url: string; source_url: string; alt: string; caption: string; license: string;
  sha1: string; attribution: string; retrieval_date: string;
  width?: number | null; height?: number | null;
};
export declare function depicts(label: string, file: string, description: string | null, strict: boolean): boolean;
export declare function candidatesFor(
  node: { files?: string[]; wikidata?: string | null },
  properties: Record<string, unknown>,
): Candidate[];
export declare function buildGallery(input: {
  label: string;
  candidates: Candidate[];
  files: Record<string, unknown>;
  lead: { url: string; sha1?: string } | null;
  retrievalDate: string;
}): { gallery: GalleryEntry[]; refused: { file: string; why: string }[] };
export declare function buildManifest(input: {
  expanded: {
    nodes: Record<string, { title: string; files?: string[]; wikidata?: string | null }>;
    files: Record<string, unknown>;
    properties: Record<string, unknown>;
  };
  sources: { slug: string; resolvedTitle?: string; extract?: string }[];
  live: {
    slug: string; label: string; category?: string; summary: string;
    references_json: unknown; media_url: string | null; gallery: unknown;
  }[];
  leads: Record<string, unknown>;
  retrievalDate: string;
}): {
  manifest: { slug: string; summary: string; references: unknown[]; gallery: GalleryEntry[] }[];
  report: { slug: string; status: string; added: number; total: number }[];
};
