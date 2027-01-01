// Checks a written body against the fetched source text before anything reaches the
// database.
//
// Most of this file is about one question: does the sentence's own citation name a
// page that contains what the sentence asserts? An adversarial pass on 30 December
// 2026 showed the first version answered "yes" to four fabrications appended to a
// clean entry, and the reasons are recorded against each fix below. The honest
// summary of that pass is that three separate mechanisms were decorative:
//
//   1. Every sentence's pool had source 1 concatenated into it, so a marker could
//      point anywhere and still "verify". 52 of 88 sentences citing something other
//      than [1] stayed grounded when every cited page was blanked.
//   2. A sentence with no capitalised word and no digit made no "checkable claim",
//      so it needed no citation and nothing was checked. "She was convicted of
//      benefit fraud and served eighteen months in prison" passed.
//   3. The control row asserted an OR across mechanisms on a single sentence that
//      tripped several at once, so three of four mutations to the checks survived it.
//
// What a lexical check CANNOT do is test the relation between real tokens. "She won
// gold at the Olympics in 2012 and was banned for doping in 2016" uses only words
// that are in the page. That is what the judge stage is for, and this file records
// its verdict rather than pretending to replace it.
//
//   node validate-prose.mjs <prose.json> <report.json>
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

// Resolved from this file, not from the working directory. A caller runs these
// scripts from wherever its data sits, and process.cwd() then points at a
// directory with no src/ in it; fileURLToPath is used because
// new URL(...).pathname leaves "Apps 2" percent-encoded on Windows.
const { gradeHydration } = await import(
  pathToFileURL(fileURLToPath(new URL("../../src/lib/content/hydration-grade.ts", import.meta.url))).href,
);

// Run the main block ONLY when this file is the entry point. It used to run
// whenever the importing process happened to have a first argument, so
// judge-prose.mjs - which is called with three - re-ran the whole validation on
// import and overwrote the report it was about to read.
const IS_ENTRY = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
const [IN, OUT] = IS_ENTRY ? process.argv.slice(2) : [];
// Importable for its own tests: nothing is read until a path is given.
const prose = IN ? JSON.parse(readFileSync(IN, "utf8")) : [];

/** Binds a report to the exact body it was written for. */
export const bodyHash = (text) => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

// ---- sentences ----

