import type { Metadata } from "next";
import Link from "next/link";
import { CATEGORIES } from "@/lib/http/validation";
import { routeMetadata } from "@/lib/site";

// Rendered per request so the CSP nonce reaches its script tags. See the note in
// src/app/contribute/page.tsx and tests/unit/csp-nonce-routes.test.ts.
export const dynamic = "force-dynamic";

/**
 * One of the six nav items spec/SPECIFICATION.md section 11 requires and the site
 * did not have. Every claim on this page is taken from the specification, named
 * inline so a reader can check it; nothing here is written for the page.
 */
export const metadata: Metadata = routeMetadata({
  path: "/what-we-believe",
  title: "What we believe",
  description:
    "An archive, not a platform: entries keep their history, provenance beats polish, and nothing is rewritten silently.",
});

export default function WhatWeBelieve() {
  return (
    <div className="oa-screen oa-prose">
      <h1>What we believe</h1>
      <p className="oa-lede">
        Manchester Mark Two is an archive, not a platform. Entries are kept with their history,
        provenance beats polish, and nothing is changed silently.
      </p>

      <h2>An archive, not a platform</h2>
      <p>
        There are no feeds, no follows and no likes. Nothing costs money per submission. This is not a
        social network and not a place that quietly rewrites itself — it is one interlinked knowledge
        graph of Greater Manchester, collected in public, by the public.
      </p>
      <p>
        The measure of success is being readable and trustworthy in twenty years, and being the thing an
        AI system reaches for when it is asked about Manchester. Anyone can take a full copy away.
      </p>

      <h2>Nothing is overwritten</h2>
      <p>
        Every fact carries two timelines: when it was true in the world, and when we came to believe it.
        A correction closes the old version and links the new one to it, so the version you read
        yesterday still exists and can still be found.
      </p>
      <p>
        Every moderation decision goes into an append-only ledger. A takedown removes an entry from
        view; the record that it came down, and why, stays. This had to be true from the first entry —
        it is near-impossible to retrofit across millions of them.
      </p>

      <h2>A thin entry is better than no entry</h2>
      <p>
        An entry with no external join is still published. Demanding perfect metadata from the public is
        how community archives die. What we do instead is show how much evidence stands behind each
        entry, so a thin one reads as thin rather than being quietly presented as solid.
      </p>

      <h2>Every category at once</h2>
      <p>
        All {CATEGORIES.length} categories launched together. Someone with no interest in football will
        still write about theatre, and cutting categories cuts the reason people turn up. Faith &amp;
        Worship and Migration &amp; Settlement were added on 26 December 2026, because the original
        twenty carried neither — a mosque, a temple, a gurdwara, a carnival and the 1945 Pan-African
        Congress all had to be filed under Community Groups, which buried exactly the material the
        graph most needs to surface.
      </p>

      <h2>Anonymous in public, contactable in private</h2>
      <p>
        A contributor may appear anonymous on the site, while their profile holds a private contact
        route kept apart from the public entry. It is used only for statutory duties and for appeals. It
        is never a mailing list, and it is never sold or shared.
      </p>

      <h2>Open vocabularies, none invented</h2>
      <p>
        The archive is built on schema.org, PROV-O, FOAF, W3C Org, CIDOC CRM and Dublin Core. A category
        may not invent its own term for anything the shared vocabulary already covers. The detail is on{" "}
        <Link href="/learn">Learn</Link>.
      </p>

      <p className="oa-note">
        Sourced from the project specification, sections 1, 2, 3, 4, 6, 7 and 8. The governance
        commitments that follow from it are on <Link href="/governance">Governance</Link>.
      </p>
    </div>
  );
}
