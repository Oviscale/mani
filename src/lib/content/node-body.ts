// Pure body parsing for hydrated node entries. No DB access and no React here,
// so the whole citation and sectioning contract is unit-testable.
//
// A hydrated body is a restricted markdown subset stored in `entities.summary`:
//   `## Heading` opens a section, `### Heading` a subsection, text before the
//   first heading is the lead, paragraphs are separated by a blank line, and
//   `[n]` cites `references_json[n-1]` (one-based). Nothing else is interpreted
//   - no raw HTML, no markdown links, no images - because a link belongs in
//   references_json where it can be cited and counted.
//
// A heading is the FIRST line of a block. Any further lines in the same block
// are that section's first paragraph, so a heading with its text one newline
// below it is still a heading.
//
// A `[n]` with no matching reference is never turned into a citation link, but
// it is kept as the author's literal text and counted in `unresolvedMarkers`.
// Deleting it would also delete a bracketed year or note number written on
// purpose; the count lets the hydration script warn before the entry is stored.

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
  /** Count of `[n]` markers, in text or headings, that match no reference. */
  unresolvedMarkers: number;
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

/**
 * A heading as an id. Letters, marks and digits of ANY script are kept, so a
 * Cyrillic, Arabic or CJK heading keeps its own id instead of every one of them
 * collapsing to the same fallback. Latin headings come out as they always did.
 */
function slugifyHeading(heading: string): string {
  const slug = heading
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  // Cut by code point, never mid-way through a surrogate pair.
  const base = Array.from(slug).slice(0, 60).join("").replace(/-+$/, "");
  return `s-${base || "section"}`;
}

/**
 * Hand out an id no earlier section holds. The candidate is checked against the
 * ids actually issued, not against a per-heading counter, so "Notes", "Notes",
 * "Notes 2" cannot meet at `s-notes-2`: ids are unique by construction.
 */
function uniqueId(base: string, issued: Set<string>): string {
  let id = base;
  for (let n = 2; issued.has(id); n += 1) id = `${base}-${n}`;
  issued.add(id);
  return id;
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
function parseRuns(raw: string, refCount: number, next: () => number, unresolved: () => void): BodyParagraph {
  const runs: BodyRun[] = [];
  let cursor = 0;
  MARKER.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MARKER.exec(raw)) !== null) {
    const index = Number(match[1]);
    const valid = Number.isInteger(index) && index >= 1 && index <= refCount;
    if (!valid) {
      // Not a citation. Leave the cursor where it is so the marker stays in the
      // surrounding text exactly as written, and count it.
      unresolved();
      continue;
    }
    const before = raw.slice(cursor, match.index);
    if (before) runs.push({ kind: "text", text: before });
    // No space sits before a citation mark, so trim the run it follows.
    const last = runs[runs.length - 1];
    if (last && last.kind === "text") {
      const trimmed = last.text.replace(/[ 	]+$/, "");
      if (trimmed) last.text = trimmed;
      else runs.pop();
    }
    runs.push({ kind: "cite", index, anchorId: `cite-${next()}` });
    cursor = match.index + match[0].length;
  }
  const tail = raw.slice(cursor);
  if (tail) runs.push({ kind: "text", text: tail });
  const text = tidy(runs.filter((r): r is TextRun => r.kind === "text").map((r) => r.text).join(""));
  return { text, runs };
}

/**
 * Pull the one-based citation indices out of a heading and return the heading
 * without them. A marker that matches no reference stays in the heading as text.
 */
function parseHeading(raw: string, refCount: number, unresolved: () => void): { heading: string; cites: number[] } {
  const cites: number[] = [];
  MARKER.lastIndex = 0;
  const stripped = raw.replace(MARKER, (whole: string, digits: string) => {
    const index = Number(digits);
    if (Number.isInteger(index) && index >= 1 && index <= refCount) {
      cites.push(index);
      return "";
    }
    unresolved();
    return whole;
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

/**
 * Split a body into blocks at blank lines. Line endings are normalised first, so
 * a CRLF or bare-CR body splits exactly as an LF one, and a line holding only
 * spaces or tabs is a blank line: an editor that leaves trailing whitespace on
 * an empty line must not be able to fuse a whole entry into one paragraph.
 */
function splitBlocks(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split(/\n(?:[^\S\n]*\n)+/);
}

export function parseNodeBody(
  source: string | null | undefined,
  references: readonly WikiReference[] | null | undefined,
): NodeBody {
  const refCount = Array.isArray(references) ? references.length : 0;
  const text = typeof source === "string" ? source : "";
  if (!text.trim()) return { lead: [], sections: [], isEmpty: true, truncated: false, unresolvedMarkers: 0 };

  let counter = 0;
  const next = () => (counter += 1);
  let unresolvedMarkers = 0;
  const unresolved = () => {
    unresolvedMarkers += 1;
  };

  const lead: BodyParagraph[] = [];
  const raw: BodySection[] = [];
  const issued = new Set<string>();
  let truncated = false;

  // Blocks are separated by a blank line. A block whose FIRST line is ## or ###
  // opens a section; whatever else the block holds is that section's first paragraph.
  for (const block of splitBlocks(text)) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    const lines = trimmed.split("\n");
    const head = HEADING.exec((lines[0] ?? "").trim());
    let prose = trimmed;
    if (head) {
      prose = lines.slice(1).join("\n").trim();
      if (raw.length >= MAX_SECTIONS) {
        // The cap is reached. Everything from this heading on is DROPPED, and
        // `truncated` says so. Filing the overflow under the last kept heading
        // would put text beneath a heading it was never written under, which
        // changes what the entry says; a shorter entry that says so does not.
        truncated = true;
        break;
      }
      const level = (head[1] ?? "").length === 2 ? 2 : 3;
      const { heading, cites } = parseHeading(head[2] ?? "", refCount, unresolved);
      raw.push({
        id: uniqueId(slugifyHeading(heading), issued),
        level,
        heading,
        headingCites: cites,
        paragraphs: [],
      });
      if (!prose) continue;
    }
    const paragraph = parseRuns(prose, refCount, next, unresolved);
    const open = raw[raw.length - 1];
    if (!open) lead.push(paragraph);
    else open.paragraphs.push(paragraph);
  }

  const sections = raw.filter((_s, i) => hasContent(raw, i));
  return { lead, sections, isEmpty: lead.length === 0 && sections.length === 0, truncated, unresolvedMarkers };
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
