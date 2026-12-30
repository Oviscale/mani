import type { Metadata } from "next";
import Link from "next/link";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * The reuse terms, stated where a reuser will look for them. Taken from
 * LICENSE-DATA, including the attribution form verbatim, so the site and the licence
 * file cannot say different things - held to it by
 * tests/unit/governance-content.test.ts.
 */
export const metadata: Metadata = routeMetadata({
  path: "/data-and-licences",
  title: "Data & licences",
  description:
    "The data is CC BY-SA 4.0 and the code is Apache-2.0. How to attribute an entry you reuse, and what ShareAlike asks of you.",
});

export default function DataAndLicences() {
  return (
    <div className="oa-screen oa-prose">
      <h1>Data &amp; licences</h1>
      <p className="oa-lede">
        The data is licensed under <strong>CC BY-SA 4.0</strong>. The code of this site is licensed
        separately, under <strong>Apache-2.0</strong>.
      </p>

      <h2>What the data licence covers</h2>
      <p>
        Every entry, its metadata and its graph joins. You are free to <strong>share</strong> it — copy
        and redistribute it in any medium or format — and to <strong>adapt</strong> it — remix,
        transform and build on it for any purpose, including commercially.
      </p>

      <h2>What it asks of you</h2>
      <p>
        <strong>Attribution.</strong> Give appropriate credit. For this archive that means attributing
        back to Manchester Mark Two and linking to the permanent URL of the entry you are reusing. That
        is the &ldquo;MM2-BY&rdquo; presentation of CC BY-SA used in this interface.
      </p>
      <p>
        <strong>ShareAlike.</strong> If you remix, transform or build on the material, distribute your
        contributions under the same licence — CC BY-SA 4.0 — or a compatible one.
      </p>
      <p>
        <strong>No additional restrictions.</strong> You may not apply legal terms or technological
        measures that legally restrict others from doing anything the licence permits.
      </p>

      <h2>How to attribute an entry</h2>
      <blockquote className="oa-quote">
        Manchester Mark Two, &lt;title of the entry&gt;, &lt;permanent URL of the entry&gt;, CC BY-SA 4.0.
      </blockquote>

      <h2>The licence itself</h2>
      <ul>
        <li>
          Licence deed:{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener noreferrer" target="_blank">
            creativecommons.org/licenses/by-sa/4.0
          </a>
        </li>
        <li>
          Legal code:{" "}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/legalcode"
            rel="license noopener noreferrer"
            target="_blank"
          >
            creativecommons.org/licenses/by-sa/4.0/legalcode
          </a>
        </li>
      </ul>

      <h2>Scope</h2>
      <p>
        CC BY-SA 4.0 covers the <strong>data</strong>. The <strong>code</strong> is covered by
        Apache-2.0. Project policies, the specification and the documentation are covered by the terms
        stated in the file that contains them.
      </p>
      <p>
        Solicitor review of the licence wording and of the takedown procedure is still pending; it is
        recorded as an open item in the governance document and repeated on{" "}
        <Link href="/governance">Governance</Link>.
      </p>

      <h2>Taking a copy</h2>
      <p>
        Anyone can take a full copy away — that is a design goal, not a concession. The read API is
        described on <Link href="/learn">Learn</Link>.
      </p>

      <p className="oa-note">Sourced from the project data licence and the specification, section 10.</p>
    </div>
  );
}
