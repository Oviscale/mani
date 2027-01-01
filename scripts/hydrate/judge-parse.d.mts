// Declarations for judge-parse.mjs. See judge-window.d.mts for why.
export interface JudgeItem { sentence: string; markers: number[]; source?: string }
export interface Verdict {
  sentence: string;
  markers: number[];
  ok: boolean;
  why: string;
  unanswered?: boolean;
}
export const PARSE_LINE: RegExp;
export const UNANSWERED: string;
export const ATTEMPTS: number;
export function parseAnswer(text: unknown): Map<number, { ok: boolean; why: string }>;
export function verdictsFor(
  text: unknown,
  batch: JudgeItem[],
): { verdicts: Verdict[]; missing: number[] };
export function judgeBatch(
  batch: JudgeItem[],
  askFor: (items: JudgeItem[]) => Promise<{ text: string; provider?: string | null }>,
  opts?: { attemptsAllowed?: number },
): Promise<{
  verdicts: Verdict[];
  missing: number;
  attempts: number;
  provider: string | null;
  overall: "pass" | "fail" | "incomplete";
}>;
