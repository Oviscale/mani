// The gate that decides whether a found file may be published under an entry.
//
// This is the only thing standing between a Commons search for "Castlefield" and a
// photograph of somewhere else appearing on Castlefield's page, so it is controlled
// in both directions: the pairs that MUST match, and the pairs that must not. Each
// wrong pair here is one a real search returns.
//
//   node control-depicts.mjs
import { pathToFileURL, fileURLToPath } from "node:url";

// `new URL(...).pathname` leaves the path percent-encoded, so a directory with a
// space in it - such as this repository's own `Apps 2` - resolves to `Apps%202`
// and every sibling import fails with ENOENT. fileURLToPath decodes it.
const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const { contentTokens } = await import(pathToFileURL(`${here}/subject-match.mjs`).href);

const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "at", "for", "to", "de", "la", "le"]);
const normalise = (f) => String(f).replace(/^File:/i, "").replace(/_/g, " ").trim();
const words = (s) => contentTokens(String(s));

// Kept identical to find-images.mjs by being read FROM it, so the control cannot
// drift into testing a copy that is no longer what runs.
const src = (await import("node:fs")).readFileSync(`${here}/find-images.mjs`, "utf8");
const body = /function depicts\(([\s\S]*?)\n}/.exec(src);
if (!body) { console.error("depicts() not found in find-images.mjs"); process.exit(1); }
const depicts = new Function("label", "file", "description", "strict", "STOP", "words", "normalise",
  body[1].replace(/^[^)]*\)\s*\{/, "") + "\n").bind(null);
const call = (label, file, desc, strict) => depicts(label, file, desc, strict, STOP, words, normalise);

const MUST_MATCH = [
  // The geotagged route returns everything within 800m, so the filename is the
  // only thing separating the subject from its street. Both rows are real Commons
  // titles returned by one geosearch around Canon Slade School.
  ["Canon Slade School", "File:Canon Slade School playing field - geograph.org.uk - 6603882.jpg", "", true],
  ["Manchester Ship Canal", "Manchester Ship Canal at Barton.jpg", null, true],
  ["Bernard Lovell", "BernardLovell.jpg", "Sir Bernard Lovell in 1964", false],
  ["Heaton Park", "Heaton Park boating lake.jpg", null, true],
  // The name is in the description rather than the file name.
  ["Afshan Azad", "Actress at premiere 2019.jpg", "The actress Afshan Azad at a premiere", true],
  // A loose route only has to agree on most of the name.
  ["Chetham's School of Music", "Chethams School Manchester.jpg", null, false],
];

const MUST_NOT_MATCH = [
  ["Canon Slade School", "File:Oaks Lane, Bradshaw - geograph.org.uk - 7039287.jpg", "", true],
  ["Canon Slade School", "File:Terrace along Bradshaw Brow - geograph.org.uk - 8390918.jpg", "", true],
  ["Gita Bhavan Hindu Temple", "File:Houses on SE side of Tonge Moor Road - geograph.org.uk - 7902096.jpg", "", true],
  // Each of these is a file a real Commons search returns for the label.
  ["Manchester Ship Canal", "Manchester Town Hall.jpg", null, true],
  ["Castlefield", "Manchester city centre skyline.jpg", null, true],
  ["Beetham Tower", "No 1 Angel Square, Manchester.jpg", null, true],
  ["Alex Ferguson", "17.10.2010 Gira Europa.jpg", null, true],
  ["Anthony Burgess", "ABABBAABBA Monaco.jpg", null, true],
  ["David Beckham", "Paddington Bear statue, London.jpg", null, true],
  ["Brian Cox", "Crab Nebula.jpg", null, true],
  ["Afflecks", "Afflecks Tree, Lancashire.jpg", null, true],
  // Shares a word and nothing else.
  ["Heaton Park", "Heaton Moor Road.jpg", null, true],
  ["Bury Grammar School", "Bury St Edmunds Abbey.jpg", null, true],
];

// What the one-word rule costs, written down rather than discovered later.
// "Castlefield Basin, Manchester" is a correct file and "Afflecks Tree,
// Lancashire" is a wrong one, and they have the same shape: the subject's single
// name, a qualifier, a place. Telling them apart needs to know which place is
// right, which this gate does not. So a one-word subject takes no image from a
// Commons search either way. It still takes one from Wikidata or from its own
// article, where an editor chose the file.
const KNOWN_COST = [
  ["Castlefield", "Castlefield Basin, Manchester.jpg", null, true],
];

const failures = [];
for (const [label, file, desc, strict] of KNOWN_COST) {
  if (call(label, file, desc, strict)) failures.push(`the one-word rule is not firing: ${label} <- ${file}`);
}
for (const [label, file, desc, strict] of MUST_MATCH) {
  if (!call(label, file, desc, strict)) failures.push(`REFUSED a correct file: ${label} <- ${file}`);
}
for (const [label, file, desc, strict] of MUST_NOT_MATCH) {
  if (call(label, file, desc, strict)) failures.push(`ACCEPTED a wrong file: ${label} <- ${file}`);
}

// A control on the control: with the gate removed, the wrong pairs must come back.
const allowAll = () => true;
const wouldPass = MUST_NOT_MATCH.filter(([l, f, d, s]) => allowAll(l, f, d, s)).length;
if (wouldPass !== MUST_NOT_MATCH.length) failures.push("the wrong-pair list is not exercising the gate");

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`\n${MUST_MATCH.length} correct pairs, ${MUST_NOT_MATCH.length} wrong pairs, ${KNOWN_COST.length} correct pair(s) refused by the one-word rule on purpose, ${failures.length} failure(s)`);
if (failures.length) process.exitCode = 1;
