// How many words to ask the writer for, given how many sources it has.
//
// The prompt used to say "At least 1000 words in total" no matter what. With the
// writer's minimum of six sources that is roughly 170 words per source, more
// than a council page or a charity register entry can carry, so the model filled
// the gap and the judge refused the filling.
//
// Measured on the 24 web-sourced bodies on 1 January 2027: six of them blew the
// one-third refusal guard and had to be held whole rather than pruned, and every
// one was a thin-source subject - Sikh Temple Monton Street at 28 refusals of 38
// sentences, Moss Side Millennium Powerhouse at 37 of 61, the Moss Side riots
// photojournalism entry at 32 of 54.
//
// 70 words a source is the working figure: enough for a paragraph that says what
// a page says, not enough to need invention. The cap is 1000 because the layer 2
// floor is 900 words, and the floor is 350 because layer 1 needs 250 and a body
// has to survive a prune and still clear it.
const PER_SOURCE = 70;
const FLOOR = 350;
const CAP = 1000;

/** The word target for an entry written from `sources` readable sources. */
export function wordTarget(sources) {
  const n = Number.isFinite(sources) && sources > 0 ? Math.floor(sources) : 0;
  return Math.min(CAP, Math.max(FLOOR, n * PER_SOURCE));
}
