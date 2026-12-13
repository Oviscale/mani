// Pure body parsing for hydrated node entries. No DB access and no React here,
// so the whole citation and sectioning contract is unit-testable.
//
// A hydrated body is a restricted markdown subset stored in `entities.summary`:
//   `## Heading` opens a section, `### Heading` a subsection, text before the
//   first heading is the lead, paragraphs are separated by a blank line, and
//   `[n]` cites `references_json[n-1]` (one-based). Nothing else is interpreted
//   - no raw HTML, no markdown links, no images - because a link belongs in
//   references_json where it can be cited and counted.

import type { WikiReference } from "@/lib/graph/shape";

/** A plain run of body text. Rendered as text, never as markup. */
export type TextRun = { kind: "text"; text: string };

/** A resolved inline citation pointing at a one-based reference. */
export type CiteRun = { kind: "cite"; index: number; anchorId: string };

export type BodyRun = TextRun | CiteRun;

export type BodyParagraph = {
  /** The paragraph with citation markers removed and spacing tidied. */
  text: string;
  runs: BodyRun[];
};

export type BodySection = {
  id: string;
  level: 2 | 3;
  heading: string;
  /** References cited by the heading itself, one-based. */
  headingCites: number[];
  paragraphs: BodyParagraph[];
};

export type NodeBody = {
  lead: BodyParagraph[];
  sections: BodySection[];
  isEmpty: boolean;
  /** True when the body held more sections than MAX_SECTIONS and was cut. */
  truncated: boolean;
};

export type CitationStats = {
  total: number;
  cited: number;
  /** One-based indices of references no marker points at, ascending. */
  uncited: number[];
  /** First anchor id for each cited reference, so it can link back. */
  firstAnchor: Map<number, string>;
};

/** A body with more sections than this is almost certainly malformed data. */
const MAX_SECTIONS = 120;

const HEADING = /^(#{2,3})(?!#)\s+(.+)$/;
const MARKER = /\[(\d+)\]/g;

function slugifyHeading(heading: string): string {
  const base = heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `s-${base || "section"}`;
}

/** Collapse the gaps left where a citation marker was removed. */
function tidy(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,;:!?)\]])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
}

/**
 * Split one paragraph into text and citation runs. `next` hands out the running
 * per-body occurrence number so every citation gets a unique anchor to link back to.
 */
function parseRuns(raw: string, refCount: number, next: () => number): BodyParagraph {
  const runs: BodyRun[] = [];
  let cursor = 0;
  MARKER.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MARKER.exec(raw)) !== null) {
    const index = Number(match[1]);
    const valid = Number.isInteger(index) && index >= 1 && index <= refCount;
    const before = raw.slice(cursor, match.index);
    if (before) runs.push({ kind: "text", text: before });
    if (valid) {
      // No space sits before a citation mark, so trim the run it follows.
      const last = runs[runs.length - 1];
      if (last && last.kind === "text") {
        const trimmed = last.text.replace(/[ 	]+$/, "");
        if (trimmed) last.text = trimmed;
        else runs.pop();
      }
      runs.push({ kind: "cite", index, anchorId: `cite-${next()}` });
    }
    cursor = match.index + match[0].length;
  }
  const tail = raw.slice(cursor);
  if (tail) runs.push({ kind: "text", text: tail });
  const text = tidy(runs.filter((r): r is TextRun => r.kind === "text").map((r) => r.text).join(""));
  return { text, runs };
}

/** Pull the one-based citation indices out of a heading and return the bare heading. */
function parseHeading(raw: string, refCount: number): { heading: string; cites: number[] } {
  const cites: number[] = [];
  MARKER.lastIndex = 0;
  const stripped = raw.replace(MARKER, (_whole, digits: string) => {
    const index = Number(digits);
    if (Number.isInteger(index) && index >= 1 && index <= refCount) cites.push(index);
    return "";
  });
  return { heading: tidy(stripped), cites };
}

/**
 * Keep a section if it has text of its own, or if a deeper section sits under it
 * before the next section at its own level or above. A bare heading with nothing
 * beneath it is data noise and is dropped rather than rendered empty.
 */
function hasContent(sections: BodySection[], at: number): boolean {
  const section = sections[at];
  if (!section) return false;
  if (section.paragraphs.length > 0) return true;
  for (let i = at + 1; i < sections.length; i += 1) {
    const later = sections[i];
    if (!later) break;
    if (later.level <= section.level) return false;
    if (later.paragraphs.length > 0) return true;
  }
  return false;
}

export function parseNodeBody(
  source: string | null | undefined,
  references: readonly WikiReference[] | null | undefined,
): NodeBody {
  const refCount = Array.isArray(references) ? references.length : 0;
  const text = typeof source === "string" ? source : "";
  if (!text.trim()) return { lead: [], sections: [], isEmpty: true, truncated: false };

  let counter = 0;
  const next = () => (counter += 1);

  const lead: BodyParagraph[] = [];
  const raw: BodySection[] = [];
  const used = new Map<string, number>();
  let truncated = false;

  // Blocks are separated by a blank line; a block that opens with ## or ### is a heading.
  for (const block of text.split(/\n{2,}/)) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    const lines = trimmed.split("\n");
    const head = HEADING.exec((lines[0] ?? "").trim());
    if (head && lines.length === 1) {
      if (raw.length >= MAX_SECTIONS) {
        truncated = true;
        continue;
      }
      const level = (head[1] ?? "").length === 2 ? 2 : 3;
      const { heading, cites } = parseHeading(head[2] ?? "", refCount);
      const base = slugifyHeading(heading);
      const seen = (used.get(base) ?? 0) + 1;
      used.set(base, seen);
      raw.push({
        id: seen === 1 ? base : `${base}-${seen}`,
        level,
        heading,
        headingCites: cites,
        paragraphs: [],
      });
      continue;
    }
    const paragraph = parseRuns(trimmed, refCount, next);
    if (!paragraph.text && paragraph.runs.length === 0) continue;
    const open = raw[raw.length - 1];
    if (!open) lead.push(paragraph);
    else open.paragraphs.push(paragraph);
  }

  const sections = raw.filter((_s, i) => hasContent(raw, i));
  return { lead, sections, isEmpty: lead.length === 0 && sections.length === 0, truncated };
}

export function citationStats(body: NodeBody, references: readonly WikiReference[] | null | undefined): CitationStats {
  const total = Array.isArray(references) ? references.length : 0;
  const firstAnchor = new Map<number, string>();
  const paragraphs = [...body.lead, ...body.sections.flatMap((s) => s.paragraphs)];
  for (const paragraph of paragraphs) {
    for (const run of paragraph.runs) {
      if (run.kind === "cite" && !firstAnchor.has(run.index)) firstAnchor.set(run.index, run.anchorId);
    }
  }
  const uncited: number[] = [];
  for (let i = 1; i <= total; i += 1) if (!firstAnchor.has(i)) uncited.push(i);
  return { total, cited: firstAnchor.size, uncited, firstAnchor };
}
