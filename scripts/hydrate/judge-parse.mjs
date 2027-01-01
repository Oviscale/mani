// Reads the judge's reply, and asks again for whatever it did not answer.
//
// Two defects live here, both found on real replies.
//
// The first was the pattern. It used [\s-]* after the verdict; \s includes the
// line break, so "1: YES" consumed the newline and (.*)$ then swallowed the whole
// of the next line as item 1's reason. Every NO that followed a YES disappeared
// and was recorded as "the judge did not answer for this item". On the first entry
// judged that turned 45 genuine refusals into 64, 27 of them phantom. The class is
// [ \t-]* for that reason, and this file is the only copy of it.
//
// The second is what an unanswered item MEANS. It was recorded as a refusal with
// an invented reason, which cost the entry its verdict and nothing more. Since
// prune-judged.mjs exists, a refusal DELETES the sentence - so an answer the
// parser could not read would now quietly delete correct, well-cited prose. An
// unanswered item is therefore asked again, up to a bounded number of attempts,
// and anything still unanswered is marked `unanswered` and excluded from pruning
// rather than treated as a judgement.
//
// A judge that did not answer has not approved anything either: `ok` stays false,
// so nothing downstream can read silence as a pass.

// One item per line: "3: NO - the source does not say this".
export const PARSE_LINE = /^[ \t]*(\d+)[ \t]*[:.)-][ \t]*(YES|NO)\b[ \t-]*(.*)$/gim;

export const parseAnswer = (text) => new Map(
  [...String(text ?? "").matchAll(new RegExp(PARSE_LINE.source, PARSE_LINE.flags))]
    .map((m) => [Number(m[1]), { ok: m[2].toUpperCase() === "YES", why: m[3].trim().slice(0, 120) }]),
);

export const UNANSWERED = "the judge did not answer for this item";

// The verdicts for one batch, in the batch's own order, plus the 1-based
// positions the reply did not cover.
// The sentence is recorded WHOLE, never clipped. It was clipped to 180
// characters until 1 January 2027, to keep the verdict file small, and
// prune-judged.mjs acts on this field by deleting it from the body: a clipped
// value matched the line, deleted its first 180 characters and left the tail
// standing in prose the same run had just stamped as judged. A field another
// stage edits text with cannot be a truncated copy of that text.
export function verdictsFor(text, batch) {
  const lines = parseAnswer(text);
  const missing = [];
  const verdicts = batch.map((it, i) => {
    const line = lines.get(i + 1);
    if (!line) missing.push(i + 1);
    return {
      sentence: String(it.sentence),
      markers: it.markers,
      ok: line?.ok ?? false,
      why: line ? line.why : UNANSWERED,
      ...(line ? {} : { unanswered: true }),
    };
  });
  return { verdicts, missing };
}

export const ATTEMPTS = 3;

// Judges one batch, re-asking only for the items that came back unanswered.
// `askFor(items)` returns { text, provider }; the caller owns the model call, so
// this function is testable against recorded replies.
export async function judgeBatch(batch, askFor, { attemptsAllowed = ATTEMPTS } = {}) {
  const final = new Array(batch.length).fill(null);
  let pending = batch.map((it, i) => ({ it, at: i }));
  let provider = null;
  let attempts = 0;

  while (pending.length > 0 && attempts < attemptsAllowed) {
    attempts += 1;
    // Renumbered 1..n for this call: the judge answers the list it was given, not
    // the positions those items held in the original batch.
    const { text, provider: p } = await askFor(pending.map((x) => x.it));
    provider = p ?? provider;
    const { verdicts } = verdictsFor(text, pending.map((x) => x.it));
    const still = [];
    pending.forEach((x, i) => {
      const v = verdicts[i];
      if (v.unanswered) { still.push(x); final[x.at] = v; return; }
      final[x.at] = v;
    });
    pending = still;
  }

  const verdicts = final.map((v, i) => v ?? {
    sentence: String(batch[i].sentence),
    markers: batch[i].markers,
    ok: false,
    why: UNANSWERED,
    unanswered: true,
  });
  const unanswered = verdicts.filter((v) => v.unanswered).length;
  // Not a judgement. An entry carrying an item the judge never answered is
  // neither approved nor refused, and prune-judged holds it rather than acting.
  const overall = verdicts.length === 0 || unanswered > 0
    ? "incomplete"
    : verdicts.every((v) => v.ok) ? "pass" : "fail";

  return { verdicts, missing: unanswered, attempts, provider, overall };
}
