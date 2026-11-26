import type { EntityRow } from "./shape";
import { publicUrl } from "@/lib/site";

const TYPE_MAP: Record<string, string> = {
  place: "Place",
  person: "Person",
  org: "Organization",
  music: "MusicRecording",
  work: "CreativeWork",
  event: "Event",
  media: "ImageObject",
};

/** schema.org JSON-LD for one entity, carrying the shared properties. */
export function entityJsonLd(e: EntityRow): Record<string, unknown> {
  const out: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": TYPE_MAP[e.type] ?? "CreativeWork",
    name: e.label,
    identifier: e.slug,
    url: publicUrl(`/node/${encodeURIComponent(e.slug)}`),
    license: "https://creativecommons.org/licenses/by-sa/4.0/",
    dateCreated: e.recorded_at,
    mainEntityOfPage: publicUrl(`/node/${encodeURIComponent(e.slug)}`),
  };
  if (e.content_location) out.contentLocation = { "@type": "Place", name: e.content_location };
  if (e.temporal_from != null) {
    out.temporalCoverage = e.temporal_to != null ? `${e.temporal_from}/${e.temporal_to}` : String(e.temporal_from);
  }
  if (e.source) out.isBasedOn = e.source;
  if (e.contributor_id) out.contributor = { "@type": "Person", identifier: e.contributor_id };
  return out;
}

/**
 * Serialize an object for embedding inside a <script type="application/ld+json">.
 * Escapes "<" so the JSON can never break out of the script element (XSS-safe).
 */
export function jsonLdScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}