// A full stop after an abbreviation is not the end of a sentence. Splitting on
// /(?<=[.!?])\s+/ alone cut "Dr. Simpson" and "St. Peter's Field" in two and made
// the fragment after the stop look like an uncited claim.
// "Warner Bros." is the measured case: the split orphaned "and released in 2001,
// was a hit [2]" into its own sentence and left "The series, produced by Warner
// Bros." carrying no marker, so one company name produced an uncited sentence AND
// an empty grounding pool on an entry that had cited correctly.
const ABBREVIATION = /\b(?:[A-Z]|Dr|Mr|Mrs|Ms|Prof|Rev|St|Sr|Jr|Esq|Hon|Capt|Sgt|Lt|Col|Gen|vs|etc|eg|ie|no|No|Vol|pp|ca|c|Bros|Inc|Ltd|Co|Corp|plc|Univ|Mt|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.$/;

// A line that is wholly bold and carries no terminal punctuation is a title or a
// label, not an assertion. The model opened an entry with "**A Clockwork Orange**";
// read as a sentence it had no marker, so its pool was empty and the work's own
// name came back fabricated, along with every name in the paragraph it headed.
const BOLD_LABEL = /^\*\*([^*]+)\*\*$/;

export function sentencesOf(body, { includeHeadings = false } = {}) {
  const out = [];
  for (const line of body.split("\n")) {
    const bold = BOLD_LABEL.exec(line.trim());
    const trimmed = bold && !/[.!?]$/.test(bold[1].trim()) ? `# ${bold[1].trim()}` : line.trim();
    if (!trimmed) continue;
    // A heading is its own unit. Folding it into the paragraph below made
    // "## Early life" and the first sentence of the section one sentence, so a
    // fabricated name in a heading was checked against that sentence's citation.
    if (trimmed.startsWith("#")) {
      // A heading is a label, not an assertion. "# She was convicted of benefit
      // fraud and served eighteen months in prison" was exempt from the citation
      // rule purely because it began with a hash, so anything over eight words is
      // treated as the sentence it is.
      const words = trimmed.replace(/^#+\s*/, "");
      if (words.split(/\s+/).length > 8) { out.push(words); continue; }
      if (includeHeadings) out.push(words);
      continue;
    }
    let current = "";
    for (const piece of trimmed.split(/(?<=[.!?])(\s+)/)) {
      if (/^\s+$/.test(piece)) {
        if (ABBREVIATION.test(current.trim())) { current += " "; continue; }
        if (current.trim()) out.push(current.trim());
        current = "";
        continue;
      }
      current += piece;
    }
    if (current.trim()) out.push(current.trim());
  }
  return out;
}

/**
 * The headings alone.
 *
 * A heading carries names - "Career with Manchester United" - and leaving it out of
 * the grounding check meant an invented one was never tested. It is NOT subject to
 * the citation requirement, because a heading with an [n] marker in it is not how an
 * encyclopaedia entry is written.
 */
/**
 * A semicolon joins two independent claims, and each needs its own citation.
 * Returns the clauses of a cited sentence that carry no marker of their own.
 */
export function clausesOf(sentence) {
  const parts = sentence.split(";").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return [];
  return parts.filter((p) => markersIn(p).length === 0 && p.split(/\s+/).length > 2);
}

export const headingsOf = (body) => body.split("\n")
  .map((l) => {
    const bold = BOLD_LABEL.exec(l.trim());
    return bold && !/[.!?]$/.test(bold[1].trim()) ? `# ${bold[1].trim()}` : l.trim();
  })
  .filter((l) => l.startsWith("#"))
  // Models write "## **Collaborations and Adaptations**". Left in, the asterisks
  // became part of the first word, so the heading was reported for a name that is
  // only a bold marker.
  .map((l) => l.replace(/^#+\s*/, "").replace(/^\*\*(.*?)\*\*$/, "$1").trim())
  .filter((l) => l && l.split(/\s+/).length <= 8);

// ---- what a sentence claims that cannot be paraphrased ----
//
// The first version of this scored every content word against the cited pages and
// flagged ten sound sentences per entry, because "upbringing", "combined" and
// "heritage" are the writer's words for facts that ARE in the source. Penalising
// paraphrase is the opposite of what is wanted. What a writer cannot paraphrase is a
// name, a date or a figure, and those are either in the page or they are not.

// Months and weekdays are NOT here any more. Treating them as generic meant "on 16
// August 1819" was checked for "1819" but never for "August", so a date could be
// moved to a different month and pass.
const GENERIC = new Set(("the a an of and or in on at to for with from by as is was were are be i he she it they "
  + "this that these those there here "
  // A section heading is title case, so every word in it is capitalised and the
  // run-matcher reads it as a name: "Career Beginnings and Acting Roles" was
  // reported as the unsourced names "Acting Roles", "Acting" and "Roles". These are
  // ordinary English nouns that label a section; a heading that invents a NAME -
  // "Feud with Thatcher" - still fails, which is what the control row checks.
  + "career beginnings acting roles legacy reception background education early later life work works "
  + "awards honours influence impact overview history connections personal filmography discography "
  + "achievements recognition style themes publication reaction criticism development production "
  + "aftermath response origins formation members role").split(" "));

// The possessive is the writer's, not the page's: "Manchester's inner-city district"
// was reported as the unmatched name "Manchester's" while the page plainly says
// Manchester. Nine of the first twenty-five flags were this.
const dePossess = (word) => word.replace(/[\u2019']s\b/g, "").replace(/[\u2019']$/, "");

// Accented letters are letters. /[A-Z][a-zA-Z]{2,}/ did not match "Haçienda",
// "Zoë" or "Peña", so those names were never checked at all. The length floor is 2,
// not 3: "Cox", "Lee", "Kay" and "Oni" are all real Manchester surnames and all
// slipped through a >3 filter.
// Unicode property escapes, not a hand-drawn range. The previous character class
// stopped at U+00DE, so "\u0141ukasz \u015awierczewski" was not a name at all, and the
// leading \b never fired before an accented capital, which made the whole
// "accented letters are letters" fix dead for an initial.
const NAME_RUN = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}'\u2019-]{1,}(?:\s+(?:of|the|de|van|von)?\s*\p{Lu}[\p{L}'\u2019-]{1,})*/gu;

// A number is matched on its own, not as a substring. Without the boundary "201"
// was found inside "2011" and an invented figure passed because a different number
// containing it happened to be on the page.
export function numbersIn(text) {
  const found = new Set();
  // Decades, ordinals and units are claims too: "the 1830s", "the 19th century",
  // "90km", "£250m". The bare-digit pattern dropped the suffix and then matched the
  // digits anywhere, so "1830s" was checked as "1830".
  // The suffix is ANY run of letters, not a list of the ones thought of in advance.
  // "742cm" matched no alternative, and the trailing \b then refused the bare digits
  // too, so the figure was never extracted and never checked. Nor is there a length
  // floor: "She won 9 Olympic medals" is a claim.
  const joined = text.replace(/(\d)[,\u202f\u00a0\u2009 ](?=\d{3}\b)/g, "$1");
  for (const m of joined.matchAll(/(?<![\p{L}\p{N}])(\d[\d,.\u202f\u00a0]*)([\p{L}]{1,4})?(?![\p{L}\p{N}])/gu)) {
    const digits = m[1].replace(/[,\u202f\u00a0\u2009]/g, "").replace(/\.$/, "");
    if (!digits) continue;
    found.add(m[2] ? `${digits}${m[2].toLowerCase()}` : digits);
  }
  return [...found];
}

export function hardClaims(sentence, { heading = false } = {}) {
  const text = stripMarkers(sentence);
  const properNouns = [...new Set(
    (text.match(NAME_RUN) ?? [])
      // A heading is title case, so its FIRST word is capitalised whatever it is:
      // "Career with Manchester United" was flagged for "Career". Dropping every
      // single-word run instead left "## Feud with Thatcher" and "## Move to
      // Barcelona" unchecked, so what is dropped now is only the opening word.
      .filter((run) => !heading || !sentence.trimStart().startsWith(run))
      // "The July 1981 disturbances" is not a person called The July, and
      // "Cheshire and Lancashire" is two counties: "and" was welding them into one
      // name that appears on no page under that spelling.
      .map((run) => run.replace(/^(?:The|A|An)\s+/, ""))
      .flatMap((run) => [run, ...run.split(/\s+/)])
      .map((w) => dePossess(w.trim()))
      .filter((w) => w.length > 2 && !GENERIC.has(w.toLowerCase())),
  )];
  return { properNouns, numbers: numbersIn(text) };
}

// Every character of a claim is a literal. The decimal point was being compiled as
// a regular-expression wildcard, so "20.0 million" matched "2020" on the page and
// "19.0 m" matched "1990".
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Does `haystack` contain `needle` as a whole token?
 *
 * \b is an ASCII-only assertion: it does not fire before "\u00c9" or "\u0141", so a
 * pattern built with it silently never matched an accented or Central European
 * name. The boundaries are written as explicit look-arounds over the letter and
 * digit classes instead.
 */
function boundedIn(haystack, needle) {
  if (!needle) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(needle)}(?![\\p{L}\\p{N}])`, "iu").test(haystack);
}

/**
 * The same bounded test, but allowing the PAGE's word to carry a short inflection.
 *
 * Measured on two correctly cited sentences: the entry wrote "Bangladesh" and
 * "AS-level" where the page says "Bangladeshi" and "AS-levels", and the bounded
 * test refused both, so a sourced sentence was reported as a fabrication. The
 * relaxation is TWO letters and applies only from four characters up, which is why
 * it does not reopen the substring hole it was written to close: "Abi" is three
 * characters so it is never relaxed, and "Abigail" is four letters longer than it
 * anyway; "Chester" inside "Manchester" is a LEADING substring, refused by the
 * look-behind, which this does not touch; and "Derby" is five letters short of
 * "Derbyshire".
 */
/** Does the entry's own prose use this word, in any case? */
export const inBody = (body, word) => boundedInLoose(body.toLowerCase(), word.toLowerCase());

const INFLECTION = 2;
function boundedInLoose(haystack, needle) {
  if (boundedIn(haystack, needle)) return true;
  if (!needle || needle.replace(/[^\p{L}\p{N}]/gu, "").length < 4) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(needle)}\\p{L}{1,${INFLECTION}}(?![\\p{L}\\p{N}])`, "iu").test(haystack);
}

