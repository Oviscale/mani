import Link from "next/link";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return <main className="oa-simple-page"><nav className="oa-simple-nav"><Link href="/">← Manchester Mark Two</Link></nav><section className="oa-auth-card" aria-labelledby="login-heading"><p className="oa-kicker">Contributor access</p><h1 id="login-heading">Sign in to your archive profile</h1><p className="oa-lede">The profile experience is ready for provider connection. No account is created until an approved authentication provider is configured.</p><div className="oa-auth-status" role="status"><strong>Preview mode</strong><span>Authentication is not connected in this release.</span></div><button className="oa-button oa-button--primary" type="button" disabled>Continue with email</button><p className="oa-auth-footnote">You can still explore Mani and submit a public contribution without signing in.</p><Link href="/#contribute">Continue without an account →</Link></section></main>;
}
