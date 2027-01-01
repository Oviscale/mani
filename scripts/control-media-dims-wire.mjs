// Wire control for the media-dimension url guard, BOTH writers.
//
// NOT part of `npm test`, on purpose: it needs the live database, and the unit
// suite is pinned offline. Run it by hand after any change to either statement:
//
//   doppler run --project oviscale-platform --config dev -- node scripts/control-media-dims-wire.mjs
//
// It lived in a scratchpad until an adversarial review pointed out on 1 January
// 2027 that the ONLY behavioural proof of the guard - that Postgres reads the old
// row on the right of SET - was a file a reboot could clear. The pins assert SQL
// text; this asserts what the database does with it.
//
// The unit tests assert the SQL TEXT. This asserts what Postgres actually does
// with it: that `entities.media_width` on the right of SET reads the OLD row,
// that a changed url nulls both columns, and that an unchanged url does not.
// Everything runs inside one transaction that is rolled back.
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

// Resolved from this file's own location, never from process.cwd(): four scripts
// in this repo broke when run from a directory holding its own data.
const repo = fileURLToPath(new URL("../", import.meta.url));
const { buildHydrateStatement } = await import(
  pathToFileURL(path.join(repo, "src/lib/db/hydrate-statement.ts")).href
);
const { directPool } = await import(pathToFileURL(path.join(repo, "src/lib/db/client.ts")).href);

const pool = directPool();
const c = await pool.connect();
const out = [];
const say = (s) => { out.push(s); console.log(s); };

try {
  await c.query("begin");

  // A real live row that already has a resolved size.
  const { rows } = await c.query(`
    select slug, media_url, media_width, media_height
      from entities
     where superseded_at is null and status = 'published'
       and media_url is not null and media_width is not null and media_height is not null
     order by slug limit 1`);
  if (!rows.length) throw new Error("no live row with a resolved size - cannot run the control");
  const row = rows[0];
  say(`subject: ${row.slug} ${row.media_width}x${row.media_height}`);
  say(`url: ${row.media_url}`);

  const base = {
    slug: row.slug,
    summary: "WIRE CONTROL SUMMARY - rolled back",
    references: [{ kind: "web", title: "t" }],
    gallery: [],
    facts: [],
    factsColumnAvailable: false,
  };
  const leadOf = (url) => ({ url, alt: "a", caption: null, license: "l", attribution: null });

  const read = async () => (await c.query(
    "select media_url, media_width, media_height from entities where slug = $1 and superseded_at is null and status = 'published'",
    [row.slug],
  )).rows[0];

  // NEGATIVE ROW: same url, size unresolved. The stored size must survive.
  let st = buildHydrateStatement({ ...base, lead: leadOf(row.media_url) });
  await c.query(st.sql, st.params);
  let after = await read();
  const keptW = Number(after.media_width) === Number(row.media_width);
  const keptH = Number(after.media_height) === Number(row.media_height);
  say(`same url   -> ${after.media_width}x${after.media_height}  kept=${keptW && keptH}`);

  // POSITIVE ROW: a different url, size unresolved. Both must become null.
  const newUrl = `${row.media_url}?wire-control`;
  st = buildHydrateStatement({ ...base, lead: leadOf(newUrl) });
  await c.query(st.sql, st.params);
  after = await read();
  const cleared = after.media_width === null && after.media_height === null;
  say(`changed url -> ${after.media_width}x${after.media_height}  cleared=${cleared}`);

  // CONTROL: a resolved size still writes its own values over the nulls.
  st = buildHydrateStatement({ ...base, lead: { ...leadOf(newUrl), width: 1234, height: 567 } });
  await c.query(st.sql, st.params);
  after = await read();
  const wrote = Number(after.media_width) === 1234 && Number(after.media_height) === 567;
  say(`resolved    -> ${after.media_width}x${after.media_height}  wrote=${wrote}`);

  // THE SECOND WRITER. src/lib/content/hydrate-write.ts IMAGE_SQL is the path
  // `hydrate-image.ts --apply --replace` takes, and it carried the same defect.
  // Put the row back to its resolved size first, so this starts from the state a
  // real replacement starts from.
  await c.query("update entities set media_url = $2, media_width = $3, media_height = $4 where slug = $1 and superseded_at is null and status = 'published'",
    [row.slug, row.media_url, row.media_width, row.media_height]);
  const { IMAGE_SQL } = await import(pathToFileURL(path.join(repo, "src/lib/content/hydrate-write.ts")).href);
  const imgParams = (url) => [row.slug, url, "c", "a", null, "CC BY-SA 4.0", "CC BY-SA 4.0", JSON.stringify([{ url }])];

  await c.query(IMAGE_SQL, imgParams(row.media_url));
  after = await read();
  const imgKept = Number(after.media_width) === Number(row.media_width) && Number(after.media_height) === Number(row.media_height);
  say(`IMAGE_SQL same url    -> ${after.media_width}x${after.media_height}  kept=${imgKept}`);

  await c.query(IMAGE_SQL, imgParams(`${row.media_url}?replaced`));
  after = await read();
  const imgCleared = after.media_width === null && after.media_height === null;
  say(`IMAGE_SQL changed url -> ${after.media_width}x${after.media_height}  cleared=${imgCleared}`);

  await c.query("rollback");
  const restored = await read();
  const ok = keptW && keptH && cleared && wrote && imgKept && imgCleared
    && Number(restored.media_width) === Number(row.media_width)
    && restored.media_url === row.media_url;
  say(`after rollback -> ${restored.media_width}x${restored.media_height}, url unchanged=${restored.media_url === row.media_url}`);
  say(ok ? "WIRE CONTROL PASS (6 of 6, both writers)" : "WIRE CONTROL FAIL");
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  try { await c.query("rollback"); } catch { /* already aborted */ }
  console.error("WIRE CONTROL ERROR:", e.message);
  process.exitCode = 1;
} finally {
  c.release();
  await pool.end();
}
