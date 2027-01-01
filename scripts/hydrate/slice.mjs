import { readFileSync, writeFileSync } from "node:fs";
import { subjectMatches, duplicateArticles } from "./subject-match.mjs";
const sources = JSON.parse(readFileSync("sources.json", "utf8"));
const expanded = JSON.parse(readFileSync("expanded.json", "utf8"));
const done = JSON.parse(readFileSync("prose-v3.json", "utf8"));
const have = new Set(done.map((r) => r.slug));
const ARCHIVE = "Picture Archive";
const eligible = sources.filter((s) => s.extract && s.extract.length > 400
  && s.category !== ARCHIVE && subjectMatches(s.label, s.resolvedTitle, s));
const shared = new Set(duplicateArticles(eligible).flatMap((d) => d.slugs));
const cands = sources
  .filter((s) => s.extract && s.extract.length > 400 && expanded.nodes?.[s.slug])
  .filter((s) => s.category !== ARCHIVE)
  .filter((s) => !shared.has(s.slug))
  .filter((s) => !have.has(s.slug))
  .map((s) => s.slug);
const N = 3;
const slices = Array.from({ length: N }, () => []);
cands.forEach((s, i) => slices[i % N].push(s));
slices.forEach((sl, i) => writeFileSync(`slice-${i}.txt`, sl.join(",")));
console.log(`${cands.length} remaining -> ${slices.map((s) => s.length).join(" / ")}`);
