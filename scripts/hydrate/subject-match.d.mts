/** Declarations for subject-match.mjs, so a test can import it under tsc --noEmit. */

/** The content tokens of a name, in order, folded, stemmed and stop-worded. */
export declare function contentTokens(text: unknown): string[];

/**
 * True when the label and the resolved article title name the same subject.
 * `node` is optional; without it only the two names are compared, and every
 * rule that needs the node's category or the article's own text refuses.
 */
export declare function subjectMatches(
  label: unknown,
  title: unknown,
  node?: { category?: string; extract?: string } | null,
): boolean;

/** Which nodes share one resolved article, compared after folding. */
export declare function duplicateArticles(
  nodes: { slug: string; resolvedTitle?: string }[],
): { title: string; slugs: string[] }[];
