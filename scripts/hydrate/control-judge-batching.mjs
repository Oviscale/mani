// Control rows for judge-batching.mjs. Exercises the REAL exported functions.
//
// The row that matters is the label binding: every claim must carry the label of
// its OWN source. A layout that writes each source once but mislabels a claim has
// silently asked the judge about the wrong page, and every byte-saving row would
// still pass. Two sources of IDENTICAL length and two differing by one byte are
// both here because a key derived from the source rather than the source itself
// separates the obvious fixtures by accident and survives everything else.
import { batchesFor, layoutFor } from "./judge-batching.mjs";

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail && !ok ? ` -- ${detail}` : ""}`);
};

const item = (n, source) => ({ sentence: `claim ${n}`, source, markers: [n] });
const A = "Alpha passage about a thing.";
const B = "Beta passage about another thing.";
const Aplus = `${A} `;                                    // one byte different
const Asame = "Gamma passage about a thing!".slice(0, A.length); // same LENGTH as A

// ---- batchesFor: packing is by count, unchanged from before the dedup ----
const packed = batchesFor([...Array(13)].map((_, i) => item(i + 1, i % 2 ? A : B)), 6);
check("13 claims pack into 3 calls of at most 6", packed.length === 3 && packed.every((b) => b.length <= 6),
  `sizes ${packed.map((b) => b.length).join(",")}`);
const flat = packed.flat();
check("every claim appears exactly once", flat.length === 13 && new Set(flat.map((x) => x.sentence)).size === 13,
  `${flat.length} items, ${new Set(flat.map((x) => x.sentence)).size} distinct`);
check("no claims means no calls", batchesFor([], 6).length === 0);

// ---- layoutFor: each distinct source written once, each claim bound to its own ----
const shared = layoutFor([item(1, A), item(2, A), item(3, A)]);
check("three claims on one source write that source once", shared.sources.length === 1,
  `${shared.sources.length} source block(s)`);
check("all three claims survive the dedup", shared.claims.length === 3, `${shared.claims.length} claim(s)`);
check("claims on one source share its label", new Set(shared.claims.map((c) => c.label)).size === 1);

const mixed = layoutFor([item(1, A), item(2, B), item(3, A), item(4, B)]);
check("two sources give two blocks", mixed.sources.length === 2, `${mixed.sources.length} block(s)`);
check("four claims survive", mixed.claims.length === 4, `${mixed.claims.length} claim(s)`);

// MUST NOT: a claim carrying a label whose block is not the source it cited.
const byLabel = new Map(mixed.sources.map((s) => [s.label, s.source]));
// Guard the index: a layout that DROPS a claim made this row throw instead of
// reporting, and a control that crashes grades nothing.
const wrong = [item(1, A), item(2, B), item(3, A), item(4, B)]
  .filter((it, i) => byLabel.get(mixed.claims[i]?.label) !== it.source);
check("every claim is labelled with its OWN source", wrong.length === 0, `${wrong.length} mislabelled`);

check("claim order is preserved", mixed.claims.map((c) => c.sentence).join("|") === "claim 1|claim 2|claim 3|claim 4",
  mixed.claims.map((c) => c.sentence).join("|"));

// MUST NOT: near-identical sources collapsed into one block.
check("a one-byte-different source is its own block", layoutFor([item(1, A), item(2, Aplus)]).sources.length === 2);
check("two sources of EQUAL length are separate blocks",
  A.length === Asame.length && layoutFor([item(1, A), item(2, Asame)]).sources.length === 2,
  `lengths ${A.length}/${Asame.length}`);

// The saving is real, not nominal: the rendered bytes must actually fall.
const repeated = [item(1, A), item(2, A), item(3, A), item(4, A)];
const lay = layoutFor(repeated);
const deduped = lay.sources.reduce((a, s) => a + s.source.length, 0);
const naive = repeated.reduce((a, it) => a + it.source.length, 0);
check("repeated sources cost one copy, not four", deduped === A.length && naive === A.length * 4,
  `${deduped} vs ${naive}`);

console.log(`\n${failures.length === 0 ? "CONTROL PASS" : `CONTROL FAIL (${failures.length})`}`);
for (const f of failures) console.log(`  ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
