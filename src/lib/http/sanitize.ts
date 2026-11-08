// Submitted text is DATA, never instructions. This module cleans it and flags prompt-injection
// markers. Flagged submissions are still stored (as data) and are never executed or interpreted.
import { LIMITS, type Submission } from "@/lib/http/validation";

export class SanitizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SanitizeError";
  }
}

export type SanitizedSubmission = Submission & { injectionFlagged: boolean };

// C0 controls except tab/LF/CR (kept, then collapsed as whitespace), DEL and C1 controls.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Zero-width, bidi marks/overrides, isolates, word joiner, BOM.
const INVISIBLE = /[​-‏‪-‮⁠-⁯﻿]/g;
const INVISIBLE_TEST = /[​-‏‪-‮⁠-⁯﻿]/;

const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|original|all|your|the)\b[^.\n]{0,40}\b(instructions?|prompts?|rules?|directives?|guidelines?)\b/i,
  /\b(system|assistant|developer)\s*:/i,
  /\byou\s+are\s+now\b/i,
  /\b(act|behave|pretend)\s+as\s+(if\s+you\s+are|an?|the)\b/i,
  /```\s*(system|assistant|developer)\b/i,
  /<\/?\s*(system|instructions?|prompt|assistant)\s*>/i,
  /\[\/?\s*(INST|SYS)\s*\]/i,
  /<\|?\/?\s*(im_start|im_end|endoftext|system)\|?>/i,
  /\bnew\s+instructions?\b/i,
  /\b(reveal|print|show|leak|output)\s+(your|the)\s+(system\s+)?(prompt|instructions)\b/i,
  /\bdo\s+not\s+follow\s+(the\s+)?(previous|above|original|prior)\b/i,
  /\bjailbreak\b|\bDAN\s+mode\b/i,
];

/**
 * True when the text carries a prompt-injection marker. Detection runs on the NFKC form
 * with zero-width characters still present, so a split word cannot hide a marker, and any
 * invisible character is itself a marker.
 */
export function detectInjection(text: string): boolean {
  const nfkc = text.normalize("NFKC");
  if (INVISIBLE_TEST.test(nfkc)) return true;
  return INJECTION_PATTERNS.some((p) => p.test(nfkc));
}

/** NFKC-normalise, strip control and invisible characters, collapse whitespace, truncate to max. */
export function cleanText(text: string, max: number): string {
  const cleaned = text.normalize("NFKC").replace(CONTROL, "").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  return Array.from(cleaned).slice(0, max).join("").trim();
}

/**
 * Clean every submitted field and flag injection markers anywhere in the raw input.
 * Throws SanitizeError when a required field is left empty after cleaning.
 */
export function sanitizeSubmission(input: Submission): SanitizedSubmission {
  const rawFields = [input.name, input.where, input.when, input.source, input.contributorName, input.note];
  const injectionFlagged = rawFields.some((f) => f !== undefined && detectInjection(f));

  return {
    category: input.category,
    type: input.type,
    name: required(input.name, LIMITS.name, "name"),
    where: required(input.where, LIMITS.where, "where"),
    when: required(input.when, LIMITS.when, "when"),
    source: required(input.source, LIMITS.source, "source"),
    contributorName: optional(input.contributorName, LIMITS.contributorName),
    note: optional(input.note, LIMITS.note),
    injectionFlagged,
  };
}

function required(value: string, max: number, field: string): string {
  const out = cleanText(value, max);
  if (out === "") throw new SanitizeError(`${field} is empty after cleaning`);
  return out;
}

function optional(value: string | undefined, max: number): string | undefined {
  if (value === undefined) return undefined;
  const out = cleanText(value, max);
  return out === "" ? undefined : out;
}
