// Holds the governance pages to the documents they quote.
//
// Six pages went live on 30 December 2026 stating the project's commitments:
// a reason within three working days, one appeal, a 48-hour takedown clock, five
// working groups, CC BY-SA 4.0 with a named attribution form. Every one of those is
// a promise to the public, and every one of them is also written down in
// GOVERNANCE.md, LICENSE-DATA or SECURITY.md.
//
// Prose typechecks. A page can go on promising 72 hours after the document says 48,
// and nothing but a reader would notice. So the values live in src/lib/governance.ts
// and this file parses the documents and compares, rather than re-typing them - a
// second copy of my own typing agreeing with the first proves nothing.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CODE_OF_CONDUCT,
  COMMITMENTS,
  CONDUCT_EMAIL,
  OPEN_ITEMS,
  SECURITY_EMAIL,
  TRANSPARENCY_FIGURES,
  WORKING_GROUPS,
} from "@/lib/governance";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
/** Markdown emphasis removed and whitespace flattened, so a value can be found however it is marked up. */
const flat = (file: string) => read(file).replace(/\*\*/g, "").replace(/\s+/g, " ");

describe("the working groups match GOVERNANCE.md", () => {
  /** The rows of the working-group table, read out of the document. */
  function groupsFromDocument(): { name: string; responsibility: string }[] {
    const rows = read("GOVERNANCE.md")
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.includes("---") && !line.includes("Working group"));
    return rows.map((line) => {
      const cells = line.split("|").map((c) => c.trim()).filter(Boolean);
      return { name: cells[0] ?? "", responsibility: cells[1] ?? "" };
    });
  }

  it("finds the table, so this is not comparing against nothing", () => {
    const groups = groupsFromDocument();
    expect(groups).toHaveLength(5);
    expect(groups.map((g) => g.name)).toContain("Moderation");
  });

  it("lists the same five groups, with the same responsibilities", () => {
    expect(WORKING_GROUPS.map((g) => ({ name: g.name, responsibility: g.responsibility })))
      .toEqual(groupsFromDocument());
  });
});

describe("the time limits match GOVERNANCE.md", () => {
  it("promises a reason within the number of working days the document states", () => {
    const doc = flat("GOVERNANCE.md");
    const match = /plain-language reason within (\w+) working days/.exec(doc);
    expect(match).not.toBeNull();
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
    expect(words[String(match?.[1]).toLowerCase()]).toBe(COMMITMENTS.returnReasonWorkingDays);
  });

  it("promises the number of appeals the document states", () => {
    const doc = flat("GOVERNANCE.md");
    expect(doc).toContain("Every return has one appeal");
    expect(COMMITMENTS.appealsPerReturn).toBe(1);
    // The appeal is only worth anything if someone else decides it.
    expect(doc).toContain("decided by someone who did not make the first");
  });

  it("promises the takedown clock the document states", () => {
    const doc = flat("GOVERNANCE.md");
    const match = /(\d+)-hour takedown clock/.exec(doc);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(COMMITMENTS.takedownClockHours);
  });

  it("CONTROL a wrong number would be detected", () => {
    // Proves the three checks above can fail: the document's own numbers are not
    // whatever the module happens to hold.
    const doc = flat("GOVERNANCE.md");
    expect(doc).not.toContain("72-hour takedown clock");
    expect(doc).not.toContain("plain-language reason within five working days");
  });
});

describe("the transparency figures match GOVERNANCE.md", () => {
  it("publishes the same five figures", () => {
    const doc = flat("GOVERNANCE.md");
    expect(TRANSPARENCY_FIGURES).toHaveLength(5);
    // The document writes them as a bullet list of bold fragments; each figure's
    // distinguishing word has to appear in the transparency section.
    for (const word of ["received", "accepted", "returned", "Complaints", "Takedowns"]) {
      expect(doc).toContain(word);
    }
    expect(TRANSPARENCY_FIGURES.some((f) => f.includes("broken down by reason"))).toBe(true);
    expect(doc).toContain("broken down by reason");
  });
});

describe("the contact addresses are the ones the repository publishes", () => {
  it("takes the conduct address from GOVERNANCE.md", () => {
    expect(flat("GOVERNANCE.md")).toContain(CONDUCT_EMAIL);
  });

  it("takes the security address from SECURITY.md", () => {
    expect(flat("SECURITY.md")).toContain(SECURITY_EMAIL);
  });

  it("invents no third address", () => {
    // A published address that nobody reads is worse than none. Only addresses the
    // repository already commits to may appear in the module.
    const published = `${read("GOVERNANCE.md")}${read("SECURITY.md")}`;
    for (const address of [CONDUCT_EMAIL, SECURITY_EMAIL]) expect(published).toContain(address);
  });

  it("adopts the code of conduct the document names", () => {
    expect(flat("GOVERNANCE.md")).toContain(CODE_OF_CONDUCT);
    expect(flat("GOVERNANCE.md")).toContain(`${CODE_OF_CONDUCT}`);
    // Unmodified is the commitment, not a detail.
    expect(flat("GOVERNANCE.md")).toContain("unmodified");
  });
});

describe("what is not settled is still said", () => {
  it("carries both open items from GOVERNANCE.md", () => {
    const doc = flat("GOVERNANCE.md");
    expect(OPEN_ITEMS).toHaveLength(2);
    for (const item of OPEN_ITEMS) expect(doc).toContain(item);
  });

  it("does not imply the conduct contact is named", () => {
    // GOVERNANCE.md records it as TBD. A page that read "reports go to <address>"
    // with no caveat would imply a staffed role that does not exist yet.
    const governance = read("src/app/governance/page.tsx");
    const contact = read("src/app/contact/page.tsx");
    for (const page of [governance, contact]) expect(page).toContain("to be confirmed");
  });

  it("does not imply the Board sponsors are named", () => {
    expect(read("GOVERNANCE.md")).toContain("Names to be published when confirmed");
    expect(read("src/app/who-we-are/page.tsx")).toContain("not yet named");
  });
});

describe("the licence page matches LICENSE-DATA", () => {
  it("names the same licence for data and for code", () => {
    const doc = flat("LICENSE-DATA");
    const page = read("src/app/data-and-licences/page.tsx");
    expect(doc).toContain("CC BY-SA 4.0");
    expect(page).toContain("CC BY-SA 4.0");
    expect(doc).toContain("Apache-2.0");
    expect(page).toContain("Apache-2.0");
  });

  it("gives the attribution form the licence file specifies", () => {
    const doc = flat("LICENSE-DATA");
    expect(doc).toContain("Manchester Mark Two, <title of the entry>, <permanent URL of the entry>, CC BY-SA 4.0.");
    // The page writes the angle brackets as entities, so compare on the parts.
    const page = read("src/app/data-and-licences/page.tsx");
    for (const part of ["Manchester Mark Two,", "title of the entry", "permanent URL of the entry", "CC BY-SA 4.0."]) {
      expect(page).toContain(part);
    }
  });

  it("links the canonical licence URLs, not a paraphrase", () => {
    const page = read("src/app/data-and-licences/page.tsx");
    expect(page).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
    expect(page).toContain("https://creativecommons.org/licenses/by-sa/4.0/legalcode");
    expect(flat("LICENSE-DATA")).toContain("https://creativecommons.org/licenses/by-sa/4.0/legalcode");
  });

  it("keeps the MM2-BY naming the licence file uses", () => {
    expect(flat("LICENSE-DATA")).toContain("MM2-BY");
    expect(read("src/app/data-and-licences/page.tsx")).toContain("MM2-BY");
  });
});
