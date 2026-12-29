import Link from "next/link";
import { routeMetadata } from "@/lib/site";

// Rendered per request so the CSP nonce reaches its script tags. src/proxy.ts
// mints a nonce per request and puts it in script-src; a statically prerendered
// route is built before any request exists, so its scripts carry no nonce while
// the header still carries one, and the browser blocks every chunk. Removing
// this line is caught by tests/unit/csp-nonce-routes.test.ts.
export const dynamic = "force-dynamic";


export const metadata = routeMetadata({ path: "/login", title: "Sign in" });

export default function LoginPage() {
  return <div className="oa-simple-page"><nav className="oa-simple-nav"><Link href="/">← Manchester Mark Two</Link></nav><section className="oa-auth-card" aria-labelledby="login-heading"><p className="oa-kicker">Contributor access</p><h1 id="login-heading">Sign in to your archive profile</h1><p className="oa-lede">The profile experience is ready for provider connection. No account is created until an approved authentication provider is configured.</p><div className="oa-auth-status" role="status"><strong>Preview mode</strong><span>Authentication is not connected in this release.</span></div><button className="oa-button oa-button--primary" type="button" disabled>Continue with email</button><p className="oa-auth-footnote">You can still explore Mani and submit a public contribution without signing in.</p><Link href="/contribute">Continue without an account →</Link></section></div>;
}
