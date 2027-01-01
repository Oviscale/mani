// Types for the PostToolUse hook, so `tsc --noEmit` can check the test that
// imports it. The repo already does this for scripts/ovi-build-gate.cjs.
export declare function isSourceEdit(filePath: string | undefined): boolean;
export declare function testsFor(
  filePath: string,
  testFiles: string[],
  readTest: (testFile: string) => string,
): string[];
