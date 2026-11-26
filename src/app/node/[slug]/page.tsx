/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchEntityRelations, fetchPublishedEntity } from "@/lib/db/content-repo";
import { entityJsonLd, jsonLdScript } from "@/lib/graph/jsonld";
import { publicUrl } from "@/lib/site";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

function safeSource(value: string | null): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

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
        <section className="oa-evidence" aria-labelledby="evidence-heading">
          <h2 id="evidence-heading">Evidence and provenance</h2>
          {entity.source ? <p>{safeSource(entity.source) ? <><span>Source: </span><a href={entity.source} target="_blank" rel="noreferrer">{entity.source}</a></> : <>Citation recorded: {entity.source}</>}</p> : <p className="oa-missing">Evidence unavailable for this entry.</p>}
          {entity.contributor_id && <p>Contributor: {entity.contributor_id}</p>}
          <p>Recorded: <time dateTime={entity.recorded_at}>{new Date(entity.recorded_at).toLocaleDateString("en-GB")}</time></p>
        </section>
        {entity.type === "media" && <section className="oa-media" aria-labelledby="media-heading">
          <h2 id="media-heading">Media</h2>
          {entity.media_state === "approved" && entity.media_url ? <figure><img src={entity.media_url} alt={entity.media_alt || entity.media_caption || entity.label} /><figcaption>{entity.media_caption || entity.label}</figcaption></figure> : <p className="oa-missing">Media unavailable until it has reviewed rights, attribution, and safety metadata.</p>}
          {entity.media_description && <p>{entity.media_description}</p>}
          {entity.media_tags && entity.media_tags.length > 0 && <p className="oa-tags">Tags: {entity.media_tags.join(", ")}</p>}
          {(entity.media_rights || entity.media_license || entity.media_attribution) && <dl><dt>Rights</dt><dd>{entity.media_rights || "Not specified"}</dd><dt>Licence</dt><dd>{entity.media_license || "Not specified"}</dd><dt>Attribution</dt><dd>{entity.media_attribution || "Not specified"}</dd></dl>}
        </section>}
        <p><a href={canonical}>Permanent URL</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · MM2-BY: Manchester Mark Two</p>
        <section aria-labelledby="relationships-heading">
          <h2 id="relationships-heading">Relationships</h2>
          {relations.length === 0 ? <p>No published relationships yet.</p> : <ul>{relations.map((relation) => <li key={`${relation.slug}-${relation.rel}`}><Link href={`/node/${encodeURIComponent(relation.slug)}`}>{relation.label}</Link> — {relation.rel}</li>)}</ul>}
        </section>
      </article>
    </main>
  );
}
