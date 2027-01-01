// What the worklist says an entity still needs, derived from its grade.
//
// This used to be four hand-written predicates - `refs.length <= 1` and
// `len < 600` among them - that bore no relation to the layer floors in
// src/lib/content/hydration-grade.ts. Rebuilding the worklist against the grade
// moved the needy count from 264 to 253, which is exactly the number of layer-0
// entities, so the old model was both over- and under-inclusive at once.
//
// What it did NOT cause, which was checked: Alan Turing, Factory Records, Joy
// Division, New Order, the Manchester Baby and Tony Wilson have no source record
// and were first read as victims of this. They are not - all six already grade
// at layer 1, so nothing is missing for layer 1 and the fetch was right to skip
// them. What they need is layer-2 material, which is why `target` exists.
//
// The grade is the single source of truth for the floors, so the need model
// reads its `missing` lists rather than restating the thresholds.

/**
 * The four shortfalls a source fetch can do something about, against the floors
 * of `target` (1 by default, 2 for the deeper floors).
 */
export function needFor(grade, target = 1) {
  const list = target === 2 ? grade?.missingLayer2 : grade?.missing;
  const missing = new Set(list ?? []);
  return {
    // "lead" and "image" are both the same shortfall to a fetch: no picture.
    image: missing.has("image") || missing.has("lead"),
    citedReferences: missing.has("citedReferences"),
    sections: missing.has("sections"),
    words: missing.has("words"),
  };
}

/** Whether anything at all is still needed. */
export function anyNeed(need) {
  return Object.values(need ?? {}).some(Boolean);
}
