/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchEntityRelations, fetchPublishedEntity } from "@/lib/db/content-repo";
import { entityJsonLd, jsonLdScript } from "@/lib/graph/jsonld";
import { publicUrl } from "@/lib/site";
import type { EntityRow } from "@/lib/graph/shape";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

function safeSource(value: string | null): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function capitalise(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function periodLabel(entity: EntityRow): string | null {
  if (entity.temporal_from == null) return null;
  return entity.temporal_to != null ? `${entity.temporal_from}–${entity.temporal_to}` : String(entity.temporal_from);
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
  const source = safeSource(entity.source);
  const evidenced = source != null;
  const period = periodLabel(entity);
  const hasImage = entity.media_state === "approved" && Boolean(entity.media_url);

  return (
    <main className="nd" aria-labelledby="nd-title">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript({ ...entityJsonLd(entity), url: publicUrl(canonical) }) }} />

      <nav className="nd-crumbs" aria-label="Breadcrumb">
        <Link href="/">Manchester Mark Two</Link><span aria-hidden="true">/</span>
        <Link href={`/?category=${encodeURIComponent(entity.category)}`}>{entity.category}</Link><span aria-hidden="true">/</span>
        <span aria-current="page">{entity.label}</span>
      </nav>

      <article>
        <header className="nd-stage">
          {hasImage ? (
            <figure className="nd-hero">
              <img src={entity.media_url ?? ""} alt={entity.media_alt || entity.media_caption || entity.label} />
              {entity.media_caption && <figcaption>{entity.media_caption}{entity.media_attribution ? ` — ${entity.media_attribution}` : ""}{entity.media_license ? `, ${entity.media_license}` : ""}</figcaption>}
            </figure>
          ) : (
            <div className="nd-hero nd-hero--empty" role="img" aria-label="No reviewed image for this entry yet">
              <span className="nd-glyph" aria-hidden="true">◇</span>
              <strong>No image yet</strong>
              <span>An image is added when this entry is hydrated and its rights, attribution and alt text have been reviewed.</span>
            </div>
          )}
          <div className="nd-title-over">
            <div className="nd-kick">
              <span className="nd-chip">{entity.category}</span>
              <span className={`nd-chip nd-chip--${evidenced ? "ok" : "warn"}`}><span aria-hidden="true">{evidenced ? "●" : "○"}</span> {evidenced ? "Evidenced" : "Unverified"}</span>
            </div>
            <h1 id="nd-title">{entity.label}</h1>
          </div>
        </header>

        <div className="nd-wrap">
          <div className="nd-layout">
            <aside className="nd-rail" aria-label="Key facts and provenance">
              <dl className="nd-big">
                {period && <div><dd>{period}</dd><dt>{entity.temporal_to != null ? "period" : "from"}</dt></div>}
                <div><dd>{relations.length.toLocaleString("en-GB")}</dd><dt>relationship{relations.length === 1 ? "" : "s"}</dt></div>
              </dl>
              <h2 className="nd-eyebrow">Key facts</h2>
              <dl className="nd-facts">
                <dt>Type</dt><dd>{capitalise(entity.type)}</dd>
                <dt>Category</dt><dd>{entity.category}</dd>
                <dt>Location</dt><dd>{entity.content_location ?? "Greater Manchester"}</dd>
                {period && <dt>Period</dt>}{period && <dd>{period}</dd>}
              </dl>
              <h2 className="nd-eyebrow">Provenance</h2>
              <dl className="nd-facts">
                <dt>Recorded</dt><dd><time dateTime={entity.recorded_at}>{new Date(entity.recorded_at).toLocaleDateString("en-GB")}</time></dd>
                {entity.contributor_id && <dt>Contributor</dt>}{entity.contributor_id && <dd className="nd-id">{entity.contributor_id}</dd>}
                <dt>Source</dt><dd>{source ? <a href={source.href} target="_blank" rel="noreferrer">{source.hostname}</a> : <span className="nd-missing">Evidence unavailable</span>}</dd>
                <dt>Licence</dt><dd>CC BY-SA 4.0</dd>
              </dl>
            </aside>

            <div className="nd-body">
              <section aria-labelledby="nd-sum-h">
                <h2 className="sr-only" id="nd-sum-h">Summary</h2>
                <p className="nd-summary">
                  {entity.label} is recorded in the Manchester Mark Two archive as a {entity.type} entry in {entity.category}
                  {entity.content_location ? `, at ${entity.content_location}` : ""}
                  {period ? `, dated ${period}` : ""}, with {relations.length} recorded relationship{relations.length === 1 ? "" : "s"}.
                </p>
                <p className="nd-note">Built from this entry&rsquo;s recorded fields. A written summary, images and references are added when the entry is hydrated.</p>
              </section>

              <section aria-labelledby="nd-conn-h">
                <h2 id="nd-conn-h">Connections{relations.length > 0 && <small> {relations.length} linked {relations.length === 1 ? "entry" : "entries"}</small>}</h2>
                {relations.length === 0 ? (
                  <p className="nd-empty">No published relationships yet.</p>
                ) : (
                  <ul className="nd-strip">
                    {relations.map((relation) => (
                      <li key={`${relation.slug}-${relation.rel}`}>
                        <Link className="nd-card" href={`/node/${encodeURIComponent(relation.slug)}`}>
                          <span className="nd-edge"><span aria-hidden="true">→</span> {relation.rel}</span>
                          <strong>{relation.label}</strong>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {(entity.media_description || entity.media_tags?.length) && (
                <section aria-labelledby="nd-media-h">
                  <h2 id="nd-media-h">Media notes</h2>
                  {entity.media_description && <p>{entity.media_description}</p>}
                  {entity.media_tags && entity.media_tags.length > 0 && <p className="nd-note">Tags: {entity.media_tags.join(", ")}</p>}
                </section>
              )}

              <div className="nd-two">
                <section aria-labelledby="nd-books-h">
                  <h2 id="nd-books-h">Books and print</h2>
                  <p className="nd-empty">No print references recorded yet.</p>
                </section>
                <nav aria-labelledby="nd-links-h">
                  <h2 id="nd-links-h">External links</h2>
                  {source ? (
                    <ul className="nd-links">
                      <li><a href={source.href} target="_blank" rel="noreferrer">{source.hostname}<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a><small>Cited source for this entry</small></li>
                    </ul>
                  ) : (
                    <p className="nd-empty">No external links recorded yet.</p>
                  )}
                </nav>
              </div>

              <p className="nd-foot"><a href={canonical}>Permanent URL</a> · Manchester Mark Two · CC BY-SA 4.0</p>
            </div>
          </div>
        </div>
      </article>
    </main>
  );
}
