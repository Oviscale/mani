/**
 * The site footer, rendered from the root layout. Node pages had no footer at
 * all, so the licence and attribution appeared on the homepage only — on the
 * very pages that carry the archive content the licence governs.
 */
export function SiteFooter({ nodeCount, edgeCount }: { nodeCount?: number; edgeCount?: number }) {
  const counts =
    nodeCount === undefined || edgeCount === undefined
      ? null
      : `${nodeCount.toLocaleString("en-GB")} things · ${edgeCount.toLocaleString("en-GB")} links · `;
  return (
    <footer className="oa-foot">
      {counts}
      data <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · MM2-BY: Manchester Mark Two
      {" · "}
      <a href="/contribute">Add an entry</a>
    </footer>
  );
}
