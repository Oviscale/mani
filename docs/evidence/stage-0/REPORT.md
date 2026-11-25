# Stage 0 — Spec, repo foundation, scaffold, first live deploy

Date: 2026-11-06. Status: **complete and verified** (two owner toggles outstanding, below).

## Goal / intent

A deployable, secured shell of the Manchester Mark Two (`mani`) application, live on
Vercel with the database wired, the repository and governance in place, and the
authoritative specification written — so the data-model and feature stages have a
foundation to build on.

## What was done

- **Specification** written (`spec/SPECIFICATION.md`) — source of record; unblocks
  the planner gate that required it.
- **Governance + licences** (delegated): `LICENSE` (Apache-2.0, canonical text),
  `LICENSE-DATA` (CC BY-SA 4.0), `CODE_OF_CONDUCT.md` (Contributor Covenant 3.0,
  unmodified), `CONTRIBUTING.md`, `SECURITY.md`, `GOVERNANCE.md`, `README.md`,
  `.github/` issue + PR templates, `CHANGELOG.md`, `docs/DECISIONS.md`,
  `docs/audit/requirements-matrix.md`.
- **Application scaffold** — Next.js 16.4.3 (App Router, TypeScript), reusing the
  security + DB stack from the reference app: `src/lib/http/{auth,rate-limit,respond,
  security-headers}.ts`, `src/proxy.ts`, `src/lib/db/{client,migrations}.ts`,
  `src/lib/log.ts`, `scripts/migrate.ts`; a clean white landing page with JSON-LD,
  and a DB-independent `/api/health` route.
- **Repository** — `Oviscale/mani` created on GitHub, `main` branch, committed as
  Edwin Luther (no bot attribution). `AGENTS.md` rewritten public-safe; the old
  `BOUNDARY.md` (private paths) removed.
- **Database** — Neon Postgres project `mani` (`muddy-cake-91410310`), London
  (`aws-eu-west-2`), Postgres 17. Pooled + unpooled URLs set as encrypted Vercel env
  vars across production/preview/development.
- **Deploy** — Vercel project `mani` under team Oviscale AI; deployed to production,
  `readyState: READY`.

## Gate evidence (this folder)

- `health-authenticated.json` — `GET /api/health` → 200, `status: ok`,
  `database: configured`.
- `home-authenticated.txt` — `GET /` → 200 with the full security-header set
  (CSP `strict-dynamic` + nonce, HSTS preload, Permissions-Policy, Referrer-Policy,
  nosniff, `X-Frame-Options: DENY`) and the landing content.
- `health.txt` / `home-headers.txt` — the unauthenticated responses, showing the
  deployment is currently behind Vercel Authentication (302 → SSO).
- **Path/secret scan:** tracked-content scan for machine-specific paths, cloud-storage markers, personal email, and provider markers -> **no matches**. Gate passed.

## Outstanding owner toggles (both are deliberate security settings)

1. **Disable Vercel Deployment Protection** for the `mani` project so the public
   (and AI crawlers) can reach the site. Automated disabling was blocked as a
   "weaken security" action — it is the owner's call. Until then the site is live
   but SSO-gated.
2. **Grant the Vercel GitHub app access to the private `mani` repo** (or make the
   repo public) so `git push` auto-deploys. Deploys currently run from the CLI.

## Residual / follow-ups

- Canonicalise the database secret in Doppler (currently set directly in Vercel env).
- Run the formal `security-review` skill over the shell (headers verified manually
  here).
- `middleware.ts` vs `proxy.ts`: confirm the proxy runs as middleware under Next 16
  in a later pass (headers are present in production, so it is active).

## Delegation / model used

Orchestrator (Opus 4.8): spec, scaffold decisions, infra provisioning, verification.
Haiku subagent: governance/licence boilerplate assembly. No cloud/free-tier model
received any secret; the DB URL moved only between the secrets source and Vercel env.
