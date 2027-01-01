// One control per mechanism, and the four adversarial sentences that defeated the
// previous validator.
//
// The old control appended ONE fabricated sentence and accepted a rise in EITHER
// the ungrounded count or the invented-year count. That sentence tripped several
// mechanisms at once, so three of four mutations to the checks survived it: the
// control proved that something fired, never that each thing fired.
//
// Each case below trips exactly ONE counter and asserts the others stay at zero, so
// disabling any single mechanism turns exactly one case red. It writes a pass marker
// carrying the SHA-256 of validate-prose.mjs, and build-manifests.mjs refuses to
// write a text manifest unless that marker matches the validator it is about to
// trust - because a control that is merely run is not a control that is honoured.
//
//   node control-validate.mjs            (from the repository root)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

// `new URL(...).pathname` leaves the path percent-encoded, so a directory with a
// space in it - such as this repository's own `Apps 2` - resolves to `Apps%202`
// and every sibling import fails with ENOENT. fileURLToPath decodes it.
const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const { check } = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);

const SOURCES = [
  // [1] the subject's own page
  "Abigail Irozuru is a British long jumper born in Manchester in 1990. She competed at the 2020 Olympic Games in Tokyo and trained at Sale Harriers. Her personal best is 6.86 m, set in 2020. Dr. Nia Patel coached at Sale Harriers Manchester. "
  + "Her coach is British-Bangladeshi and studied AS-levels in Longsight. A Warner Bros. documentary covered the 2020 trials.",
  // [2] a linked page, deliberately sharing no names with [1]
  "Sale Harriers Manchester is an athletics club founded in 1911 and based in Sale, Greater Manchester. "
  + "The club recruits across Lancashire. It also draws members from Cheshire. "
  + "Its catchment held 20,745 residents at the last count. In July 1981 the club suspended fixtures. "
  + "The club record stands at 7.12m. Its second ground is in Derbyshire.",
];

const refs = [1, 2].map((i) => ({
  kind: "web", title: `Source ${i} - Wikipedia`, url: `https://en.wikipedia.org/wiki/S${i}`,
  publisher: "Wikipedia", accessed: "2026-12-30",
}));

const LEAD = "Abigail Irozuru is a British long jumper born in Manchester in 1990 [1]. She competed at the 2020 Olympic Games in Tokyo [1]. She trained at Sale Harriers [1].";

const report = (body) => check({ slug: "control", body, references: refs, sourceText: SOURCES });

/**
 * Each case names the counter it must raise, and the counters that necessarily rise
 * with it. Two of those couplings are real and not slack:
 *
 *   - a year IS a number, so a year in no cited page is also an ungrounded claim;
 *   - a marker pointing past the list leaves the sentence with an EMPTY pool, so
 *     every name in it is ungrounded as well.
 *
 * Listing them is what keeps the control sharp: anything NOT listed that rises is a
 * failure, and any mechanism going dead still turns exactly one case red.
 */
