import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchEntityRelations, fetchPublishedEntity } from "@/lib/db/content-repo";
import { entityJsonLd, jsonLdScript } from "@/lib/graph/jsonld";
import { publicUrl } from "@/lib/site";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entity = await fetchPublishedEntity(slug);
  if (!entity) return { title: "Entry not found", robots: { index: false, follow: false } };
  const canonical = `/node/${encodeURIComponent(entity.slug)}`;
  return { title: entity.label, description: `${entity.label} — ${entity.category} in the Manchester Mark Two knowledge graph.`, alternates: { canonical }, openGraph: { type: "article", url: publicUrl(canonical), title: entity.label } };
}

export default async function NodePage({ params }: Props) {
  const { slug } = await params;
  const entity = await fetchPublishedEntity(slug);
  if (!entity) notFound();
  const relations = await fetchEntityRelations(entity.id);
  const canonical = `/node/${encodeURIComponent(entity.slug)}`;
  return (
    <main className="oa-content-shell">
      <nav aria-label="Breadcrumb"><Link href="/">Manchester Mark Two</Link> / {entity.category} / {entity.label}</nav>
      <article>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript({ ...entityJsonLd(entity), url: publicUrl(canonical) }) }} />
        <p className="oa-eyebrow">{entity.category}</p>
        <h1>{entity.label}</h1>
        <p>{entity.type} · {entity.content_location ?? "Greater Manchester"}</p>
        {entity.temporal_from != null && <p>True <time dateTime={entity.temporal_to != null ? `${entity.temporal_from}/${entity.temporal_to}` : String(entity.temporal_from)}>{entity.temporal_to != null ? `${entity.temporal_from}–${entity.temporal_to}` : entity.temporal_from}</time></p>}
        {entity.source && <p>Source: {entity.source}</p>}
        <p><a href={canonical}>Permanent URL</a> · CC BY-SA 4.0</p>
        <section aria-labelledby="relationships-heading">
          <h2 id="relationships-heading">Relationships</h2>
          {relations.length === 0 ? <p>No published relationships yet.</p> : <ul>{relations.map((relation) => <li key={`${relation.slug}-${relation.rel}`}><Link href={`/node/${encodeURIComponent(relation.slug)}`}>{relation.label}</Link> — {relation.rel}</li>)}</ul>}
        </section>
      </article>
    </main>
  );
}
