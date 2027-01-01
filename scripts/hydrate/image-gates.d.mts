// Types for image-gates.mjs, following judge-items.d.mts. The module stays plain
// JavaScript so it can be run with bare node; the suite still typechecks strict.
export declare const LICENCE: Record<string, string>;
export declare const NON_LATIN: RegExp;
export declare const BOILERPLATE: RegExp;
export declare function normalise(text: string): string;
export declare function creditOf(meta: Record<string, unknown>): string | null;
export declare function englishPart(text: string): string;
export declare function decodeEntities(text: string): string;
export declare function isCatalogueRecord(text: string): boolean;
export declare function trimTo(text: string, limit: number): string;
export declare function cleanUrl(url: unknown): string | null;
/** True when the text is markup rather than a sentence, or is empty. */
export declare function isMarkupNotProse(text: string): boolean;
/** Remove template calls, CSS, HTML and bare selectors; keep the prose. */
export declare function stripWikitext(text: string): string;