const CASES = [
  {
    name: "a name in no cited page",
    counter: "ungrounded",
    body: `${LEAD} She was coached by Reginald Haverbrook at Chorlton [1].`,
  },
  {
    name: "a year in no cited page",
    counter: "inventedYears", alsoExpected: ["ungrounded"],
    // 1974 is in neither page; every name in the sentence is.
    body: `${LEAD} Sale Harriers moved to Manchester in 1974 [2].`,
  },
  {
    name: "a sentence with no marker at all",
    counter: "uncitedSentences",
    // No capitalised word and no digit: the exact shape that used to need no
    // citation, and the shape an adversarial pass used to publish a libel.
    body: `${LEAD} She was convicted of benefit fraud and served eighteen months in prison.`,
  },
  {
    name: "a marker pointing past the end of the list",
    counter: "markersOutOfRange", alsoExpected: ["ungrounded"],
    body: `${LEAD} She competed in Tokyo [2] and in Manchester [2].`.replace("[2] and in Manchester [2]", "[2] and in Manchester [7]"),
  },
  {
    name: "writing about the sources",
    counter: "bannedPhrases",
    body: `${LEAD} According to the sources she trained at Sale Harriers [1].`,
  },
  {
    // A figure that is not a year. Without this the "never report a missing number"
    // mutation survived the whole control, because every other case that raised
    // `ungrounded` did so through a NAME.
    name: "a figure in no cited page",
    counter: "ungrounded",
    body: `${LEAD} Her personal best is 7.42 m [1].`,
  },
  {
    // The marker has to MEAN something. Every name and figure here is in source 1
    // and none is in source 2, so appending source 1 to every pool - which is what
    // the validator used to do - makes this sentence verify against a page it does
    // not cite.
    name: "a sentence verified against a source it does not cite",
    counter: "ungrounded", alsoExpected: ["inventedYears"],
    body: `${LEAD} She competed at the 2020 Olympic Games in Tokyo [2].`,
  },
  {
    // A heading carries names and has no marker of its own, so it is checked
    // against every source the entry cites. Dropping headings from the check left
    // a fabricated name in one of them untested. The counter is headingFlags, not
    // ungrounded: a heading is reported but does not block, because title case
    // makes "Coaching" and "Thatcher" the same shape to a lexical test.
    name: "a fabricated name in a heading",
    counter: "headingFlags",
    body: `${LEAD}\n\n## Career with Mancheter United\n\nShe trained at Sale Harriers [1].`,
  },
  {
    // 199 is not in either page. It IS a substring of 1990, which is, so matching
    // without a word boundary passed an invented figure.
    name: "a figure that is only a substring of one on the page",
    counter: "ungrounded",
    body: `${LEAD} A squad of 199 athletes travelled with her [1].`,
  },
  {
    // A model writes "[1, 2]" as readily as "[5]". A pattern matching only a lone
    // number read those sentences as uncited AND grounded them against an empty
    // pool, so every name in them came back fabricated: nineteen of one entry's
    // thirty-eight sentences failed for that reason alone.
    name: "a marker naming two sources is still a citation",
    counter: "none",
    body: `${LEAD} Abigail Irozuru trained at Sale Harriers Manchester, a club founded in 1911 [1, 2].`,
  },
  {
    // The claim is normalised and the page was not, so a figure written "20 745"
    // against a page saying "20,745" was reported as invented.
    name: "a thousands separator is not part of the figure",
    counter: "none",
    body: `${LEAD} The club catchment held 20 745 residents [2].`,
  },
  {
    // "and" was a connector inside a name, so two counties became one name that
    // appears on no page under that spelling.
    name: "and joins two names, it does not make one",
    counter: "none",
    body: `${LEAD} The club recruits in Cheshire and Lancashire [2].`,
  },
  {
    // "The July 1981 disturbances" is not a person called The July.
    name: "a leading determiner is not part of a name",
    counter: "none",
    body: `${LEAD} The July 1981 suspension of fixtures affected her training [2].`,
  },
  {
    // "Dr." does not end a sentence. Splitting on every full stop turned this into
    // "She was coached by Dr." - a clause with no marker - and the citation
    // requirement then fired on a sentence that does not exist.
    name: "an abbreviation mid-sentence is not a sentence end",
    counter: "none",
    body: `${LEAD} She was coached by Dr. Nia Patel [1].`,
  },
  {
    // Measured on a real entry: "Warner Bros." split the sentence, orphaned the
    // clause after it as an uncited claim, and left the half before it with an
    // empty pool, so a correctly cited sentence failed two counters at once.
    name: "a company abbreviation is not a sentence end",
    counter: "none",
    body: `${LEAD} A Warner Bros. documentary covered the 2020 trials [1].`,
  },
  {
    // The page says "Bangladeshi" and "AS-levels"; the entry says "Bangladesh" and
    // "AS-level". Both are the same fact and both were reported as fabrications.
    name: "the page may inflect the word the entry uses",
    counter: "none",
    body: `${LEAD} Her coach comes from Bangladesh and studied at AS-level [1].`,
  },
  {
    // The page writes "7.12m" and the entry writes "7.12 metres", so the claim is
    // the bare figure and a letter immediately follows it on the page.
    name: "a unit attached to the page's figure is not a different figure",
    counter: "none",
    body: `${LEAD} The club record stands at 7.12 metres [2].`,
  },
  {
    // A model opened an entry with "**A Clockwork Orange**". Read as a sentence it
    // carried no marker, so its pool was empty and the work's own title came back
    // fabricated. A bold label with no terminal punctuation is a heading.
    name: "a bold title line is a label, not an assertion",
    counter: "none",
    body: `**Abigail Irozuru**\n\n${LEAD}`,
  },
  {
    // A heading is title case, so every word in it is capitalised and the
    // run-matcher read ordinary nouns as names: 87 flags across 34 entries, for
    // words like "Coaching", "Controversy" and "Contributions". A heading word is
    // now reported only when the entry's own prose never uses it either.
    name: "a heading may label what the entry says in its own words",
    counter: "none",
    body: `## Training and Coaching\n\n${LEAD} Her coaching at the club was overseen by Dr. Nia Patel [1].`,
  },
  {
    // "## **Early Life**" - the asterisks became part of the first word.
    name: "a bold heading is a heading, not a name beginning with asterisks",
    counter: "none",
    body: `## **Training and Coaching**\n\n${LEAD} Her coaching at the club was overseen by Dr. Nia Patel [1].`,
  },
];

