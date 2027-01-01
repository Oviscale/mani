// How the judge's claims are packed into calls, and how their sources are laid
// out in the prompt.
//
// Measured on 40 real judge prompts before this existed: 86,334 bytes of SOURCE
// TEXT, of which only 43,971 was distinct. 49.1% of every prompt was the SAME
// passage pasted once per claim, because the prompt rendered a source block under
// each claim independently. That bloat pushed prompts to 24 KB, made openrouter
// return finish_reason "length" with no parseable answer at all, and drove groq to
// HTTP 429 within the first minute of a run.
//
// The first attempt at a fix grouped claims BY source, one group per call. On the
// real 102-entry corpus that cut bytes 44.6% but pushed calls from 1,269 to 3,781,
// because most sentences cite a source no other sentence cites. Three times the
// requests is the wrong trade when the binding limit is requests per minute.
//
// It also rested on a premise that turned out to be false. The isolation comment
// in judge-prose.mjs said the judge is shown "only the pages this sentence cites",
// but the prompt always concatenated six claims each with its own source block, so
// the judge already saw every source in its chunk. Per-claim isolation was never
// what the old code did.
//
// So: claims are packed by count exactly as before - no change to what any one
// call contains - and identical sources inside a call are written ONCE under a
// label, with each claim naming the label it cites. Same claims per call, same
// sources visible, 44.6% fewer bytes.
const chunk = (xs, n) => xs.reduce((a, x, i) => (i % n ? a[a.length - 1].push(x) : a.push([x]), a), []);

export const batchesFor = (items, perCall) => chunk(items, perCall);

// The label a source is given in the prompt. Sources are numbered by first
// appearance so the order a reader sees is the order the claims appear.
export const layoutFor = (items) => {
  const labels = new Map();
  for (const it of items) {
    if (!labels.has(it.source)) labels.set(it.source, String.fromCharCode(65 + labels.size));
  }
  return {
    // One block per DISTINCT source. A source repeated across claims is written once.
    sources: [...labels.entries()].map(([source, label]) => ({ label, source })),
    // Every claim, in its original order, carrying the label of the source it cites.
    claims: items.map((it) => ({ sentence: it.sentence, label: labels.get(it.source), markers: it.markers })),
  };
};
