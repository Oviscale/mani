// Control rows for subjectMatches(). The pairs the module's own comments say must
// be REFUSED were only ever written down as prose; they are rows here now, so a
// change that re-breaks one fails instead of being argued about.
//
// The gate decides whether a node may be hydrated at all. Refusing a correct pair
// is not a safe failure: the node gets no text, no references and no image, and
// nothing reports it. Measured on two of the three writing slices, 33 nodes were
// refused, and most of them named the same subject as the article.
import { subjectMatches } from "./subject-match.mjs";

const MUST_MATCH = [
  ["identical names", "England", "England"],
  ["an honorific on the label", "Sir Alex Ferguson", "Alex Ferguson"],
  ["an honorific on the title", "Alex Ferguson", "Sir Alex Ferguson"],
  ["an accent is a spelling", "The Hacienda", "The Haçienda"],
  ["a local comma qualifier", "Didsbury", "Didsbury, Manchester"],
  ["a bracketed disambiguator this graph knows", "Peterloo", "Peterloo (film)"],
  // The football cluster: a club's article carries the legal suffix and the node
  // does not. Ten nodes in two slices were refused on this alone.
  ["a club suffix, spelled F.C.", "Manchester United", "Manchester United F.C."],
  ["a club suffix on a smaller club", "Ashton United", "Ashton United F.C."],
  ["a club suffix, spelled A.F.C.", "Oldham Athletic", "Oldham Athletic A.F.C."],
  ["a club suffix with no stops", "Wigan Athletic", "Wigan Athletic FC"],
  ["a club suffix the node already carries", "Altrincham FC", "Altrincham F.C."],
  ["a club suffix on a label that ends in the word United", "Hyde United", "Hyde United F.C."],
  ["a club suffix at the front of the label", "FC United of Manchester", "F.C. United of Manchester"],
  // Both sides carry a suffix and spell it differently. Taking it off only one
  // side leaves "afc" against nothing and refuses a club against itself.
  ["the node says AFC and the article says F.C.", "Oldham Athletic AFC", "Oldham Athletic F.C."],
  ["the node says F.C. and the article says AFC", "Bury F.C.", "Bury AFC"],
];

const MUST_REFUSE = [
  // Every one of these is a pair the module was found accepting, or wrongly
  // refusing, by an earlier adversarial pass. They are the reason the gate is a
  // token SEQUENCE and not a set.
  ["two clubs holding the same three words", "FC United of Manchester", "Manchester United F.C."],
  ["a regnal number", "Elizabeth II", "Elizabeth I"],
  ["a section number", "Section 28", "Section 31"],
  ["a city in another country", "Manchester", "Manchester, New Hampshire"],
  ["one peer is not another", "Edward Smith-Stanley", "Edward Smith-Stanley, 14th Earl of Derby"],
  ["a different person entirely", "Ada Phillips", "Kath Locke"],
  ["an organisation is not its founder", "Abasindi Co-operative", "Kath Locke"],
  ["a festival is not a person", "Roots Festival", "Elouise Edwards"],
  ["a different man of the same name", "Peter Hook", "Peter Hook (cricketer)"],
  ["a neighbouring area", "Hulme", "Moss Side"],
  // The suffix rule must not become a general "the title may say more" rule.
  ["a club is not its stadium", "Manchester United", "Manchester United F.C. Museum"],
  ["a club is not its women's team", "Manchester United", "Manchester United W.F.C."],
  ["a club is not a season", "Manchester City", "Manchester City F.C. season"],
  ["a suffix does not excuse a different name", "Bury", "Bolton Wanderers F.C."],
  ["dropping the suffix must not empty the comparison", "FC", "Manchester United F.C."],
  ["two bare suffixes are not one club", "FC", "AFC"],
];

// Rows that need the node's own context: [why, label, title, { category, extract }].
const ctx = (category, extract) => ({ category, extract });
const BIO = "Someone (1 January 1900 – 2 February 1980) was a person from Manchester.";
const BIO_AWAY = "Someone (1 January 1900 – 2 February 1980) was a person from Ohio.";
const NOT_BIO = "It is a society founded in Manchester.";

