// Is the fetched Wikipedia article actually ABOUT this node?
//
// Not a formality. Of 227 nodes citing a Wikipedia URL, 19 cite one that redirects
// to a different subject's article: abasindi-co-operative and ada-phillips both
// resolve to "Kath Locke", so hydrating from the resolved page would have published
// one woman's biography under two other subjects' names, with her photograph.
//
// This is the third version. The first scored a token-set F1 and passed anything
// over 0.5, which by construction let a two-word label through on ONE shared word:
// "Ada Phillips" matched "Ada Lovelace", "Kath Locke" matched "John Locke". The
// second required SET equality, and an adversarial pass found 29 pairs it still
// accepted and a class it wrongly refused:
//
//   - word order was ignored, so "FC United of Manchester" matched
//     "Manchester United F.C." - two different clubs;
//   - tokens of two characters were dropped, so "Elizabeth II" matched
//     "Elizabeth I" and "Section 28" matched "Section 31";
//   - the comma relaxation accepted ANY trailing qualifier, so "Manchester"
//     matched "Manchester, New Hampshire" and one peer matched another;
//   - the honorific was stripped from the label only, so the IDENTICAL strings
//     "Lord Mayor of Manchester" and "Lord Mayor of Manchester" did not match,
//     and neither did "England", "Co-op" or "U2", whose token sets emptied.
//
// So: identical names always match, comparison is by token SEQUENCE rather than
// set, and the qualifier a comma may introduce is a place in or around Greater
// Manchester, not anything at all.

const STOP = new Set(("the a an of and or in on at to for with from by as is was were are be been its their his her "
  + "it this that these those").split(" "));

// "manchester" is NOT a disambiguator: dropping it as boilerplate made the gate
// reject the node whose label and article title are both exactly "Manchester".
// Neither is "greater": "Greater Manchester" is a county and "Manchester" is a
// city, and treating the word as noise made them the same subject.
const DISAMBIGUATION = new Set(("afc fc novel film band album song book play club team england english british "
  + "disambiguation").split(" "));

const stem = (word) => word
  .replace(/(ies)$/, "y")
  .replace(/(sses|shes|ches|xes)$/, "s")
  .replace(/s$/, "");

// An accent is a spelling, not a different subject: the node "The Hacienda" cites
// "The Haçienda" and "sergio-aguero" cites "Sergio Agüero".
const fold = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// An honorific belongs to the person, not to the subject, and it is stripped from
// BOTH sides - the node "Sir Alex Ferguson" cites "Alex Ferguson", and the node
// "Alex Ferguson" may equally cite "Sir Alex Ferguson".
const HONORIFIC = /^(sir|dame|lord|lady|dr|doctor|professor|prof|rev|reverend|saint|st)\b[.,]?\s+/i;
const stripHonorific = (label) => String(label ?? "").replace(HONORIFIC, "");

// A parenthetical is dropped ONLY when it is a disambiguator Wikipedia adds to
// separate two subjects of the same name. Dropping every parenthetical made
// "Peter Hook" match "Peter Hook (cricketer)" - a different person.
const dropDisambiguator = (text) => String(text ?? "").replace(/\(([^)]*)\)/g, (whole, inner) => {
  const words = inner.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return words.length > 0 && words.every((w) => DISAMBIGUATION.has(w)) ? " " : whole;
});

/**
 * The content tokens of a name, IN ORDER.
 *
 * A sequence, not a set: "FC United of Manchester" and "Manchester United F.C."
 * hold the same three tokens and name two different football clubs. The length
 * floor is one character, not three - "Elizabeth II" and "Elizabeth I" differ only
 * in a token that a three-character floor threw away.
 */
