process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
import { pathToFileURL } from "node:url";
const { query } = await import(pathToFileURL(`${process.cwd()}/src/lib/db/client.ts`).href);
const r = await query(`select media_license, count(*)::int n from entities
  where superseded_at is null and status = 'published' and media_url is not null
  group by 1 order by 2 desc`);
for (const x of r) console.log(String(x.media_license).padEnd(18), x.n);
process.exit(0);
