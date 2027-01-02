// How few cited sources an entry may be written from.
//
// The floor was a bare `6` inside build-prose.mjs. Measured on 2 January 2027 it
// refused eleven Manchester subjects outright - Beresford Edwards, Abdul Malik
// Choudhury Bakht, the Greater Manchester Bangladesh Association, the West Indian
// Sports & Social Club, Radha Krishna Mandir and others - and a source sweep
// across government, charity, university, museum and news sites found that the
// material simply does not exist in greater quantity. For those subjects the floor
// was not protecting quality; it was deciding that a community organisation with
// four published sources gets no entry while a footballer with forty gets one.
//
// Three is the lowest number that still yields an entry with breadth: a lead
// source for the body and at least two others for the Connections section. Below
// that an "entry" is a restatement of one page.
//
// Lowering it does NOT lower the evidence standard, and that is the whole reason
// it is safe. Every sentence still needs a marker, every name and year in it must
// appear in the page it cites, the judge still reads each sentence against that
// page, and wordTarget() scales the length down with the source count so a thin
// subject is written short instead of padded.
export const MIN_SOURCES = 3;

/** Whether an entry may be written from this many readable sources. */
export function enoughSources(count) {
  return Number.isFinite(count) && count >= MIN_SOURCES;
}
