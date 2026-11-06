# AGENTS.md — Mani (Manchester Mark Two)

Guidance for anyone — human or AI agent — working in this repository.

**This project is public by design.** Write every file as though it is already on
the internet, because it is. The product is *Manchester Mark Two — The Deep
Manchester Knowledge Graph*; `mani` is its repository name. It is run by the
Manchester AI Guild and delivered by Oviscale.

Read [`spec/SPECIFICATION.md`](spec/SPECIFICATION.md) first — it is the source of
record for scope and structure. The structure/tagging/community-governance
appendix in [`policies/appendices/`](policies/appendices/) is the source of truth
for how entries are tagged.

## The rules that bite here

1. **Public by default.** No file may contain a personal, private or local machine
   path, and no file may contain personal or sensitive personal data. Filtered at
   intake, not stated in a policy.
2. **Bitemporal, append-only.** A correction *closes* the old version and links the
   new one — nothing is overwritten. Every entry carries an origin tag. The
   decision ledger is append-only. Takedowns leave an auditable record.
3. **Nothing costs money per submission.** The target is 2.3 million entries.
4. **All twenty categories launch together.** Someone with no interest in football
   will still write about theatre.
5. **The agent read path is a feature; the agent write path ships OFF behind one
   flag** until the owner turns it on.
6. **Data is CC BY-SA 4.0; code is Apache-2.0.** Reuse of data requires attribution
   back to Manchester Mark Two and a link to the entry (the "MM2-BY" presentation).
7. **Commits are authored by Edwin Luther.** No bot or assistant attribution
   anywhere in the history. Contact emails use `@manchesteraiguild.com`.

## How it is built

- **App:** Next.js (App Router, TypeScript), deployed on **Vercel**.
- **Database:** **Neon Postgres** (serverless driver; pooled URL for reads, unpooled
  for migrations). Raw SQL, forward-only checksum-verified migrations.
- **Graph front end:** Sigma.js + graphology (WebGL) — Atlas / Constellation /
  Living Map views; minimal, clean, white; opens on a query result, never the whole
  graph.
- **Secrets** come from the secrets manager at runtime and are mirrored into the
  platform environment. Never printed, never committed. See `.env.example` for the
  variable names.

## Running it

```bash
npm ci
cp .env.example .env.local   # then fill the values from the secrets manager
npm run migrate              # applies migrations to a Neon branch
npm run dev                  # http://localhost:3000
npm run test                 # unit + integration; npm run test:e2e for Playwright
npm run typecheck && npm run lint
```

## Before anything is built

- Keep middleware thin and on current (non-deprecated) APIs; pin dependency
  versions (`.npmrc save-exact=true`).
- Every change ships with its test and its evidence (see `docs/audit/` and
  `docs/evidence/`). No claim of "done" without captured output.
- A secret scan and a path scan must pass before every push. Finding nothing is the
  gate, not an expectation.

## Still open (owner decisions)

Start date and launch date · the weekly submission limit · seed-entry counts per
category · solicitor review of the takedown and licence wording · whether the
Online Safety Act 2023 applies · the named Code of Conduct reporting contact · when
to flip the agent write path on · the hosted malware-scan provider.
