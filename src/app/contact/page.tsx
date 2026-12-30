import type { Metadata } from "next";
import Link from "next/link";
import { COMMITMENTS, CONDUCT_EMAIL, SECURITY_EMAIL } from "@/lib/governance";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * The reporting routes, in one place. Only the two addresses the repository
 * actually publishes appear here - conduct@ from GOVERNANCE.md and security@ from
 * SECURITY.md. No general enquiries address exists yet, and this page says so
 * rather than inventing one that would bounce.
 */
export const metadata: Metadata = routeMetadata({
  path: "/contact",
  title: "Contact",
  description:
    "How to report a conduct problem, a security issue or a complaint about an entry, and what happens after you do.",
});

export default function Contact() {
  return (
    <div className="oa-screen oa-prose">
      <h1>Contact</h1>
      <p className="oa-lede">
        Three routes in, each going somewhere different. Use the one that fits — it reaches the right
        people faster than a general message would.
      </p>

      <h2>A problem with an entry</h2>
      <p>
        Complaints about an entry go to the moderation working group. A valid complaint starts a{" "}
        <strong>{COMMITMENTS.takedownClockHours}-hour takedown clock</strong>: the entry comes down
        within that time, and the ledger keeps the record that it came down and why.
      </p>
      <p>
        If your own entry was returned, you will have had a plain-language reason within{" "}
        {COMMITMENTS.returnReasonWorkingDays} working days, and you have one appeal — decided by someone
        who did not make the first decision. Reply to that reason to use it.
      </p>

      <h2>Conduct</h2>
      <p>
        Reports about someone&rsquo;s behaviour in the project go to{" "}
        <a href={`mailto:${CONDUCT_EMAIL}`}>{CONDUCT_EMAIL}</a>. The project has adopted the Contributor
        Covenant unmodified, with a named reporting contact; the name of the human behind that address
        is still to be confirmed by the owner, and is recorded as an open item.
      </p>

      <h2>Security</h2>
      <p>
        Email <a href={`mailto:${SECURITY_EMAIL}`}>{SECURITY_EMAIL}</a> with what you found. Please do
        not open a public issue for a vulnerability, and do not test against other people&rsquo;s data.
        If you find a credential, report it and do not use it. Reports are acknowledged, you are kept
        informed, and the timing of any public disclosure is agreed with you. Reporters who want credit
        get it.
      </p>

      <h2>What we do not have</h2>
      <p>
        There is no general enquiries address yet. Rather than publish one that nobody reads, the three
        routes above are the ones that are staffed. If what you need does not fit any of them, the
        conduct address will see it reaches someone.
      </p>

      <p className="oa-note">
        Sourced from the project governance and security policies. How decisions are made is on{" "}
        <Link href="/governance">Governance</Link>; who holds them is on{" "}
        <Link href="/who-we-are">Who we are</Link>.
      </p>
    </div>
  );
}