export const contentTokens = (text) => fold(dropDisambiguator(text))
  .toLowerCase()
  .replace(/[\u2019']s\b/g, "")
  .replace(/[^a-z0-9\s]/g, " ")
  .split(/\s+/)
  // DISAMBIGUATION is applied ONLY inside a parenthetical, by dropDisambiguator.
  // Filtering those words out of the whole title made "Band on the Wall" the same
  // subject as "The Wall" and "British Cycling" the same as "Cycling".
  .filter((w) => w.length > 0 && !STOP.has(w))
  .map(stem);

const sameSequence = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);

// A football club's Wikipedia article carries the legal suffix and the node does
// not: "Manchester United" against "Manchester United F.C.". Ten nodes in two
// writing slices were refused on that alone, and a refusal here is not a safe
// failure - the node gets no text, no references and no image, and nothing says so.
//
// The suffix is normalised to one token wherever it appears, because "F.C." and
// "FC" tokenise differently and the node and the article rarely spell it the same
// way. It is dropped only from the END - a deliberate narrowing, and NOT, as a
// first draft of this comment claimed, what keeps "FC United of Manchester" apart
// from "Manchester United F.C.". A mutation that dropped the suffix from anywhere
// survived the control, and checking it showed why: those two names leave
// ["united", "manchester"] and ["manchester", "united"], which differ in ORDER, so
// the sequence comparison refuses them either way. No pair in this corpus tells
// end-only and anywhere apart, and one argues the other way - "Manchester United
// FC Foundation" and "Manchester United Foundation" are the same charity and only
// the looser rule would match them. End-only is kept because it is the smaller
// change, not because a case was found for it, and that survivor is recorded
// rather than papered over.
//
// What the rule does rest on is the length guard and the sequence comparison:
// "Manchester United W.F.C." keeps a "w" once the suffix is taken off, so the
// women's club stays a different subject; "Manchester United F.C. Museum" ends in
// "museum", so nothing is dropped at all; and a name that is NOTHING but a suffix
// is left alone, because dropping it from both sides would compare one empty
// sequence with another and call "FC" and "AFC" the same club.
const CLUB = /\b(a\.?\s?f\.?\s?c|f\.?\s?c)\.?(?=\s|$)/gi;
const normaliseClub = (text) => String(text ?? "").replace(CLUB, (m) => (/^a/i.test(m) ? " AFC " : " FC "));
const CLUB_TOKEN = new Set(["fc", "afc"]);
const dropClubSuffix = (tokens) => (tokens.length > 1 && CLUB_TOKEN.has(tokens.at(-1)) ? tokens.slice(0, -1) : tokens);

// The places a Wikipedia title may name after a comma and still be the same
// subject, for a Manchester knowledge graph. Anything else after a comma is a
// different subject: "Manchester, New Hampshire" is a city in the United States,
// and "Edward Smith-Stanley, 14th Earl of Derby" is one particular earl.
const LOCAL_QUALIFIER = new Set([
  "manchester", "greater manchester", "england", "uk", "united kingdom",
  "lancashire", "cheshire", "salford", "trafford", "stockport", "bolton", "bury",
  "oldham", "rochdale", "tameside", "wigan", "merseyside", "derbyshire",
]);

// The comparison of the two names alone.
function namesMatch(rawLabel, rawTitle) {
  // Identical is identical, whatever the tokeniser makes of it. Without this,
  // "England", "The Band", "Co-op" and "U2" all tokenised to nothing and were
  // refused against themselves.
  if (fold(rawLabel).toLowerCase() === fold(rawTitle).toLowerCase()) return true;

  const wanted = contentTokens(normaliseClub(stripHonorific(rawLabel)));
  const got = contentTokens(normaliseClub(stripHonorific(rawTitle)));
  if (wanted.length === 0 || got.length === 0) return false;
  if (sameSequence(wanted, got)) return true;
  if (sameSequence(dropClubSuffix(wanted), dropClubSuffix(got))) return true;

  // Wikipedia disambiguates a place by appending ", <place>". The text before the
  // first comma has to match the label exactly AND the text after it has to be a
  // place this graph is about.
  const comma = rawTitle.indexOf(",");
  if (comma < 0) return false;
  const qualifier = fold(rawTitle.slice(comma + 1)).toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!LOCAL_QUALIFIER.has(qualifier)) return false;
  return sameSequence(wanted, contentTokens(normaliseClub(stripHonorific(rawTitle.slice(0, comma)))));
}

// ---------------------------------------------------------------------------
// Rules that need the NODE as well as the two names. A name alone cannot separate
// "Peter Hook" from "Peter Hook (cricketer)", so each of these asks the node's
// category and the article's own text. With no node they all refuse.
// ---------------------------------------------------------------------------

