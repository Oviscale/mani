import type { Metadata } from "next";
import Link from "next/link";
import { WORKING_GROUPS } from "@/lib/governance";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Who runs the archive. Taken from GOVERNANCE.md, including the parts that are not
 * settled: the Board sponsors and the named conduct reporting contact are both
 * recorded there as "to be confirmed", and this page says so rather than implying
 * a structure that is staffed.
 */
export const metadata: Metadata = routeMetadata({
  path: "/who-we-are",
  title: "Who we are",
  description:
    "Manchester Mark Two is an Oviscale project. Who holds which decision, and the five volunteer working groups.",
});

export default function WhoWeAre() {
  return (
    <div className="oa-screen oa-prose">
      <h1>Who we are</h1>
      <p className="oa-lede">
        Manchester Mark Two is an Oviscale project. The project owner is Edwin Luther.
      </p>

      <h2>Who does what</h2>
      <p>
        The <strong>project owner</strong>, Edwin Luther, acts on behalf of Oviscale and holds the final
        decision on scope, licences and the governance document itself.
      </p>
      <p>
        <strong>Working groups</strong> are volunteer groups that own the day-to-day work. Each has one{" "}
        <strong>Board sponsor</strong>.
      </p>
      <p>
        <strong>Board sponsors</strong> are one per working group. They are not yet named: the
        governance document records them as to be confirmed, and this page will name them when they are.
      </p>

      <h2>The working groups</h2>
      <table className="oa-table">
        <thead>
          <tr>
            <th scope="col">Working group</th>
            <th scope="col">Responsibility</th>
          </tr>
        </thead>
        <tbody>
          {WORKING_GROUPS.map((group) => (
            <tr key={group.name}>
              <th scope="row">{group.name}</th>
              <td>{group.responsibility}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>What is still open</h2>
      <p>
        Two things are unsettled and recorded as such. Solicitor review of the takedown procedure and
        the licence wording is pending. The Board sponsors and the named conduct reporting contact are
        to be confirmed by the owner.
      </p>

      <p className="oa-note">
        Sourced from the project governance document. How decisions are made and recorded is on{" "}
        <Link href="/governance">Governance</Link>; how to reach a working group is on{" "}
        <Link href="/contact">Contact</Link>.
      </p>
    </div>
  );
}
