// The judge's answer parser, controlled.
//
// It read the model's reply with [\s-]* after the verdict. \s includes the line
// break, so "1: YES" consumed the newline and then (.*)$ swallowed the whole of
// the next line as item 1's reason. Every NO that followed a YES disappeared and
// was recorded as "the judge did not answer for this item", which the code counts
// as a refusal - so the entry still failed, with a made-up reason, and the real
// reason was gone. On the first entry judged it turned 45 genuine refusals into
// 64 refusals, 27 of them phantom.
//
//   node control-judge-parse.mjs
// Imported, not scraped. This control used to read judge-prose.mjs as text, pull
// the pattern out with a regex and eval it, which meant the control broke the
// moment the parser moved - and said "the parser pattern was not found" rather
// than naming the real change. The parser now lives in judge-parse.mjs and is
// imported like any other module.
import { parseAnswer, judgeBatch, UNANSWERED } from "./judge-parse.mjs";

const parse = parseAnswer;

const CASES = [
  { name: "a NO after a YES survives", text: "1: YES\n2: NO - not mentioned\n3: YES", expect: [[1, true], [2, false], [3, true]] },
  { name: "every line is a NO", text: "1: NO - a\n2: NO - b", expect: [[1, false], [2, false]] },
  { name: "every line is a YES", text: "1: YES\n2: YES", expect: [[1, true], [2, true]] },
  { name: "a dot instead of a colon", text: "1. YES\n2. NO - why", expect: [[1, true], [2, false]] },
  { name: "leading spaces", text: "  1: YES\n  2: NO - why", expect: [[1, true], [2, false]] },
  { name: "no reason after NO", text: "1: NO\n2: YES", expect: [[1, false], [2, true]] },
  { name: "lower case verdicts", text: "1: yes\n2: no - why", expect: [[1, true], [2, false]] },
  { name: "six lines, alternating", text: "1: YES\n2: NO - a\n3: YES\n4: NO - b\n5: YES\n6: YES",
    expect: [[1, true], [2, false], [3, true], [4, false], [5, true], [6, true]] },
  { name: "CRLF line endings", text: "1: YES\r\n2: NO - why\r\n3: YES", expect: [[1, true], [2, false], [3, true]] },
];

const failures = [];
for (const c of CASES) {
  const got = parse(c.text);
  if (got.size !== c.expect.length) { failures.push(`${c.name}: ${got.size} answers, expected ${c.expect.length}`); continue; }
  for (const [n, ok] of c.expect) {
    const v = got.get(n);
    if (!v) { failures.push(`${c.name}: item ${n} not parsed`); continue; }
    if (v.ok !== ok) failures.push(`${c.name}: item ${n} read as ${v.ok ? "YES" : "NO"}`);
  }
}

// The reason must survive too: a refusal whose reason was eaten is a refusal
// nobody can act on, and that is exactly what the defect produced.
const why = parse("1: YES\n2: NO - the source does not mention it\n3: YES").get(2)?.why ?? "";
if (!/source does not mention it/.test(why)) failures.push(`the reason was lost: "${why}"`);
// And a YES must not carry the next line as its reason.
const yesWhy = parse("1: YES\n2: NO - borrowed reason").get(1)?.why ?? "";
if (/borrowed reason/.test(yesWhy)) failures.push(`item 1 swallowed line 2: "${yesWhy}"`);

// An item the judge did not answer is asked again, and is never recorded as a
// plain refusal. A refusal deletes the sentence now, so silence must not look
// like a judgement.
{
  const batch = [1, 2, 3].map((n) => ({ sentence: `Sentence ${n}.`, markers: [n] }));
  const asked = [];
  const replies = ["1: YES\n3: NO - not on the page", "1: NO - the source does not mention it"];
  const r = await judgeBatch(batch, async (items) => {
    asked.push(items.length);
    return { text: replies[asked.length - 1], provider: "recorded" };
  });
  if (r.attempts !== 2) failures.push(`an unanswered item must be asked again, attempts was ${r.attempts}`);
  if (asked[1] !== 1) failures.push(`the retry must ask only for the missing item, asked for ${asked[1]}`);
  if (r.verdicts.some((v) => v.unanswered)) failures.push("an item answered on the retry is still marked unanswered");
  if (r.overall !== "fail") failures.push(`a fully answered batch with a refusal must be "fail", got "${r.overall}"`);

  const give_up = await judgeBatch(batch, async () => ({ text: "I am unable to assess these claims.", provider: "recorded" }));
  if (give_up.attempts !== 3) failures.push(`the retries must be bounded, attempts was ${give_up.attempts}`);
  if (give_up.overall !== "incomplete") failures.push(`an unanswered item must leave the entry "incomplete", got "${give_up.overall}"`);
  if (!give_up.verdicts.every((v) => v.unanswered && v.ok === false && v.why === UNANSWERED)) {
    failures.push("an unanswered item must be marked unanswered, not approved, and carry the standing reason");
  }
  // CONTROL: a reply that answers everything is not asked twice.
  let calls = 0;
  const clean = await judgeBatch(batch, async () => {
    calls += 1;
    return { text: "1: YES\n2: YES\n3: YES", provider: "recorded" };
  });
  if (calls !== 1) failures.push(`a complete reply must not be asked again, made ${calls} calls`);
  if (clean.overall !== "pass") failures.push(`a fully answered batch with no refusal must be "pass", got "${clean.overall}"`);
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`\n${CASES.length} cases, ${failures.length} failure(s)`);
if (failures.length) process.exitCode = 1;
