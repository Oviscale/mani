// The UPDATE that scripts/hydrate.ts runs for one entry, built as a pure
// function so the column-to-parameter mapping is unit-tested rather than
// hand-checked. A wrong placeholder index would not fail the statement: it would
// write one column's value into another column.
//
// Every assignment is declared once as a column with its value, and its
// placeholder number is derived from its position. There is no index arithmetic
// to get wrong when a column is added or a branch is taken.
//
// No runtime imports, so the script can load this under plain `node`.

import type { GalleryImage } from "@/lib/graph/shape";

/** An infobox row in the shape the `facts` column stores. */
export type HydrateFact = { label: string; value: string; as_of: string | null; source_url: string | null };

export type HydrateWrite = {
  slug: string;
  summary: string;
  references: readonly unknown[];
  /** The approved gallery, lead image included. */
  gallery: readonly unknown[];
  /** The approved lead image, or null when no image passed review. */
  lead: Pick<GalleryImage, "url" | "alt" | "caption" | "license" | "attribution" | "width" | "height"> | null | undefined;
  facts: readonly HydrateFact[];
  /** Whether migration 007 (entities.facts) is applied. False keeps the column unnamed. */
  factsColumnAvailable: boolean;
};

export type HydrateStatement = { sql: string; params: unknown[] };

type Assignment = { column: string; value: unknown; cast?: "jsonb" };

export function buildHydrateStatement(write: HydrateWrite): HydrateStatement {
  const assignments: Assignment[] = [
    { column: "summary", value: write.summary.trim() },
    { column: "references_json", value: JSON.stringify(write.references), cast: "jsonb" },
    { column: "gallery", value: JSON.stringify(write.gallery), cast: "jsonb" },
  ];

  let unresolvedSize = false;

  const lead = write.lead;
  if (lead) {
    assignments.push(
      { column: "media_url", value: lead.url },
      { column: "media_caption", value: lead.caption ?? null },
      { column: "media_alt", value: lead.alt },
      { column: "media_attribution", value: lead.attribution ?? null },
      { column: "media_license", value: lead.license },
      { column: "media_rights", value: lead.license },
    );
    // The intrinsic size decides whether the hero crops the image or shows it
    // whole (src/lib/media/hero-fit.ts). Both columns are written or neither is:
    // a width with no height cannot produce an upscale factor. Non-positive
    // values are dropped because entities_media_dims_chk would reject the whole
    // transaction.
    const usableDim = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
    if (usableDim(lead.width) && usableDim(lead.height)) {
      assignments.push(
        { column: "media_width", value: lead.width },
        { column: "media_height", value: lead.height },
      );
    } else {
      // The size did not resolve. Leaving the columns unnamed kept whatever was
      // there, which is right for the same image - a backfill may already have
      // resolved it - and wrong for a replacement, where the PREVIOUS image's size
      // stayed standing behind a new media_url and heroFit scaled against an image
      // that is no longer on the page. So null them if and only if the url moves.
      // entities.<col> on the right of SET reads the row's old value.
      unresolvedSize = true;
    }
  }

  // The infobox column only exists once migration 007 has run; naming it before
  // that rejects the whole statement. An entry with no facts leaves it untouched.
  if (write.factsColumnAvailable && write.facts.length > 0) {
    assignments.push({ column: "facts", value: JSON.stringify(write.facts), cast: "jsonb" });
  }

  // $1 is the slug in the WHERE clause; assignments take $2 onward in order.
  const params: unknown[] = [write.slug];
  const sets = assignments.map((a) => {
    params.push(a.value);
    return `${a.column} = $${params.length}${a.cast ? `::${a.cast}` : ""}`;
  });
  // Each guard carries its own parameter rather than reusing media_url's, so the
  // invariant the controls check - one parameter per placeholder, each used once -
  // still holds and no index has to be reasoned about.
  if (lead && unresolvedSize) {
    for (const column of ["media_width", "media_height"] as const) {
      params.push(lead.url);
      sets.push(`${column} = case when entities.media_url is distinct from $${params.length} then null else entities.${column} end`);
    }
  }
  sets.push("hydrated_at = now()");
  if (lead) sets.push("media_state = 'approved'");

  const sql = `update entities set
             ${sets.join(",\n             ")}
           where slug = $1 and superseded_at is null and status = 'published'`;
  return { sql, params };
}
