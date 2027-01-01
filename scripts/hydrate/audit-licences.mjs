process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
import { pathToFileURL, fileURLToPath } from "node:url";
// Resolved from this file, not the working directory - see validate-prose.mjs.
const { query } = await import(
  pathToFileURL(fileURLToPath(new URL("../../src/lib/db/client.ts", import.meta.url))).href,
);
const r = await query(`select media_license, count(*)::int n from entities
  where superseded_at is null and status = 'published' and media_url is not null
  group by 1 order by 2 desc`);
for (const x of r) console.log(String(x.media_license).padEnd(18), x.n);
process.exit(0);
