// Declarations for judge-window.mjs. The pipeline scripts are plain .mjs, run by
// node with no build step; this file exists so the vitest suite can import them
// under `strict` without implicit-any. Same pattern as
// .claude/hooks/after-src-edit.d.mts and ovi-build-gate.d.cts.
export function relevantPassages(
  source: string,
  sentence: string,
  budget?: number,
  window?: number,
): string;
