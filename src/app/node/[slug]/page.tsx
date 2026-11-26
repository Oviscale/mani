import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchEntityRelations, fetchPublishedEntity } from "@/lib/db/content-repo";
import { entityJsonLd, jsonLdScript } from "@/lib/graph/jsonld";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entity = await fetchPublishedEntity(slug);
  return entity
    ? { title: entity.label, alternates: { canonical: `/node/${encodeURIComponent(entity.slug)}` } }
    : { title: "Entry not found" };
}

export default async function NodePage({ params }: Props) {
  const { slug } = await params;
  const entity = await fetchPublishedEntity(slug);
  if (!entity) notFound();
  const relations = await fetchEntityRelations(entity.id);
  const jsonLd = { ...entityJsonLd(entity), url: `/node/${encodeURIComponent(entity.slug)}` };

  return (
    <main className="oa-content-shell">
      <nav aria-label="Breadcrumb"><Link href="/">Manchester</Link> / <Link href={`/category/${encodeURIComponent(entity.category.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}`}>{entity.category}</Link> / {entity.label}</nav>
      <article>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
        <p className="oa-eyebrow">{entity.category}</p>
        <h1>{entity.label}</h1>
        <p>{entity.type} · {entity.content_location ?? "Greater Manchester"}</p>
        {entity.temporal_from != null && <p><time>{entity.temporal_to != null ? `${entity.temporal_from}–${entity.temporal_to}` : entity.temporal_from}</time></p>}
        {entity.source && <p>Source: {entity.source}</p>}
        <section aria-labelledby="relationships-heading">
          <h2 id="relationships-heading">Relationships</h2>
          {relations.length === 0 ? <p>No published relationships yet.</p> : <ul>{relations.map((relation) => <li key={`${relation.slug}-${relation.rel}`}><Link href={`/node/${encodeURIComponent(relation.slug)}`}>{relation.label}</Link> — {relation.rel}</li>)}</ul>}
        </section>
      </article>
    </main>
  );
}
