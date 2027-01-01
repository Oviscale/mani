// Declarations for validate-prose.mjs. See judge-window.d.mts for why.
export const bodyHash: (text: string) => string;
export function sentencesOf(body: string, opts?: { includeHeadings?: boolean }): string[];
export function clausesOf(sentence: string): string[];
export const headingsOf: (body: string) => string[];
export function numbersIn(text: string): string[];
export function hardClaims(sentence: string, opts?: { heading?: boolean }): string[];
export const inBody: (body: string, word: string) => boolean;
export const MARKER: RegExp;
export const stripMarkers: (text: string) => string;
export function markersIn(text: string): number[];
export function groundSentence(
  sentence: string,
  sourceTexts: string[],
  opts?: { heading?: boolean },
): { ok: boolean; reasons: string[] } | Record<string, unknown>;
// The shape check() actually returns, read off the literal at the end of
// validate-prose.mjs. Only the fields the suite asserts on are named exactly;
// the index signature carries the rest rather than claiming a type for it.
export function check(entry: Record<string, unknown>): {
  slug: unknown;
  bodyHash: string;
  words: number;
  sections: number;
  distinctSources: number;
  layerIgnoringImages: 0 | 1;
  missing: string[];
  ungrounded: number;
  inventedYears: number;
  headingFlags: number;
  uncitedSentences: number;
  bannedPhrases: string[];
  markersOutOfRange: number;
  bodyChars: number;
  bodyTooLong: boolean;
  sentences: number;
  [key: string]: unknown;
};
export declare const BODY_MAX: number;
