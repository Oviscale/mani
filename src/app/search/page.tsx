import Link from "next/link";
import type { Metadata } from "next";
import { searchPublishedEntities } from "@/lib/db/content-repo";
import { searchTerm } from "@/lib/content/routes";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

// Without this the page inherited the homepage title and the homepage canonical
// from layout.tsx, so crawlers were told /search was a duplicate of /.
export const metadata: Metadata = routeMetadata({ path: "/search", title: "Search" });

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const q = searchTerm((await searchParams).q);
  const rows = q ? await searchPublishedEntities(q, 50) : [];
  return (
    <div className="oa-content-shell">
      <nav aria-label="Breadcrumb"><Link href="/">Manchester</Link> / Search</nav>
      <h1>Search Manchester</h1>
      <form method="get">
        <label htmlFor="q">Search the published graph</label>
        <input id="q" name="q" defaultValue={q} maxLength={100} />
        <button type="submit">Search</button>
      </form>
      {q && <p>{rows.length} result{rows.length === 1 ? "" : "s"} for “{q}”.</p>}
      <ul>{rows.map((entity) => <li key={entity.id}><Link href={`/node/${encodeURIComponent(entity.slug)}`}>{entity.label}</Link> · {entity.category}</li>)}</ul>
      {q && rows.length === 0 && <p>No published entries matched that search.</p>}
    </div>
  );
}
