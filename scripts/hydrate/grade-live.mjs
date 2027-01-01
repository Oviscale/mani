// READ ONLY. Grades the live corpus with the repository's OWN grader, so the
// baseline is the documented standard (HYDRATION-PLAN-GROKIPEDIA-PARITY.md 6.1)
// and not a number invented for this run.
import { writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
// Resolved from this file, not the working directory - see validate-prose.mjs.
const { neon } = await import("@neondatabase/serverless");
const { gradeHydration } = await import(
  pathToFileURL(fileURLToPath(new URL("../../src/lib/content/hydration-grade.ts", import.meta.url))).href,
);

const sql = neon(process.env.DATABASE_URL);
const rows = await sql`
  select slug, summary, references_json, media_url, gallery, facts
    from entities
   where superseded_at is null and status = 'published'
   order by slug`;

const grades = rows.map((r) => {
  const gallery = Array.isArray(r.gallery) ? r.gallery : [];
  const images = (r.media_url ? 1 : 0) + gallery.filter((g) => g?.url && g.url !== r.media_url).length;
  return gradeHydration({
    slug: r.slug,
    summary: r.summary,
    references: Array.isArray(r.references_json) ? r.references_json : [],
    images,
    facts: Array.isArray(r.facts) ? r.facts.length : 0,
  });
});

const count = (n) => grades.filter((g) => g.layer === n).length;
console.log(`graded ${grades.length}: layer 0 = ${count(0)}, layer 1 = ${count(1)}, layer 2 = ${count(2)}`);

const tally = {};
for (const g of grades) for (const m of g.missing) tally[m] = (tally[m] ?? 0) + 1;
console.log("\nlayer 1 floors not met, by floor:");
for (const [floor, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${floor.padEnd(18)} ${n}`);
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
console.log("\nmedian today:");
console.log(`  words            ${median(grades.map((g) => g.words))}  (layer 1 floor 250, layer 2 floor 900)`);
console.log(`  sections         ${median(grades.map((g) => g.sections))}  (4 / 6)`);
console.log(`  distinct sources ${median(grades.map((g) => g.distinctSources))}  (12 / 20)`);
console.log(`  images           ${median(grades.map((g) => g.images))}  (1 / 3)`);
console.log(`  facts            ${median(grades.map((g) => g.facts))}  (0 / 4)`);

// The readout above is the point of this script, so a missing output path does
// not waste the query. Run without one it printed the whole measurement and then
// died on ERR_INVALID_ARG_TYPE from writeFileSync(undefined), which reads as a
// failed measurement rather than a missing argument.
const OUT = process.argv[2];
if (!OUT) {
  console.log("\nno output path given, so nothing was written."
    + "\n  node grade-live.mjs <out.json>   writes the per-entry grades too");
} else {
  writeFileSync(OUT, JSON.stringify(grades, null, 1));
  console.log(`\nwrote ${OUT}`);
}
