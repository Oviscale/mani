// Turning a licence as a human or a web page writes it into the machine id the
// validator expects.
//
// hydrate-image.ts passes its entry's `license` field straight to the validator as
// `licence`, which is matched against the keys of FREE_LICENCES - "cc-by-sa-4.0",
// "pd", "attributed". A source page, and a research agent reading one, writes
// "CC BY-SA 4.0" or "Public domain", and that silently fails the licence check
// with a reason naming a licence nobody declared. This maps one to the other and
// refuses anything it does not recognise, rather than guessing.
import { describe, expect, it } from "vitest";
import { licenceId } from "../../../scripts/hydrate/licence-id.mjs";

describe("licenceId", () => {
  it("maps the forms a page actually writes", () => {
    expect(licenceId("CC BY-SA 4.0")).toBe("cc-by-sa-4.0");
    expect(licenceId("cc-by-sa-4.0")).toBe("cc-by-sa-4.0");
    expect(licenceId("CC BY 2.0")).toBe("cc-by-2.0");
    expect(licenceId("CC BY-SA 3.0 DE")).toBe("cc-by-sa-3.0-de");
    expect(licenceId("Public domain")).toBe("pd");
    expect(licenceId("public-domain")).toBe("pd");
    expect(licenceId("CC0 1.0")).toBe("cc0");
    expect(licenceId("attributed")).toBe("attributed");
    expect(licenceId("Used with attribution")).toBe("attributed");
  });

  it("ignores surrounding noise and case", () => {
    expect(licenceId("  Creative Commons Attribution-ShareAlike 4.0  ")).toBe("cc-by-sa-4.0");
    expect(licenceId("CC-BY-SA-2.0")).toBe("cc-by-sa-2.0");
  });

  // The controls. A mapper that returned a plausible default for anything would
  // publish a copyrighted image under a free licence, which is the one outcome
  // this whole layer exists to prevent.
  it("refuses a licence it does not recognise", () => {
    for (const bad of [
      "All rights reserved", "© Manchester City Council", "Fair use", "unknown",
      "CC BY-NC 4.0", "CC BY-ND 4.0", "", "   ", "free", "open",
    ]) {
      expect(licenceId(bad)).toBeNull();
    }
  });

  it("refuses a non-string", () => {
    for (const bad of [null, undefined, 4, {}, []]) {
      expect(licenceId(bad as unknown as string)).toBeNull();
    }
  });

  // Non-commercial and no-derivatives are NOT free and must never collapse onto
  // their permissive namesakes by a loose substring match.
  it("never reads a restricted CC variant as its permissive namesake", () => {
    expect(licenceId("CC BY-NC-SA 4.0")).toBeNull();
    expect(licenceId("CC BY-NC 2.0")).toBeNull();
    expect(licenceId("CC BY-ND 3.0")).toBeNull();
  });
});
