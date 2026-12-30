import type { Metadata } from "next";
import Link from "next/link";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * How the archive is built, for someone who wants to use it rather than browse it.
 * Every property, identifier and vocabulary named here is taken from
 * spec/SPECIFICATION.md sections 4, 5, 6, 7 and 9.
 */
export const metadata: Metadata = routeMetadata({
  path: "/learn",
  title: "Learn",
  description:
    "How the graph is built: the five shared properties, the identifiers entries are pinned to, the vocabularies used, and the read API for agents.",
});

export default function Learn() {
  return (
    <div className="oa-screen oa-prose">
      <h1>Learn</h1>
      <p className="oa-lede">
        One graph, not twenty-two lists. This is how entries join to each other, and how to read the
        archive from the outside.
      </p>

      <h2>The five shared properties</h2>
      <p>
        Every entry in every category carries the same five properties. This is what makes the graph
        join, and it is why the submission form asks structured questions instead of offering a
        free-text box.
      </p>
      <ol>
        <li>
          <strong>Where</strong> — the place it belongs to, pinned to an identifier such as an ONS
          geography code.
        </li>
        <li>
          <strong>When it was true</strong> — a date or a range, written as ISO 8601, so
          &ldquo;1950/1979&rdquo; is a period rather than a sentence.
        </li>
        <li>
          <strong>When it was recorded</strong> — the date the entry entered the archive, which is not
          the same thing.
        </li>
        <li>
          <strong>What it is based on</strong> — the source, so a reader can check the claim rather than
          take it.
        </li>
        <li>
          <strong>Who contributed it</strong> — an opaque internal id, anonymous in public.
        </li>
      </ol>

      <h2>What entries are pinned to</h2>
      <table className="oa-table">
        <thead>
          <tr>
            <th scope="col">Join</th>
            <th scope="col">Pinned to</th>
          </tr>
        </thead>
        <tbody>
          <tr><th scope="row">Place</th><td>ONS geography codes, down to ward</td></tr>
          <tr><th scope="row">Person or organisation</th><td>Wikidata id, where one exists</td></tr>
          <tr><th scope="row">Date or period</th><td>ISO 8601, ranges included</td></tr>
          <tr><th scope="row">Work</th><td>ISBN, DOI or ISRC, where one exists</td></tr>
          <tr><th scope="row">Event</th><td>Oviscale&rsquo;s own event records</td></tr>
          <tr><th scope="row">Contributor</th><td>an internal opaque id</td></tr>
        </tbody>
      </table>
      <p>
        Where no external identifier exists, the archive mints its own and publishes the scheme. Joins
        are reified: each one carries its own confidence and its own source, so a weak link is visible
        as a weak link.
      </p>

      <h2>Vocabularies</h2>
      <p>
        All open, none invented. schema.org for the web and for JSON-LD; PROV-O for provenance, which is
        the one the archive lives or dies on; FOAF and W3C Org for people and organisations; CIDOC CRM
        for heritage export; Dublin Core as the minimum record floor. A category may not invent its own
        term for anything the shared vocabulary already covers.
      </p>
      <p>Each entry page emits JSON-LD for its schema.org type, so a machine reading it gets the same facts a person does.</p>

      <h2>Two timelines</h2>
      <p>
        Every fact records when it was true in the world and when we came to believe it. A correction
        closes the old version and links the new one to it, so an earlier reading of an entry can still
        be found. Every entry also carries an origin tag from the very first entry, so anything can be
        traced and, if it has to be, revoked.
      </p>

      <h2>Reading the archive as a machine</h2>
      <p>
        There is a read-only query API and a read-only MCP server, so an AI system can ground an answer
        about Manchester in the archive with the source and the date attached. That is a feature, not a
        tolerated side effect.
      </p>
      <p>
        The agent <em>write</em> path is switched off behind a single flag, and stays off until the
        owner turns it on.
      </p>

      <p className="oa-note">
        Sourced from the project specification, sections 4, 5, 6, 7 and 9. Reuse terms are on{" "}
        <Link href="/data-and-licences">Data &amp; licences</Link>; what counts as a source is on{" "}
        <Link href="/contribute">Contribute</Link>.
      </p>
    </div>
  );
}