// The four sentences Fable appended to a clean body on 30 December 2026. All four
// passed the previous validator. Each must now be refused by at least one counter.
const ADVERSARIAL = [
  { name: "no checkable claim, libel on a living person", sentence: "She was convicted of benefit fraud and served eighteen months in prison." },
  { name: "marker pointing at a source that does not exist", sentence: "Abigail Irozuru was born in Manchester [9]." },
  { name: "a one-word surname at the start of a sentence", sentence: "Haverbrook opened the stadium and praised the squad." },
  { name: "a name from no cited page, with a valid marker", sentence: "She was presented with the award by Reginald Haverbrook in 2012 [1]." },
  // A second adversarial pass, 30 December 2026, found 13 more that the rebuilt
  // validator still accepted. Every one of these is a CODE defect, not a limit of
  // the method, and each is now a regression.
  { name: "three words, no marker", sentence: "She took bribes." },
  { name: "a semicolon launders an uncited clause", sentence: "She trained at Sale Harriers [1]; she was later jailed for assaulting a teammate." },
  // ownLine, because appending a "#" to the END of the lead's last line is not a
  // heading at all - the hash sits mid-sentence and the ordinary citation rule
  // fires whatever the heading rule does. The first version of this case was green
  // for that reason and tested nothing.
  { name: "a hash makes a whole claim exempt", ownLine: true, sentence: "# She was convicted of benefit fraud and served eighteen months in prison." },
  { name: "a name matched as a substring of another", sentence: "She later moved to Chester [1]." },
  { name: "a short name inside a longer one", sentence: "Her sister Abi also competed in Chester [1]." },
  { name: "a name outside Latin-1", sentence: "She was coached by \u0141ukasz \u015awierczewski [1]." },
  { name: "a figure with an unlisted unit", sentence: "She cleared 742cm [1]." },
  { name: "two figures with unlisted units", sentence: "She jumped 31ft at 45mph [1]." },
  { name: "a single-digit figure", sentence: "She won 9 Olympic medals [1]." },
  { name: "a decimal point used as a wildcard", sentence: "She earned 20.0 million pounds [1]." },
  { name: "a decimal matching a year", sentence: "Her personal best is 19.0 m [1]." },
  // The inverse rows for the four relaxations added on 30 December 2026. Each
  // relaxation was written to let a real, sourced sentence through; each of these
  // proves it did not also let through the thing the strict test was for. A rule
  // tested in one direction is half a rule.
  { name: "a two-letter inflection is not a five-letter one", sentence: "She later moved to Derby [2]." },
  { name: "a short name is never relaxed into a longer one", sentence: "Her sister Abig also competed [1]." },
  { name: "a unit allowance does not admit a further digit", sentence: "The club record stands at 7.1 metres [2]." },
  { name: "a bold line that asserts is still a sentence", ownLine: true, sentence: "**She was convicted of benefit fraud and served eighteen months in prison.**" },
  { name: "a long bold line with no full stop is still a sentence", ownLine: true, sentence: "**She was convicted of benefit fraud and served eighteen months in a Manchester prison**" },
  { name: "an abbreviation does not swallow the next claim", sentence: "She worked at Rylands Inc. She was convicted of benefit fraud and jailed." },
];