/** Does the pool contain this number as a number, rather than as a substring? */
const poolHasNumber = (pool, value) => {
  const bare = value.replace(/[a-z]+$/i, "");
  const suffix = value.slice(bare.length);
  // A suffix is optional on the page: "90km" in the entry may be "90 km" or just
  // "90" in the source, but "990" must never satisfy "90".
  // It is optional in BOTH directions. The entry wrote "6.80 metres", so the claim
  // was the bare "6.80", while the page writes "6.80m" - and the bounded test
  // refused it because a letter followed the digits, reporting a correctly sourced
  // personal best as an invented figure. A unit of up to three letters attached to
  // the page's own figure is allowed; a further DIGIT still is not, so "990" never
  // satisfies "99".
  const unit = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(bare)}\\s?[a-z]{1,3}(?![\\p{L}\\p{N}])`, "iu");
  return boundedIn(pool, suffix ? `${bare}${suffix}` : bare)
    || (suffix ? boundedIn(pool, `${bare} ${suffix}`) : false)
    || (suffix ? boundedIn(pool, bare) : false)
    || (suffix ? false : unit.test(pool));
};

/**
 * The source numbers a sentence cites.
 *
 * Models write "[1, 2]" and "[3][4]" as readily as "[5]", and a pattern that only
 * matched a lone number read those sentences as UNCITED and then grounded them
 * against an empty pool, so every name in them came back fabricated. Nineteen of
 * one entry's thirty-eight sentences failed for that reason alone.
 */
export const MARKER = /\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;

/**
 * The sentence without its citation markers.
 *
 * The stripper used to be /\[\d+\]/g, which left "[1, 2]" in place, so the marker's
 * own digits were read as claims the page had to contain and a correctly cited
 * sentence reported "1" and "2" as invented figures.
 */
export const stripMarkers = (text) => text.replace(MARKER, " ");

export function markersIn(text) {
  const out = [];
  for (const m of text.matchAll(/\[\s*(\d+(?:\s*[,;&]\s*\d+)*)\s*\]/g)) {
    for (const n of m[1].split(/[,;&]/)) out.push(Number(n.trim()));
  }
  return out;
}

export function groundSentence(sentence, sourceTexts, { heading = false } = {}) {
  const markers = markersIn(sentence);
  // ONLY the sources this sentence cites. The previous version appended
  // sourceTexts[0] to every pool, which is why a marker meant nothing: an
  // adversarial sentence citing [9] was verified against source 1.
  const rawPool = markers.map((i) => sourceTexts[i - 1] ?? "").join(" ");
  // A figure is written "20,745" on the page and "20 745" in the entry, or the
  // other way round. The claim was already normalised; the pool was not, so a
  // correct figure was reported as invented. Both sides lose their separators.
  const pool = rawPool.replace(/(\d)[,\u202f\u00a0\u2009 ](?=\d{3}\b)/g, "$1");
  const poolLower = pool.toLowerCase().replace(/[\u2019']s\b/g, "");
  // Bounded, not a substring test. `poolLower.includes("chester")` is true of any
  // page that says Manchester, so "She later moved to Chester" verified against a
  // page that never mentions Chester; "Abi" verified against "Abigail".
  const poolHasName = (name) => boundedInLoose(poolLower, name.toLowerCase());

  const { properNouns, numbers } = hardClaims(sentence, { heading });
  // A capitalised word that only opens a sentence is ordinary prose, not a name:
  // "Throughout her career Irozuru benefited..." was flagged for "Throughout". The
  // exemption is for the opener ALONE, and an adversarial pass used it to smuggle
  // "Thatcher opened the stadium", so a one-word opener that is a plausible surname
  // is still checked unless it is a known function word.
  const opener = sentence.split(/\s+/)[0]?.replace(/[^A-Za-z\u00c0-\u024f\u2019'-]/g, "") ?? "";
  const checkedNouns = properNouns.filter((w) => dePossess(w) !== dePossess(opener) || !OPENER_WORDS.has(opener.toLowerCase()));
  // A multi-word run is reported ONLY when one of its own words is missing. The
  // page says "Diane Dolores Modahl" and the entry says "Diane Modahl", which is
  // the same athlete and a correct short form; demanding the run appear
  // contiguously reported a correctly cited sentence as a fabrication. Where a
  // component IS absent - "Mancheter United" - the component carries the report.
  const presentWord = new Map();
  const has = (w) => {
    if (!presentWord.has(w)) presentWord.set(w, poolHasName(w));
    return presentWord.get(w);
  };
  const missingNames = checkedNouns.filter((w) => {
    if (has(w)) return false;
    const parts = w.split(/\s+/);
    if (parts.length < 2) return true;
    return !parts.every((part) => part.length < 3 || GENERIC.has(part.toLowerCase()) || has(part));
  });
  const missingNumbers = numbers.filter((v) => !poolHasNumber(pool, v));
  const years = [...new Set([...stripMarkers(sentence).matchAll(/\b(1[0-9]{3}|20[0-9]{2})\b/g)].map((m) => m[1]))];
  const missingYears = years.filter((y) => !poolHasNumber(pool, y));

  const claims = checkedNouns.length + numbers.length;
  return {
    score: claims === 0 ? 1 : 1 - (missingNames.length + missingNumbers.length) / claims,
    claims,
    missing: [...missingNames, ...missingNumbers],
    markers,
    missingYears,
  };
}

// Words that genuinely only ever open a sentence. Anything else that opens one is
// treated as a name and checked, because "Thatcher opened the stadium and praised
// the squad" is a claim and the blanket opener exemption let it through.
// Participles and adverbs open sentences too. "According to the sources..." was
// flagged for the name "According", which is how a control row meant to test the
// banned-phrase check ended up also tripping the grounding check.
const OPENER_WORDS = new Set(("today yesterday tomorrow currently recently historically originally formerly "
  + "meanwhile elsewhere altogether consequently subsequently eventually ultimately throughout "
  + "according having being using given based among across within under over through "
  + "beyond prior upon once until unless unlike together alongside numerous various additional further instead "
  + "overall indeed notably importantly similarly likewise conversely alternatively regardless aside apart due "
  + "rather besides towards toward afterwards thereby hence thus still yet even only also often sometimes "
  + "frequently occasionally generally typically largely mainly primarily chiefly partly partially fully "
  + "entirely completely wholly nearly almost approximately around about unlike despite whereas "
  + "the a an this that these those his her its their there here it he she they we "
  + "after before during while although though because however throughout thereafter subsequently meanwhile "
  + "following despite since when where what who which both either neither each every many much most "
  + "several some other another such more less later earlier earlier first second third finally initially "
  + "originally eventually additionally furthermore moreover nevertheless nonetheless consequently "
  + "by in on at to for with from as of and or but not no nor so if then than").split(" "));

export const BANNED = [
  /according to the sources?/i, /\bthis article\b/i, /\bthe sources? (say|state|show)\b/i,
  /little is known/i, /\bWikipedia\b/i, /as an AI/i, /\bI (do not|don't|cannot)\b/i,
  /\bno information\b/i, /^here is\b/im, /\bthe provided (sources|text)\b/i,
  // Models append a tally of what they cited. It is commentary on the task, it
  // names no subject, and it reached a probe entry as "**Sources used: 1, 3, 4...
  // (Count: 14)**".
  /sources?\s+used\s*:/i, /\bcount\s*:\s*\d+\s*\)/i,
  // Editorial filler (added 2027-01-01, Phase 2.1). Six of 17 correct judge
  // refusals in the calibration were this one defect: a sentence asserting an
  // interpretation that no cited source states. Every name and date in them is on
  // the page, so no grounding check fires; what is invented is the significance.
  //
  // Each pattern is deliberately narrow and bound to the construction, not to a
  // word. "reputation" alone would refuse a source that reports a reputation;
  // "maintaining its ... reputation" is the writer claiming continuity the source
  // does not. Five control sentences of real prose from the same articles are
  // pinned in tests/unit/hydrate/editorial-filler.test.ts and must stay clean.
  // Only constructions that are interpretation BY SHAPE. "X reflects Y" and "a
  // commitment to Y" assert a significance no source can state as such, whatever
  // fills X and Y.
  /\bafter\s+completing\s+(his|her|their|the)\b[^.]{0,24}\beducation\b/i,
  /\b(journey|career|story|history|evolution)\s+reflects?\b/i,
  /\breflects?\s+a\s+blend\s+of\b/i,
  /\bmaintaining\s+(its|his|her|their)\b[^.]{0,40}\breputation\b/i,
  /\breflects?\s+(the|its|his|her|their)\b[^.]{0,30}\bcommitment\s+to\b/i,
  // NOT banned, and deliberately so: "explores themes of" and "career began
  // with". The calibration grouped two sentences using them under editorial
  // filler, but its own notes say otherwise - row 2 is wrong because "the source
  // states no themes", and row 19 because "the source says she is KNOWN FOR the
  // role, not that her career began with it". Both are inverted relations, which
  // a regular expression can only catch by accident.
  //
  // Banning them caught accurate prose across the corpus: "Tom Brady's rugby
  // career began with Sale Sharks" and an Adele album that does explore the
  // themes named, both supported by their cited pages. Those two sentences are
  // the judge's work, and they are pinned as control rows in
  // tests/unit/hydrate/editorial-filler.test.ts so nobody later assumes the
  // validator covers them.
];

// entities.summary carries a CHECK at 20,000 characters from migration 005, and
// scripts/hydrate-text.mjs mirrors it. Without this field a body clears every
// prose gate, costs a judge call of about ninety seconds, is written into a
// manifest, and is only then refused by the database - which is what happened to
// george-padmore at 20,308 characters on 1 January 2027.
export const BODY_MAX = 20000;

export function check(entry) {
  const refs = entry.references ?? [];
  const grade = gradeHydration({ slug: entry.slug, summary: entry.body, references: refs, images: 0, facts: 0 });
  const sentences = sentencesOf(entry.body);
  const scored = sentences.map((s) => ({ sentence: s, ...groundSentence(s, entry.sourceText ?? []) }));
  // A heading is grounded against every source the entry cites, because it carries
  // no marker of its own and cannot be expected to.
  const wholePool = (entry.sourceText ?? []).map((_, i) => `[${i + 1}]`).join(" ");
  // A heading is title case, so capitalisation carries no information in it and the
  // run-matcher reads every word as a name: across 34 entries this produced 87
  // flags, almost all of them ordinary nouns - "Coaching", "Controversy",
  // "Engagement", "Contributions". Extending a list of allowed words is endless and
  // weakens the check everywhere it is used.
  //
  // So a heading word is reported only when it appears NOWHERE in the entry's own
  // body either. That keeps the check the heading rule was written for - a heading
  // naming someone the entry never mentions, "## Feud with Thatcher", still fails -
  // and drops the class of flag that was only ever about title case. It is not a
  // way in for a fabrication: a body sentence carrying the word is itself grounded
  // against the pages it cites, so the word has to be supported there to survive.
  const bodyText = entry.body.split("\n").filter((l) => !l.trim().startsWith("#")).join(" ");
  const headings = headingsOf(entry.body)
    .map((h) => {
      const g = groundSentence(`${h} ${wholePool}`, entry.sourceText ?? [], { heading: true });
      return { sentence: h, ...g, missing: g.missing.filter((w) => !inBody(bodyText, w)) };
    });

  // Headings are counted, and they do NOT block. The lexical check cannot tell an
  // ordinary noun from a surname once title case has capitalised both, and three
  // attempts to make it - a list of allowed words, a transitive check against the
  // body, stripping bold markers - each left the same class of flag behind:
  // "Coaching", "Leadership", "Surroundings", "Controversy". Across 34 entries 87
  // of 116 flags were of that kind, and every one held a whole entry back.
  //
  // Asked the same short question on 30 December 2026, Groq and Mistral
  // independently gave the same answer: exclude headings from the lexical check and
  // let a model judge them, keeping the lexical check for the body. Groq put the
  // false-positive rate at 75% and named the reason - distinguishing them would
  // need named-entity lists and morphology and would still miss foreign orthography
  // and multi-word names.
  //
  // So the count is reported, the judge rules on headings, and the adversarial case
  // this used to catch - "## Feud with Thatcher" - has moved to JUDGE_ONLY rather
  // than being quietly dropped.
  const ungrounded = scored.filter((s) => s.missing.length > 0);
  const inventedYears = scored.filter((s) => (s.missingYears ?? []).length > 0);
  const headingFlags = headings.filter((h) => h.missing.length > 0 || (h.missingYears ?? []).length > 0);
  // EVERY sentence needs a marker, not only one carrying a name or a figure. The
  // old rule exempted a sentence with no capitalised word and no digit, and an
  // adversarial pass used that exemption to publish "She was convicted of benefit
  // fraud and served eighteen months in prison" - a libel on a living person, with
  // nothing in it for a lexical check to find.
  // EVERY clause, with no word-count exemption. The old rule let a sentence of
  // three words or fewer through, so "She took bribes." needed no citation; and a
  // semicolon joined an uncited clause onto a cited one, so
  // "She trained at Sale Harriers [1]; she was later jailed" passed whole.
  const uncited = scored.flatMap((s) => (s.markers.length === 0 ? [s.sentence] : clausesOf(s.sentence)))
    // A rule, a row of dashes or a bare bullet is punctuation, not a claim.
    // A list marker, a rule or a row of dashes is punctuation, not a claim: "1."
    // on its own line was being reported as an uncited sentence.
    .filter((s) => s && /[\p{L}]/u.test(s) && s.replace(/^[\d.)\-*\u2022\s]+/, "").split(/\s+/).filter(Boolean).length > 2);
  const banned = BANNED.filter((re) => re.test(entry.body)).map(String);
  const overMarker = markersIn(entry.body).filter((i) => i < 1 || i > refs.length);

  return {
    slug: entry.slug,
    bodyHash: bodyHash(entry.body),
    words: grade.words,
    sections: grade.sections,
    distinctSources: grade.distinctSources,
    layerIgnoringImages: grade.missing.filter((m) => m !== "image" && m !== "facts").length === 0 ? 1 : 0,
    missing: grade.missing,
    ungrounded: ungrounded.length,
    ungroundedExamples: ungrounded.slice(0, 3).map((s) => ({ s: s.sentence.slice(0, 160), missing: s.missing.slice(0, 6) })),
    inventedYears: inventedYears.length,
    inventedYearExamples: inventedYears.slice(0, 2).map((s) => ({ s: s.sentence.slice(0, 140), years: s.missingYears })),
    headingFlags: headingFlags.length,
    headingFlagExamples: headingFlags.slice(0, 3).map((h) => ({ s: h.sentence.slice(0, 120), missing: h.missing.slice(0, 4) })),
    uncitedSentences: uncited.length,
    uncitedExamples: uncited.slice(0, 3).map((s) => s.slice(0, 140)),
    bannedPhrases: banned,
    markersOutOfRange: overMarker.length,
    bodyChars: entry.body.length,
    bodyTooLong: entry.body.length > BODY_MAX,
    sentences: sentences.length,
  };
}

if (IS_ENTRY && IN) {
  const written = prose.filter((p) => p.body);
  const reports = written.map(check);

  const clean = reports.filter((r) =>
    r.layerIgnoringImages === 1 && r.ungrounded === 0 && r.inventedYears === 0
    && r.uncitedSentences === 0 && r.bannedPhrases.length === 0
    && r.markersOutOfRange === 0 && r.bodyTooLong === false);

  console.log(`${written.length} bodies checked`);
  console.log(`  pass every lexical check (image floor aside) ${clean.length}`);
  console.log(`  below the layer 1 text floors                ${reports.filter((r) => r.layerIgnoringImages === 0).length}`);
  console.log(`  with an ungrounded sentence                  ${reports.filter((r) => r.ungrounded > 0).length}`);
  console.log(`  with a year not in the cited pages           ${reports.filter((r) => r.inventedYears > 0).length}`);
  console.log(`  with an uncited sentence                     ${reports.filter((r) => r.uncitedSentences > 0).length}`);
  console.log(`  with banned phrasing                         ${reports.filter((r) => r.bannedPhrases.length).length}`);
  console.log(`  with a marker pointing past the list         ${reports.filter((r) => r.markersOutOfRange > 0).length}`);
  console.log(`  over the ${BODY_MAX} character database cap      ${reports.filter((r) => r.bodyTooLong).length}`);

  const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);
  console.log(`\nmedian words ${median(reports.map((r) => r.words))}, sections ${median(reports.map((r) => r.sections))}, distinct cited sources ${median(reports.map((r) => r.distinctSources))}`);

  writeFileSync(OUT, JSON.stringify(reports, null, 1));
  console.log(`\nwrote ${OUT}`);
}
