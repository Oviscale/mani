import type { Metadata } from "next";
import Link from "next/link";
import { CODE_OF_CONDUCT, COMMITMENTS, CONDUCT_EMAIL, OPEN_ITEMS, TRANSPARENCY_FIGURES } from "@/lib/governance";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * The governance commitments, stated on the site rather than only in a file in the
 * repository. The numbers come from src/lib/governance.ts, which
 * tests/unit/governance-content.test.ts holds against GOVERNANCE.md itself.
 */
export const metadata: Metadata = routeMetadata({
  path: "/governance",
  title: "Governance",
  description:
    "How decisions are made and recorded: an append-only ledger, a reason within three working days, one appeal, and a 48-hour takedown clock.",
});

export default function Governance() {
  return (
    <div className="oa-screen oa-prose">
      <h1>Governance</h1>
      <p className="oa-lede">
        Every moderation action is recorded in an append-only decision ledger. A takedown removes an
        entry from view; the record that it came down, and why, stays.
      </p>

      <h2>If your entry is returned</h2>
      <p>
        You get a plain-language reason within{" "}
        <strong>{COMMITMENTS.returnReasonWorkingDays} working days</strong>. Every return carries{" "}
        <strong>
          {COMMITMENTS.appealsPerReturn === 1 ? "one appeal" : `${COMMITMENTS.appealsPerReturn} appeals`}
        </strong>
        , and the appeal is decided by someone who did not make the first decision.
      </p>

      <h2>Takedowns</h2>
      <p>
        A valid complaint starts a <strong>{COMMITMENTS.takedownClockHours}-hour takedown clock</strong>.
        The entry comes down within that time. Complaints are reported to the moderation working group;
        conduct complaints follow the code of conduct, and security reports follow the security policy.
      </p>
      <p>
        A takedown is auditable. The entry leaves public view and the ledger entry recording the
        decision, and the reason for it, remains.
      </p>

      <h2>What we publish every month</h2>
      <ul>
        {TRANSPARENCY_FIGURES.map((figure) => (
          <li key={figure}>{figure}</li>
        ))}
      </ul>
      <p>The figures are published openly.</p>

      <h2>Conduct</h2>
      <p>
        The project adopts {CODE_OF_CONDUCT}, unmodified, with a named reporting contact. Conduct
        reports go to <a href={`mailto:${CONDUCT_EMAIL}`}>{CONDUCT_EMAIL}</a>. The named human behind
        that address is still to be confirmed by the owner.
      </p>

      <h2>Changing this</h2>
      <p>
        Changes to governance are made by pull request, recorded in the changelog, and explained in the
        decisions log where they are material.
      </p>

      <h2>Open items</h2>
      <ul>
        {OPEN_ITEMS.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <p className="oa-note">
        Sourced from the project governance document. Who holds which decision is on{" "}
        <Link href="/who-we-are">Who we are</Link>; reporting routes are on{" "}
        <Link href="/contact">Contact</Link>.
      </p>
    </div>
  );
}
