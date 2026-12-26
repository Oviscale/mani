# Contributing to Manchester Mark Two

Manchester Mark Two is an open knowledge graph of everything that makes Greater Manchester
great. It is collected in public, by the public. Anyone can contribute.

Before you start, read the [Code of Conduct](CODE_OF_CONDUCT.md) and the
[Governance](GOVERNANCE.md) document.

## Before you submit

- **Entries are public and permanent.** Once published, an entry is kept with its history. A
  correction closes the old version and links the new one. Nothing is overwritten, so check
  your facts first.
- **You can be anonymous in public, and contactable privately.** A public entry shows an opaque
  contributor id, never your name or contact details. Every contributor has a private contact
  route, used only for the statutory duties of the project and for appeals. It is never shared,
  sold or put on a mailing list.
- **Do not submit personal data.** Do not include private information about private individuals.
  Public figures can appear in entries that are about their public role or work.
- **You do not need perfect metadata.** An entry with no external identifier is still published.
  Give what you can; the project can add identifiers later.

## Two ways to contribute

1. **Web form** (easiest, recommended for non-technical contributors). The form is on the
   Manchester Mark Two website. It asks for structured fields rather than a free-text box.
   *Link to be added at launch.*
2. **GitHub issue or pull request** against the data files. Open a
   [New entry issue](https://github.com/Oviscale/manchester-mark-two/issues/new/choose), which uses
   the `new-entry` form. A pull request to the data files must carry the same fields.

## The structured fields

Every entry, in every category, carries the same five shared properties. They are what let
entries join across the graph.

| Property | What to give | Example |
|---|---|---|
| `contentLocation` | The place, pinned to an identifier where one exists (ONS geography code or Wikidata id) | `ONS:E05011368` |
| `temporalCoverage` | When the thing was true, in ISO 8601. Ranges are allowed | `1950/1979` |
| `dateCreated` | When the entry was recorded. Set automatically | |
| `isBasedOn` | The source or provenance: a link, book, record or archive reference | |
| `contributor` | An internal opaque id, anonymous in public. Set automatically | `mk2:contrib/...` |

Choose the one category that fits best. The twenty-two categories are listed in the
[README](README.md#what-is-in-it).

## Review

- Every submission is checked against these fields and the policies in this repository.
- If an entry is returned, you get a plain-language reason within **three working days**.
- You can make **one appeal**. It is decided by someone who did not make the first decision.
- Returns, acceptances, complaints and takedowns are published each month. See
  [GOVERNANCE.md](GOVERNANCE.md).

## Pull requests

- Branch from `main`. Keep one topic per pull request.
- Use the [pull request template](.github/PULL_REQUEST_TEMPLATE.md) and complete its checklist.
- Never commit secrets, credentials or personal data. Never commit local or machine-specific
  paths.
- Sign off each commit under the [Developer Certificate of Origin](https://developercertificate.org/)
  with `git commit -s`.
- Code contributions are licensed under [Apache-2.0](LICENSE). Data contributions are licensed
  under [CC BY-SA 4.0](LICENSE-DATA).

## Reporting problems

- **Security vulnerabilities:** follow [SECURITY.md](SECURITY.md). Do not open a public issue.
- **Conduct concerns:** follow the reporting route in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- **Anything else:** open an issue, using the bug report template where it fits.