// The graph is about Manchester, so an article that never says so is a namesake.
const LOCAL_TIE = /\b(Manchester|Mancunian|Salford|Stockport|Rochdale|Oldham|Bolton|Bury|Trafford|Tameside|Wigan)\b/;

// What may follow a name in brackets, per node category. An unlisted pairing is
// refused. "graphic designer" sits under Music for record-sleeve designers.
const ROLES = {
  Football: ["footballer", "football manager"],
  Music: ["musician", "singer", "songwriter", "composer", "bassist", "guitarist", "drummer", "rapper",
    "record producer", "dj", "graphic designer"],
  Academia: ["physicist", "mathematician", "chemist", "computer scientist", "academic", "historian", "economist",
    "philosopher", "engineer"],
  Engineering: ["engineer"],
  Film: ["actor", "actress", "film director", "screenwriter"],
  Art: ["artist", "painter", "sculptor", "illustrator", "graphic designer"],
};
// A political or community figure is often famous for something else first (Len
// Johnson, the boxer), so here the article itself may supply the evidence.
const ARTICLE_EVIDENCE = { "Political & Community Leaders": /\b(activist|campaigner|Communist Party)\b/ };

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (text) => fold(text).trim().split(/\s+/);
const lower = (list) => list.map((w) => w.toLowerCase());
const isBiography = (text) => /^[^\n]{0,200}?\([^()]*(?:\bborn\b[^()]*\d{4}|\d{4}\s*[\u2013\u2014-])/.test(text);

function bracketedOccupation(label, title, category, extract) {
  const found = /^([^()]+?)\s*\(([^()]+)\)$/.exec(title);
  if (!found) return false;
  const [role, ...rest] = found[2].toLowerCase().split(",").map((part) => part.trim());
  if (!rest.every((part) => /^born \d{4}$/.test(part))) return false;
  if (!sameSequence(contentTokens(stripHonorific(label)), contentTokens(stripHonorific(found[1])))) return false;
  return Boolean(ROLES[category]?.includes(role) || ARTICLE_EVIDENCE[category]?.test(extract));
}

// "James Joule" / "James Prescott Joule", "Ras Makonnen" / "T. Ras Makonnen":
// exactly one added middle name, or one added leading initial, on a biography.
function fullerPersonName(label, title, extract) {
  const short = lower(words(stripHonorific(label)));
  const long = words(stripHonorific(title));
  if (short.length !== 2 || long.length !== 3 || /[(),]/.test(title) || !isBiography(extract)) return false;
  const full = lower(long);
  const middle = full[0] === short[0] && full[2] === short[1];
  const initial = /^[A-Z]\.$/.test(long[0]) && full[1] === short[0] && full[2] === short[1];
  return middle || initial;
}

// "Freddie Williams" / "Frederic C. Williams": the article's own opening says so.
function declaredPersonName(label, title, extract) {
  const short = lower(words(label));
  if (short.length < 2 || short.at(-1) !== lower(words(title)).at(-1) || !isBiography(extract)) return false;
  return new RegExp(`\\bknown (?:simply )?as (?:[^;()\\n]{0,30}\\bor )?${escape(fold(label))}\\b`, "i")
    .test(fold(extract).slice(0, 300));
}

function declaredAcronym(label, title, extract) {
  if (!/^[A-Z]{3,}$/.test(label)) return false;
  const initials = words(title).filter((w) => !/^(of|and|the|for)$/i.test(w)).map((w) => w[0]).join("");
  return initials === label && extract.includes(`(${label})`);
}

// "The Co-operative" / "The Co-operative Group". Only a "The ..." brand: without
// that, "Manchester Airport" would take the article about its owning company.
function brandGroup(label, title, category) {
  return category === "Businesses" && /^the /i.test(label) && fold(title).toLowerCase() === `${fold(label).toLowerCase()} group`;
}

// "Rochdale Pioneers" / "Rochdale Society of Equitable Pioneers": same first and
// last word, and the article itself uses the short form as the subject of a sentence.
function shortFormInUse(label, title, extract) {
  const short = lower(words(label));
  const long = lower(words(title));
  if (short.length < 2 || long.length <= short.length || short[0] !== long[0] || short.at(-1) !== long.at(-1)) return false;
  let at = 0;
  for (const word of long) if (word === short[at]) at += 1;
  if (at !== short.length) return false;
  return new RegExp(`(?:^|[.!?]\\s+)The ${escape(label)} (?:is|are|was|were)\\b`).test(extract.slice(0, 600));
}

// A renamed institution: "It was known as the University of Bolton".
function formerName(label, title, extract) {
  if (lower(words(label))[0] !== lower(words(title))[0]) return false;
  return new RegExp(`\\bIt was (?:previously |formerly )?known as (?:the )?${escape(label)}\\b`).test(extract.slice(0, 600));
}

// A football honour and the season article that documents it: "Manchester City's
// 2012 title" against "2011-12 Manchester City F.C. season". Five nodes were
// refused on this in one writing run and written off as a different subject -
// Manchester City 2012 and 2023, Manchester United 1999, Oldham 1991, Wigan 2013.
//
// An English honour is dated by the year its season ENDS, so the node's year is
// always the SECOND half of the span. That asymmetry is the whole safety of the
// rule: a node dated 2012 does not match the 2012-13 season, which also begins in
// 2012 and is a different season entirely.
//
// The label must also name an honour. Without that a club node would swallow a
// season article, and a club is not a season - which is also why
// "Bolton Wanderers in the UEFA Cup" stays refused against the plain club
// article: that title is not a season at all, so no year can be read from it.
const SEASON = /^(\d{4})[\u2013\u2014-](\d{2,4})\s+(.+?)\s+season$/i;
const HONOUR = /\b(title|treble|double|promotion|cup|final|championship|relegation|season)\b/i;
const NOT_THE_CLUB = /\b(title|treble|double|promotion|cup|final|championship|relegation|season|fa|uefa|in|the)\b/gi;
function clubSeason(label, title, category) {
  if (category !== "Football") return false;
  const found = SEASON.exec(fold(title).trim());
  if (!found) return false;
  const [, startYear, endPart, club] = found;
  const endYear = endPart.length === 2 ? `${startYear.slice(0, 2)}${endPart}` : endPart;
  const year = /\b(\d{4})\b/.exec(label);
  if (!year || year[1] !== endYear) return false;
  if (!HONOUR.test(label)) return false;
  const labelClub = dropClubSuffix(contentTokens(normaliseClub(
    label.replace(/\b\d{4}\b/g, " ").replace(NOT_THE_CLUB, " "),
  )));
  const titleClub = dropClubSuffix(contentTokens(normaliseClub(club)));
  return labelClub.length > 0 && sameSequence(labelClub, titleClub);
}

function matchesWithContext(label, title, node) {
  const extract = String(node?.extract ?? "");
  const category = node?.category;
  if (!category || !LOCAL_TIE.test(extract)) return false;
  return clubSeason(label, title, category)
    || bracketedOccupation(label, title, category, extract)
    || fullerPersonName(label, title, extract)
    || declaredPersonName(label, title, extract)
    || declaredAcronym(label, title, extract)
    || brandGroup(label, title, category)
    || shortFormInUse(label, title, extract)
    || formerName(label, title, extract);
}

/**
 * True when the label and the resolved article title name the same subject.
 * `node` ({ category, extract }) is optional; without it only the names are compared.
 */
export function subjectMatches(label, title, node) {
  const rawLabel = String(label ?? "").trim();
  const rawTitle = String(title ?? "").trim();
  if (!rawLabel || !rawTitle) return false;
  return namesMatch(rawLabel, rawTitle) || matchesWithContext(rawLabel, rawTitle, node);
}

/**
 * Which nodes share one article.
 *
 * 17 articles fed more than one node in the first run with no dedupe, so the same
 * text and the same photograph would have been published under several names.
 * Titles are compared after folding, so "Kath Locke" and "Kath_Locke" are one
 * article rather than two.
 */
export function duplicateArticles(nodes) {
  const byTitle = new Map();
  for (const node of nodes) {
    const key = fold(node.resolvedTitle ?? "").toLowerCase().replace(/[_\s]+/g, " ").trim();
    if (!key) continue;
    if (!byTitle.has(key)) byTitle.set(key, []);
    byTitle.get(key).push(node.slug);
  }
  return [...byTitle.entries()].filter(([, slugs]) => slugs.length > 1).map(([title, slugs]) => ({ title, slugs }));
}
