export type Need = { image: boolean; citedReferences: boolean; sections: boolean; words: boolean };
export declare function needFor(
  grade: { missing?: readonly string[]; missingLayer2?: readonly string[] } | null | undefined,
  target?: 1 | 2,
): Need;
export declare function anyNeed(need: Need | null | undefined): boolean;
