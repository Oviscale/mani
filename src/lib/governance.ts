// The governance commitments, as data, so the pages that state them and the tests
// that check them read the same values.
//
// GOVERNANCE.md is the source document. tests/unit/governance-content.test.ts parses
// it and compares every value below against it, so a page cannot drift from the
// commitment it quotes - and a commitment cannot be changed in the document while the
// site goes on promising the old one. Both have happened on other projects; neither
// is visible without a check, because prose typechecks.

export type WorkingGroup = { name: string; responsibility: string };

/** The five volunteer working groups, each with one Board sponsor. */
export const WORKING_GROUPS: readonly WorkingGroup[] = [
  { name: "Moderation", responsibility: "Reviews submissions, returns and takedowns, and handles appeals." },
  { name: "Graph", responsibility: "Shared identifiers, the joins between entries, and the data model." },
  { name: "Accessibility", responsibility: "Keyboard use, screen-reader access, contrast and motion." },
  { name: "Picture Archive", responsibility: "Images and media: provenance, rights and quality." },
  {
    name: "Borough Outreach",
    responsibility: "Contributors across the boroughs and communities of Greater Manchester.",
  },
] as const;

/** Published every month, openly. */
export const TRANSPARENCY_FIGURES: readonly string[] = [
  "Submissions received",
  "Submissions accepted",
  "Submissions returned, broken down by reason",
  "Complaints received",
  "Takedowns made",
] as const;

/**
 * The time limits the project has committed to. Numbers, not prose, because a page
 * that spells "three working days" in words cannot be compared with a document that
 * says the same thing differently.
 */
export const COMMITMENTS = {
  /** A return gives the contributor a plain-language reason within this many working days. */
  returnReasonWorkingDays: 3,
  /** Every return has this many appeals, decided by someone who did not make the first decision. */
  appealsPerReturn: 1,
  /** A valid complaint starts a takedown clock of this many hours. */
  takedownClockHours: 48,
} as const;

/** Conduct reports. GOVERNANCE.md names this address; the named human is still TBD. */
export const CONDUCT_EMAIL = "conduct@oviscale.com";

/** Security reports. SECURITY.md names this address. */
export const SECURITY_EMAIL = "security@oviscale.com";

/** The code of conduct adopted, unmodified. */
export const CODE_OF_CONDUCT = "Contributor Covenant 3.0";

/**
 * Things the project has NOT settled, stated on the site rather than left to look
 * like an oversight. Both are recorded as open items in GOVERNANCE.md.
 */
export const OPEN_ITEMS: readonly string[] = [
  "Solicitor review of the takedown procedure and the licence wording is pending.",
  "Board sponsors and the named conduct reporting contact are to be confirmed.",
] as const;
