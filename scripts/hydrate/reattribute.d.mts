export declare const MAX_SET: number;
export declare function reattribute(
  entry: { body: string; sourceText?: string[] },
  refused: Array<{ sentence: string }>,
  deps: {
    sentencesOf: (body: string) => string[];
    markersIn: (sentence: string) => number[];
    groundSentence: (sentence: string, texts: string[]) => { missing: string[]; missingYears?: string[] };
  },
): { body: string; changed: number; unresolved: number; log: Array<Record<string, unknown>> };
