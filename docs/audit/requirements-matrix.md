# Requirements matrix

Every requirement in [spec/SPECIFICATION.md](../../spec/SPECIFICATION.md) is traced here to its
implementation, its test and the evidence for it. Evidence is captured per stage in `docs/evidence/`.

| Requirement | Source (spec §) | Implemented in | Test | Evidence |
|---|---|---|---|---|
| Bitemporal, append-only history: a correction closes the old version and links the new one; nothing is overwritten | §7 | pending (stage N) | pending (stage N) | pending (stage N) |
| Five shared properties on every entry: `contentLocation`, `temporalCoverage`, `dateCreated`, `isBasedOn`, `contributor` | §4 | pending (stage N) | pending (stage N) | pending (stage N) |
| Constant-time authentication that fails closed | §13 | pending (stage N) | pending (stage N) | pending (stage N) |
| Rate limiting in a shared store, returning 429 with `Retry-After` | §13 | pending (stage N) | pending (stage N) | pending (stage N) |
| Upload quarantine: size and type caps, checksum, malware scan, and moderation before release; uploads never executed | §12, §13 | pending (stage N) | pending (stage N) | pending (stage N) |
| JSON-LD and SEO: schema.org type per entry, `sitemap.xml`, `llms.txt` | §4, §15 | pending (stage N) | pending (stage N) | pending (stage N) |
| Accessibility: keyboard access to every node, screen-reader list view, colour contrast, animation switch | §18 | pending (stage N) | pending (stage N) | pending (stage N) |
| Agent read lane: read-only query API and read-only MCP server, query tools only | §9, §13 | pending (stage N) | pending (stage N) | pending (stage N) |
| Agent write path ships switched off behind one flag | §9, [ADR-0002](../DECISIONS.md) | pending (stage N) | pending (stage N) | pending (stage N) |
