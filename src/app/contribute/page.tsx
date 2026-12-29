import type { Metadata } from "next";
import ContributePanel from "../_components/ContributePanel";
import { CATEGORIES } from "@/lib/http/validation";
import { routeMetadata } from "@/lib/site";

// Rendered per request so the CSP nonce reaches its script tags. src/proxy.ts
// mints a nonce per request and puts it in script-src; a statically prerendered
// route is built before any request exists, so its scripts carry no nonce while
// the header still carries one, and the browser blocks every chunk. Removing
// this line is caught by tests/unit/csp-nonce-routes.test.ts.
export const dynamic = "force-dynamic";


/**
 * Contribution, on its own route.
 *
 * It was a floating dialog inside the homepage with no URL of its own, so it
 * could not be linked, shared or reached without JavaScript — and /contribute,
 * which the navigation pointed at, returned 404.
 *
 * The sourcing guidance below is server-rendered, so it is readable with no
 * JavaScript at all. The form itself still needs it; that is the remaining gap.
 */
export const metadata: Metadata = routeMetadata({
  path: "/contribute",
  title: "Add an entry",
  description: "How to add an entry to the Manchester knowledge graph, and what counts as a source.",
});

export default function Contribute() {
  return (
    <div className="oa-screen oa-prose">
      <h1>Add an entry</h1>
      <p>
        Anyone can add something to the graph. An entry needs a name, where it is or was, roughly when,
        and at least one source anyone can check.
      </p>

      <h2>What counts as a source</h2>
      <p>
        A news report, including a brief mention. A long-standing website. An organisation&rsquo;s or
        venue&rsquo;s own site. A council or university page. A charity register entry. An archive
        catalogue record. Two separate reports by the same newspaper count as two sources.
      </p>
      <p>
        One thing does not count twice: a site that republishes another. Wikipedia, its sister projects
        and the sites that copy it are one source between them, however many articles you cite.
      </p>
      <p>
        Wikipedia on its own is enough to get an entry published, but not enough for it to read as well
        sourced. Each entry shows how many separate sources stand behind it, so a thin entry is visibly
        thin rather than quietly presented as solid.
      </p>

      <h2>Pointing at the right page</h2>
      <p>
        Link the page about the thing you are adding, not a page that happens to mention it. If the only
        page you can find is about somebody or something else, add it anyway and say so — the entry will
        show that its source belongs to another subject rather than implying the page is about this one.
      </p>

      <h2>Categories</h2>
      <p>There are {CATEGORIES.length}. Choose the one that fits best; &ldquo;Owt Else&rdquo; is there for anything that does not.</p>
      <ul className="oa-cat-list">
        {CATEGORIES.map((category) => <li key={category}>{category}</li>)}
      </ul>

      <h2>What happens next</h2>
      <p>
        Submissions are reviewed before they appear. Nothing you send is published automatically, and
        every decision is recorded in an append-only ledger.
      </p>

      <ContributePanel />
    </div>
  );
}
