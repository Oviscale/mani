import Link from "next/link";
import { routeMetadata } from "@/lib/site";

// Rendered per request so the CSP nonce reaches its script tags. src/proxy.ts
// mints a nonce per request and puts it in script-src; a statically prerendered
// route is built before any request exists, so its scripts carry no nonce while
// the header still carries one, and the browser blocks every chunk. Removing
// this line is caught by tests/unit/csp-nonce-routes.test.ts.
export const dynamic = "force-dynamic";


export const metadata = routeMetadata({ path: "/profile", title: "Profile" });

export default function ProfilePage() {
  return <div className="oa-simple-page"><nav className="oa-simple-nav"><Link href="/">← Manchester Mark Two</Link></nav><section className="oa-profile-card" aria-labelledby="profile-heading"><div className="oa-profile-avatar" aria-hidden="true">?</div><div><p className="oa-kicker">Your archive profile</p><h1 id="profile-heading">A place for your contributions</h1><p className="oa-lede">Sign in to see your submitted entries, saved research paths, and contribution history. This preview shows the intended MVP shape without pretending that an account exists.</p></div><div className="oa-profile-grid"><div><span>Contributions</span><strong>Not connected</strong></div><div><span>Saved paths</span><strong>Not connected</strong></div><div><span>Public identity</span><strong>Opaque by design</strong></div></div><Link className="oa-button oa-button--primary" href="/login">Sign in to continue</Link></section></div>;
}
