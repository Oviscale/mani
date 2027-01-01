// Which part of a source the judge is shown for one sentence.
//
// The first version took source.slice(0, 2200). On a 29,314 character article that
// is the first seven per cent, so the judge was asked whether a sentence is
// supported by the opening paragraphs and refused everything else. One entry came
// back with 44 of 101 sentences refused for facts the article plainly states:
// "Ludovico Technique not mentioned", when the article names it, along with "free
// will", "14 years", "feign" and "drug", all past the cut. Those refusals would
// have deleted correct, well-cited prose.
//
// So: score fixed windows by how many of the sentence's distinctive words they
// contain, and show the best ones within a budget. The opening window is always
// included - it is what identifies the subject, and a sentence that merely names
// the subject is supported there - and the windows are re-sorted into document
// order so the judge reads them the way the article runs.

const WINDOW = 1200;
const BUDGET = 3600;

// Words worth matching on. Short words and the commonest function words appear in
// every window and would make every window score the same.
const STOP = new Set(("the a an of and or in on at to for with from by as is was were are be been "
  + "its their his her it this that these those which who whom while after before during "
  + "also such than then there here into over under about more most other some any").split(" "));
const keyWords = (sentence) => [...new Set(
  (String(sentence).toLowerCase().match(/[a-z0-9][a-z0-9'’-]{3,}/g) ?? []).filter((w) => !STOP.has(w)),
)];

export function relevantPassages(source, sentence, budget = BUDGET, window = WINDOW) {
  const text = String(source ?? "");
  // Short enough to show whole. Windowing it would be a silent edit with no gain.
  if (text.length <= budget) return text;

  const words = keyWords(sentence);
  const step = Math.floor(window / 2);
  const windows = [];
  for (let i = 0; i < text.length; i += step) {
    const slice = text.slice(i, i + window);
    const low = slice.toLowerCase();
    windows.push({ i, slice, score: words.filter((w) => low.includes(w)).length });
  }

  // The opening always goes in, whatever it scores.
  const picked = [windows[0]];
  let used = windows[0].slice.length;
  const rest = windows.slice(1).sort((a, b) => b.score - a.score || a.i - b.i);
  for (const w of rest) {
    if (w.score === 0) break; // a window with no overlap adds length and no evidence
    if (used + w.slice.length > budget) continue;
    picked.push(w);
    used += w.slice.length;
  }
  picked.sort((a, b) => a.i - b.i);

  // Mark the joins, so the judge can see the text is not continuous and does not
  // read two distant sentences as one claim.
  return picked.map((w) => w.slice).join("\n[…]\n");
}
