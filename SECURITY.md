# Security policy

## Reporting a vulnerability

Email **security@manchesteraiguild.com** with what you found.

- **Do not open a public GitHub issue, pull request, discussion or comment** about a
  vulnerability. Public reports put every user at risk before a fix exists.
- Include a description, the steps to reproduce, the affected component or URL, and your view of
  the impact. A proof of concept helps, but keep it minimal.
- Do not access, change, copy or delete other people's data while testing. Do not run denial of
  service or high-volume tests.
- If you find a credential or secret, report it and do not use it.

We will acknowledge your report, keep you informed as we investigate, and agree the timing of any
public disclosure with you. We are glad to credit reporters who want credit.

## Scope

**In scope**

- The Manchester Mark Two application code in this repository.
- The public read API and the read-only MCP server.
- Submission and upload handling, including the quarantine and scanning path.
- The deployed Manchester Mark Two site.

**Out of scope**

- Third-party services we use (for example the hosting and database providers). Report those to
  the provider directly.
- Social engineering, physical attacks, and spam.
- Automated scanner output with no demonstrated impact.

## Upload safety

Uploads are handled so that a file is never run:

- Uploads are size-capped and type-capped, and checksummed.
- Files go to a quarantine store through presigned URLs. They are not served from it.
- Each file is scanned by a hosted malware scanner.
- A file leaves quarantine only when the scan **and** moderation both pass.
- Uploaded files are **never executed**.

Report any route that would serve, run or release a file before it passes both checks.

## Design measures

The application is built to these controls (see [spec/SPECIFICATION.md](spec/SPECIFICATION.md),
section 13):

- Constant-time authentication that fails closed.
- A nonce-based `strict-dynamic` Content Security Policy, HSTS, `nosniff`, a strict
  Referrer-Policy and Permissions-Policy, `X-Frame-Options: DENY`, and COOP.
- Input validation with strict schemas on every input.
- Rate limiting in a shared store (HTTP 429 with `Retry-After`).
- Secrets held only in the secrets manager and the platform environment, never in the repository.
- All submitted and fetched text is treated as untrusted data, never as instructions.

Traceability from each requirement to its implementation and test is kept in
[docs/audit/requirements-matrix.md](docs/audit/requirements-matrix.md).

## Rate limiting and IP addresses

The public `POST /api/submit` endpoint has a durable, global rate limit backed by a
Postgres table (`ip_rate_limit`, migration 006). Each row holds the client IP
address, the start of a fixed 10-minute window, and a request counter, and enforces
a maximum of five submissions per IP per 10-minute window.

The IP address is processed solely to prevent abuse of the public write path; the
lawful basis is legitimate interest. Rows are short-lived: a row can only affect a
request for at most two windows and is pruned automatically (opportunistic deletion
of rows older than 20 minutes), so no long-term record of IP addresses is kept. The
counters are used server-side only and are never returned in any API response, and
no other personal data is attached to them. If the counter store is unavailable the
limiter fails open, so a database fault never blocks a legitimate submission.