const CONTEXT_MATCH = [
  // occupation in brackets, consistent with the node's category
  ["a footballer with a birth year", "Colin Bell", "Colin Bell (footballer, born 1946)", ctx("Football", "Colin Bell was a footballer for Manchester City.")],
  ["a physicist", "Brian Cox", "Brian Cox (physicist)", ctx("Academia", "A professor at the University of Manchester.")],
  ["a sleeve designer in music", "Peter Saville", "Peter Saville (graphic designer)", ctx("Music", "Born in Manchester, he designed record sleeves.")],
  ["an actress", "Naomi Yang", "Naomi Yang (actress)", ctx("Film", "She grew up in Manchester.")],
  ["a boxer the article shows was an activist", "Len Johnson", "Len Johnson (boxer)", ctx("Political & Community Leaders", "A boxer and later an activist in Manchester.")],
  // a fuller form of a person's name
  ["a middle name", "James Joule", "James Prescott Joule", ctx("Academia", "James Prescott Joule (24 December 1818 – 11 October 1889) was a physicist born in Salford.")],
  ["a leading initial", "Ras Makonnen", "T. Ras Makonnen", ctx("Political & Community Leaders", "T. Ras Makonnen (born George Griffiths; 1909 – 1983) was an activist who moved to Manchester.")],
  ["a name the lead declares", "Freddie Williams", "Frederic C. Williams", ctx("Academia", "Sir Frederic Calland Williams (26 June 1911 – 11 August 1977), known as F.C. Williams or Freddie Williams, was an engineer from Stockport.")],
  // organisations
  ["an acronym the article declares", "UMIST", "University of Manchester Institute of Science and Technology", ctx("Academia", "The University of Manchester Institute of Science and Technology (UMIST) was a university.")],
  ["a brand and its Group", "The Co-operative", "The Co-operative Group", ctx("Businesses", "Co-operative Group Limited is headquartered in Manchester.")],
  ["a short name the article uses", "Rochdale Pioneers", "Rochdale Society of Equitable Pioneers", ctx("Businesses", "The society was founded in 1844. The Rochdale Pioneers are famous.")],
  ["a former name the article states", "University of Bolton", "University of Greater Manchester", ctx("Academia", "It is a university in Bolton. It was known as the University of Bolton from 2005 until 2024.")],
];

