# CLAUDE.md — Mani (Manchester Mark Two)

A public Manchester knowledge graph. Next.js 16 App Router, React 19, TypeScript
strict, Neon/Postgres, deployed to Vercel at `https://mani.oviscale.com`.

This file exists because the facts below were each learned by getting them wrong
first. Every one is checkable in this repo or in the database.

## Gates — run all four before calling anything done

```
npm run typecheck     # tsc --noEmit
npm run lint          # eslint . --max-warnings 0
npm test              # vitest run
npm run build         # next build --webpack
```

`lint` became a real gate on 2027-01-01. It used to be `eslint .`, which exits 0
on warnings: a planted `@next/next/no-img-element` warning passed CI green, and
the same warning under `--max-warnings 0` exits 1. `.github/workflows/ci.yml`
runs `npm run lint`, so the repo was carrying a check that could not fail.

`next build` needs `--webpack`. Do not drop it.

## The database

The table is **`entities`**, not `nodes`. A query for `nodes` fails with
`relation "nodes" does not exist`.

A row counts as live only when **both** conditions hold:

```sql
where superseded_at is null and status = 'published'
```

Columns in use: `slug`, `label`, `category`, `summary`, `references_json`,
`media_url`, `media_state`, `status`, `superseded_at`. `media_state = 'approved'`
means an image has already passed a human or a validator, and
`hydrate-overwrite.ts` refuses to replace it.

Doppler holds **`DATABASE_URL_UNPOOLED`** and **not** `DATABASE_URL`. A script
that reads `DATABASE_URL` gets nothing. Set it first:

```js
process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
```

## Running a script from outside the repo

An import of `src/lib/db/client.ts` by absolute Windows path throws
`ERR_UNSUPPORTED_ESM_URL_SCHEME`, because Node reads `C:` as a protocol. Convert
it first:

```js
const { query } = await import(pathToFileURL("C:/…/Mani/src/lib/db/client.ts").href);
```

`validate-prose.mjs` resolves `src/lib/content/hydration-grade.ts` against the
**current working directory**, so it must be run from the repo root, not from a
scratch folder.

## The writer produces falsehoods that pass every lexical check

Measured on 2027-01-01 against 102 generated bodies that cleared every word-level
gate. Six of them state things their own cited sources contradict:

- "The screenplay and production were overseen by Burgess" — no cited source
  contains "oversaw" or "overseen"; the source says Kubrick had not read the
  original version until the screenplay was nearly finished.
- "Alex's parents feign illness to avoid school" — the source says Alex feigns
  illness *to* his parents. The relation is inverted.
- "did not qualify for the 2012 Summer Olympics" — the source says she met the
  Olympic A qualifying distance.

Every one passed because the words are present and only the relations are wrong.
**A lexical gate cannot see a reversed relation.** Never publish generated prose
on word-level checks alone; a body needs a judge verdict bound to its own
`bodyHash`, and `build-manifests.mjs` requires `--judge` for exactly this reason.
Do not bypass that flag.

## Shipping

Mani is a solo Oviscale repo: commit straight to `main`, no branch or PR
ceremony, deploy with the Vercel CLI, and record the commit SHA and the deployed
URL. Verify a published change with a cache-busted fetch or the Vercel API, not
with a browser screenshot.

## Things that look like defects and are not

`.oa-profile-avatar` renders only on `/profile`, so the "avatar overlapping the
footer" report was wrong. The Picture Archive count is 17, not 16.

## Still open

`applyCorrection` in `src/lib/db/correction-repo.ts` has no caller. 404 routes
serve the homepage's Open Graph tags. `duplicateArticles` dedupes by title string
only. Alt-text language detection is script-based, so it cannot tell English from
another Latin-script language.
