export declare const MIN_CLAIM: number;
export declare function itemsFor(
  entry: { body: string; sourceText?: string[] },
  deps: {
    sentencesOf: (body: string) => string[];
    markersIn: (sentence: string) => number[];
    stripMarkers: (sentence: string) => string;
  },
  passagesFor: (source: string, sentence: string) => string,
): { items: Array<{ sentence: string; source: string; markers: number[] }>;
     skipped: { noMarker: number; noSource: number; noClaim: number } };
