// Mutation testing for the subject gate. The live file is restored from the bytes
// read at the start and its sha256 is compared afterwards, so a crash cannot leave
// a mutant in place and a green run cannot be a green run against a mutant.
//
// A mutant counted as "killed" only when the control's OWN failure lines appear.
// A mutant that breaks the parse also exits non-zero, and reading that as a kill
// would score a gate that never ran.
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const P = new URL("./subject-match.mjs", import.meta.url);
const DIR = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const original = readFileSync(P, "utf8");
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const before = sha(original);

const MUTANTS = [
  ["drop the club suffix from anywhere, not just the end", (s) => s.replace(
    "const dropClubSuffix = (tokens) => (tokens.length > 1 && CLUB_TOKEN.has(tokens.at(-1)) ? tokens.slice(0, -1) : tokens);",
    "const dropClubSuffix = (tokens) => tokens.filter((t) => !CLUB_TOKEN.has(t));")],
  ["remove the club rule entirely", (s) => s.replace("  if (sameSequence(dropClubSuffix(wanted), dropClubSuffix(got))) return true;\n", "")],
  ["drop the suffix even when it is the only token", (s) => s.replace("tokens.length > 1 && CLUB_TOKEN.has", "CLUB_TOKEN.has")],
  ["stop normalising F.C. to one token", (s) => s.replace("const normaliseClub = (text) => String(text ?? \"\").replace(CLUB,", "const normaliseClub = (text) => String(text ?? \"\").replace(/$^/,")],
  ["treat W.F.C. as the club suffix too", (s) => s.replace("const CLUB = /", "const CLUB = /w?\\\\.?\\\\s?")],
  // JUSTIFIED SURVIVOR. The lookahead stops the suffix matching the START of an
  // unrelated word, which is cheap and correct, but no name in this corpus tells
  // the two versions apart: every must-refuse pair stays refused without it, and
  // "FCUM" - the one real abbreviation that begins with the letters - is refused
  // either way. It is listed so the gap stays visible instead of being scored as a
  // kill, and it is not counted as a failure because the behaviour is untested,
  // not wrong. Delete this entry the day a pair distinguishes them.
  ["let the suffix run into the next word", (s) => s.replace("\\.?(?=\\s|$)/gi", "\\.?/gi"), "justified"],
  ["drop the club suffix from BOTH sides even when only one has it", (s) => s.replace(
    "  if (sameSequence(dropClubSuffix(wanted), dropClubSuffix(got))) return true;",
    "  if (sameSequence(dropClubSuffix(wanted), got) || sameSequence(wanted, dropClubSuffix(got))) return true;")],
  ["compare token SETS instead of sequences", (s) => s.replace(
    "const sameSequence = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);",
    "const sameSequence = (a, b) => a.length === b.length && a.every((t) => b.includes(t));")],
  ["accept any trailing extra token, not only a club suffix", (s) => s.replace(
    "const dropClubSuffix = (tokens) => (tokens.length > 1 && CLUB_TOKEN.has(tokens.at(-1)) ? tokens.slice(0, -1) : tokens);",
    "const dropClubSuffix = (tokens) => (tokens.length > 1 ? tokens.slice(0, -1) : tokens);")],
  ["accept any comma qualifier", (s) => s.replace("if (!LOCAL_QUALIFIER.has(qualifier)) return false;\n", "")],
  ["drop the one-character token floor", (s) => s.replace("w.length > 0 && !STOP.has(w)", "w.length > 1 && !STOP.has(w)")],
  // Rules that use the node's category and article.
  ...[
    ["context: ignore the local tie", "!category || !LOCAL_TIE.test(extract)", "!category"],
    ["context: remove every rule", "return namesMatch(rawLabel, rawTitle) || matchesWithContext(rawLabel, rawTitle, node);", "return namesMatch(rawLabel, rawTitle);"],
    ["bracket: accept any occupation", "return Boolean(ROLES[category]?.includes(role) || ARTICLE_EVIDENCE[category]?.test(extract));", "return true;"],
    ["bracket: accept any trailing part", "if (!rest.every((part) => /^born \\d{4}$/.test(part))) return false;", ""],
    ["bracket: ignore the name before it", "if (!sameSequence(contentTokens(stripHonorific(label)), contentTokens(stripHonorific(found[1])))) return false;", ""],
    ["bracket: drop the article evidence", " || ARTICLE_EVIDENCE[category]?.test(extract));", ");"],
    ["bracket: article evidence for every category", "ARTICLE_EVIDENCE[category]?.test(extract)", "/activist/.test(extract)"],
    ["fuller name: any three words", "return middle || initial;", "return true;"],
    ["fuller name: not necessarily a biography", "|| !isBiography(extract)) return false;\n  const full", ") return false;\n  const full"],
    ["fuller name: any number of added words", "long.length !== 3", "long.length < 3"],
    ["fuller name: any added first word", "/^[A-Z]\\.$/.test(long[0]) && ", ""],
    ["fuller name: surname not compared", "full[0] === short[0] && full[2] === short[1]", "full[0] === short[0]"],
    ["declared name: a mention is enough", "\\\\bknown (?:simply )?as (?:[^;()\\\\n]{0,30}\\\\bor )?", "\\\\b"],
    ["declared name: surname not compared", "short.at(-1) !== lower(words(title)).at(-1) || ", ""],
    ["acronym: article need not state it", " && extract.includes(" + "\x60(\x24{label})\x60)", ""],
    ["acronym: initials not compared", "initials === label && ", ""],
    ["group: any category", "category === \"Businesses\" && ", ""],
    ["group: no 'The' required", "/^the /i.test(label) && ", ""],
    ["group: any corporate suffix", "=== " + "\x60\x24{fold(label).toLowerCase()} group\x60", ".startsWith(fold(label).toLowerCase())"],
    ["short form: ends not compared", "|| short[0] !== long[0] || short.at(-1) !== long.at(-1)) return false;", ") return false;"],
    ["short form: last word not compared", " || short.at(-1) !== long.at(-1)", ""],
    ["short form: a mention is enough", "(?:^|[.!?]\\\\s+)The \x24{escape(label)} (?:is|are|was|were)\\\\b", "\x24{escape(label)}"],
    ["former name: any 'known as' not needed", "\\\\bIt was (?:previously |formerly )?known as (?:the )?", ""],
  ].map(([why, from, to]) => [why, (s) => s.replace(from, () => to)]),
];

let survived = 0;
for (const [why, apply, verdict] of MUTANTS) {
  const mutated = apply(original);
  if (mutated === original) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let out = "";
  let exited = 0;
  try { out = execFileSync(process.execPath, ["control-subject.mjs"], { cwd: DIR, encoding: "utf8" }); }
  catch (e) { out = `${e.stdout ?? ""}${e.stderr ?? ""}`; exited = 1; }
  writeFileSync(P, original);
  // The control's own verdict, not merely a non-zero exit.
  const caught = /^FAIL (match|refuse)/m.test(out);
  if (caught) console.log(`killed       ${why}`);
  else if (exited) { console.log(`NOT A KILL   ${why} - the control did not run (${out.split("\n")[0].slice(0, 70)})`); survived++; }
  else if (verdict === "justified") console.log(`survived, justified in the file  ${why}`);
  else { console.log(`SURVIVED     ${why}`); survived++; }
}
const after = sha(readFileSync(P, "utf8"));
console.log(`\nlive file sha256 ${before} -> ${after} ${before === after ? "(restored)" : "(CHANGED - DO NOT TRUST)"}`);
const justified = MUTANTS.filter((m) => m[2] === "justified").length;
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived - justified} killed, ${justified} justified survivor(s), ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
