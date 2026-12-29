import { fetchGraphTotals } from "@/lib/db/graph-totals";

/**
 * The site footer, rendered from the root layout. Node pages had no footer at
 * all, so the licence and attribution appeared on the homepage only — on the
 * very pages that carry the archive content the licence governs.
 *
 * It reads the counts itself rather than taking them as props. Moving the footer
 * into the layout had silently dropped them: the layout has no data of its own,
 * so "N things · M links" disappeared from every page including the homepage
 * that used to carry it. Props would mean threading the numbers through every
 * route; `fetchGraphTotals` is memoised per request, so this costs one query.
 *
 * Zero counts print nothing. `fetchGraphTotals` returns zeros both when the
 * archive is empty and when the database could not be read, and "0 things" on a
 * populated archive is a worse failure than an absent line.
 */
export async function SiteFooter() {
  const { nodes, edges } = await fetchGraphTotals();
  const counts =
    nodes === 0 && edges === 0
      ? null
      : `${nodes.toLocaleString("en-GB")} things · ${edges.toLocaleString("en-GB")} links · `;
  return (
    <footer className="oa-foot">
      {counts}
      data <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · MM2-BY: Manchester Mark Two
      {" · "}
      <a href="/contribute">Add an entry</a>
    </footer>
  );
}
