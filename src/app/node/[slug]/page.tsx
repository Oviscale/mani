import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { fetchEntityRelations, fetchPublishedEntity, relationArrow } from "@/lib/db/content-repo";
import { entityJsonLd, jsonLdScript } from "@/lib/graph/jsonld";
import { slugifySegment } from "@/lib/content/routes";
import { parseNodeBody, citationStats, type BodyParagraph } from "@/lib/content/node-body";
import { heroCredit } from "@/lib/media/hero-credit";
import { parseFacts } from "@/lib/content/node-facts";
import { countDistinctSources, firstLinkableReference } from "@/lib/content/reference-quality";
import { CommonsImage } from "@/app/_components/CommonsImage";
import { heroFit } from "@/lib/media/hero-fit";
import { GeneratedCard } from "@/app/_components/GeneratedCard";
import { publicUrl, routeMetadata, SITE_NAME } from "@/lib/site";
import type { EntityRow, GalleryImage, WikiReference } from "@/lib/graph/shape";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

/** The licence the archive's own text and data are published under. */
const DATA_LICENCE = "CC BY-SA 4.0";

function safeSource(value: string | null | undefined): URL | null {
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

function ukDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-GB");
}

/** Render one body paragraph: plain text runs plus numbered citation marks that link to the reference. */
function Para({ paragraph, refIds }: { paragraph: BodyParagraph; refIds: Map<number, string> }) {
  return (
    <p className="nd-summary">
      {paragraph.runs.map((run, i) =>
        run.kind === "text" ? (
          <span key={i}>{run.text}</span>
        ) : (
          <sup className="nd-cite" key={i} id={run.anchorId}>
            <a href={`#${refIds.get(run.index) ?? ""}`} aria-label={`Reference ${run.index}`}>
              {run.index}
            </a>
          </sup>
        ),
      )}
    </p>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entity = await fetchPublishedEntity(slug);
  if (!entity) return { title: "Entry not found", robots: { index: false, follow: false } };
  return routeMetadata({
    path: `/node/${encodeURIComponent(entity.slug)}`,
    title: entity.label,
    description: `${entity.label}: ${entity.category} in the ${SITE_NAME} knowledge graph.`,
    type: "article",
  });
}

export default async function NodePage({ params }: Props) {
  const { slug } = await params;
  const entity = await fetchPublishedEntity(slug);
  if (!entity) notFound();
  const relations = await fetchEntityRelations(entity.id);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const canonical = `/node/${encodeURIComponent(entity.slug)}`;
  const source = safeSource(entity.source);
  const period = periodLabel(entity);
  const hasImage = entity.media_state === "approved" && Boolean(entity.media_url);

  const refs = (Array.isArray(entity.references_json) ? entity.references_json : [])
    .filter((r): r is WikiReference => !!r && typeof r.kind === "string" && typeof r.title === "string");
  const body = parseNodeBody(entity.summary, refs);
  const stats = citationStats(body, refs);
  const refIds = new Map(refs.map((_r, i) => [i + 1, `ref-${i + 1}`]));
  const facts = parseFacts(entity.facts);

  const gallery = (Array.isArray(entity.gallery) ? entity.gallery : [])
    .filter((g): g is GalleryImage => !!g && typeof g.url === "string");
  const extraImages = gallery.filter((g) => g.url !== entity.media_url && safeSource(g.url));
  // The hero's own gallery entry is the one `extraImages` drops, and it is the only
  // record carrying the hero's source page. An image under the "attributed" licence
  // is publishable because it cites that page, so the hero has to render the link.
  const heroSource = safeSource(heroCredit(entity.media_url, entity.gallery).sourceUrl);

  // An entry is evidenced if it has a provenance source OR at least one distinct,
  // well-formed reference: a non-empty title and a working http(s) link (plan
  // section 5). The `accessed` date is NOT required here and is validated only
  // when stated; it gates layer 2 attribution alone. A reference entry that
  // merely carries a URL does not light the chip, and the rail counts distinct
  // sources, never the length of the list.
  //
  // These two numbers count ALL references. The grader counts only the ones an
  // inline [n] marker points at, so the rail and the layer legitimately differ.
  const sources = countDistinctSources(refs);
  const firstRefLink = safeSource(firstLinkableReference(refs)?.url);
  const evidenceLink = source ?? firstRefLink;
  const evidenced = source != null || sources.distinct > 0;

  const hydratedOn = ukDate(entity.hydrated_at);
  // The licence shown is the image's own where one is recorded, never a hardcoded
  // claim about rights the entry does not carry.
  const mediaLicence = entity.media_license ?? entity.media_rights ?? null;
  const locationIsInferred = !entity.content_location;
  const toc = body.sections.filter((s) => s.level === 2 || s.level === 3);

  return (
    <div className="nd">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLdScript({ ...entityJsonLd(entity), url: publicUrl(canonical) }) }} />

      <nav className="nd-crumbs" aria-label="Breadcrumb">
        <Link href="/">{SITE_NAME}</Link><span aria-hidden="true">/</span>
        <Link href={`/category/${slugifySegment(entity.category)}`}>{entity.category}</Link><span aria-hidden="true">/</span>
        <span aria-current="page">{entity.label}</span>
      </nav>

      <article>
        <header className="nd-stage">
          {hasImage ? (
            <figure className={`nd-hero ${heroFit(entity.media_width, entity.media_height) === "contain" ? "nd-hero--contain" : ""}`.trimEnd()}>
              <CommonsImage original={entity.media_url ?? null} width={900} intrinsicWidth={entity.media_width} alt={entity.media_alt || entity.media_caption || entity.label} eager sizes="100vw" />
              {(entity.media_caption || entity.media_attribution || heroSource) && (
                <figcaption>
                  {entity.media_caption}
                  {entity.media_attribution ? ` · ${entity.media_attribution}` : mediaLicence ? ` · ${mediaLicence}` : ""}
                  {heroSource && (
                    <>
                      {" · "}
                      <a href={heroSource.href} target="_blank" rel="noreferrer">
                        source<span className="sr-only"> page for this image (opens in a new tab)</span>
                      </a>
                    </>
                  )}
                </figcaption>
              )}
            </figure>
          ) : (
            <GeneratedCard slug={entity.slug} label={entity.label} category={entity.category} />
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
                {sources.distinct > 0 && <div><dd>{sources.distinct.toLocaleString("en-GB")}</dd><dt>distinct source{sources.distinct === 1 ? "" : "s"}</dt></div>}
              </dl>

              <h2 className="nd-eyebrow">Key facts</h2>
              <dl className="nd-facts">
                <dt>Type</dt><dd>{capitalise(entity.type)}</dd>
                <dt>Category</dt><dd>{entity.category}</dd>
                <dt>Location</dt>
                <dd>
                  {entity.content_location ?? "Greater Manchester"}
                  {locationIsInferred && <small className="nd-inferred"> (no precise location recorded)</small>}
                </dd>
                {period && <dt>Period</dt>}{period && <dd>{period}</dd>}
                {facts.map((fact) => (
                  <Fact key={fact.label} label={fact.label} value={fact.value} asOf={fact.asOf} sourceUrl={fact.sourceUrl} />
                ))}
              </dl>

              {/* Not a second "Key facts". Two identical h2 elements sat in one
                  aside, so the rail read "KEY FACTS" twice on every node page and
                  a screen reader was given two indistinguishable headings inside
                  the same region. This block is the record, which is what the
                  aside's own aria-label already calls it. */}
              <h2 className="nd-eyebrow">Provenance</h2>
              <dl className="nd-facts">
                <dt>Recorded</dt><dd><time dateTime={entity.recorded_at}>{ukDate(entity.recorded_at) ?? entity.recorded_at}</time></dd>
                {hydratedOn && <dt>Last updated</dt>}
                {hydratedOn && <dd><time dateTime={entity.hydrated_at ?? undefined}>{hydratedOn}</time></dd>}
                {entity.contributor_id && <dt>Contributor</dt>}{entity.contributor_id && <dd className="nd-id">{entity.contributor_id}</dd>}
                <dt>Source</dt><dd>{evidenceLink ? <a href={evidenceLink.href} target="_blank" rel="noreferrer">{evidenceLink.hostname}</a> : <span className="nd-missing">Evidence unavailable</span>}</dd>
                <dt>Text licence</dt><dd>{DATA_LICENCE}</dd>
                {mediaLicence && <dt>Image licence</dt>}{mediaLicence && <dd>{mediaLicence}</dd>}
              </dl>
            </aside>

            <div className="nd-body">
              {toc.length > 0 && (
                <nav className="nd-toc" aria-labelledby="nd-toc-h">
                  <h2 className="nd-eyebrow" id="nd-toc-h">Contents</h2>
                  <ol>
                    {toc.map((section) => (
                      <li key={section.id} className={section.level === 3 ? "nd-toc--sub" : undefined}>
                        <a href={`#${section.id}`}>{section.heading}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}

              <section aria-labelledby="nd-sum-h">
                <h2 className="sr-only" id="nd-sum-h">Summary</h2>
                {body.isEmpty ? (
                  <>
                    <p className="nd-summary">
                      {entity.label} is recorded in the {SITE_NAME} archive as a {entity.type} entry in {entity.category}
                      {entity.content_location ? `, at ${entity.content_location}` : ""}
                      {period ? `, dated ${period}` : ""}, with {relations.length} recorded relationship{relations.length === 1 ? "" : "s"}.
                    </p>
                    <p className="nd-note">Built from this entry&rsquo;s recorded fields. A written summary, images and references are added when the entry is hydrated.</p>
                  </>
                ) : (
                  body.lead.map((paragraph, i) => <Para key={`lead-${i}`} paragraph={paragraph} refIds={refIds} />)
                )}
              </section>

              {body.sections.map((section) => (
                <section key={section.id} aria-labelledby={section.id}>
                  {section.level === 2 ? (
                    <h2 id={section.id}>{section.heading}</h2>
                  ) : (
                    <h3 id={section.id}>{section.heading}</h3>
                  )}
                  {section.paragraphs.map((paragraph, i) => (
                    <Para key={`${section.id}-${i}`} paragraph={paragraph} refIds={refIds} />
                  ))}
                </section>
              ))}

              <section aria-labelledby="nd-conn-h">
                <h2 id="nd-conn-h">Connections{relations.length > 0 && <small> {relations.length} linked {relations.length === 1 ? "entry" : "entries"}</small>}</h2>
                <p className="oa-section-intro">Follow the evidence trail through the published graph. Each relationship opens a permanent entry.</p>
                {relations.length === 0 ? (
                  <p className="nd-empty">No published relationships yet.</p>
                ) : (
                  <ul className="nd-strip">
                    {relations.map((relation) => (
                      <li key={`${relation.slug}-${relation.rel}-${relation.direction}`}>
                        <Link className="nd-card" href={`/node/${encodeURIComponent(relation.slug)}`}>
                          <span className="nd-edge">
                            <span aria-hidden="true">{relationArrow(relation)}</span>{" "}
                            {relation.rel}
                            <span className="sr-only">{relation.direction === "in" ? " (inbound)" : " (outbound)"}</span>
                          </span>
                          <strong>{relation.label}</strong>
                          {relation.confidence < 1 && (
                            <small className="nd-conf">confidence {relation.confidence.toFixed(2)}</small>
                          )}
                          {relation.edge_source && <small className="nd-edge-src">{relation.edge_source}</small>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {extraImages.length > 0 && (
                <section aria-labelledby="nd-gal-h">
                  <h2 id="nd-gal-h">Gallery</h2>
                  <ul className="nd-gallery">
                    {extraImages.map((g, i) => {
                      const sourcePage = safeSource(g.source_url);
                      return (
                        <li key={i}>
                          <figure>
                            <CommonsImage original={g.url ?? null} width={500} intrinsicWidth={g.width} alt={g.alt || g.caption || entity.label} sizes="(max-width: 640px) 45vw, 300px" />
                            {(g.caption || g.attribution || sourcePage) && (
                              <figcaption>
                                {g.caption}
                                {g.attribution ? ` · ${g.attribution}` : g.license ? ` · ${g.license}` : ""}
                                {sourcePage && (
                                  <>
                                    {" · "}
                                    <a href={sourcePage.href} target="_blank" rel="noreferrer">
                                      source<span className="sr-only"> page for this image (opens in a new tab)</span>
                                    </a>
                                  </>
                                )}
                              </figcaption>
                            )}
                          </figure>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {(entity.media_description || entity.media_tags?.length) && (
                <section aria-labelledby="nd-media-h">
                  <h2 id="nd-media-h">Media notes</h2>
                  {entity.media_description && <p>{entity.media_description}</p>}
                  {entity.media_tags && entity.media_tags.length > 0 && <p className="nd-note">Tags: {entity.media_tags.join(", ")}</p>}
                  {entity.media_rights && <p className="nd-note">Rights: {entity.media_rights}</p>}
                </section>
              )}

              <section className="oa-evidence" aria-labelledby="evidence-heading">
                <h2 id="evidence-heading">Evidence and provenance</h2>
                <div className="oa-evidence-card">
                  <p className="oa-evidence-label">Source record</p>
                  <dl>
                    <dt>Source format</dt>
                    <dd>{entity.source ? (source ? "External web source" : "Archive citation") : "Not recorded"}</dd>
                    <dt>Archive record</dt>
                    <dd><time dateTime={entity.recorded_at}>{ukDate(entity.recorded_at) ?? entity.recorded_at}</time></dd>
                  </dl>
                </div>
                <ol className="oa-provenance-timeline">
                  <li><strong>Recorded</strong><span>{ukDate(entity.recorded_at) ?? entity.recorded_at} · current published version</span></li>
                  {entity.supersedes != null && <li><strong>Corrects an earlier record</strong><span>Previous version preserved in the archive</span></li>}
                  <li><strong>Attribution</strong><span>{SITE_NAME} · MM2-BY</span></li>
                </ol>
              </section>

              <section aria-labelledby="nd-refs-h">
                <h2 id="nd-refs-h">
                  References
                  {stats.total > 0 && (
                    <small>
                      {" "}
                      {stats.total} listed, {sources.distinct} distinct source{sources.distinct === 1 ? "" : "s"}, {stats.cited} cited in the text
                    </small>
                  )}
                </h2>
                {refs.length === 0 ? (
                  <p className="nd-empty">No references recorded yet.</p>
                ) : (
                  <ol className="nd-reflist">
                    {refs.map((r, i) => {
                      const n = i + 1;
                      const href = safeSource(r.url)?.href ?? null;
                      const back = stats.firstAnchor.get(n);
                      return (
                        <li key={n} id={`ref-${n}`}>
                          <span className="nd-refnum">
                            {back ? (
                              <a href={`#${back}`} aria-label={`Back to citation ${n} in the text`}>
                                {n}<span aria-hidden="true"> ↑</span>
                              </a>
                            ) : (
                              <span aria-label={`Reference ${n}, not cited in the text`}>{n}</span>
                            )}
                          </span>
                          <span className="nd-refbody">
                            {r.author ? `${r.author}, ` : ""}
                            {href ? (
                              <a href={href} target="_blank" rel="noreferrer">
                                <cite>{r.title}</cite><span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span>
                              </a>
                            ) : (
                              <cite>{r.title}</cite>
                            )}
                            {r.publisher ? ` · ${r.publisher}` : ""}
                            {r.year ? ` (${r.year})` : ""}
                            {r.accessed ? ` · accessed ${r.accessed}` : ""}
                            {r.note ? ` · ${r.note}` : ""}
                            {!back && <small className="nd-uncited">not cited in the text</small>}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {source && !refs.some((r) => safeSource(r.url)?.href === source.href) && (
                  <p className="nd-note">
                    Provenance source:{" "}
                    <a href={source.href} target="_blank" rel="noreferrer">
                      {source.hostname}<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </p>
                )}
              </section>

              <p className="nd-foot"><a href={canonical}>Permanent URL</a> · {SITE_NAME} · {DATA_LICENCE}</p>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}

/** One typed infobox row, with its as-of date and its own source when recorded. */
function Fact({ label, value, asOf, sourceUrl }: { label: string; value: string; asOf: string | null; sourceUrl: string | null }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>
        {sourceUrl ? (
          <a href={sourceUrl} target="_blank" rel="noreferrer">{value}</a>
        ) : (
          value
        )}
        {asOf && <small className="nd-asof"> (as of {asOf})</small>}
      </dd>
    </>
  );
}
