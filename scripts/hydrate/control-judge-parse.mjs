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
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

// `new URL(...).pathname` leaves the path percent-encoded, so a directory with a
// space in it - such as this repository's own `Apps 2` - resolves to `Apps%202`
// and every sibling import fails with ENOENT. fileURLToPath decodes it.
const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const src = readFileSync(`${here}/judge-prose.mjs`, "utf8");
const m = /text\.matchAll\((\/.*?\/[gim]+)\)/.exec(src);
if (!m) { console.log("FAIL  the parser pattern was not found in judge-prose.mjs"); process.exit(1); }
const RE = eval(m[1]);

const parse = (text) => new Map([...text.matchAll(new RegExp(RE.source, RE.flags))]
  .map((x) => [Number(x[1]), { ok: x[2].toUpperCase() === "YES", why: x[3].trim() }]));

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

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`\n${CASES.length} cases, ${failures.length} failure(s)`);
if (failures.length) process.exitCode = 1;
