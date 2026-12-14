import type { EntityRow } from "./shape";
import { parseNodeBody } from "@/lib/content/node-body";
import { safeHttpUrl } from "@/lib/content/safe-url";
import { PUBLIC_SITE_URL, SITE_DESCRIPTION, SITE_NAME, publicUrl } from "@/lib/site";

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
  // Hydrated content: a plain-text description, the lead image, and the references as
  // schema.org `citation`. These are the signals generative engines extract and quote
  // (per the GEO study: citations, descriptions and concrete facts improve visibility).
  // The description is the lead paragraph with citation markers removed, so a
  // search result never shows a bare "[1]" where a superscript belongs.
  if (e.summary) {
    const lead = parseNodeBody(e.summary, e.references_json ?? []).lead[0]?.text.trim();
    if (lead) out.description = lead.length > 500 ? `${lead.slice(0, 497)}…` : lead;
  }
  // When the entry was last hydrated. Absent entirely when it never has been,
  // rather than claiming the record date as a modification date.
  if (e.hydrated_at) out.dateModified = e.hydrated_at;
  if (e.media_state === "approved" && e.media_url) {
    out.image = e.media_url;
    if (e.media_license) out.image = { "@type": "ImageObject", contentUrl: e.media_url, license: e.media_license, caption: e.media_caption ?? e.media_alt ?? e.label };
  }
  if (Array.isArray(e.references_json) && e.references_json.length > 0) {
    out.citation = e.references_json
      .filter((r) => r && typeof r.title === "string")
      .map((r) => {
        const cite: Record<string, unknown> = { "@type": "CreativeWork", name: r.title };
        // Same guard the page applies before it links a reference: http(s) only,
        // no embedded credentials. A reference with no safe URL is still cited by name.
        const url = safeHttpUrl(r.url);
        if (url) cite.url = url;
        if (r.author) cite.author = r.author;
        if (r.year != null) cite.datePublished = String(r.year);
        if (r.publisher) cite.publisher = { "@type": "Organization", name: r.publisher };
        if (r.accessed) cite.dateAccessed = r.accessed;
        return cite;
      });
  }
  return out;
}

/**
 * Site-wide schema.org JSON-LD: a WebSite (with its description and licence) and the
 * publishing Organization, emitted once on every page. Gives generative engines a stable,
 * machine-readable identity for the archive to attribute and link back to.
 */
export function siteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${PUBLIC_SITE_URL}#website`,
        name: SITE_NAME,
        alternateName: "Mani",
        url: PUBLIC_SITE_URL,
        description: SITE_DESCRIPTION,
        inLanguage: "en-GB",
        license: "https://creativecommons.org/licenses/by-sa/4.0/",
        publisher: { "@id": `${PUBLIC_SITE_URL}#publisher` },
      },
      {
        "@type": "Organization",
        "@id": `${PUBLIC_SITE_URL}#publisher`,
        name: "Oviscale",
        url: PUBLIC_SITE_URL,
      },
    ],
  };
}

/**
 * Serialize an object for embedding inside a <script type="application/ld+json">.
 * Escapes "<" so the JSON can never break out of the script element (XSS-safe).
 */
export function jsonLdScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}