const CONTEXT_REFUSE = [
  ["a cricketer is not the musician", "Peter Hook", "Peter Hook (cricketer)", ctx("Music", "Peter Hook was a cricketer for Lancashire, born in Manchester.")],
  ["right occupation, no local tie", "Brian Cox", "Brian Cox (physicist)", ctx("Academia", "An American physicist from Ohio.")],
  ["a bracket with no node context", "Brian Cox", "Brian Cox (physicist)", undefined],
  ["a bracket with no category", "Brian Cox", "Brian Cox (physicist)", ctx(undefined, "From Manchester.")],
  ["the bracket does not excuse another name", "New International Club", "Len Johnson (boxer)", ctx("Community Groups", "A boxer and activist in Manchester.")],
  ["a boxer with no activism", "Len Johnson", "Len Johnson (boxer)", ctx("Political & Community Leaders", "A boxer from Manchester.")],
  ["activism does not open other categories", "Peter Hook", "Peter Hook (cricketer)", ctx("Music", "A cricketer and activist in Manchester.")],
  ["an unknown qualifier part", "Colin Bell", "Colin Bell (footballer, died 1946)", ctx("Football", "A footballer in Manchester.")],
  ["middle name, article not local", "James Joule", "James Prescott Joule", ctx("Academia", BIO_AWAY)],
  ["middle word, not a biography", "Manchester Society", "Manchester Literary Society", ctx("Academia", NOT_BIO)],
  ["an added first word is not an initial", "Ras Makonnen", "Lij Ras Makonnen", ctx("Academia", BIO)],
  ["two added names", "John Smith", "John Adam Brian Smith", ctx("Academia", BIO)],
  ["a different surname", "James Joule", "James Prescott Jones", ctx("Academia", BIO)],
  ["a name only mentioned, not declared", "Freddie Williams", "Frederic C. Williams", ctx("Academia", "Frederic Williams (1911 – 1977) was an engineer in Manchester who taught Freddie Williams.")],
  ["a declared name with another surname", "Freddie Mills", "Frederic C. Williams", ctx("Academia", "Frederic Williams (1911 – 1977), known as Freddie Mills, was from Manchester.")],
  ["an acronym the article never states", "UMIST", "University of Manchester Institute of Science and Technology", ctx("Academia", "A university in Manchester.")],
  ["an acronym with the wrong initials", "UMIST", "University of Manchester Institute of Science", ctx("Academia", "It worked with (UMIST) in Manchester.")],
  ["a Group outside business", "The Hulme", "The Hulme Group", ctx("Art", "An art group in Manchester.")],
  ["an airport is not its group", "Manchester Airport", "Manchester Airport Group", ctx("Businesses", "A company in Manchester.")],
  ["a Holdings company is a different entity", "Rolls-Royce", "Rolls-Royce Holdings", ctx("Engineering", "A company founded in Manchester.")],
  ["a street is not the society on it", "Toad Lane", "Rochdale Society of Equitable Pioneers", ctx("Businesses", "The Toad Lane is where the society in Rochdale began.")],
  ["a short name the article does not use", "Rochdale Pioneers", "Rochdale Society of Equitable Pioneers", ctx("Businesses", "A society in Rochdale.")],
  ["a short name with a different ending", "Manchester University", "Manchester University Press", ctx("Academia", "The Manchester University is nearby.")],
  ["a former name of someone else", "University of Salford", "University of Greater Manchester", ctx("Academia", "It was known as the University of Bolton. It works with the University of Salford.")],
  ["a festival is not a person, with context", "Roots Festival", "Elouise Edwards", ctx("Owt Else", "Elouise Edwards (1932 – 2021) founded the Roots Festival in Manchester.")],
  ["a co-operative is not its founder, with context", "Abasindi Co-operative", "Kath Locke", ctx("Community Groups", "Kath Locke (1928 – 1992) co-founded the Abasindi Co-operative in Manchester. The Abasindi Co-operative was a hub.")],
  ["right occupation, another name", "Colin Ball", "Colin Bell (footballer)", ctx("Football", "A footballer in Manchester.")],
  ["a longer title that only begins with the name", "James Joule", "James Prescott Joule Institute", ctx("Academia", BIO)],
  ["a bank is not the group", "The Co-operative", "The Co-operative Bank", ctx("Businesses", "A bank in Manchester.")],
  ["a short name mentioned in passing", "Rochdale Pioneers", "Rochdale Society of Equitable Pioneers", ctx("Businesses", "A Rochdale society inspired by the Rochdale Pioneers.")],
];

let fails = 0;
for (const [why, label, title] of MUST_MATCH) {
  if (!subjectMatches(label, title)) { console.log(`FAIL match   ${why}: "${label}" vs "${title}"`); fails++; }
}
for (const [why, label, title] of MUST_REFUSE) {
  if (subjectMatches(label, title)) { console.log(`FAIL refuse  ${why}: "${label}" vs "${title}"`); fails++; }
}
for (const [why, label, title, node] of CONTEXT_MATCH) {
  if (!subjectMatches(label, title, node)) { console.log(`FAIL match   ${why}: "${label}" vs "${title}"`); fails++; }
}
for (const [why, label, title, node] of CONTEXT_REFUSE) {
  if (subjectMatches(label, title, node)) { console.log(`FAIL refuse  ${why}: "${label}" vs "${title}"`); fails++; }
}
console.log(`${MUST_MATCH.length + CONTEXT_MATCH.length} must match, ${MUST_REFUSE.length + CONTEXT_REFUSE.length} must refuse, ${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
