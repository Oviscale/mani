export declare const NPX: string;
export declare function isGreen(out: string): boolean;
export declare function assertGreenBaseline(opts: {
  repo: string;
  pins: string[];
  extra?: Array<[string, () => void]>;
}): void;