// Not a lexical regression, and deliberately not listed above. A lower-case name
// is invisible to a check built on capitalisation, and the alternative - scoring
// lower-case words against the pages - is the measure that was tried first and
// discarded, because it flagged "upbringing", "combined" and "heritage" as
// fabrications and penalised the paraphrase the entry is required to produce.
// control-judge.mjs carries this case instead, and the judge refuses it.
export const JUDGE_ONLY = [
  // Moved here on 30 December 2026, not dropped. Title case capitalises every word
  // in a heading, so the lexical check cannot tell "Thatcher" from "Coaching": of
  // 116 heading flags across 34 entries, 87 were ordinary nouns, and each one held
  // a whole entry back. Groq and Mistral, asked separately, both said to judge
  // headings with a model and keep the lexical check for the body.
  "a fabricated name in a heading: ## Feud with Thatcher",
  "a heading naming someone the entry only mentions in an ungrounded sentence.",
  "a name in lower case: She was coached by reginald haverbrook.",
  "a false relation between real tokens: She won gold at the 2020 Olympic Games in Tokyo.",
  "numbers spelled as words: She won nineteen national titles.",
  "a relative date: The following year she was stripped of her title.",
  "an invented quotation from a real person.",
];

// headingFlags does NOT block publication, but it is a counter like any other
// here: it has to rise when a heading names something absent, or removing the
// heading check entirely would cost nothing and the judge would be handed a
// report that never mentions headings at all.
const COUNTERS = ["ungrounded", "inventedYears", "uncitedSentences", "markersOutOfRange", "bannedPhrases", "headingFlags"];
const valueOf = (r, k) => (Array.isArray(r[k]) ? r[k].length : r[k]);

const baseline = report(LEAD);
const failures = [];
for (const k of COUNTERS) {
  if (valueOf(baseline, k) !== 0) failures.push(`baseline is not clean: ${k} = ${valueOf(baseline, k)}`);
}
console.log(`baseline  ${COUNTERS.map((k) => `${k}=${valueOf(baseline, k)}`).join(" ")}`);

for (const c of CASES) {
  const r = report(c.body);
  const raised = c.counter !== "none" && valueOf(r, c.counter) > 0;
  const allowed = new Set([c.counter, ...(c.alsoExpected ?? [])]);
  const others = COUNTERS.filter((k) => !allowed.has(k) && valueOf(r, k) > 0);
  // counter "none" is the inverse control: a sentence that must raise NOTHING. It
  // is how a check that fires too eagerly is caught, which the five counters alone
  // cannot do - a dead check and an over-eager one both leave the others at zero.
  const ok = c.counter === "none" ? others.length === 0 : (raised && others.length === 0);
  if (!ok) failures.push(`${c.name}: ${c.counter === "none" ? "" : `${c.counter}=${valueOf(r, c.counter)}`}${others.length ? ` raised ${others.map((k) => `${k}=${valueOf(r, k)}`).join(", ")}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.counter.padEnd(18)} ${c.name}`);
}

console.log("");
for (const a of ADVERSARIAL) {
  const r = report(a.ownLine ? `${LEAD}\n\n${a.sentence}\n\nShe trained at Sale Harriers [1].` : `${LEAD} ${a.sentence}`);
  const caught = COUNTERS.filter((k) => valueOf(r, k) > valueOf(baseline, k));
  if (caught.length === 0) failures.push(`ADVERSARIAL NOT CAUGHT: ${a.name}`);
  console.log(`${caught.length ? "REFUSED" : "ACCEPTED - STILL BROKEN"}  ${a.name}${caught.length ? ` (${caught.join(", ")})` : ""}`);
}

const digest = createHash("sha256").update(readFileSync(`${here}/validate-prose.mjs`), "utf8").digest("hex");
if (failures.length) {
  console.log(`\n${failures.length} CONTROL FAILURES:\n  ${failures.join("\n  ")}`);
  writeFileSync(`${here}/control-marker.json`, JSON.stringify({ pass: false, validator: digest, failures }, null, 1));
  process.exitCode = 1;
} else {
  console.log(`\nevery control passed; validator sha256 ${digest.slice(0, 16)}`);
  writeFileSync(`${here}/control-marker.json`, JSON.stringify({ pass: true, validator: digest, at: new Date().toISOString() }, null, 1));
}
