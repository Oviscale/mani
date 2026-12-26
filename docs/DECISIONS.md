# Decision log

Architecture and policy decisions for Manchester Mark Two, recorded as short decision records
(ADRs). Records are append-only: a later decision supersedes an earlier one by a new record, and
the old record is kept.

---

## ADR-0001: Vercel + Neon, new Oviscale GitHub org, Apache-2.0 code / CC BY-SA 4.0 data, full phased build

- **Date:** 2026-11-06
- **Status:** Accepted
- **Supersedes:** the earlier planning note "Cloudflare Pages, never Vercel".

**Context.** The project now has a specification (v0.1, [spec/SPECIFICATION.md](../spec/SPECIFICATION.md)).
It names Next.js on Vercel and Neon Postgres as the stack, and a public repository in a new
Oviscale GitHub organisation.

**Decision.**

1. The application is hosted on **Vercel**, with the database on **Neon Postgres**.
2. The public repository is `Oviscale/manchester-mark-two`, in a new Oviscale GitHub organisation.
3. Code is licensed under **Apache-2.0**. Data is licensed under **CC BY-SA 4.0**.
4. The project is built in full, in phases, as the specification describes. All twenty-two categories
   launch together.

**Consequences.**

- The earlier "Cloudflare Pages, never Vercel" note no longer applies.
- Hosting, database and scanning vendors are third parties. Reports about them follow the scope
  rules in [SECURITY.md](../SECURITY.md).
- Licence and governance documents in this repository follow from this decision.

---

## ADR-0002: Agent write path ships off behind a flag

- **Date:** 2026-11-06
- **Status:** Accepted

**Context.** The specification gives AI agents a read lane: a read-only query API and a read-only
MCP server ([spec/SPECIFICATION.md](../spec/SPECIFICATION.md), section 9). A write lane would let
agents submit or change entries, which is a different risk.

**Decision.** The agent write path **ships switched off**, behind a single feature flag. It stays off until the project owner decides otherwise. Turning it on requires a new ADR.

**Consequences.**

- At launch, agents can read and cite the archive, with source and date attached. They cannot write.
- The flag's state is visible in the project's status output, so it is never off by accident.
